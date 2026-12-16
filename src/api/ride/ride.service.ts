import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Subject } from 'rxjs';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import {
  CarStatus,
  FinishReason,
  OPEN_RIDE,
  RideStatus,
  TxType,
} from '../../common/enum';
import type { IPayload } from '../../common/interface';
import { distanceM, type Point } from '../../common/util/geo';
import { isAdmin, likeText } from '../../common/util/role';
import { config } from '../../config';
import { CarEntity, RideEntity } from '../../core';
import { NotifyService } from '../../infrastructure/lib/notify.service';
import { TransactionService } from '../../infrastructure/lib/transaction.service';
import { pageRes, skipTake, successRes } from '../../infrastructure/response';
import { CarService } from '../car/car.service';
import { TariffService } from '../tariff/tariff.service';
import { WalletService } from '../wallet/wallet.service';
import type { ExtendRideDto, RideFilterDto, StartRideDto } from './ride.dto';

// Shu oraliqda tugagan paketlar avtomatik yopiladi
const EXPIRE_EVERY_MS = 5_000;

export const secondsLeft = (ride: RideEntity, now = new Date()) =>
  Math.max(0, Math.ceil((ride.ends_at.getTime() - now.getTime()) / 1000));

// Mashina qurilmasiga javob: motor yoqilsinmi va necha soniya qoldi.
// Qurilma internet uzilsa ham shu soniyani o'zi sanab, vaqtida o'chadi.
export interface DeviceCommand {
  on: boolean;
  seconds_left: number;
}

@Injectable()
export class RideService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Ride');
  private timer?: NodeJS.Timeout;
  private expiring = false;

  // Sayr holati o'zgargan mashina id si (pult va qurilmaga darhol yetkaziladi)
  readonly changes = new Subject<string>();

  constructor(
    @InjectRepository(RideEntity)
    private readonly rideRepo: Repository<RideEntity>,
    @InjectRepository(CarEntity)
    private readonly carRepo: Repository<CarEntity>,
    private readonly carService: CarService,
    private readonly tariffService: TariffService,
    private readonly wallet: WalletService,
    private readonly tx: TransactionService,
    private readonly notify: NotifyService,
  ) {}

  onModuleInit() {
    if (config.isTest) return; // testda expireDue() qo'lda chaqiriladi
    this.timer = setInterval(() => void this.expireDue(), EXPIRE_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // ---- Ota-ona ----

  async start(userId: string, { code, lat, lng, tariff_id }: StartRideDto) {
    const tariff = await this.tariffService.pick(tariff_id);
    await this.carService.releaseExpired();
    const car = await this.carService.byCode(code);

    if (
      car.status === CarStatus.MAINTENANCE ||
      car.status === CarStatus.OFFLINE
    ) {
      throw new BadRequestException('Mashina hozir ishlamayapti');
    }
    if (car.battery < config.ride.minBattery) {
      throw new BadRequestException('Mashina zaryadi kam, boshqasini tanlang');
    }
    if (!this.carService.isOnline(car)) {
      throw new BadRequestException(
        'Mashina hozir aloqada emas, boshqasini tanlang',
      );
    }
    if (distanceM({ lat, lng }, car) > config.ride.maxUnlockDistance) {
      throw new BadRequestException('Mashinaga yaqinroq keling');
    }

    const ride = await this.tx.run(async (m) => {
      const user = await this.wallet.lockUser(m, userId);
      if (!user?.is_active) throw new ForbiddenException('Akkaunt bloklangan');
      if (user.balance < tariff.price) {
        throw new BadRequestException(
          `Hamyonda ${tariff.price} so'm bo'lishi kerak. Hamyonni to'ldiring.`,
        );
      }
      const riding = await m.existsBy(RideEntity, {
        user_id: userId,
        status: In(OPEN_RIDE),
      });
      if (riding) {
        throw new ConflictException('Sizda tugallanmagan sayr bor');
      }

      // Mashinani "egallash": bo'sh bo'lsa yoki aynan shu odam bron qilgan bo'lsa
      const claimed = await m
        .createQueryBuilder()
        .update(CarEntity)
        .set({
          status: CarStatus.IN_RIDE,
          reserved_by: null,
          reserved_until: null,
        })
        .where('id = :id', { id: car.id })
        .andWhere(
          '(status = :free OR (status = :reserved AND reserved_by = :userId))',
          { free: CarStatus.AVAILABLE, reserved: CarStatus.RESERVED, userId },
        )
        .execute();
      if (!claimed.affected) throw new ConflictException('Mashina band');

      // Boshqa mashinadagi bron (bo'lsa) bekor bo'ladi
      await m.update(
        CarEntity,
        { status: CarStatus.RESERVED, reserved_by: userId },
        {
          status: CarStatus.AVAILABLE,
          reserved_by: null,
          reserved_until: null,
        },
      );

      const now = new Date();
      const saved = await m.save(RideEntity, {
        user_id: userId,
        car_id: car.id,
        started_at: now,
        ends_at: new Date(now.getTime() + tariff.minutes * 60_000),
        package_name: tariff.name,
        minutes: tariff.minutes,
        cost: tariff.price,
        start_lat: car.lat,
        start_lng: car.lng,
      });

      if (tariff.price > 0) {
        await this.wallet.change(m, {
          userId,
          amount: -tariff.price,
          type: TxType.RIDE,
          note: `Sayr: ${car.code}, ${tariff.minutes} daqiqa`,
          rideId: saved.id,
        });
      }
      return saved;
    });
    this.changes.next(car.id);
    return successRes(await this.view(ride.id), 201);
  }

  // Hozirgi sayr va qolgan vaqt (ilovada jonli ko'rsatiladi)
  async current(userId: string) {
    await this.expireDue();
    const ride = await this.rideRepo.findOneBy({
      user_id: userId,
      status: In(OPEN_RIDE),
    });
    return successRes(ride ? await this.view(ride.id) : null);
  }

  // Vaqt qo'shish: yangi paket narxi yechiladi, tugash vaqti suriladi
  async extend(userId: string, id: string, { tariff_id }: ExtendRideDto) {
    const tariff = await this.tariffService.pick(tariff_id);
    await this.tx.run(async (m) => {
      const user = await this.wallet.lockUser(m, userId);
      const ride = await m.findOneBy(RideEntity, { id });
      if (!ride || ride.user_id !== userId) {
        throw new NotFoundException('Sayr topilmadi');
      }
      if (!OPEN_RIDE.includes(ride.status) || secondsLeft(ride) === 0) {
        throw new ConflictException('Sayr tugagan');
      }
      if (ride.minutes + tariff.minutes > config.ride.maxMinutes) {
        throw new BadRequestException(
          `Bir sayr ${config.ride.maxMinutes} daqiqadan oshmasin. Bola dam olsin!`,
        );
      }
      if (!user || user.balance < tariff.price) {
        throw new BadRequestException(
          `Hamyonda ${tariff.price} so'm bo'lishi kerak`,
        );
      }
      // Faqat hech kim o'zgartirmagan bo'lsa (ikki marta bosilsa ham bir marta)
      const res = await m.update(
        RideEntity,
        { id, status: In(OPEN_RIDE), ends_at: ride.ends_at },
        {
          ends_at: new Date(ride.ends_at.getTime() + tariff.minutes * 60_000),
          minutes: ride.minutes + tariff.minutes,
          cost: ride.cost + tariff.price,
          extensions: ride.extensions + 1,
        },
      );
      if (!res.affected) throw new ConflictException('Qayta urinib ko`ring');
      if (tariff.price > 0) {
        await this.wallet.change(m, {
          userId,
          amount: -tariff.price,
          type: TxType.RIDE,
          note: `Vaqt qo'shildi: +${tariff.minutes} daqiqa`,
          rideId: id,
        });
      }
    });
    const view = await this.view(id);
    this.changes.next(view.car_id);
    return successRes(view);
  }

  // Motorni darhol to'xtatish (xavfsizlik). Vaqt davom etadi.
  async pause(userId: string, id: string) {
    const ride = await this.mineOpen(userId, id);
    const res = await this.rideRepo.update(
      { id: ride.id, status: RideStatus.ACTIVE },
      { status: RideStatus.PAUSED },
    );
    if (!res.affected) {
      throw new ConflictException('Mashina allaqachon to`xtagan');
    }
    this.changes.next(ride.car_id);
    return successRes(await this.view(id));
  }

  async resume(userId: string, id: string) {
    const ride = await this.mineOpen(userId, id);
    const res = await this.rideRepo.update(
      { id: ride.id, status: RideStatus.PAUSED },
      { status: RideStatus.ACTIVE },
    );
    if (!res.affected) throw new ConflictException('Mashina to`xtatilmagan');
    this.changes.next(ride.car_id);
    return successRes(await this.view(id));
  }

  // Ota-ona vaqtidan oldin tugatadi (qolgan vaqt qaytarilmaydi)
  async finish(userId: string, id: string) {
    const ride = await this.mineOpen(userId, id);
    return successRes(await this.close(ride, FinishReason.PARENT));
  }

  async history(userId: string, query: RideFilterDto) {
    await this.expireDue();
    const found = await this.rideRepo.findAndCount({
      where: { user_id: userId, ...(query.status && { status: query.status }) },
      relations: { car: true },
      order: { started_at: 'DESC', id: 'ASC' },
      ...skipTake(query),
    });
    return pageRes(found, query);
  }

  async findOne(user: IPayload, id: string) {
    const ride = await this.rideRepo.findOne({
      where: { id },
      relations: { car: true },
    });
    if (!ride || (ride.user_id !== user.id && !isAdmin(user))) {
      throw new NotFoundException('Sayr topilmadi');
    }
    return successRes(ride);
  }

  // ---- Mashina qurilmasi ----

  async deviceCommand(carId: string): Promise<DeviceCommand> {
    const ride = await this.rideRepo.findOneBy({
      car_id: carId,
      status: In(OPEN_RIDE),
    });
    if (!ride) return { on: false, seconds_left: 0 };
    const left = secondsLeft(ride);
    if (left === 0) {
      await this.close(ride, FinishReason.TIME_UP).catch(() => undefined);
      return { on: false, seconds_left: 0 };
    }
    return { on: ride.status === RideStatus.ACTIVE, seconds_left: left };
  }

  // Pult uchun: odamning ochiq sayri
  openRideOf(userId: string) {
    return this.rideRepo.findOneBy({ user_id: userId, status: In(OPEN_RIDE) });
  }

  // Pult uchun: mashinadagi sayr holati
  async liveState(carId: string) {
    const ride = await this.rideRepo.findOneBy({
      car_id: carId,
      status: In(OPEN_RIDE),
    });
    return {
      rideId: ride?.id ?? null,
      on: ride?.status === RideStatus.ACTIVE,
      endsAt: ride?.ends_at.getTime() ?? 0,
    };
  }

  // Vaqti tugagan sayrlarni yopadi (har 5 soniyada va o'qishlarda)
  async expireDue(now = new Date()) {
    if (this.expiring) return 0;
    this.expiring = true;
    try {
      const due = await this.rideRepo.findBy({
        status: In(OPEN_RIDE),
        ends_at: LessThanOrEqual(now),
      });
      let closed = 0;
      for (const ride of due) {
        try {
          await this.close(ride, FinishReason.TIME_UP, now);
          closed++;
        } catch {
          // boshqa so'rov allaqachon yopgan
        }
      }
      return closed;
    } catch (err) {
      this.log.error(`expireDue: ${(err as Error).message}`);
      return 0;
    } finally {
      this.expiring = false;
    }
  }

  // ---- Admin ----

  async findAll(query: RideFilterDto) {
    await this.expireDue();
    const qb = this.rideRepo
      .createQueryBuilder('r')
      .leftJoin('r.user', 'u')
      .addSelect(['u.id', 'u.email', 'u.full_name', 'u.phone'])
      .leftJoin('r.car', 's')
      .addSelect(['s.id', 's.code'])
      .orderBy('r.started_at', 'DESC')
      .addOrderBy('r.id', 'ASC')
      .skip(skipTake(query).skip)
      .take(skipTake(query).take);
    if (query.status) qb.andWhere('r.status = :status', query);
    if (query.search) {
      qb.andWhere(
        '(LOWER(u.email) LIKE :text OR LOWER(u.full_name) LIKE :text)',
        { text: likeText(query.search) },
      );
    }
    return pageRes(await qb.getManyAndCount(), query);
  }

  // Operator mashinani darhol o'chiradi (masalan, xavfli vaziyat)
  async forceFinish(id: string, note: string) {
    const ride = await this.rideRepo.findOneBy({ id });
    if (!ride) throw new NotFoundException('Sayr topilmadi');
    if (!OPEN_RIDE.includes(ride.status)) {
      throw new ConflictException('Sayr allaqachon tugagan');
    }
    return successRes(
      await this.close(ride, FinishReason.ADMIN, new Date(), note),
    );
  }

  async counts() {
    await this.expireDue();
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const [open, total, revenue, today] = await Promise.all([
      this.rideRepo.countBy({ status: In(OPEN_RIDE) }),
      this.rideRepo.countBy({ status: RideStatus.FINISHED }),
      this.rideRepo
        .createQueryBuilder('r')
        .select('SUM(r.cost)', 'sum')
        .getRawOne<{ sum: string | null }>(),
      this.rideRepo
        .createQueryBuilder('r')
        .select('COUNT(*)', 'count')
        .addSelect('SUM(r.cost)', 'sum')
        .where('r.started_at >= :from', { from: dayStart })
        .getRawOne<{ count: string; sum: string | null }>(),
    ]);
    return {
      open,
      finished: total,
      revenue: Number(revenue?.sum ?? 0),
      today: Number(today?.count ?? 0),
      todayRevenue: Number(today?.sum ?? 0),
    };
  }

  // ---- Ichki ----

  /**
   * Sayrni yopish: sayr tugaydi, mashina bo'shaydi (zaryadi kam bo'lsa
   * ta'mirga). Pul boshida yechilgan. Ikki marta chaqirilsa ham bir marta.
   */
  private async close(
    ride: RideEntity,
    reason: FinishReason,
    now = new Date(),
    note?: string,
  ) {
    const car = await this.carRepo.findOneByOrFail({ id: ride.car_id });
    const lowBattery = car.battery < config.ride.minBattery;
    const end: Point = { lat: car.lat, lng: car.lng };
    // Vaqt tugaganda finished_at = rejadagi tugash payti
    const finishedAt =
      reason === FinishReason.TIME_UP && ride.ends_at < now
        ? ride.ends_at
        : now;

    await this.tx.run(async (m) => {
      const res = await m.update(
        RideEntity,
        { id: ride.id, status: In(OPEN_RIDE) },
        {
          status: RideStatus.FINISHED,
          finished_at: finishedAt,
          finish_reason: reason,
          end_lat: end.lat,
          end_lng: end.lng,
          admin_note: note ?? null,
        },
      );
      if (!res.affected) {
        throw new ConflictException('Sayr allaqachon tugagan');
      }
      await m.update(CarEntity, car.id, {
        status: lowBattery ? CarStatus.MAINTENANCE : CarStatus.AVAILABLE,
      });
    });

    this.changes.next(ride.car_id);

    if (lowBattery) {
      void this.notify.admin(
        `Zaryadlash kerak: ${car.code} (${car.battery}%)\n` +
          `https://maps.google.com/?q=${end.lat},${end.lng}`,
      );
    }
    if (note) {
      void this.notify.admin(`Sayr operator tomonidan tugatildi: ${note}`);
    }
    return this.view(ride.id);
  }

  private async mineOpen(userId: string, id: string) {
    const ride = await this.rideRepo.findOneBy({ id });
    if (!ride || ride.user_id !== userId) {
      throw new NotFoundException('Sayr topilmadi');
    }
    if (!OPEN_RIDE.includes(ride.status)) {
      throw new ConflictException('Sayr allaqachon tugagan');
    }
    if (secondsLeft(ride) === 0) {
      await this.close(ride, FinishReason.TIME_UP).catch(() => undefined);
      throw new ConflictException('Sayr vaqti tugadi');
    }
    return ride;
  }

  private async view(id: string) {
    const ride = await this.rideRepo.findOneOrFail({
      where: { id },
      relations: { car: true },
    });
    const open = OPEN_RIDE.includes(ride.status);
    return { ...ride, seconds_left: open ? secondsLeft(ride) : 0 };
  }
}

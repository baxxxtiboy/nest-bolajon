import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, LessThan, Raw, Repository } from 'typeorm';
import { OPEN_RIDE, CarStatus } from '../../common/enum';
import { boundingBox, distanceM, type Point } from '../../common/util/geo';
import { likeText } from '../../common/util/role';
import { config } from '../../config';
import { RideEntity, CarEntity, UserEntity } from '../../core';
import { NotifyService } from '../../infrastructure/lib/notify.service';
import { pageRes, skipTake, successRes } from '../../infrastructure/response';
import type {
  CreateCarDto,
  NearbyDto,
  CarFilterDto,
  TelemetryDto,
  UpdateCarDto,
} from './car.dto';

// GPS xatosi: bir signaldan keyingisigacha bundan ko'p "sakrash" hisobga olinmaydi
const MAX_GPS_JUMP_M = 1_000;

// Mijozga ko'rsatiladigan qism (kim bron qilgani va h.k. chiqmaydi)
const publicView = (s: CarEntity, from?: Point) => ({
  id: s.id,
  code: s.code,
  model: s.model,
  battery: s.battery,
  lat: s.lat,
  lng: s.lng,
  ...(from ? { distance_m: Math.round(distanceM(from, s)) } : {}),
});

@Injectable()
export class CarService implements OnModuleInit {
  private readonly log = new Logger('Car');

  constructor(
    @InjectRepository(CarEntity)
    private readonly carRepo: Repository<CarEntity>,
    @InjectRepository(RideEntity)
    private readonly rideRepo: Repository<RideEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly notify: NotifyService,
  ) {}

  // Kompyuterda sinash uchun: baza bo'sh bo'lsa bog'da 5 ta bolalar mashinasi
  async onModuleInit() {
    if (config.isProduction || config.isTest) return;
    if (await this.carRepo.exists()) return;
    const park = { lat: 41.3111, lng: 69.2797 };
    const models = [
      'Jip 12V',
      'Sport 12V',
      'Traktor 6V',
      'Kabriolet 12V',
      'Kvadrotsikl 6V',
    ];
    for (let i = 1; i <= 5; i++) {
      await this.carRepo.save({
        code: `BM-000${i}`,
        model: models[i - 1],
        battery: 100 - i * 7,
        lat: park.lat + (i - 3) * 0.0002,
        lng: park.lng + (i % 2 ? 1 : -1) * 0.00015 * i,
      });
    }
    this.log.log('Sinov uchun 5 ta mashina qo`shildi (BM-0001 ... BM-0005)');
  }

  // Muddati o'tgan bronlarni bo'shatadi (har so'rovda arzon UPDATE)
  async releaseExpired() {
    await this.carRepo.update(
      { status: CarStatus.RESERVED, reserved_until: LessThan(new Date()) },
      {
        status: CarStatus.AVAILABLE,
        reserved_by: null,
        reserved_until: null,
      },
    );
  }

  // ---- Mijoz ----

  async nearby({ lat, lng, radius }: NearbyDto) {
    await this.releaseExpired();
    const box = boundingBox({ lat, lng }, radius);
    const rows = await this.carRepo.find({
      where: {
        status: CarStatus.AVAILABLE,
        battery: Raw((c) => `${c} >= :min`, { min: config.ride.minBattery }),
        lat: Between(box.minLat, box.maxLat),
        lng: Between(box.minLng, box.maxLng),
      },
    });
    const list = rows
      .map((s) => publicView(s, { lat, lng }))
      .filter((s) => s.distance_m! <= radius)
      .sort((a, b) => a.distance_m! - b.distance_m!)
      .slice(0, 50);
    return successRes(list);
  }

  async byCode(code: string) {
    const car = await this.carRepo.findOneBy({
      code: code.toUpperCase(),
    });
    if (!car) throw new NotFoundException('Mashina topilmadi');
    return car;
  }

  // QR skanerlanganda: mashina haqida qisqa ma'lumot
  async info(code: string) {
    await this.releaseExpired();
    const s = await this.byCode(code);
    return successRes({
      ...publicView(s),
      available:
        s.status === CarStatus.AVAILABLE && s.battery >= config.ride.minBattery,
    });
  }

  async myReservation(userId: string) {
    await this.releaseExpired();
    const s = await this.carRepo.findOneBy({
      status: CarStatus.RESERVED,
      reserved_by: userId,
    });
    return successRes(
      s ? { ...publicView(s), reserved_until: s.reserved_until } : null,
    );
  }

  // Bron: mashina bir necha daqiqa boshqalarga ko'rinmaydi (bepul)
  async reserve(userId: string, code: string) {
    await this.releaseExpired();
    const user = await this.userRepo.findOneByOrFail({ id: userId });
    if (user.balance < config.ride.minBalance) {
      throw new BadRequestException(
        `Hamyonda kamida ${config.ride.minBalance} so'm bo'lishi kerak`,
      );
    }
    const riding = await this.rideRepo.existsBy({
      user_id: userId,
      status: In(OPEN_RIDE),
    });
    if (riding) throw new ConflictException('Sizda tugallanmagan safar bor');
    const other = await this.carRepo.existsBy({
      status: CarStatus.RESERVED,
      reserved_by: userId,
    });
    if (other) {
      throw new ConflictException('Siz boshqa mashinani bron qilgansiz');
    }

    const car = await this.byCode(code);
    if (car.battery < config.ride.minBattery) {
      throw new BadRequestException('Mashina zaryadi kam');
    }
    const until = new Date(Date.now() + config.ride.reserveMinutes * 60_000);
    // Faqat bo'sh bo'lsa (ikki kishi bir vaqtda bossa, bittasi o'tadi)
    const res = await this.carRepo.update(
      { id: car.id, status: CarStatus.AVAILABLE },
      {
        status: CarStatus.RESERVED,
        reserved_by: userId,
        reserved_until: until,
      },
    );
    if (!res.affected) throw new ConflictException('Mashina band');
    return successRes({ ...publicView(car), reserved_until: until }, 201);
  }

  async cancelReservation(userId: string, code: string) {
    const car = await this.byCode(code);
    const res = await this.carRepo.update(
      { id: car.id, status: CarStatus.RESERVED, reserved_by: userId },
      {
        status: CarStatus.AVAILABLE,
        reserved_by: null,
        reserved_until: null,
      },
    );
    if (!res.affected) throw new NotFoundException('Sizda bunday bron yo`q');
    return successRes({});
  }

  // ---- Mashina qurilmasi (IoT) ----

  // Qurilma signali: batareya, (GPS bo'lsa) joylashuv. Mashinani qaytaradi.
  async telemetry({ code, lat, lng, battery }: TelemetryDto) {
    const car = await this.byCode(code);
    const hasGps = lat !== undefined && lng !== undefined;

    // Sayr davomida yurilgan masofani yig'amiz
    if (hasGps && car.status === CarStatus.IN_RIDE) {
      const jump = distanceM(car, { lat, lng });
      if (jump >= 1 && jump <= MAX_GPS_JUMP_M) {
        await this.rideRepo.increment(
          { car_id: car.id, status: In(OPEN_RIDE) },
          'distance_m',
          Math.round(jump),
        );
      }
    }

    await this.carRepo.update(car.id, {
      ...(hasGps ? { lat, lng } : {}),
      battery,
      last_seen_at: new Date(),
    });

    const min = config.ride.minBattery;
    if (car.battery >= min && battery < min) {
      void this.notify.admin(
        `Zaryad kam: ${car.code} - ${battery}%\n` +
          `https://maps.google.com/?q=${lat ?? car.lat},${lng ?? car.lng}`,
      );
    }
    return car;
  }

  // Qurilma yaqinda signal berganmi (berilmagan bo'lsa, tekshiruv o'chiq)
  isOnline(car: CarEntity) {
    if (!config.ride.requireOnline) return true;
    return (
      !!car.last_seen_at &&
      Date.now() - car.last_seen_at.getTime() <
        config.ride.offlineAfterSec * 1000
    );
  }

  // ---- Admin ----

  async findAll(query: CarFilterDto) {
    await this.releaseExpired();
    const qb = this.carRepo
      .createQueryBuilder('s')
      .orderBy('s.code', 'ASC')
      .addOrderBy('s.id', 'ASC')
      .skip(skipTake(query).skip)
      .take(skipTake(query).take);
    if (query.status) qb.andWhere('s.status = :status', query);
    if (query.search) {
      qb.andWhere('LOWER(s.code) LIKE :text', { text: likeText(query.search) });
    }
    if (query.battery_below !== undefined) {
      qb.andWhere('s.battery < :b', { b: query.battery_below });
    }
    return pageRes(await qb.getManyAndCount(), query);
  }

  async counts() {
    await this.releaseExpired();
    const rows = await this.carRepo
      .createQueryBuilder('s')
      .select('s.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('s.status')
      .getRawMany<{ status: CarStatus; count: string }>();
    const result = Object.fromEntries(
      Object.values(CarStatus).map((s) => [s, 0]),
    ) as Record<CarStatus, number>;
    for (const r of rows) result[r.status] = Number(r.count);
    return result;
  }

  async create(dto: CreateCarDto) {
    const car = await this.carRepo.save(this.carRepo.create(dto));
    return successRes(car, 201);
  }

  async update(id: string, dto: UpdateCarDto) {
    const car = await this.mustExist(id);
    if (dto.status && car.status === CarStatus.IN_RIDE) {
      throw new ConflictException(
        'Mashina safarda. Avval safarni tugating (admin/rides).',
      );
    }
    const patch: Partial<CarEntity> = { ...dto };
    // Holat o'zgarsa bron bekor bo'ladi
    if (dto.status) {
      patch.reserved_by = null;
      patch.reserved_until = null;
    }
    if (Object.keys(patch).length) await this.carRepo.update(id, patch);
    return successRes(await this.mustExist(id));
  }

  // Safarlari bor mashina o'chmaydi (tarix saqlanadi) - "offline" qiling
  async remove(id: string) {
    await this.mustExist(id);
    await this.carRepo.delete(id);
    return successRes({});
  }

  private async mustExist(id: string) {
    const car = await this.carRepo.findOneBy({ id });
    if (!car) throw new NotFoundException('Mashina topilmadi');
    return car;
  }
}

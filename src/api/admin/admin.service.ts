import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, Raw, Repository } from 'typeorm';
import { OPEN_RIDE, UserRole } from '../../common/enum';
import type { IPayload } from '../../common/interface';
import { likeText } from '../../common/util/role';
import { config } from '../../config';
import { RideEntity, UserEntity } from '../../core';
import { pageRes, skipTake, successRes } from '../../infrastructure/response';
import { cardProviders } from '../card/gateways';
import { RideService } from '../ride/ride.service';
import { CarService } from '../car/car.service';
import { UserService } from '../user/user.service';
import { WalletService } from '../wallet/wallet.service';
import type {
  AdminCreateUserDto,
  AdminUpdateUserDto,
  UserFilterDto,
} from './admin.dto';

// Katta-kichik harfga qaramay qidirish (SQLite va Postgres'da bir xil)
const lowerLike = (text: string) =>
  Raw((column) => `LOWER(${column}) LIKE :text`, { text: likeText(text) });

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(RideEntity)
    private readonly rideRepo: Repository<RideEntity>,
    private readonly userService: UserService,
    private readonly rideService: RideService,
    private readonly carService: CarService,
    private readonly wallet: WalletService,
  ) {}

  async stats() {
    const [users, rides, cars] = await Promise.all([
      this.userRepo.countBy({ role: UserRole.USER }),
      this.rideService.counts(),
      this.carService.counts(),
    ]);
    return successRes({
      users,
      rides_open: rides.open,
      rides_finished: rides.finished,
      rides_today: rides.today,
      revenue: rides.revenue,
      today_revenue: rides.todayRevenue,
      cars,
      payment_demo: config.payment.demo,
      card_providers: cardProviders(),
    });
  }

  // ---- Akkauntlar ----

  async findUsers(query: UserFilterDto) {
    const base: FindOptionsWhere<UserEntity> = query.role
      ? { role: query.role }
      : {};
    const where = query.search
      ? [
          { ...base, email: lowerLike(query.search) },
          { ...base, full_name: lowerLike(query.search) },
          { ...base, phone: lowerLike(query.search) },
        ]
      : base;
    const found = await this.userRepo.findAndCount({
      where,
      order: { created_at: 'DESC', id: 'ASC' },
      ...skipTake(query),
    });
    return pageRes(found, query);
  }

  async createUser(me: IPayload, dto: AdminCreateUserDto) {
    this.checkRights(me, undefined, dto.role);
    const user = await this.userService.createUser(dto, dto.role);
    return successRes(user, 201);
  }

  async updateUser(me: IPayload, id: string, dto: AdminUpdateUserDto) {
    const target = await this.mustExistUser(id);
    this.checkRights(me, target, dto.role);
    if (Object.keys(dto).length) await this.userRepo.update(id, dto);
    return successRes(await this.mustExistUser(id));
  }

  async adjustBalance(id: string, amount: number, note: string) {
    await this.mustExistUser(id);
    return this.wallet.adjust(id, amount, note);
  }

  // Safari ketayotgan mijozni o'chirsak, mashina "safarda" qotib qoladi
  async removeUser(me: IPayload, id: string) {
    const target = await this.mustExistUser(id);
    this.checkRights(me, target);
    const riding = await this.rideRepo.existsBy({
      user_id: id,
      status: In(OPEN_RIDE),
    });
    if (riding) {
      throw new ConflictException('Mijozning safari ketyapti. Avval tugating.');
    }
    await this.userRepo.delete(id);
    return successRes({});
  }

  // Kim kimni o'zgartira oladi:
  // - bosh adminga hech kim tega olmaydi, o'zingizni ham o'zgartira olmaysiz
  // - adminlarni faqat bosh admin yaratadi va boshqaradi
  private checkRights(me: IPayload, target?: UserEntity, newRole?: UserRole) {
    if (target?.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException("Bosh adminni o'zgartirib bo'lmaydi");
    }
    if (target?.id === me.id) {
      throw new ForbiddenException(
        "O'z akkauntingizni bu yerda o'zgartira olmaysiz",
      );
    }
    const touchesAdmin =
      target?.role === UserRole.ADMIN || newRole === UserRole.ADMIN;
    if (touchesAdmin && me.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Adminlarni faqat bosh admin boshqaradi');
    }
  }

  private async mustExistUser(id: string) {
    const user = await this.userRepo.findOneBy({ id });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');
    return user;
  }
}

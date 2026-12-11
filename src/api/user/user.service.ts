import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserRole } from '../../common/enum';
import { config } from '../../config';
import { UserEntity } from '../../core';
import { CryptoService } from '../../infrastructure/lib/crypto.service';
import { successRes } from '../../infrastructure/response';
import type { ChangePasswordDto, UpdateMeDto } from './user.dto';

export interface NewUser {
  email: string;
  full_name: string;
  phone?: string;
  password: string;
}

@Injectable()
export class UserService implements OnModuleInit {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly crypto: CryptoService,
  ) {}

  // Dastur birinchi marta ishga tushganda bosh adminni yaratadi (.env dan)
  async onModuleInit() {
    const role = UserRole.SUPER_ADMIN;
    if (await this.userRepo.existsBy({ role })) return;

    const { email, password } = config.admin;
    await this.createUser({ email, password, full_name: 'Bosh admin' }, role);
    new Logger('User').log(`Bosh admin yaratildi: ${email}`);
  }

  async createUser(dto: NewUser, role = UserRole.USER) {
    const { id } = await this.userRepo.save({
      email: dto.email.toLowerCase(),
      full_name: dto.full_name,
      phone: dto.phone ?? null,
      hashed_password: await this.crypto.hash(dto.password),
      role,
    });
    // Parolsiz qaytaramiz
    return this.userRepo.findOneByOrFail({ id });
  }

  async me(id: string) {
    return successRes(await this.mustExist(id));
  }

  async updateMe(id: string, dto: UpdateMeDto) {
    await this.mustExist(id);
    if (Object.keys(dto).length) await this.userRepo.update(id, dto);
    return this.me(id);
  }

  async changePassword(id: string, dto: ChangePasswordDto) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.hashed_password')
      .where('user.id = :id', { id })
      .getOne();
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');
    if (!(await this.crypto.compare(dto.old_password, user.hashed_password))) {
      throw new BadRequestException("Eski parol noto'g'ri");
    }
    await this.userRepo.update(id, {
      hashed_password: await this.crypto.hash(dto.new_password),
    });
    return successRes({});
  }

  findById(id: string) {
    return this.userRepo.findOneBy({ id });
  }

  findWithPassword(email: string) {
    return this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.hashed_password')
      .where('user.email = :email', { email: email.toLowerCase() })
      .getOne();
  }

  private async mustExist(id: string) {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');
    return user;
  }
}

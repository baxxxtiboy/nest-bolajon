import { Column, Entity } from 'typeorm';
import { UserRole } from '../../common/enum';
import { BaseEntity } from './base.entity';

@Entity('users')
export class UserEntity extends BaseEntity {
  @Column({ unique: true })
  email: string;

  @Column()
  full_name: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  // select: false - parol oddiy so'rovlarda hech qachon chiqmaydi
  @Column({ select: false })
  hashed_password: string;

  @Column({ type: 'simple-enum', enum: UserRole, default: UserRole.USER })
  role: UserRole;

  // Admin bloklasa false bo'ladi: tizimga kira olmaydi
  @Column({ default: true })
  is_active: boolean;

  // Hamyon (so'm). Safar qimmat chiqsa manfiy bo'lishi mumkin:
  // unda yangi safar boshlab bo'lmaydi, avval to'ldirish kerak.
  @Column({ type: 'int', default: 0 })
  balance: number;
}

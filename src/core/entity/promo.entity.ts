import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
import type { Relation } from 'typeorm';
import { BaseEntity, dateType } from './base.entity';
import { UserEntity } from './user.entity';

// Promokod: kiritilganda hamyonga bonus tushadi (reklama kampaniyalari uchun)
@Entity('promo_codes')
export class PromoCodeEntity extends BaseEntity {
  // Katta harflarda saqlanadi: "RUSH2026"
  @Column({ unique: true })
  code: string;

  @Column({ type: 'int' })
  amount: number;

  // Jami necha kishi ishlata oladi (null - cheksiz)
  @Column({ type: 'int', nullable: true })
  max_uses: number | null;

  @Column({ type: 'int', default: 0 })
  used_count: number;

  @Column({ type: dateType, nullable: true })
  expires_at: Date | null;

  @Column({ default: true })
  is_active: boolean;
}

// Kim qaysi promokodni ishlatgan (bir kishi bir kodni bir marta)
@Entity('promo_uses')
@Unique(['promo_id', 'user_id'])
export class PromoUseEntity extends BaseEntity {
  @Index()
  @Column({ type: 'uuid' })
  promo_id: string;

  @ManyToOne(() => PromoCodeEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'promo_id' })
  promo: Relation<PromoCodeEntity>;

  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<UserEntity>;
}

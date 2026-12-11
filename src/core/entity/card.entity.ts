import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';
import { CardPaymentStatus, CardProvider, CardStatus } from '../../common/enum';
import { BaseEntity } from './base.entity';
import { UserEntity } from './user.entity';

/**
 * Mijozning ulangan kartasi. Karta raqami bu yerda SAQLANMAYDI:
 * faqat to'lov tizimi bergan token (Payme/Click) yoki bindingId (Uzum)
 * va niqoblangan raqam (8600 **** 6311).
 */
@Entity('cards')
export class CardEntity extends BaseEntity {
  @Column({ type: 'simple-enum', enum: CardProvider })
  provider: CardProvider;

  @Column({
    type: 'simple-enum',
    enum: CardStatus,
    default: CardStatus.PENDING,
  })
  status: CardStatus;

  // To'lov tizimidagi token. Mijozga hech qachon qaytarilmaydi.
  @Column({ type: 'varchar', nullable: true, select: false })
  token: string | null;

  @Column({ type: 'varchar', default: '' })
  masked: string;

  // Uzum: karta ulash sahifasining orderId si (callback shu bilan keladi)
  @Index()
  @Column({ type: 'varchar', nullable: true })
  external_id: string | null;

  @Index()
  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<UserEntity>;
}

/**
 * Kartadan hamyonni to'ldirish. Avval PENDING yoziladi, keyin to'lov tizimi
 * "to'landi" desa PAID ga o'tadi va faqat o'shanda hamyonga pul qo'shiladi.
 * PENDING -> PAID o'tishi shartli UPDATE bilan: pul ikki marta tushmaydi.
 */
@Entity('card_payments')
export class CardPaymentEntity extends BaseEntity {
  @Column({ type: 'simple-enum', enum: CardProvider })
  provider: CardProvider;

  @Index()
  @Column({
    type: 'simple-enum',
    enum: CardPaymentStatus,
    default: CardPaymentStatus.PENDING,
  })
  status: CardPaymentStatus;

  // So'mda
  @Column({ type: 'int' })
  amount: number;

  @Column({ type: 'varchar', default: '' })
  card_masked: string;

  // Payme receipt _id / Click payment_id / Uzum orderId
  @Index()
  @Column({ type: 'varchar', nullable: true })
  external_id: string | null;

  @Column({ type: 'varchar', nullable: true })
  error: string | null;

  @Column({ type: 'uuid', nullable: true })
  card_id: string | null;

  @Index()
  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<UserEntity>;
}

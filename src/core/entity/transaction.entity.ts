import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';
import { TxType } from '../../common/enum';
import { BaseEntity } from './base.entity';
import { UserEntity } from './user.entity';

// Hamyon tarixi: har bir kirim (+) va chiqim (-) shu yerga yoziladi
@Entity('transactions')
export class TransactionEntity extends BaseEntity {
  @Column({ type: 'simple-enum', enum: TxType })
  type: TxType;

  // Musbat - kirim, manfiy - chiqim
  @Column({ type: 'int' })
  amount: number;

  // Shu amaldan keyingi balans
  @Column({ type: 'int' })
  balance_after: number;

  @Column({ type: 'varchar', nullable: true })
  note: string | null;

  @Column({ type: 'uuid', nullable: true })
  ride_id: string | null;

  @Index()
  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<UserEntity>;
}

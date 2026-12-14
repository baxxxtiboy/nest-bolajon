import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';
import { FinishReason, RideStatus } from '../../common/enum';
import { BaseEntity, dateType } from './base.entity';
import { CarEntity } from './car.entity';
import { UserEntity } from './user.entity';

// Bitta "sayr": ota-ona paket sotib oladi, mashina ends_at gacha yoqiq.
@Entity('bolajon_rides')
export class RideEntity extends BaseEntity {
  @Index()
  @Column({ type: 'simple-enum', enum: RideStatus, default: RideStatus.ACTIVE })
  status: RideStatus;

  @Column({ type: dateType })
  started_at: Date;

  // Mashina shu paytda o'chadi (uzaytirilsa suriladi)
  @Index()
  @Column({ type: dateType })
  ends_at: Date;

  @Column({ type: dateType, nullable: true })
  finished_at: Date | null;

  @Column({ type: 'simple-enum', enum: FinishReason, nullable: true })
  finish_reason: FinishReason | null;

  // Birinchi paket nomi (tarixda ko'rsatish uchun)
  @Column()
  package_name: string;

  // Jami sotib olingan daqiqa va to'langan summa (uzaytirishlar bilan)
  @Column({ type: 'int' })
  minutes: number;

  @Column({ type: 'int' })
  cost: number;

  // Necha marta uzaytirildi
  @Column({ type: 'int', default: 0 })
  extensions: number;

  @Column({ type: 'double precision' })
  start_lat: number;

  @Column({ type: 'double precision' })
  start_lng: number;

  @Column({ type: 'double precision', nullable: true })
  end_lat: number | null;

  @Column({ type: 'double precision', nullable: true })
  end_lng: number | null;

  // Yurilgan masofa (metr), mashina GPS signallaridan yig'iladi
  @Column({ type: 'int', default: 0 })
  distance_m: number;

  // Operator tugatgan bo'lsa sababi
  @Column({ type: 'varchar', nullable: true })
  admin_note: string | null;

  @Index()
  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<UserEntity>;

  @Index()
  @Column({ type: 'uuid' })
  car_id: string;

  // Safari bor mashinani o'chirib bo'lmaydi
  @ManyToOne(() => CarEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'car_id' })
  car: Relation<CarEntity>;
}

import { Column, Entity, Index } from 'typeorm';
import { CarStatus } from '../../common/enum';
import { BaseEntity, dateType } from './base.entity';

@Entity('bolajon_cars')
export class CarEntity extends BaseEntity {
  // Mashinadagi QR kod / raqam, masalan "BM-0001"
  @Column({ unique: true })
  code: string;

  @Column({ default: 'Standart' })
  model: string;

  @Index()
  @Column({
    type: 'simple-enum',
    enum: CarStatus,
    default: CarStatus.AVAILABLE,
  })
  status: CarStatus;

  // Batareya foizi (0-100)
  @Column({ type: 'int', default: 100 })
  battery: number;

  @Column({ type: 'double precision' })
  lat: number;

  @Column({ type: 'double precision' })
  lng: number;

  // Qurilma oxirgi marta qachon signal yubordi
  @Column({ type: dateType, nullable: true })
  last_seen_at: Date | null;

  // Bron: kim va qachongacha (tugasa avtomatik bo'shaydi)
  @Column({ type: 'uuid', nullable: true })
  reserved_by: string | null;

  @Column({ type: dateType, nullable: true })
  reserved_until: Date | null;
}

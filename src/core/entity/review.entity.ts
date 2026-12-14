import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';
import { BaseEntity } from './base.entity';
import { CarEntity } from './car.entity';
import { RideEntity } from './ride.entity';
import { UserEntity } from './user.entity';

// Ota-onaning sharhi: tugagan har bir sayrga bitta baho (1-5) va ixtiyoriy izoh.
@Entity('bolajon_reviews')
export class ReviewEntity extends BaseEntity {
  @Column({ type: 'int' })
  rating: number;

  @Column({ type: 'varchar', length: 500, nullable: true })
  comment: string | null;

  // Admin yashirgan sharh saytda ko'rinmaydi (o'rtacha bahoga ham kirmaydi)
  @Index()
  @Column({ default: false })
  is_hidden: boolean;

  @Index()
  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<UserEntity>;

  // Bitta sayrga bitta sharh
  @Index({ unique: true })
  @Column({ type: 'uuid' })
  ride_id: string;

  @ManyToOne(() => RideEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ride_id' })
  ride: Relation<RideEntity>;

  @Index()
  @Column({ type: 'uuid' })
  car_id: string;

  @ManyToOne(() => CarEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'car_id' })
  car: Relation<CarEntity>;
}

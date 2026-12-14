import { Column, Entity } from 'typeorm';
import { BaseEntity } from './base.entity';

// Parkovka hududi (doira). Faol hudud bo'lsa, safarni faqat shu
// hududlar ichida tugatish mumkin. Hudud yo'q bo'lsa - hamma joyda.
@Entity('bolajon_zones')
export class ZoneEntity extends BaseEntity {
  @Column()
  name: string;

  @Column({ type: 'double precision' })
  lat: number;

  @Column({ type: 'double precision' })
  lng: number;

  @Column({ type: 'int' })
  radius_m: number;

  @Column({ default: true })
  is_active: boolean;
}

import { Column, Entity } from 'typeorm';
import { BaseEntity } from './base.entity';

// Vaqt paketi: ota-ona oldindan to'laydi, mashina shu daqiqa yoqiladi.
// Bir nechta paket faol bo'lishi mumkin (5, 10, 15 daqiqa ...).
// Safar boshlanganda narx va daqiqa safarga ko'chiriladi.
@Entity('bolajon_tariffs')
export class TariffEntity extends BaseEntity {
  @Column()
  name: string;

  // Necha daqiqa
  @Column({ type: 'int' })
  minutes: number;

  // Narxi (so'm)
  @Column({ type: 'int' })
  price: number;

  // Ilovada ko'rinadimi
  @Column({ default: true })
  is_active: boolean;
}

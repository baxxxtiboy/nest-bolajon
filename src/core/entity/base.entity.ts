import {
  CreateDateColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { config } from '../../config';

// Postgres'da vaqt zonasi bilan saqlaymiz, aks holda soat siljib ketadi.
// SQLite'da bunday tur yo'q, u yerda oddiy datetime.
export const dateType = config.db.url ? 'timestamptz' : 'datetime';

// SQLite'ning standart vaqti soniyagacha: bir soniyada yozilganlarning tartibi
// tasodifiy bo'lib qoladi. Millisoniyagacha yozamiz (Postgres'da o'zi shunday).
const nowDefault = config.db.url
  ? {}
  : { default: () => "(strftime('%Y-%m-%d %H:%M:%f', 'now'))" };

// Har bir jadvalda bo'ladigan ustunlar
export abstract class BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn({ type: dateType, ...nowDefault })
  created_at: Date;

  @UpdateDateColumn({ type: dateType, ...nowDefault })
  updated_at: Date;
}

import type { DataSourceOptions } from 'typeorm';
import { config } from './index';
import { entities } from '../core';

// DB_URL yozilgan bo'lsa Postgres, bo'sh bo'lsa SQLite
export const databaseOptions: DataSourceOptions = config.db.url
  ? {
      type: 'postgres',
      url: config.db.url,
      schema: config.db.schema || undefined,
      entities,
      // dev: jadvallar entity'lardan avtomatik yaratiladi
      // production: faqat src/migrations dagi fayllar bajariladi
      synchronize: config.db.sync,
      dropSchema: config.isTest, // testlar har safar bo'sh bazadan boshlaydi
      migrations: [`${__dirname}/../migrations/*.js`],
      migrationsRun: config.isProduction,
    }
  : {
      type: 'better-sqlite3',
      database: config.db.sqliteFile,
      entities,
      synchronize: config.db.sync,
    };

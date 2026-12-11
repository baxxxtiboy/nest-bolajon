import { DataSource } from 'typeorm';
import { databaseOptions } from './database';

// Faqat migratsiya buyruqlari uchun (npm run migration:generate / migration:run)
export default new DataSource(databaseOptions);

import { Application } from './api/app.service';
import { ensureSchema } from './config/schema';

// Postgres sxemasi bo'lmasa avval yaratiladi, keyin server ishga tushadi
void ensureSchema().then(() => Application.main());

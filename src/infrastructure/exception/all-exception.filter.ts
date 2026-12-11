import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { QueryFailedError } from 'typeorm';

// Postgres va SQLite xato kodlari: "bunday qiymat bor" va "bog'langan yozuv bor"
const UNIQUE_CODES = ['23505', 'SQLITE_CONSTRAINT_UNIQUE'];
const FOREIGN_CODES = ['23503', 'SQLITE_CONSTRAINT_FOREIGNKEY'];

// Barcha xatolar bitta ko'rinishda qaytadi
@Catch()
export class AllExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Xato');

  catch(exception: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, message } = this.read(exception);

    // Kutilmagan xato: tafsiloti faqat serverda ko'rinadi, mijozga chiqmaydi
    if (status >= 500) this.logger.error(exception?.stack ?? exception);

    res.status(status).json({ statusCode: status, error: { message } });
  }

  private read(exception: any): { status: number; message: string } {
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const raw = typeof body === 'string' ? body : (body as any).message;
      const message = Array.isArray(raw) ? raw.join(', ') : String(raw);
      return { status: exception.getStatus(), message };
    }

    if (exception instanceof QueryFailedError) {
      const code = (exception.driverError as any)?.code;
      if (UNIQUE_CODES.includes(code)) {
        return { status: 409, message: "Bunday ma'lumot allaqachon mavjud" };
      }
      // Masalan: broni bor xonani o'chirishga urinish.
      // SQLite RESTRICT uchun boshqa kod beradi, shuning uchun matnni ham tekshiramiz.
      const isForeign =
        FOREIGN_CODES.includes(code) ||
        /FOREIGN KEY constraint failed/.test(exception.message);
      if (isForeign) {
        return {
          status: 409,
          message:
            "Bunga bog'langan ma'lumotlar bor (masalan, safarlar tarixi). O'chirish o'rniga o'chiq holatga o'tkazing.",
        };
      }
    }

    // Masalan: so'rov tanasi juda katta (express xatosi)
    if (
      exception?.expose &&
      exception.status >= 400 &&
      exception.status < 500
    ) {
      return { status: exception.status, message: exception.message };
    }

    return { status: 500, message: 'Serverda xatolik' };
  }
}

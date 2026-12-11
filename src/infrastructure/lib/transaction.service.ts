import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

/**
 * Tranzaksiya: ichidagi hamma ish bajariladi yoki hech biri bajarilmaydi.
 *
 * SQLite'da bitta ulanish bor, shuning uchun u yerda tranzaksiyalar
 * navbat bilan ishlaydi. Postgres'da navbat kerak emas.
 */
@Injectable()
export class TransactionService {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly dataSource: DataSource) {}

  run<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    const start = () => this.dataSource.transaction(work);
    if (this.dataSource.options.type === 'postgres') return start();

    const result = this.queue.then(start);
    this.queue = result.catch(() => undefined); // xato navbatni to'xtatmasin
    return result;
  }
}

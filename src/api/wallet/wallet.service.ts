import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { TxType } from '../../common/enum';
import { config } from '../../config';
import { TransactionEntity, UserEntity } from '../../core';
import { TransactionService } from '../../infrastructure/lib/transaction.service';
import { pageRes, skipTake, successRes } from '../../infrastructure/response';
import type { QueryPaginationDto } from '../../common/dto/query-pagination.dto';

export interface Change {
  userId: string;
  amount: number; // musbat - kirim, manfiy - chiqim
  type: TxType;
  note?: string;
  rideId?: string;
}

@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(TransactionEntity)
    private readonly txRepo: Repository<TransactionEntity>,
    private readonly tx: TransactionService,
  ) {}

  /**
   * Balansni o'zgartiradi va tarixga yozadi. Har doim tranzaksiya ichida
   * chaqiriladi: pul yechildi-yu, yozuv qolmadi degan holat bo'lmaydi.
   */
  async change(manager: EntityManager, c: Change): Promise<number> {
    await manager.increment(UserEntity, { id: c.userId }, 'balance', c.amount);
    const { balance } = await manager.findOneByOrFail(UserEntity, {
      id: c.userId,
    });
    await manager.save(TransactionEntity, {
      user_id: c.userId,
      type: c.type,
      amount: c.amount,
      balance_after: balance,
      note: c.note ?? null,
      ride_id: c.rideId ?? null,
    });
    return balance;
  }

  // Postgres'da foydalanuvchi qatorini qulflaydi: bir odam bir vaqtda ikkita
  // safar boshlay olmaydi. SQLite'da tranzaksiyalar baribir navbat bilan.
  lockUser(manager: EntityManager, id: string) {
    const isPg = manager.connection.options.type === 'postgres';
    return manager.findOne(UserEntity, {
      where: { id },
      ...(isPg ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
  }

  async summary(userId: string, query: QueryPaginationDto) {
    const user = await this.userRepo.findOneByOrFail({ id: userId });
    const found = await this.txRepo.findAndCount({
      where: { user_id: userId },
      order: { created_at: 'DESC', id: 'ASC' },
      ...skipTake(query),
    });
    return { ...pageRes(found, query), balance: user.balance };
  }

  // DEMO: haqiqiy to'lov ulanmaguncha mijoz o'zi to'ldiradi
  async topUp(userId: string, amount: number) {
    if (!config.payment.demo) {
      throw new BadRequestException(
        "Onlayn to'lov hali ulanmagan. Hamyonni operator orqali to'ldiring.",
      );
    }
    const balance = await this.tx.run((m) =>
      this.change(m, {
        userId,
        amount,
        type: TxType.TOPUP,
        note: "DEMO to'ldirish",
      }),
    );
    return successRes({ balance }, 201);
  }

  // Admin: bonus berish yoki pulni qaytarish/yechish
  async adjust(userId: string, amount: number, note: string) {
    const balance = await this.tx.run((m) =>
      this.change(m, { userId, amount, type: TxType.ADJUST, note }),
    );
    return successRes({ balance });
  }
}

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TxType } from '../../common/enum';
import { PromoCodeEntity, PromoUseEntity } from '../../core';
import { TransactionService } from '../../infrastructure/lib/transaction.service';
import { pageRes, skipTake, successRes } from '../../infrastructure/response';
import type { QueryPaginationDto } from '../../common/dto/query-pagination.dto';
import { WalletService } from '../wallet/wallet.service';
import type { CreatePromoDto, UpdatePromoDto } from './promo.dto';

@Injectable()
export class PromoService {
  constructor(
    @InjectRepository(PromoCodeEntity)
    private readonly promoRepo: Repository<PromoCodeEntity>,
    private readonly wallet: WalletService,
    private readonly tx: TransactionService,
  ) {}

  // ---- Mijoz ----

  async redeem(userId: string, code: string) {
    const promo = await this.promoRepo.findOneBy({ code });
    const now = new Date();
    if (!promo || !promo.is_active) {
      throw new NotFoundException('Bunday promokod yo`q');
    }
    if (promo.expires_at && promo.expires_at < now) {
      throw new BadRequestException('Promokod muddati tugagan');
    }

    const balance = await this.tx.run(async (m) => {
      // Bir kishi bir kodni faqat bir marta (jadvalda UNIQUE ham bor)
      const used = await m.existsBy(PromoUseEntity, {
        promo_id: promo.id,
        user_id: userId,
      });
      if (used) throw new ConflictException('Bu promokodni ishlatgansiz');

      // Limit tugagan bo'lsa hech kim o'tolmaydi (ikki kishi bir vaqtda bossa ham)
      const qb = m
        .createQueryBuilder()
        .update(PromoCodeEntity)
        .set({ used_count: () => 'used_count + 1' })
        .where('id = :id', { id: promo.id })
        .andWhere('is_active = :active', { active: true });
      if (promo.max_uses !== null) {
        qb.andWhere('used_count < :max', { max: promo.max_uses });
      }
      const claimed = await qb.execute();
      if (!claimed.affected) {
        throw new BadRequestException('Promokod limiti tugagan');
      }

      await m.save(PromoUseEntity, { promo_id: promo.id, user_id: userId });
      return this.wallet.change(m, {
        userId,
        amount: promo.amount,
        type: TxType.PROMO,
        note: `Promokod ${promo.code}`,
      });
    });
    return successRes({ bonus: promo.amount, balance }, 201);
  }

  // ---- Admin ----

  async findAll(query: QueryPaginationDto) {
    const found = await this.promoRepo.findAndCount({
      order: { created_at: 'DESC', id: 'ASC' },
      ...skipTake(query),
    });
    return pageRes(found, query);
  }

  async create(dto: CreatePromoDto) {
    const promo = await this.promoRepo.save(this.promoRepo.create(dto));
    return successRes(promo, 201);
  }

  async update(id: string, dto: UpdatePromoDto) {
    await this.mustExist(id);
    if (Object.keys(dto).length) await this.promoRepo.update(id, dto);
    return successRes(await this.mustExist(id));
  }

  async remove(id: string) {
    await this.mustExist(id);
    await this.promoRepo.delete(id);
    return successRes({});
  }

  private async mustExist(id: string) {
    const promo = await this.promoRepo.findOneBy({ id });
    if (!promo) throw new NotFoundException('Promokod topilmadi');
    return promo;
  }
}

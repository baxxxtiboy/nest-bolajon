import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CardPaymentStatus,
  CardProvider,
  CardStatus,
  TxType,
} from '../../common/enum';
import { CardEntity, CardPaymentEntity, UserEntity } from '../../core';
import { TransactionService } from '../../infrastructure/lib/transaction.service';
import { pageRes, skipTake, successRes } from '../../infrastructure/response';
import { WalletService } from '../wallet/wallet.service';
import type { AddCardDto, CardPaymentFilterDto } from './card.dto';
import {
  ChargeResult,
  ClickGateway,
  PaymeGateway,
  PROVIDER_NAMES,
  UzumGateway,
} from './gateways';

const MAX_CARDS = 5;
const { PENDING, PAID, FAILED } = CardPaymentStatus;

// Mijozga ko'rsatiladigan karta (token hech qachon chiqmaydi)
const view = (c: CardEntity) => ({
  id: c.id,
  provider: c.provider,
  status: c.status,
  masked: c.masked,
  created_at: c.created_at,
});

@Injectable()
export class CardService {
  private readonly log = new Logger('Card');

  constructor(
    @InjectRepository(CardEntity)
    private readonly cardRepo: Repository<CardEntity>,
    @InjectRepository(CardPaymentEntity)
    private readonly payRepo: Repository<CardPaymentEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly payme: PaymeGateway,
    private readonly click: ClickGateway,
    private readonly uzum: UzumGateway,
    private readonly wallet: WalletService,
    private readonly tx: TransactionService,
  ) {}

  // Kalitlari berilgan tizimlar
  providers(): CardProvider[] {
    return [
      this.payme.enabled && CardProvider.PAYME,
      this.click.enabled && CardProvider.CLICK,
      this.uzum.enabled && CardProvider.UZUM,
    ].filter(Boolean) as CardProvider[];
  }

  private sms(p: CardProvider) {
    if (p === CardProvider.PAYME) return this.payme;
    if (p === CardProvider.CLICK) return this.click;
    throw new BadRequestException('Bu tizimda SMS kod saytda kiritilmaydi');
  }

  private ensureEnabled(p: CardProvider) {
    if (!this.providers().includes(p)) {
      throw new BadRequestException(
        `${PROVIDER_NAMES[p]} hali ulanmagan. Boshqa tizimni tanlang.`,
      );
    }
  }

  private async own(userId: string, id: string, withToken = false) {
    const card = await this.cardRepo.findOne({
      where: { id, user_id: userId },
      select: withToken
        ? {
            id: true,
            provider: true,
            status: true,
            masked: true,
            token: true,
            external_id: true,
            user_id: true,
            created_at: true,
          }
        : undefined,
    });
    if (!card) throw new NotFoundException('Karta topilmadi');
    return card;
  }

  async list(userId: string) {
    const cards = await this.cardRepo.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
    return successRes(cards.map(view));
  }

  /**
   * Payme/Click: karta raqami to'lov tizimiga yuboriladi, bank mijozga SMS
   * kod yuboradi, karta PENDING bo'lib turadi. Uzum: Uzum sahifasiga
   * yo'naltiramiz, karta va kod o'sha yerda kiritiladi.
   */
  async add(userId: string, dto: AddCardDto) {
    this.ensureEnabled(dto.provider);
    if ((await this.cardRepo.countBy({ user_id: userId })) >= MAX_CARDS) {
      throw new BadRequestException(
        `Ko'pi bilan ${MAX_CARDS} ta karta. Keraksizini o'chiring.`,
      );
    }
    // Tugallanmagan eski urinishlar ro'yxatni to'ldirmasin
    await this.cardRepo.delete({
      user_id: userId,
      provider: dto.provider,
      status: CardStatus.PENDING,
    });

    if (dto.provider === CardProvider.UZUM) {
      const card = await this.cardRepo.save({
        user_id: userId,
        provider: dto.provider,
        masked: 'Uzum',
      });
      const user = await this.userRepo.findOneByOrFail({ id: userId });
      try {
        const r = await this.uzum.startBinding(userId, card.id, user.phone);
        await this.cardRepo.update(card.id, { external_id: r.externalId });
        return successRes(
          { card: view(card), redirect_url: r.redirectUrl },
          201,
        );
      } catch (e) {
        await this.cardRepo.delete(card.id);
        throw e;
      }
    }

    const r = await this.sms(dto.provider).start(dto.number!, dto.expire!);
    const card = await this.cardRepo.save({
      user_id: userId,
      provider: dto.provider,
      token: r.token,
      masked: r.masked || '',
    });
    return successRes({ card: view(card), phone: r.phone ?? null }, 201);
  }

  async resend(userId: string, id: string) {
    const card = await this.own(userId, id, true);
    if (card.status !== CardStatus.PENDING) {
      throw new BadRequestException('Karta allaqachon tasdiqlangan');
    }
    const r = await this.sms(card.provider).resend(card.token!);
    return successRes({ phone: r.phone ?? null });
  }

  async verify(userId: string, id: string, code: string) {
    const card = await this.own(userId, id, true);
    if (card.status !== CardStatus.PENDING) {
      throw new BadRequestException('Karta allaqachon tasdiqlangan');
    }
    const r = await this.sms(card.provider).verify(card.token!, code);
    await this.cardRepo.update(card.id, {
      status: CardStatus.ACTIVE,
      masked: r.masked || card.masked,
    });
    return successRes(view(await this.own(userId, id)));
  }

  // Uzum: mijoz Uzum sahifasidan qaytgach yoki callback kelganda
  async refresh(userId: string, id: string) {
    const card = await this.own(userId, id, true);
    if (card.provider !== CardProvider.UZUM) return successRes(view(card));
    await this.syncUzumCard(card);
    return successRes(view(await this.own(userId, id)));
  }

  private async syncUzumCard(card: CardEntity) {
    if (card.status !== CardStatus.PENDING || !card.external_id) return;
    const s = await this.uzum.bindingStatus(card.external_id);
    if (s.bindingId) {
      await this.cardRepo.update(
        { id: card.id, status: CardStatus.PENDING },
        {
          status: CardStatus.ACTIVE,
          token: s.bindingId,
          masked: s.masked || 'Uzum karta',
        },
      );
    } else if (s.declined) {
      await this.cardRepo.delete({ id: card.id, status: CardStatus.PENDING });
    }
  }

  async remove(userId: string, id: string) {
    const card = await this.own(userId, id, true);
    if (card.token && card.status === CardStatus.ACTIVE) {
      const gw = { payme: this.payme, click: this.click, uzum: this.uzum }[
        card.provider
      ];
      // To'lov tizimida o'chmasa ham bizda o'chadi: undan pul yechib bo'lmaydi
      await gw
        .remove(card.token)
        .catch((e: Error) =>
          this.log.warn(`${card.provider} kartani o'chirmadi: ${e.message}`),
        );
    }
    await this.cardRepo.delete(card.id);
    return successRes({});
  }

  // ---------------------------------------------------------- to'lov

  async topUp(userId: string, id: string, amount: number) {
    const card = await this.own(userId, id, true);
    if (card.status !== CardStatus.ACTIVE || !card.token) {
      throw new BadRequestException('Avval kartani tasdiqlang');
    }
    this.ensureEnabled(card.provider);

    const payment = await this.payRepo.save({
      user_id: userId,
      card_id: card.id,
      provider: card.provider,
      amount,
      card_masked: card.masked,
    });

    let result: ChargeResult;
    try {
      if (card.provider === CardProvider.PAYME) {
        result = await this.payme.charge(card.token, amount, payment.id);
      } else if (card.provider === CardProvider.CLICK) {
        result = await this.click.charge(card.token, amount, payment.id);
      } else {
        result = await this.uzum.charge(card.token, amount, payment.id, userId);
      }
    } catch (e) {
      // To'lov boshlanmasdan rad etildi (masalan, chek yaratilmadi)
      result = { status: FAILED, error: (e as Error).message };
    }
    const saved = await this.settle(payment.id, result);
    if (saved.status === FAILED) {
      throw new BadRequestException(saved.error || "To'lov o'tmadi");
    }
    return successRes(saved, 201);
  }

  /**
   * To'lov natijasini yozadi. PENDING -> PAID faqat bir marta bo'ladi
   * (shartli UPDATE), hamyonga pul shu tranzaksiya ichida qo'shiladi.
   */
  private async settle(id: string, r: ChargeResult) {
    if (r.status === PAID) {
      await this.tx.run(async (m) => {
        const p = await m.findOneByOrFail(CardPaymentEntity, { id });
        const { affected } = await m.update(
          CardPaymentEntity,
          { id, status: PENDING },
          {
            status: PAID,
            external_id: r.externalId ?? p.external_id,
            error: null,
          },
        );
        if (!affected) return; // allaqachon hisoblangan
        await this.wallet.change(m, {
          userId: p.user_id,
          amount: p.amount,
          type: TxType.TOPUP,
          note: `${PROVIDER_NAMES[p.provider]} karta ${p.card_masked}`.trim(),
        });
      });
    } else if (r.status === FAILED) {
      await this.payRepo.update(
        { id, status: PENDING },
        { status: FAILED, external_id: r.externalId, error: r.error ?? null },
      );
    } else {
      await this.payRepo.update(
        { id, status: PENDING },
        {
          ...(r.externalId ? { external_id: r.externalId } : {}),
          error: r.error ?? null,
        },
      );
    }
    return this.payRepo.findOneByOrFail({ id });
  }

  // Kutilayotgan to'lovni to'lov tizimidan qayta so'raydi
  private async recheck(p: CardPaymentEntity) {
    if (p.status !== PENDING || !p.external_id) return p;
    try {
      let r: ChargeResult;
      if (p.provider === CardProvider.PAYME)
        r = await this.payme.check(p.external_id);
      else if (p.provider === CardProvider.CLICK)
        r = await this.click.check(p.external_id);
      else r = await this.uzum.check(p.external_id, p.amount);
      return await this.settle(p.id, r);
    } catch (e) {
      this.log.warn(`To'lov ${p.id} tekshirilmadi: ${(e as Error).message}`);
      return p;
    }
  }

  async payment(userId: string, id: string) {
    const p = await this.payRepo.findOneBy({ id, user_id: userId });
    if (!p) throw new NotFoundException("To'lov topilmadi");
    return successRes(await this.recheck(p));
  }

  /**
   * Uzum callback. Unga imzo yo'q, shuning uchun tanasiga ishonmaymiz:
   * faqat orderId ni olib, holatni Uzum'dan o'zimiz so'raymiz.
   */
  async uzumCallback(body: unknown) {
    const orderId = (body as { orderId?: unknown })?.orderId;
    if (typeof orderId !== 'string' || !orderId || orderId.length > 100)
      return { ok: true };

    const card = await this.cardRepo.findOne({
      where: { external_id: orderId, provider: CardProvider.UZUM },
      select: { id: true, status: true, external_id: true, provider: true },
    });
    if (card) await this.syncUzumCard(card);

    const p = await this.payRepo.findOneBy({
      external_id: orderId,
      provider: CardProvider.UZUM,
    });
    if (p) await this.recheck(p);
    return { ok: true };
  }

  // ---------------------------------------------------------- admin

  async adminPayments(q: CardPaymentFilterDto) {
    const found = await this.payRepo.findAndCount({
      where: q.status ? { status: q.status } : {},
      relations: { user: true },
      order: { created_at: 'DESC' },
      ...skipTake(q),
    });
    const [rows, total] = found;
    const data = rows.map(({ user, ...p }) => ({
      ...p,
      user: user
        ? { id: user.id, email: user.email, full_name: user.full_name }
        : null,
    }));
    return pageRes([data, total], q);
  }

  async adminRecheck(id: string) {
    const p = await this.payRepo.findOneBy({ id });
    if (!p) throw new NotFoundException("To'lov topilmadi");
    return successRes(await this.recheck(p));
  }
}

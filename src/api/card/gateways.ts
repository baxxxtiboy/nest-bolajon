import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { CardPaymentStatus, CardProvider } from '../../common/enum';
import { config } from '../../config';

/**
 * Payme, Click va Uzum bilan gaplashish. Har bir tizimning hujjati:
 *  Payme Subscribe API — developer.help.paycom.uz/protokol-subscribe-api
 *  Click Merchant API  — docs.click.uz/merchant-api/requests
 *  Uzum Checkout       — developer.uzumbank.uz/checkout
 *
 * Karta raqami faqat shu yerdan to'lov tizimiga uzatiladi; hech qayerga
 * yozilmaydi va logga chiqmaydi.
 */

// To'lov tizimi aniq "yo'q" dedi (rad etildi, kod noto'g'ri va h.k.)
export class GatewayError extends BadRequestException {}

export interface StartResult {
  token?: string; // Payme/Click karta tokeni
  masked?: string;
  phone?: string; // SMS ketgan raqam (niqoblangan)
  externalId?: string; // Uzum orderId
  redirectUrl?: string; // Uzum karta kiritish sahifasi
}

export interface ChargeResult {
  status: CardPaymentStatus;
  externalId?: string;
  error?: string;
}

const TIMEOUT = 25_000;
const { PAID, FAILED, PENDING } = CardPaymentStatus;

async function postJson(
  url: string,
  headers: Record<string, string>,
  body?: unknown,
  method = 'POST',
): Promise<any> {
  const res = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const json = await res.json().catch(() => null);
  // Javob yo'q yoki tushunarsiz: natija noma'lum (xato emas!)
  if (!json) throw new Error(`To'lov tizimi javob bermadi (${res.status})`);
  return json;
}

// "8600123456786311" -> "8600 **** **** 6311"
export const maskPan = (pan: string) =>
  `${pan.slice(0, 4)} **** **** ${pan.slice(-4)}`;

// ---------------------------------------------------------------- Payme
@Injectable()
export class PaymeGateway {
  private get c() {
    return config.cards.payme;
  }

  get enabled() {
    return Boolean(this.c.cashboxId && this.c.key);
  }

  // cards.* — X-Auth: id ; receipts.* va cards.remove — X-Auth: id:key
  private async rpc(method: string, params: object, withKey = false) {
    const json = await postJson(
      this.c.url,
      {
        'X-Auth': withKey
          ? `${this.c.cashboxId}:${this.c.key}`
          : this.c.cashboxId,
      },
      { id: Date.now(), method, params },
    );
    if (json.error) {
      const m = json.error.message;
      const text = typeof m === 'string' ? m : m?.uz || m?.ru || m?.en;
      throw new GatewayError(text || 'Payme: xatolik');
    }
    return json.result;
  }

  async start(number: string, expire: string): Promise<StartResult> {
    const r = await this.rpc('cards.create', {
      card: { number, expire },
      save: true,
    });
    const token: string = r.card.token;
    const v = await this.rpc('cards.get_verify_code', { token });
    return { token, masked: r.card.number, phone: v.phone };
  }

  async resend(token: string) {
    const v = await this.rpc('cards.get_verify_code', { token });
    return { phone: v.phone as string };
  }

  async verify(token: string, code: string) {
    const r = await this.rpc('cards.verify', { token, code });
    if (!r.card?.verify) throw new GatewayError('Karta tasdiqlanmadi');
    return { masked: r.card.number as string };
  }

  // Chek holatlari: 4 — to'langan, 50 — bekor qilingan, qolgani — jarayonda
  private map(state: number, id: string): ChargeResult {
    if (state === 4) return { status: PAID, externalId: id };
    if (state === 50) {
      return { status: FAILED, externalId: id, error: 'Chek bekor qilindi' };
    }
    return { status: PENDING, externalId: id };
  }

  async charge(
    token: string,
    amount: number,
    orderId: string,
  ): Promise<ChargeResult> {
    const created = await this.rpc(
      'receipts.create',
      {
        amount: amount * 100, // tiyinda
        account: { [this.c.accountField]: orderId },
        description: `${config.siteName}: hamyonni to'ldirish`,
      },
      true,
    );
    const id: string = created.receipt._id;
    try {
      const paid = await this.rpc('receipts.pay', { id, token }, true);
      return this.map(paid.receipt.state, id);
    } catch (e) {
      if (e instanceof GatewayError) {
        return { status: FAILED, externalId: id, error: e.message };
      }
      return { status: PENDING, externalId: id }; // javob kelmadi: keyin tekshiramiz
    }
  }

  async check(id: string): Promise<ChargeResult> {
    const r = await this.rpc('receipts.check', { id }, true);
    return this.map(r.state, id);
  }

  async remove(token: string) {
    await this.rpc('cards.remove', { token }, true);
  }
}

// ---------------------------------------------------------------- Click
@Injectable()
export class ClickGateway {
  private get c() {
    return config.cards.click;
  }

  get enabled() {
    return Boolean(
      this.c.serviceId && this.c.merchantUserId && this.c.secretKey,
    );
  }

  // Auth: merchant_user_id:sha1(timestamp + secret_key):timestamp
  private auth() {
    const ts = Math.floor(Date.now() / 1000);
    const digest = createHash('sha1')
      .update(ts + this.c.secretKey)
      .digest('hex');
    return { Auth: `${this.c.merchantUserId}:${digest}:${ts}` };
  }

  private async call(path: string, body?: object, method = 'POST') {
    const json = await postJson(this.c.url + path, this.auth(), body, method);
    if (json.error_code !== 0) {
      throw new GatewayError(
        json.error_note || `Click: xato ${json.error_code}`,
      );
    }
    return json;
  }

  async start(number: string, expire: string): Promise<StartResult> {
    const r = await this.call('/card_token/request', {
      service_id: this.c.serviceId,
      card_number: number,
      expire_date: expire,
      temporary: 0,
    });
    return {
      token: r.card_token,
      phone: r.phone_number,
      masked: maskPan(number),
    };
  }

  resend(): Promise<{ phone: string }> {
    throw new GatewayError(
      "Click kodni qayta yubormaydi: kartani o'chirib, qaytadan qo'shing",
    );
  }

  async verify(token: string, code: string) {
    const r = await this.call('/card_token/verify', {
      service_id: this.c.serviceId,
      card_token: token,
      sms_code: Number(code),
    });
    return { masked: (r.card_number as string) || '' };
  }

  /**
   * payment_status ning ma'nosi Click hujjatida yozilmagan. Xavfsiz tomonni
   * tanlaymiz: faqat 2 (muvaffaqiyatli) bo'lsa pul tushadi, manfiy — rad
   * etilgan, qolgani — kutilyapti (keyin /payment/status bilan tekshiriladi).
   * Click bilan sinovda buni tasdiqlang.
   */
  private map(status: number, id: string): ChargeResult {
    if (status === 2) return { status: PAID, externalId: id };
    if (status < 0) {
      return {
        status: FAILED,
        externalId: id,
        error: `Click holati ${status}`,
      };
    }
    return { status: PENDING, externalId: id };
  }

  async charge(
    token: string,
    amount: number,
    orderId: string,
  ): Promise<ChargeResult> {
    try {
      const r = await this.call('/card_token/payment', {
        service_id: this.c.serviceId,
        card_token: token,
        amount,
        transaction_parameter: orderId,
      });
      return this.map(Number(r.payment_status), String(r.payment_id));
    } catch (e) {
      if (e instanceof GatewayError) {
        return { status: FAILED, error: e.message };
      }
      return { status: PENDING };
    }
  }

  async check(id: string): Promise<ChargeResult> {
    const r = await this.call(
      `/payment/status/${this.c.serviceId}/${encodeURIComponent(id)}`,
      undefined,
      'GET',
    );
    return this.map(Number(r.payment_status), id);
  }

  async remove(token: string) {
    await this.call(
      `/card_token/${this.c.serviceId}/${encodeURIComponent(token)}`,
      undefined,
      'DELETE',
    );
  }
}

// ---------------------------------------------------------------- Uzum
// Uzum'da karta raqami va SMS kod Uzum'ning o'z sahifasida kiritiladi.
@Injectable()
export class UzumGateway {
  private get c() {
    return config.cards.uzum;
  }

  get enabled() {
    return Boolean(
      this.c.url &&
      this.c.terminalId &&
      this.c.apiKey &&
      config.cards.publicUrl,
    );
  }

  private async call(
    path: string,
    body: object,
    extra: Record<string, string> = {},
  ) {
    const json = await postJson(
      this.c.url + path,
      {
        'Content-Language': 'uz-UZ',
        'X-Terminal-Id': this.c.terminalId,
        'X-API-Key': this.c.apiKey,
        ...extra,
      },
      body,
    );
    if (Number(json.errorCode) !== 0) {
      throw new GatewayError(json.message || `Uzum: xato ${json.errorCode}`);
    }
    return json.result ?? {};
  }

  private back(query: string) {
    return `${config.cards.publicUrl}/?${query}`;
  }

  async startBinding(
    userId: string,
    cardId: string,
    phone?: string | null,
  ): Promise<StartResult> {
    const r = await this.call('/api/v1/payment/register', {
      clientId: userId,
      currency: 860,
      paymentDetails: `${config.siteName}: karta ulash`,
      paymentParams: {
        payType: 'TWO_STEP',
        operationType: 'BINDING',
        ...(phone ? { phoneNumber: phone.replace(/^\+/, '') } : {}),
      },
      viewType: 'REDIRECT',
      sessionTimeoutSecs: 1800,
      successUrl: this.back(`card=${cardId}`),
      failureUrl: this.back(`card=${cardId}&fail=1`),
      orderNumber: cardId,
    });
    return { externalId: r.orderId, redirectUrl: r.paymentRedirectUrl };
  }

  // Karta ulandimi? Callback'ga ishonmaymiz — har doim o'zimiz so'raymiz.
  async bindingStatus(orderId: string) {
    const r = await this.call('/api/v1/payment/getOrderStatus', { orderId });
    return {
      bindingId: (r.bindingId as string) || null,
      masked: (r.ofdPan as string) || '',
      declined: r.status === 'DECLINED',
    };
  }

  async charge(
    bindingId: string,
    amount: number,
    orderId: string,
    userId: string,
  ): Promise<ChargeResult> {
    const reg = await this.call('/api/v1/payment/register', {
      clientId: userId,
      currency: 860,
      amount: amount * 100, // tiyinda
      paymentDetails: `${config.siteName}: hamyonni to'ldirish`,
      paymentParams: { payType: 'ONE_STEP' },
      viewType: 'REDIRECT',
      sessionTimeoutSecs: 600,
      successUrl: this.back(`pay=${orderId}`),
      failureUrl: this.back(`pay=${orderId}&fail=1`),
      orderNumber: orderId,
    });
    const id: string = reg.orderId;
    try {
      await this.call(
        '/api/v1/payment/merchantPay',
        {
          processData: { type: 'bind', bindingId },
          orderId: id,
          returnUrl: this.back(`pay=${orderId}`),
        },
        { 'X-Operation-Id': randomUUID() },
      );
    } catch (e) {
      if (e instanceof GatewayError) {
        return { status: FAILED, externalId: id, error: e.message };
      }
      return { status: PENDING, externalId: id };
    }
    return this.check(id, amount);
  }

  // COMPLETED va summa mos bo'lsagina to'langan hisoblanadi
  async check(id: string, amount: number): Promise<ChargeResult> {
    const r = await this.call('/api/v1/payment/getOrderStatus', {
      orderId: id,
    });
    if (r.status === 'DECLINED') {
      return { status: FAILED, externalId: id, error: 'Bank rad etdi' };
    }
    if (r.status === 'COMPLETED') {
      const paid = Number(r.completedAmount ?? r.amount);
      if (paid === amount * 100) return { status: PAID, externalId: id };
      return {
        status: PENDING,
        externalId: id,
        error: `Summa mos emas: ${paid}`,
      };
    }
    return { status: PENDING, externalId: id };
  }

  async remove(bindingId: string) {
    await this.call('/api/v1/acquiring/unBindCard', { bindingId });
  }
}

export const PROVIDER_NAMES: Record<CardProvider, string> = {
  [CardProvider.PAYME]: 'Payme',
  [CardProvider.CLICK]: 'Click',
  [CardProvider.UZUM]: 'Uzum',
};

// Kalitlari berilgan tizimlar (InfoController uchun, DI'siz)
export function cardProviders(): CardProvider[] {
  return [
    new PaymeGateway().enabled && CardProvider.PAYME,
    new ClickGateway().enabled && CardProvider.CLICK,
    new UzumGateway().enabled && CardProvider.UZUM,
  ].filter(Boolean) as CardProvider[];
}

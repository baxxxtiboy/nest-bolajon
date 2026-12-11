import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/api/app.module';
import { Application } from '../src/api/app.service';

/**
 * Karta ulash va kartadan to'ldirish. Payme/Click/Uzum serverlari o'rniga
 * global fetch almashtiriladi: haqiqiy pul ham, haqiqiy so'rov ham yo'q.
 */

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: any;
}
type Reply = (c: Call) => unknown;

describe('Kartalar (Payme, Click, Uzum)', () => {
  let app: INestApplication;
  let ali: string;
  let vali: string;
  let superAdmin: string;
  const realFetch = global.fetch;
  let calls: Call[] = [];
  let replies: Record<string, Reply> = {};

  // Kalit: Payme -> "payme:<method>", Click/Uzum -> "<METHOD> <path>"
  const keyOf = (c: Call) => {
    if (c.url.includes('paycom.uz')) return `payme:${c.body.method}`;
    const path = new URL(c.url).pathname;
    return `${c.method} ${path}`;
  };

  const on = (key: string, reply: Reply) => (replies[key] = reply);
  const callsTo = (key: string) => calls.filter((c) => keyOf(c) === key);

  type Method = 'get' | 'post' | 'patch' | 'delete';
  const send = (
    method: Method,
    path: string,
    token?: string,
    body?: object,
  ) => {
    const req = request(app.getHttpServer())[method](`/api/v1/${path}`);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
  const register = async (email: string) => {
    const res = await send('post', 'auth/register', undefined, {
      email,
      full_name: 'Test Odam',
      password: 'Parol123!',
    }).expect(201);
    return res.body.data.token as string;
  };
  const balance = async (t: string) =>
    (await send('get', 'wallet', t).expect(200)).body.balance as number;

  beforeAll(async () => {
    global.fetch = (async (input: any, init: any = {}) => {
      const c: Call = {
        url: String(input),
        method: init.method || 'GET',
        headers: init.headers || {},
        body: init.body ? JSON.parse(init.body) : undefined,
      };
      calls.push(c);
      const reply = replies[keyOf(c)];
      if (!reply) throw new Error(`Kutilmagan so'rov: ${keyOf(c)}`);
      const json = reply(c);
      return new Response(JSON.stringify(json), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const ref = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = ref.createNestApplication();
    Application.setup(app);
    await app.init();

    superAdmin = (
      await send('post', 'auth/signin', undefined, {
        email: 'super@test.uz',
        password: 'Admin123!',
      }).expect(200)
    ).body.data.token;
    ali = await register('ali.card@test.uz');
    vali = await register('vali.card@test.uz');
  });

  beforeEach(() => {
    calls = [];
    replies = {};
  });

  afterAll(async () => {
    global.fetch = realFetch;
    await app.close();
  });

  it('ulangan tizimlar /info da ko`rinadi', async () => {
    const res = await send('get', 'info').expect(200);
    expect(res.body.data.card_providers).toEqual(['payme', 'click', 'uzum']);
  });

  it('noto`g`ri karta raqami va muddat rad etiladi', async () => {
    await send('post', 'cards', ali, {
      provider: 'payme',
      number: '8600 1234 5678',
      expire: '05/28',
    }).expect(400);
    await send('post', 'cards', ali, {
      provider: 'payme',
      number: '8600123456789012',
      expire: '13/28',
    }).expect(400);
    expect(calls).toHaveLength(0);
  });

  describe('Payme', () => {
    let cardId: string;

    it('karta qo`shilganda bank SMS kod yuboradi', async () => {
      on('payme:cards.create', () => ({
        result: {
          card: {
            number: '860006******6311',
            expire: '03/99',
            token: 'PM-TOKEN',
            recurrent: true,
            verify: false,
          },
        },
      }));
      on('payme:cards.get_verify_code', () => ({
        result: { sent: true, phone: '99890*****31', wait: 60000 },
      }));

      const res = await send('post', 'cards', ali, {
        provider: 'payme',
        number: '8600 0691 9540 6311',
        expire: '03/99',
      }).expect(201);

      const create = callsTo('payme:cards.create')[0];
      expect(create.body.params).toEqual({
        card: { number: '8600069195406311', expire: '0399' },
        save: true,
      });
      // cards.* — faqat kassa ID (kalit brauzer tomonga mo'ljallanmagan)
      expect(create.headers['X-Auth']).toBe('test-cashbox');
      expect(callsTo('payme:cards.get_verify_code')[0].body.params).toEqual({
        token: 'PM-TOKEN',
      });

      expect(res.body.data.phone).toBe('99890*****31');
      expect(res.body.data.card).toMatchObject({
        provider: 'payme',
        status: 'pending',
        masked: '860006******6311',
      });
      expect(JSON.stringify(res.body)).not.toContain('PM-TOKEN');
      cardId = res.body.data.card.id;
    });

    it('tasdiqlanmagan kartadan pul yechib bo`lmaydi', async () => {
      await send('post', `cards/${cardId}/topup`, ali, {
        amount: 10_000,
      }).expect(400);
      expect(calls).toHaveLength(0);
    });

    it('noto`g`ri kod — karta kutishda qoladi', async () => {
      on('payme:cards.verify', () => ({
        error: {
          code: -31103,
          message: { uz: "Kod noto'g'ri", ru: 'Неверный код' },
        },
      }));
      const res = await send('post', `cards/${cardId}/verify`, ali, {
        code: '11111',
      }).expect(400);
      expect(res.body.error.message).toBe("Kod noto'g'ri");
      const list = await send('get', 'cards', ali).expect(200);
      expect(list.body.data[0].status).toBe('pending');
    });

    it('kodni qayta yuborish', async () => {
      on('payme:cards.get_verify_code', () => ({
        result: { sent: true, phone: '99890*****31', wait: 60000 },
      }));
      const res = await send('post', `cards/${cardId}/resend`, ali).expect(200);
      expect(res.body.data.phone).toBe('99890*****31');
    });

    it('boshqa mijoz bu kartaga tega olmaydi', async () => {
      await send('post', `cards/${cardId}/verify`, vali, {
        code: '12345',
      }).expect(404);
      await send('delete', `cards/${cardId}`, vali).expect(404);
      expect(calls).toHaveLength(0);
    });

    it('to`g`ri 5 xonali kod — karta faol', async () => {
      on('payme:cards.verify', (c) => ({
        result: {
          card: {
            number: '860006******6311',
            token: c.body.params.token,
            verify: true,
          },
        },
      }));
      const res = await send('post', `cards/${cardId}/verify`, ali, {
        code: '12345',
      }).expect(200);
      expect(callsTo('payme:cards.verify')[0].body.params).toEqual({
        token: 'PM-TOKEN',
        code: '12345',
      });
      expect(res.body.data.status).toBe('active');
    });

    it('kartadan to`ldirish: chek to`landi — hamyonga tushadi', async () => {
      on('payme:receipts.create', () => ({
        result: { receipt: { _id: 'R1', state: 0 } },
      }));
      on('payme:receipts.pay', () => ({
        result: { receipt: { _id: 'R1', state: 4 } },
      }));
      const before = await balance(ali);

      const res = await send('post', `cards/${cardId}/topup`, ali, {
        amount: 50_000,
      }).expect(201);
      expect(res.body.data).toMatchObject({
        status: 'paid',
        amount: 50_000,
        external_id: 'R1',
      });

      const created = callsTo('payme:receipts.create')[0];
      expect(created.body.params.amount).toBe(5_000_000); // tiyinda
      expect(created.body.params.account.order_id).toBe(res.body.data.id);
      expect(created.headers['X-Auth']).toBe('test-cashbox:test-payme-key');
      expect(callsTo('payme:receipts.pay')[0].body.params).toEqual({
        id: 'R1',
        token: 'PM-TOKEN',
      });

      expect(await balance(ali)).toBe(before + 50_000);
      const hist = await send('get', 'wallet', ali).expect(200);
      expect(hist.body.data[0]).toMatchObject({
        type: 'topup',
        amount: 50_000,
      });
      expect(hist.body.data[0].note).toContain('Payme');
    });

    it('javob kechiksa — kutishda, keyin tekshirilib bir marta tushadi', async () => {
      on('payme:receipts.create', () => ({
        result: { receipt: { _id: 'R2', state: 0 } },
      }));
      on('payme:receipts.pay', () => ({
        result: { receipt: { _id: 'R2', state: 2 } },
      }));
      const before = await balance(ali);

      const res = await send('post', `cards/${cardId}/topup`, ali, {
        amount: 20_000,
      }).expect(201);
      expect(res.body.data.status).toBe('pending');
      expect(await balance(ali)).toBe(before);

      on('payme:receipts.check', () => ({ result: { state: 4 } }));
      const id = res.body.data.id;
      const a = await send('get', `cards/payments/${id}`, ali).expect(200);
      expect(a.body.data.status).toBe('paid');
      // Qayta so'rash yoki parallel so'rovlar pulni ikki marta qo'shmaydi
      await Promise.all([
        send('get', `cards/payments/${id}`, ali).expect(200),
        send('get', `cards/payments/${id}`, ali).expect(200),
      ]);
      expect(await balance(ali)).toBe(before + 20_000);
      await send('get', `cards/payments/${id}`, vali).expect(404);
    });

    it('bank rad etsa — pul tushmaydi', async () => {
      on('payme:receipts.create', () => ({
        result: { receipt: { _id: 'R3', state: 0 } },
      }));
      on('payme:receipts.pay', () => ({
        error: { code: -31630, message: { uz: 'Mablag` yetarli emas' } },
      }));
      const before = await balance(ali);
      const res = await send('post', `cards/${cardId}/topup`, ali, {
        amount: 30_000,
      }).expect(400);
      expect(res.body.error.message).toBe('Mablag` yetarli emas');
      expect(await balance(ali)).toBe(before);
    });
  });

  describe('Click', () => {
    let cardId: string;

    it('karta qo`shish, Auth imzosi, SMS kod', async () => {
      on('POST /v2/merchant/card_token/request', () => ({
        error_code: 0,
        error_note: '',
        card_token: 'CL-TOKEN',
        phone_number: '+998*******97',
        temporary: false,
      }));
      const res = await send('post', 'cards', ali, {
        provider: 'click',
        number: '8600123412341234',
        expire: '0526',
      }).expect(201);

      const c = callsTo('POST /v2/merchant/card_token/request')[0];
      expect(c.body).toEqual({
        service_id: 777,
        card_number: '8600123412341234',
        expire_date: '0526',
        temporary: 0,
      });
      const [user, digest, ts] = c.headers.Auth.split(':');
      expect(user).toBe('55');
      expect(digest).toBe(
        createHash('sha1')
          .update(ts + 'test-click-secret')
          .digest('hex'),
      );
      expect(res.body.data).toMatchObject({
        phone: '+998*******97',
        card: { masked: '8600 **** **** 1234' },
      });
      cardId = res.body.data.card.id;
    });

    it('kodni tasdiqlash', async () => {
      on('POST /v2/merchant/card_token/verify', () => ({
        error_code: 0,
        error_note: 'Success',
        card_number: '8600 12** **** 1234',
      }));
      const res = await send('post', `cards/${cardId}/verify`, ali, {
        code: '54321',
      }).expect(200);
      expect(callsTo('POST /v2/merchant/card_token/verify')[0].body).toEqual({
        service_id: 777,
        card_token: 'CL-TOKEN',
        sms_code: 54321,
      });
      expect(res.body.data).toMatchObject({
        status: 'active',
        masked: '8600 12** **** 1234',
      });
    });

    it('to`lov: holat 2 — tushadi, holat 1 — kutishda', async () => {
      const before = await balance(ali);
      on('POST /v2/merchant/card_token/payment', () => ({
        error_code: 0,
        payment_id: 9001,
        payment_status: 2,
      }));
      const ok = await send('post', `cards/${cardId}/topup`, ali, {
        amount: 15_000,
      }).expect(201);
      expect(ok.body.data).toMatchObject({
        status: 'paid',
        external_id: '9001',
      });
      expect(callsTo('POST /v2/merchant/card_token/payment')[0].body).toEqual({
        service_id: 777,
        card_token: 'CL-TOKEN',
        amount: 15_000, // so'mda
        transaction_parameter: ok.body.data.id,
      });
      expect(await balance(ali)).toBe(before + 15_000);

      on('POST /v2/merchant/card_token/payment', () => ({
        error_code: 0,
        payment_id: 9002,
        payment_status: 1,
      }));
      const wait = await send('post', `cards/${cardId}/topup`, ali, {
        amount: 5_000,
      }).expect(201);
      expect(wait.body.data.status).toBe('pending');
      expect(await balance(ali)).toBe(before + 15_000);
    });

    it('kartani o`chirish Click tokenini ham o`chiradi', async () => {
      on('DELETE /v2/merchant/card_token/777/CL-TOKEN', () => ({
        error_code: 0,
        error_note: 'Success',
      }));
      await send('delete', `cards/${cardId}`, ali).expect(200);
      expect(
        callsTo('DELETE /v2/merchant/card_token/777/CL-TOKEN'),
      ).toHaveLength(1);
      const list = await send('get', 'cards', ali).expect(200);
      expect(list.body.data.map((c: any) => c.provider)).toEqual(['payme']);
    });
  });

  describe('Uzum', () => {
    let cardId: string;

    it('karta Uzum sahifasida ulanadi', async () => {
      on('POST /api/v1/payment/register', () => ({
        errorCode: 0,
        result: {
          orderId: 'UZ-BIND-1',
          paymentRedirectUrl: 'https://pay.uzum.test/bind/1',
        },
      }));
      const res = await send('post', 'cards', ali, { provider: 'uzum' }).expect(
        201,
      );
      expect(res.body.data.redirect_url).toBe('https://pay.uzum.test/bind/1');
      cardId = res.body.data.card.id;

      const c = callsTo('POST /api/v1/payment/register')[0];
      expect(c.headers['X-Terminal-Id']).toBe(
        '11111111-1111-1111-1111-111111111111',
      );
      expect(c.headers['X-API-Key']).toBe('test-uzum-key');
      expect(c.body).toMatchObject({
        orderNumber: cardId,
        currency: 860,
        paymentParams: { operationType: 'BINDING' },
        successUrl: `https://bolajon.test/?card=${cardId}`,
      });
      expect(c.body.amount).toBeUndefined();
    });

    it('soxta callback hech narsani o`zgartirmaydi', async () => {
      on('POST /api/v1/payment/getOrderStatus', () => ({
        errorCode: 0,
        result: { status: 'REGISTERED', bindingId: null },
      }));
      await request(app.getHttpServer())
        .post('/api/v1/cards/uzum/callback')
        .send({
          orderId: 'UZ-BIND-1',
          operationState: 'SUCCESS',
          bindingId: 'HACK',
        })
        .expect(200);
      const list = await send('get', 'cards', ali).expect(200);
      expect(list.body.data.find((c: any) => c.id === cardId).status).toBe(
        'pending',
      );
    });

    it('callback kelgach holat Uzum`dan so`raladi — karta faol', async () => {
      on('POST /api/v1/payment/getOrderStatus', (c) => {
        expect(c.body).toEqual({ orderId: 'UZ-BIND-1' });
        return {
          errorCode: 0,
          result: {
            status: 'COMPLETED',
            bindingId: 'BIND-77',
            ofdPan: '986009******9724',
          },
        };
      });
      await request(app.getHttpServer())
        .post('/api/v1/cards/uzum/callback')
        .send({ orderId: 'UZ-BIND-1' })
        .expect(200);
      const list = await send('get', 'cards', ali).expect(200);
      expect(list.body.data.find((c: any) => c.id === cardId)).toMatchObject({
        status: 'active',
        masked: '986009******9724',
      });
    });

    it('ulangan kartadan to`lov: summa tekshiriladi', async () => {
      const before = await balance(ali);
      on('POST /api/v1/payment/register', () => ({
        errorCode: 0,
        result: { orderId: 'UZ-PAY-1' },
      }));
      on('POST /api/v1/payment/merchantPay', () => ({
        errorCode: 0,
        result: { operationId: 'op1' },
      }));
      on('POST /api/v1/payment/getOrderStatus', () => ({
        errorCode: 0,
        result: { status: 'COMPLETED', completedAmount: 2_500_000 },
      }));
      const res = await send('post', `cards/${cardId}/topup`, ali, {
        amount: 25_000,
      }).expect(201);
      expect(res.body.data.status).toBe('paid');
      expect(callsTo('POST /api/v1/payment/register')[0].body).toMatchObject({
        amount: 2_500_000,
        paymentParams: { payType: 'ONE_STEP' },
      });
      const pay = callsTo('POST /api/v1/payment/merchantPay')[0];
      expect(pay.body).toMatchObject({
        orderId: 'UZ-PAY-1',
        processData: { type: 'bind', bindingId: 'BIND-77' },
      });
      expect(pay.headers['X-Operation-Id']).toMatch(/^[0-9a-f-]{36}$/);
      expect(await balance(ali)).toBe(before + 25_000);
    });

    it('summa mos kelmasa pul tushmaydi', async () => {
      const before = await balance(ali);
      on('POST /api/v1/payment/register', () => ({
        errorCode: 0,
        result: { orderId: 'UZ-PAY-2' },
      }));
      on('POST /api/v1/payment/merchantPay', () => ({
        errorCode: 0,
        result: {},
      }));
      on('POST /api/v1/payment/getOrderStatus', () => ({
        errorCode: 0,
        result: { status: 'COMPLETED', completedAmount: 100 },
      }));
      const res = await send('post', `cards/${cardId}/topup`, ali, {
        amount: 25_000,
      }).expect(201);
      expect(res.body.data.status).toBe('pending');
      expect(await balance(ali)).toBe(before);
    });
  });

  describe('Admin', () => {
    it('karta to`lovlari ro`yxati faqat adminga', async () => {
      await send('get', 'admin/card-payments', ali).expect(403);
      const all = await send(
        'get',
        'admin/card-payments?limit=50',
        superAdmin,
      ).expect(200);
      expect(all.body.totalElements).toBeGreaterThanOrEqual(7);
      expect(all.body.data[0].user.email).toBe('ali.card@test.uz');
      expect(JSON.stringify(all.body)).not.toMatch(/PM-TOKEN|CL-TOKEN|BIND-77/);

      const pending = await send(
        'get',
        'admin/card-payments?status=pending',
        superAdmin,
      ).expect(200);
      expect(pending.body.data.every((p: any) => p.status === 'pending')).toBe(
        true,
      );
    });
  });
});

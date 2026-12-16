import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { WebSocket } from 'ws';
import { AppModule } from '../src/api/app.module';
import { DataSource } from 'typeorm';
import { Application } from '../src/api/app.service';
import { CarEntity } from '../src/core';

const KEY = 'test-device-key-123';

// Kelgan xabarlarni yig'adigan mijoz
class Client {
  readonly got: any[] = [];
  closed?: number;
  readonly ws: WebSocket;
  constructor(url: string, headers: Record<string, string> = {}) {
    this.ws = new WebSocket(url, { headers });
    this.ws.on('message', (r) => this.got.push(JSON.parse(String(r))));
    this.ws.on('close', (c) => (this.closed = c));
    this.ws.on('error', () => undefined);
  }
  send(m: object) {
    this.ws.send(JSON.stringify(m));
  }
  last(t: string) {
    return this.got.filter((m) => m.t === t).pop();
  }
  async until(ok: (c: Client) => unknown) {
    for (let i = 0; i < 200; i++) {
      if (ok(this)) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('kutilgan xabar kelmadi: ' + JSON.stringify(this.got));
  }
}
const pause = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('Pult (WebSocket)', () => {
  let app: INestApplication;
  let base: string;
  let ali: string;
  let vali: string;
  let ride: string;
  let car: Client;
  const clients: Client[] = [];

  const send = (
    method: 'get' | 'post',
    path: string,
    token?: string,
    body?,
  ) => {
    const req = request(app.getHttpServer())[method](`/api/v1/${path}`);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
  const open = (path: string, headers = {}) => {
    const c = new Client(base + path, headers);
    clients.push(c);
    return c;
  };
  const device = (drive = 1, code = 'BM-0001') =>
    open(`/ws/device?code=${code}&drive=${drive}`, { 'X-Device-Key': KEY });
  const parent = async (token: string, rideId = ride) => {
    const c = open('/ws/drive');
    await c.until(() => c.ws.readyState === WebSocket.OPEN);
    c.send({ t: 'auth', token, ride: rideId });
    return c;
  };

  beforeAll(async () => {
    const ref = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = ref.createNestApplication();
    Application.setup(app);
    await app.listen(0);
    base = `ws://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

    await app
      .get(DataSource)
      .getRepository(CarEntity)
      .save(
        ['BM-0001', 'BM-0002'].map((code) => ({
          code,
          lat: 41.3111,
          lng: 69.2797,
        })),
      );
    const reg = async (email: string) =>
      (
        await send('post', 'auth/register', undefined, {
          email,
          full_name: 'Test Odam',
          password: 'Parol123!',
        }).expect(201)
      ).body.data.token as string;
    ali = await reg('ali@pult.uz');
    vali = await reg('vali@pult.uz');
    await send('post', 'wallet/topup', ali, { amount: 100_000 }).expect(201);
    const tariff = (await send('get', 'tariff')).body.data[0].id;
    const c = (await send('get', 'cars/BM-0001')).body.data;
    const r = await send('post', 'rides', ali, {
      code: 'BM-0001',
      tariff_id: tariff,
      lat: c.lat,
      lng: c.lng,
    }).expect(201);
    ride = r.body.data.id;
  });

  afterAll(async () => {
    clients.forEach((c) => c.ws.terminate());
    await app.close();
  });

  it('kalitsiz qurilma va begona yo`l ulanmaydi', async () => {
    const bad = open('/ws/device?code=BM-0001', { 'X-Device-Key': 'xato' });
    await bad.until((c) => c.closed);
    const other = open('/ws/boshqa');
    await other.until((c) => c.closed);
    expect(bad.got).toEqual([]);
  });

  it('qurilma ulanib, sayr holatini oladi', async () => {
    car = device();
    await car.until((c) => c.last('state'));
    expect(car.last('state')).toMatchObject({ on: true, remote: false });
    expect(car.last('state').seconds_left).toBeGreaterThan(200);

    car.send({ t: 'tel', battery: 64 });
    await car.until((c) => c.got.length > 1);
    const c = (await send('get', 'rides/current', ali)).body.data.car;
    expect(c.battery).toBe(64);
  });

  it('boshqa odam yoki noto`g`ri token pultni ocholmaydi', async () => {
    const a = await parent(vali);
    await a.until((c) => c.closed);
    const b = await parent('yolgon-token');
    await b.until((c) => c.closed);
    expect([a.closed, b.closed]).toEqual([4001, 4001]);
  });

  it('haydash: rejim, tezlik chegarasi, STOP, tugatish', async () => {
    const p = await parent(ali);
    await p.until((c) => c.last('state'));
    expect(p.last('state')).toMatchObject({
      on: true,
      online: true,
      drive: true,
      remote: false,
    });

    // "Bola haydaydi" rejimida joystik o'tmaydi
    p.send({ t: 'd', x: 0, y: 100 });
    await pause();
    expect(car.last('d')).toBeUndefined();

    p.send({ t: 'remote', on: true });
    await car.until((c) => c.last('state').remote);
    p.send({ t: 'd', x: -50, y: 100 });
    await car.until((c) => c.last('d')?.y);
    expect(car.last('d')).toEqual({ t: 'd', x: -50, y: 60 }); // 60% chegara
    p.send({ t: 'd', x: 999, y: -100 });
    await car.until((c) => c.last('d').y < 0);
    expect(car.last('d')).toEqual({ t: 'd', x: 100, y: -30 });
    p.send({ t: 'd', x: 'a', y: null });
    await car.until((c) => c.last('d').y === 0);

    p.send({ t: 'p', n: 7 });
    await p.until((c) => c.last('p')?.n === 7);

    // STOP: qurilmaga darhol yetadi, keyingi buyruqlar o'tmaydi
    await send('post', `rides/${ride}/pause`, ali).expect(200);
    await car.until((c) => c.last('state').on === false);
    const n = car.got.length;
    p.send({ t: 'd', x: 0, y: 100 });
    await pause();
    expect(car.got.slice(n).filter((m) => m.t === 'd')).toEqual([]);
    await send('post', `rides/${ride}/resume`, ali).expect(200);
    await car.until((c) => c.last('state').on === true);

    // Ikkinchi telefon: birinchisi uziladi, rejim saqlanadi
    const p2 = await parent(ali);
    await p.until((c) => c.closed);
    expect(p.closed).toBe(4002);
    await p2.until((c) => c.last('state'));
    expect(p2.last('state').remote).toBe(true);

    // Telefon uzilsa mashinaga 0 ketadi
    p2.send({ t: 'd', x: 0, y: 100 });
    await car.until((c) => c.last('d').y === 60);
    p2.ws.terminate();
    await car.until((c) => c.last('d').y === 0);

    const p3 = await parent(ali);
    await p3.until((c) => c.last('state'));
    await send('post', `rides/${ride}/finish`, ali).expect(200);
    await p3.until((c) => c.closed);
    expect(p3.closed).toBe(4003);
    await car.until((c) => c.last('state').on === false);
    expect(car.last('state').remote).toBe(false);
  });

  it('faqat releli mashinani pultdan haydab bo`lmaydi', async () => {
    const tariff = (await send('get', 'tariff')).body.data[0].id;
    const c = (await send('get', 'cars/BM-0002')).body.data;
    const r = await send('post', 'rides', ali, {
      code: 'BM-0002',
      tariff_id: tariff,
      lat: c.lat,
      lng: c.lng,
    }).expect(201);
    const rele = device(0, 'BM-0002');
    await rele.until((x) => x.last('state'));
    const p = await parent(ali, r.body.data.id);
    await p.until((x) => x.last('state'));
    expect(p.last('state')).toMatchObject({ online: true, drive: false });
    p.send({ t: 'remote', on: true });
    p.send({ t: 'd', x: 0, y: 100 });
    await pause();
    expect(rele.last('d')).toBeUndefined();
    expect(rele.last('state').remote).toBe(false);
  });
});

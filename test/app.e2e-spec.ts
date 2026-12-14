import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/api/app.module';
import { RideService } from '../src/api/ride/ride.service';
import { Application } from '../src/api/app.service';
import { config } from '../src/config';
import { RideEntity, CarEntity } from '../src/core';
import { RideStatus } from '../src/common/enum';

const MIN = 60_000;
const DEVICE_KEY = 'test-device-key-123';
// Toshkent markazi; 0.001 kenglik ~ 111 metr
const A = { lat: 41.3111, lng: 69.2797 };
const near = (p: { lat: number; lng: number }, dLat: number) => ({
  lat: p.lat + dLat,
  lng: p.lng,
});

describe('Bolajon', () => {
  let app: INestApplication;
  let superAdmin: string;
  let ali: string;
  let vali: string;
  let rideId: string;
  // Vaqt paketlari: 5 daq 15 000, 10 daq 25 000, 15 daq 35 000
  let t5: string;
  let t10: string;
  let t15: string;
  const password = 'Parol123!';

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
    const body = { email, full_name: 'Test Odam', password };
    const res = await send('post', 'auth/register', undefined, body).expect(
      201,
    );
    return res.body.data.token as string;
  };

  const telemetry = (code: string, p: object, battery = 80, key = DEVICE_KEY) =>
    request(app.getHttpServer())
      .post('/api/v1/iot/telemetry')
      .set('X-Device-Key', key)
      .send({ code, battery, ...p });

  const repo = <T extends object>(e: new () => T) =>
    app.get(DataSource).getRepository(e);

  const balance = async (token: string) =>
    (await send('get', 'wallet', token).expect(200)).body.balance as number;

  beforeAll(async () => {
    const ref = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = ref.createNestApplication();
    Application.setup(app);
    await app.init();

    const res = await send('post', 'auth/signin', undefined, {
      email: 'super@test.uz',
      password: 'Admin123!',
    }).expect(200);
    superAdmin = res.body.data.token;
    ali = await register('ali@test.uz');
    vali = await register('vali@test.uz');

    const tariffs = await send('get', 'tariff').expect(200);
    [t5, t10, t15] = tariffs.body.data.map((t) => t.id);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Boshlang`ich holat', () => {
    it('ochiq ma`lumot va vaqt paketlari', async () => {
      const info = await send('get', 'info').expect(200);
      expect(info.body.data).toMatchObject({
        site_name: 'Bolajon',
        min_balance: 15_000,
        max_ride_minutes: 60,
        payment_demo: true,
      });
      const tariff = await send('get', 'tariff').expect(200);
      expect(tariff.body.data.map((t) => [t.minutes, t.price])).toEqual([
        [5, 15_000],
        [10, 25_000],
        [15, 35_000],
      ]);
    });

    it('mijoz admin yo`llariga kira olmaydi', async () => {
      await send('get', 'admin/stats', ali).expect(403);
      await send('post', 'admin/cars', ali, { code: 'X1', ...A }).expect(403);
      await send('get', 'rides/current').expect(401);
    });
  });

  describe('Mashinalar va xarita', () => {
    it('admin mashina qo`shadi', async () => {
      const s = (code: string, p: object, battery = 90) =>
        send('post', 'admin/cars', superAdmin, {
          code,
          battery,
          ...p,
        }).expect(201);
      const first = await s('bm-0001', A); // kod katta harfga o'tadi
      expect(first.body.data.code).toBe('BM-0001');
      expect(first.body.data.status).toBe('available');
      await s('BM-0002', near(A, 0.003)); // ~330 m
      await s('BM-0003', near(A, 0.0005), 10); // zaryadi kam
      await s('BM-0009', near(A, 0.5)); // ~55 km, uzoqda

      await send('post', 'admin/cars', superAdmin, {
        code: 'BM-0001',
        ...A,
      }).expect(409);
      await send('post', 'admin/cars', superAdmin, {
        code: 'yomon kod!',
        lat: 100,
        lng: 0,
      }).expect(400);
    });

    it('yaqin mashinalar: masofa bo`yicha, zaryadi kamlar yo`q', async () => {
      const res = await send(
        'get',
        `cars/nearby?lat=${A.lat}&lng=${A.lng}&radius=1000`,
      ).expect(200);
      const codes = res.body.data.map((s) => s.code);
      expect(codes).toEqual(['BM-0001', 'BM-0002']);
      expect(res.body.data[1].distance_m).toBeGreaterThan(300);
      expect(res.body.data[0].reserved_by).toBeUndefined();
    });

    it('QR skanerlanganda mashina ma`lumoti', async () => {
      const res = await send('get', 'cars/bm-0003').expect(200);
      expect(res.body.data).toMatchObject({
        code: 'BM-0003',
        available: false,
      });
      await send('get', 'cars/YOQ-99').expect(404);
    });
  });

  describe('Hamyon va promokod', () => {
    it('pulsiz mashina yoqilmaydi', async () => {
      await send('post', 'rides', ali, {
        code: 'BM-0001',
        tariff_id: t5,
        ...A,
      }).expect(400);
    });

    it('DEMO to`ldirish va tarix', async () => {
      const res = await send('post', 'wallet/topup', ali, {
        amount: 50_000,
      }).expect(201);
      expect(res.body.data.balance).toBe(50_000);
      await send('post', 'wallet/topup', ali, { amount: 5 }).expect(400);

      const wallet = await send('get', 'wallet', ali).expect(200);
      expect(wallet.body.balance).toBe(50_000);
      expect(wallet.body.data[0]).toMatchObject({
        type: 'topup',
        amount: 50_000,
        balance_after: 50_000,
      });
    });

    it('promokod: bir kishi bir marta, limit tugasa yo`q', async () => {
      await send('post', 'admin/promos', superAdmin, {
        code: 'bolajon2026',
        amount: 10_000,
        max_uses: 1,
      }).expect(201);
      await send('post', 'admin/promos', superAdmin, {
        code: 'ESKI',
        amount: 5_000,
        expires_at: new Date(Date.now() - MIN).toISOString(),
      }).expect(201);

      const ok = await send('post', 'wallet/promo', vali, {
        code: 'Bolajon2026',
      }).expect(201);
      expect(ok.body.data).toEqual({ bonus: 10_000, balance: 10_000 });

      await send('post', 'wallet/promo', vali, { code: 'BOLAJON2026' }).expect(
        409,
      );
      await send('post', 'wallet/promo', ali, { code: 'BOLAJON2026' }).expect(
        400,
      );
      await send('post', 'wallet/promo', ali, { code: 'ESKI' }).expect(400);
      await send('post', 'wallet/promo', ali, { code: 'YOQKOD' }).expect(404);
    });
  });

  describe('Bron', () => {
    it('bron qilingan mashinani boshqa odam ololmaydi', async () => {
      // bron uchun hamyonda eng arzon paket puli bo'lsin (10 000 + 10 000)
      await send('post', 'cars/BM-0002/reserve', vali).expect(400);
      await send('post', 'wallet/topup', vali, { amount: 10_000 }).expect(201);
      const res = await send('post', 'cars/BM-0002/reserve', vali).expect(201);
      expect(res.body.data.reserved_until).toBeTruthy();

      // ikkinchi bron mumkin emas
      await send('post', 'cars/BM-0001/reserve', vali).expect(409);
      await send('post', 'cars/BM-0002/reserve', ali).expect(409);
      await send('post', 'rides', ali, {
        code: 'BM-0002',
        tariff_id: t5,
        ...near(A, 0.003),
      }).expect(409);

      const mine = await send('get', 'cars/reserved', vali).expect(200);
      expect(mine.body.data.code).toBe('BM-0002');

      const map = await send(
        'get',
        `cars/nearby?lat=${A.lat}&lng=${A.lng}`,
      ).expect(200);
      expect(map.body.data.map((s) => s.code)).toEqual(['BM-0001']);
    });

    it('bron muddati o`tsa mashina bo`shaydi', async () => {
      await repo(CarEntity).update(
        { code: 'BM-0002' },
        { reserved_until: new Date(Date.now() - 1000) },
      );
      const map = await send(
        'get',
        `cars/nearby?lat=${A.lat}&lng=${A.lng}`,
      ).expect(200);
      expect(map.body.data.map((s) => s.code)).toEqual(['BM-0001', 'BM-0002']);
      await send('get', 'cars/reserved', vali)
        .expect(200)
        .expect((r) => expect(r.body.data).toBeNull());
    });

    it('bronni bekor qilish', async () => {
      await send('post', 'cars/BM-0002/reserve', vali).expect(201);
      await send('delete', 'cars/BM-0002/reserve', ali).expect(404);
      await send('delete', 'cars/BM-0002/reserve', vali).expect(200);
    });
  });

  describe('Sayr', () => {
    it('uzoqdan, zaryadi kam yoki paketsiz yoqib bo`lmaydi', async () => {
      await send('post', 'rides', ali, {
        code: 'BM-0001',
        tariff_id: t10,
        ...near(A, 0.002), // ~220 m
      }).expect(400);
      await send('post', 'rides', ali, {
        code: 'BM-0003',
        tariff_id: t10,
        ...near(A, 0.0005),
      }).expect(400);
      await send('post', 'rides', ali, { code: 'BM-0001', ...A }).expect(400);
    });

    it('qurilma aloqada bo`lmasa yoqilmaydi (pul yechilmaydi)', async () => {
      config.ride.requireOnline = true;
      try {
        await send('post', 'rides', ali, {
          code: 'BM-0001',
          tariff_id: t10,
          ...A,
        }).expect(400);
      } finally {
        config.ride.requireOnline = false;
      }
      expect(await balance(ali)).toBe(50_000);
    });

    it('paket sotib olinadi, pul darhol yechiladi, mashina yoqiladi', async () => {
      const res = await send('post', 'rides', ali, {
        code: 'BM-0001',
        tariff_id: t10,
        ...near(A, 0.0003),
      }).expect(201);
      rideId = res.body.data.id;
      expect(res.body.data).toMatchObject({
        status: 'active',
        package_name: '10 daqiqa',
        minutes: 10,
        cost: 25_000,
      });
      expect(res.body.data.seconds_left).toBeGreaterThan(595);
      expect(res.body.data.seconds_left).toBeLessThanOrEqual(600);
      expect(await balance(ali)).toBe(25_000);

      // ikkinchi mashina: bitta sayr tugamaguncha bo'lmaydi
      await send('post', 'rides', ali, {
        code: 'BM-0002',
        tariff_id: t5,
        ...near(A, 0.003),
      }).expect(409);
      const map = await send(
        'get',
        `cars/nearby?lat=${A.lat}&lng=${A.lng}`,
      ).expect(200);
      expect(map.body.data.map((s) => s.code)).toEqual(['BM-0002']);

      const cur = await send('get', 'rides/current', ali).expect(200);
      expect(cur.body.data.id).toBe(rideId);
      expect(cur.body.data.car.code).toBe('BM-0001');

      // boshqa odam bu sayrni ko'ra/boshqara olmaydi
      await send('get', `rides/${rideId}`, vali).expect(404);
      await send('post', `rides/${rideId}/pause`, vali).expect(404);
      await send('post', `rides/${rideId}/extend`, vali, {
        tariff_id: t5,
      }).expect(404);
    });

    it('admin sayrdagi mashina holatini o`zgartira olmaydi', async () => {
      const list = await send(
        'get',
        'admin/cars?status=in_ride',
        superAdmin,
      ).expect(200);
      expect(list.body.data).toHaveLength(1);
      const id = list.body.data[0].id;
      await send('patch', `admin/cars/${id}`, superAdmin, {
        status: 'maintenance',
      }).expect(409);
      await send('delete', `admin/cars/${id}`, superAdmin).expect(409);
    });

    it('qurilma: kalit kerak, javobda "yoq" buyrug`i, masofa yig`iladi', async () => {
      await telemetry('BM-0001', near(A, 0.0002), 80, 'yomon-kalit').expect(
        401,
      );
      const r = await telemetry('BM-0001', near(A, 0.0002)).expect(200); // ~22 m
      expect(r.body.data.on).toBe(true);
      expect(r.body.data.seconds_left).toBeGreaterThan(590);
      await telemetry('BM-0001', near(A, 0.0004)).expect(200); // yana ~22 m
      await telemetry('BM-0001', near(A, 0.1)).expect(200); // GPS sakrashi
      await telemetry('BM-0001', near(A, 0.0004)).expect(200); // qaytdi
      // GPS moduli yo'q qurilma: faqat batareya
      await telemetry('BM-0001', {}).expect(200);

      const cur = await send('get', 'rides/current', ali).expect(200);
      expect(cur.body.data.distance_m).toBeGreaterThan(40);
      expect(cur.body.data.distance_m).toBeLessThan(50);

      // bo'sh mashinaga "o'chiq" buyrug'i
      const idle = await telemetry('BM-0002', near(A, 0.003)).expect(200);
      expect(idle.body.data).toEqual({ on: false, seconds_left: 0 });
    });

    it('ota-ona mashinani to`xtatadi va qayta yoqadi', async () => {
      const p = await send('post', `rides/${rideId}/pause`, ali).expect(200);
      expect(p.body.data.status).toBe('paused');
      const off = await telemetry('BM-0001', {}).expect(200);
      expect(off.body.data.on).toBe(false);
      expect(off.body.data.seconds_left).toBeGreaterThan(0); // vaqt davom etadi
      await send('post', `rides/${rideId}/pause`, ali).expect(409);

      const r = await send('post', `rides/${rideId}/resume`, ali).expect(200);
      expect(r.body.data.status).toBe('active');
      expect((await telemetry('BM-0001', {}).expect(200)).body.data.on).toBe(
        true,
      );
      await send('post', `rides/${rideId}/resume`, ali).expect(409);
    });

    it('vaqt qo`shish: pul yechiladi, tugash vaqti suriladi', async () => {
      const before = (await send('get', 'rides/current', ali)).body.data;
      const res = await send('post', `rides/${rideId}/extend`, ali, {
        tariff_id: t5,
      }).expect(200);
      expect(res.body.data).toMatchObject({
        minutes: 15,
        cost: 40_000,
        extensions: 1,
      });
      expect(
        new Date(res.body.data.ends_at).getTime() -
          new Date(before.ends_at).getTime(),
      ).toBe(5 * MIN);
      expect(await balance(ali)).toBe(10_000);

      // pul yetmaydi
      await send('post', `rides/${rideId}/extend`, ali, {
        tariff_id: t15,
      }).expect(400);
      // bir sayr 60 daqiqadan oshmaydi
      await repo(RideEntity).update(rideId, { minutes: 58 });
      await send('post', `rides/${rideId}/extend`, ali, {
        tariff_id: t5,
      }).expect(400);
      await repo(RideEntity).update(rideId, { minutes: 15 });
      expect(await balance(ali)).toBe(10_000);
    });

    it('vaqt tugasa mashina o`chadi va sayr avtomatik yopiladi', async () => {
      await repo(RideEntity).update(rideId, {
        ends_at: new Date(Date.now() - 1000),
      });
      const cmd = await telemetry('BM-0001', near(A, 0.0005)).expect(200);
      expect(cmd.body.data).toEqual({ on: false, seconds_left: 0 });

      const ride = await send('get', `rides/${rideId}`, ali).expect(200);
      expect(ride.body.data).toMatchObject({
        status: 'finished',
        finish_reason: 'time_up',
        cost: 40_000,
      });
      expect(ride.body.data.end_lat).toBeCloseTo(A.lat + 0.0005, 6);
      await send('post', `rides/${rideId}/extend`, ali, {
        tariff_id: t5,
      }).expect(409);
      await send('post', `rides/${rideId}/finish`, ali).expect(409);

      // qo'shimcha pul yechilmagan
      expect(await balance(ali)).toBe(10_000);
      const wallet = await send('get', 'wallet', ali).expect(200);
      expect(wallet.body.data[0]).toMatchObject({
        type: 'ride',
        amount: -15_000,
        ride_id: rideId,
      });
      expect(wallet.body.data[1]).toMatchObject({
        type: 'ride',
        amount: -25_000,
      });

      const info = await send('get', 'cars/BM-0001').expect(200);
      expect(info.body.data.available).toBe(true);
      await send('get', 'rides/current', ali)
        .expect(200)
        .expect((r) => expect(r.body.data).toBeNull());
    });

    it('fon tekshiruvi ham tugagan sayrlarni yopadi', async () => {
      await send('post', 'wallet/topup', ali, { amount: 50_000 }).expect(201);
      const s = await send('post', 'rides', ali, {
        code: 'BM-0001',
        tariff_id: t5,
        ...A,
      }).expect(201);
      await repo(RideEntity).update(s.body.data.id, {
        ends_at: new Date(Date.now() - 1000),
      });
      expect(await app.get(RideService).expireDue()).toBe(1);
      const r = await repo(RideEntity).findOneByOrFail({ id: s.body.data.id });
      expect(r.status).toBe('finished');
      expect(await balance(ali)).toBe(45_000);
    });

    it('ota-ona vaqtidan oldin tugatadi; zaryadi tugagan mashina ta`mirga', async () => {
      const start = await send('post', 'rides', ali, {
        code: 'BM-0002',
        tariff_id: t5,
        ...near(A, 0.003),
      }).expect(201);
      await telemetry('BM-0002', near(A, 0.003), 9).expect(200);
      const done = await send(
        'post',
        `rides/${start.body.data.id}/finish`,
        ali,
      ).expect(200);
      expect(done.body.data).toMatchObject({
        status: 'finished',
        finish_reason: 'parent',
        cost: 15_000,
        seconds_left: 0,
      });
      expect(await balance(ali)).toBe(30_000); // qaytarilmaydi
      const list = await send(
        'get',
        'admin/cars?status=maintenance',
        superAdmin,
      ).expect(200);
      expect(list.body.data.map((s) => s.code)).toEqual(['BM-0002']);

      const history = await send('get', 'rides', ali).expect(200);
      expect(history.body.totalElements).toBe(3);
    });
  });

  describe('Admin', () => {
    it('operator sayrni darhol tugatadi', async () => {
      await send(
        'patch',
        `admin/cars/${await carId('BM-0009')}`,
        superAdmin,
        near(A, 0.0001),
      ).expect(200);
      await send('post', 'wallet/topup', vali, { amount: 10_000 }).expect(201);
      const res = await send('post', 'rides', vali, {
        code: 'BM-0009',
        tariff_id: t5,
        ...A,
      }).expect(201);
      const valiRide = res.body.data.id;

      // sayri ketayotgan mijozni o'chirib bo'lmaydi
      const users = await send(
        'get',
        'admin/users?search=vali',
        superAdmin,
      ).expect(200);
      await send(
        'delete',
        `admin/users/${users.body.data[0].id}`,
        superAdmin,
      ).expect(409);

      const open = await send(
        'get',
        'admin/rides?status=active',
        superAdmin,
      ).expect(200);
      expect(open.body.data).toHaveLength(1);
      expect(open.body.data[0].user.email).toBe('vali@test.uz');
      expect(open.body.data[0].car.code).toBe('BM-0009');

      await send(
        'patch',
        `admin/rides/${valiRide}/finish`,
        superAdmin,
        {},
      ).expect(400); // sabab shart
      const done = await send(
        'patch',
        `admin/rides/${valiRide}/finish`,
        superAdmin,
        { note: 'Ota-onasi so`radi' },
      ).expect(200);
      expect(done.body.data).toMatchObject({
        status: 'finished',
        finish_reason: 'admin',
        admin_note: 'Ota-onasi so`radi',
      });
    });

    it('balansni qo`lda o`zgartirish', async () => {
      const users = await send(
        'get',
        'admin/users?search=ali',
        superAdmin,
      ).expect(200);
      const id = users.body.data.find((u) => u.email === 'ali@test.uz').id;
      const before = await balance(ali);
      await send('post', `admin/users/${id}/balance`, superAdmin, {
        amount: 0,
        note: 'x',
      }).expect(400);
      const res = await send('post', `admin/users/${id}/balance`, superAdmin, {
        amount: 2_000,
        note: 'Uzr sifatida bonus',
      }).expect(201);
      expect(res.body.data.balance).toBe(before + 2_000);
    });

    it('paketlar: qo`shish, yopish; eski sayr narxi o`zgarmaydi', async () => {
      await send('post', 'admin/tariffs', superAdmin, {
        name: 'x',
        minutes: 0,
        price: 100,
      }).expect(400);
      const t = await send('post', 'admin/tariffs', superAdmin, {
        name: '20 daqiqa',
        minutes: 20,
        price: 45_000,
      }).expect(201);
      expect(t.body.data.is_active).toBe(true);
      expect((await send('get', 'tariff')).body.data).toHaveLength(4);

      await send('patch', `admin/tariffs/${t5}`, superAdmin, {
        is_active: false,
        price: 99_000,
      }).expect(200);
      const list = (await send('get', 'tariff')).body.data;
      expect(list.map((x) => x.minutes)).toEqual([10, 15, 20]);
      // yopilgan paketni sotib bo'lmaydi
      await send('post', 'rides', ali, {
        code: 'BM-0001',
        tariff_id: t5,
        ...A,
      }).expect(400);

      const old = await send('get', `rides/${rideId}`, ali).expect(200);
      expect(old.body.data.cost).toBe(40_000);
    });

    it('statistika', async () => {
      const res = await send('get', 'admin/stats', superAdmin).expect(200);
      expect(res.body.data).toMatchObject({
        users: 2,
        rides_open: 0,
        rides_finished: 4,
        rides_today: 4,
        revenue: 40_000 + 15_000 + 15_000 + 15_000,
        // BM-0003 (zaryad 10%) ham "available", lekin xaritada ko'rinmaydi
        cars: { available: 3, maintenance: 1, in_ride: 0 },
      });
    });

    it('adminlarni faqat bosh admin yaratadi', async () => {
      await send('post', 'admin/users', superAdmin, {
        email: 'admin@test.uz',
        full_name: 'Yordamchi',
        password,
        role: 'admin',
      }).expect(201);
      const admin = (
        await send('post', 'auth/signin', undefined, {
          email: 'admin@test.uz',
          password,
        }).expect(200)
      ).body.data.token;
      await send('post', 'admin/users', admin, {
        email: 'admin2@test.uz',
        full_name: 'Yana',
        password,
        role: 'admin',
      }).expect(403);
      await send('get', 'admin/rides', admin).expect(200);
    });
  });

  describe('Sharhlar', () => {
    it('faqat o`z tugagan sayriga, bir marta baho beradi', async () => {
      await send('post', `rides/${rideId}/review`, undefined, {
        rating: 5,
      }).expect(401);
      await send('post', `rides/${rideId}/review`, vali, {
        rating: 5,
      }).expect(404); // boshqaning sayri
      await send('post', `rides/${rideId}/review`, ali, {
        rating: 6,
      }).expect(400);

      await repo(RideEntity).update(rideId, { status: RideStatus.ACTIVE });
      await send('post', `rides/${rideId}/review`, ali, {
        rating: 5,
      }).expect(400); // hali tugamagan
      await repo(RideEntity).update(rideId, { status: RideStatus.FINISHED });

      const r = await send('post', `rides/${rideId}/review`, ali, {
        rating: 4,
        comment: '  Bolam juda xursand!  ',
      }).expect(201);
      expect(r.body.data).toMatchObject({
        rating: 4,
        comment: 'Bolam juda xursand!',
      });
      await send('post', `rides/${rideId}/review`, ali, {
        rating: 5,
      }).expect(409);
    });

    it('saytda ko`rinadi, admin yashirsa - yo`qoladi', async () => {
      const pub = await send('get', 'reviews').expect(200);
      expect(pub.body.summary).toEqual({ count: 1, average: 4 });
      expect(pub.body.data[0]).toMatchObject({
        rating: 4,
        name: 'Test',
        car: 'BM-0001',
      });
      expect(pub.body.data[0].email).toBeUndefined();

      await send('get', 'admin/reviews', ali).expect(403);
      const adm = await send('get', 'admin/reviews', superAdmin).expect(200);
      const id = adm.body.data[0].id;
      expect(adm.body.data[0].user.email).toBe('ali@test.uz');

      await send('patch', `admin/reviews/${id}`, superAdmin, {
        is_hidden: true,
      }).expect(200);
      const after = await send('get', 'reviews').expect(200);
      expect(after.body.data).toEqual([]);
      expect(after.body.summary).toEqual({ count: 0, average: null });

      await send('delete', `admin/reviews/${id}`, superAdmin).expect(200);
      await send('delete', `admin/reviews/${id}`, superAdmin).expect(404);
    });
  });

  async function carId(code: string) {
    return (await repo(CarEntity).findOneByOrFail({ code })).id;
  }
});

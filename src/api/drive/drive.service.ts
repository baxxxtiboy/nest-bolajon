import { Injectable, Logger } from '@nestjs/common';
import type {
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Subscription } from 'rxjs';
import { WebSocket, WebSocketServer } from 'ws';
import { config } from '../../config';
import { TokenService } from '../../infrastructure/lib/token.service';
import { CarService } from '../car/car.service';
import { RideService } from '../ride/ride.service';

const PARENT_PATH = '/ws/drive';
const DEVICE_PATH = '/ws/device';
const AUTH_TIMEOUT_MS = 5_000;
const CHECK_EVERY_MS = 5_000;
// Qurilma har 3 soniyada signal beradi; shuncha jim tursa uzilgan hisoblanadi
const DEVICE_SILENT_MS = 12_000;
const PARENT_SILENT_MS = 12_000;
const MAX_MSG_PER_SEC = 60;

// Yopilish sabablari (ilova shunga qarab qayta ulanadi yoki to'xtaydi)
export const CLOSE = { AUTH: 4001, REPLACED: 4002, RIDE_OVER: 4003 } as const;

interface Device {
  ws: WebSocket;
  carId: string;
  code: string;
  // Motor/rul bloki bormi (faqat releli mashinani pultdan haydab bo'lmaydi)
  drive: boolean;
  battery: number | null;
  seenAt: number;
}

interface Parent {
  ws: WebSocket;
  rideId: string;
  carId: string;
  seenAt: number;
  windowAt: number;
  count: number;
}

// Sayrning oxirgi ma'lum holati: har bir buyruqda bazaga bormaslik uchun
interface Live {
  rideId: string | null;
  on: boolean;
  endsAt: number;
  remote: boolean; // true: ota-ona pultdan haydaydi, pedal ishlamaydi
}

type Msg = Record<string, unknown>;

const clamp = (v: unknown, max: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.round(Math.max(-max, Math.min(max, n)));
};

const parse = (raw: unknown): Msg | null => {
  try {
    const v: unknown = JSON.parse(String(raw));
    return v && typeof v === 'object' ? (v as Msg) : null;
  } catch {
    return null;
  }
};

const send = (ws: WebSocket | undefined, msg: object) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
};

/**
 * Mashinani telefondan haydash: ota-ona <-> server <-> ESP32, WebSocket orqali.
 *
 * Ota-ona:  {t:'auth',token,ride} -> {t:'remote',on} -> {t:'d',x,y} (x rul, y gaz, ±100)
 * Qurilma:  {t:'tel',battery,lat?,lng?}; unga {t:'state',...} va {t:'d',x,y} boradi.
 *
 * Xavfsizlik: buyruq faqat shu sayrning egasidan, sayr yoniq va vaqti bor bo'lsa
 * o'tadi. Ota-ona uzilsa mashinaga darhol 0 ketadi; qurilmaning o'zi ham 0,5 s
 * buyruq kelmasa to'xtaydi.
 */
@Injectable()
export class DriveService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly log = new Logger('Drive');
  private readonly wss = new WebSocketServer({
    noServer: true,
    maxPayload: 2048,
  });
  private readonly devices = new Map<string, Device>();
  private readonly parents = new Map<string, Parent>();
  private readonly live = new Map<string, Live>();
  private readonly seq = new Map<string, number>();
  private sub?: Subscription;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly host: HttpAdapterHost,
    private readonly tokens: TokenService,
    private readonly cars: CarService,
    private readonly rides: RideService,
  ) {}

  onApplicationBootstrap() {
    const server = this.host.httpAdapter.getHttpServer() as Server;
    server.on('upgrade', (req, socket, head) =>
      this.upgrade(req, socket, head),
    );
    // To'xtatish, vaqt qo'shish, tugatish: qurilma 3 soniya kutmay darhol biladi
    this.sub = this.rides.changes.subscribe((carId) => void this.sync(carId));
    this.timer = setInterval(() => this.dropSilent(), CHECK_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
    this.sub?.unsubscribe();
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on('error', () => socket.destroy());
    const url = new URL(req.url ?? '/', 'http://x');
    const reject = (status: string) =>
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);

    if (url.pathname === PARENT_PATH) {
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onParent(ws));
    } else if (url.pathname === DEVICE_PATH) {
      if (!this.keyOk(req.headers['x-device-key'])) {
        return reject('401 Unauthorized');
      }
      this.wss.handleUpgrade(
        req,
        socket,
        head,
        (ws) =>
          void this.onDevice(
            ws,
            url.searchParams.get('code') ?? '',
            url.searchParams.get('drive') === '1',
          ),
      );
    } else {
      reject('404 Not Found');
    }
  }

  private keyOk(key: string | string[] | undefined) {
    const given = Buffer.from(typeof key === 'string' ? key : '');
    const real = Buffer.from(config.iot.deviceKey);
    return given.length === real.length && timingSafeEqual(given, real);
  }

  // ---- Qurilma ----

  private async onDevice(ws: WebSocket, code: string, drive: boolean) {
    ws.on('error', () => ws.terminate());
    const car = await this.cars.byCode(code).catch(() => null);
    if (!car) return ws.close(CLOSE.AUTH, 'Mashina topilmadi');
    if (ws.readyState !== WebSocket.OPEN) return;

    this.devices.get(car.id)?.ws.close(CLOSE.REPLACED);
    const dev: Device = {
      ws,
      carId: car.id,
      code: car.code,
      drive,
      battery: car.battery,
      seenAt: Date.now(),
    };
    this.devices.set(car.id, dev);
    ws.on('message', (raw) => {
      const msg = parse(raw);
      dev.seenAt = Date.now();
      if (msg?.t === 'tel') void this.telemetry(dev, msg);
    });
    ws.on('close', () => {
      if (this.devices.get(car.id) !== dev) return;
      this.devices.delete(car.id);
      this.tellParent(car.id);
    });
    await this.sync(car.id);
  }

  private async telemetry(dev: Device, msg: Msg) {
    const { battery, lat, lng } = msg;
    if (typeof battery !== 'number' || !(battery >= 0 && battery <= 100)) {
      return;
    }
    const gps =
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180;
    dev.battery = Math.round(battery);
    try {
      await this.cars.telemetry({
        code: dev.code,
        battery: dev.battery,
        ...(gps ? { lat, lng } : {}),
      });
    } catch (err) {
      this.log.warn(`${dev.code}: ${(err as Error).message}`);
    }
    await this.sync(dev.carId);
  }

  // ---- Ota-ona ----

  private onParent(ws: WebSocket) {
    let me: Parent | undefined;
    let asked = false;
    const timer = setTimeout(
      () => !me && ws.close(CLOSE.AUTH, 'auth kutildi'),
      AUTH_TIMEOUT_MS,
    );
    ws.on('error', () => ws.terminate());
    ws.on('message', (raw) => {
      const msg = parse(raw);
      if (!msg) return;
      if (me) return this.parentMsg(me, msg);
      if (asked || msg.t !== 'auth') return;
      asked = true;
      void this.login(ws, msg).then((p) => {
        clearTimeout(timer);
        me = p;
      });
    });
    ws.on('close', () => {
      clearTimeout(timer);
      if (!me || this.parents.get(me.carId) !== me) return;
      this.parents.delete(me.carId);
      this.stop(me.carId);
    });
  }

  private async login(ws: WebSocket, msg: Msg): Promise<Parent | undefined> {
    try {
      const user = await this.tokens.verifyAccess(String(msg.token));
      const ride = await this.rides.openRideOf(user.id);
      if (!ride || ride.id !== msg.ride) throw new Error('Sayr topilmadi');
      if (ws.readyState !== WebSocket.OPEN) return undefined;

      // Bitta mashinani bir vaqtda bitta telefon boshqaradi
      this.parents.get(ride.car_id)?.ws.close(CLOSE.REPLACED);
      const now = Date.now();
      const p: Parent = {
        ws,
        rideId: ride.id,
        carId: ride.car_id,
        seenAt: now,
        windowAt: now,
        count: 0,
      };
      this.parents.set(ride.car_id, p);
      await this.sync(ride.car_id);
      return p;
    } catch {
      ws.close(CLOSE.AUTH, 'Ruxsat yo`q');
      return undefined;
    }
  }

  private parentMsg(p: Parent, msg: Msg) {
    if (this.parents.get(p.carId) !== p) return;
    const now = Date.now();
    p.seenAt = now;
    if (now - p.windowAt >= 1000) {
      p.windowAt = now;
      p.count = 0;
    }
    if (++p.count > MAX_MSG_PER_SEC) return;

    if (msg.t === 'p') return send(p.ws, { t: 'p', n: msg.n });

    const live = this.live.get(p.carId);
    if (!live || live.rideId !== p.rideId) return;

    if (msg.t === 'remote') {
      const on = msg.on === true && !!this.devices.get(p.carId)?.drive;
      this.stop(p.carId);
      live.remote = on;
      this.push(p.carId);
    } else if (msg.t === 'd') {
      const dev = this.devices.get(p.carId);
      if (!dev?.drive || !live.remote || !live.on || now >= live.endsAt) return;
      const max = config.ride.driveMaxSpeed / 100;
      const gas = clamp(msg.y, 100) * max;
      send(dev.ws, {
        t: 'd',
        x: clamp(msg.x, 100),
        // Orqaga yurish ikki barobar sekin
        y: Math.round(gas < 0 ? gas / 2 : gas),
      });
    }
  }

  // ---- Umumiy ----

  // Bazadagi holatni o'qib, qurilma va ota-onaga yuboradi
  private async sync(carId: string) {
    if (!this.devices.has(carId) && !this.parents.has(carId)) return;
    // Kechikkan eski javob yangi holatni (masalan, STOP) bosib ketmasin
    const seq = (this.seq.get(carId) ?? 0) + 1;
    this.seq.set(carId, seq);
    try {
      const ride = await this.rides.liveState(carId);
      if (this.seq.get(carId) !== seq) return;
      const old = this.live.get(carId);
      this.live.set(carId, {
        ...ride,
        // Yangi sayr har doim "bola haydaydi" holatidan boshlanadi
        remote: old?.rideId === ride.rideId ? (old.remote ?? false) : false,
      });
      const p = this.parents.get(carId);
      if (p && ride.rideId !== p.rideId) {
        this.parents.delete(carId);
        p.ws.close(CLOSE.RIDE_OVER, 'Sayr tugadi');
      }
      this.push(carId);
    } catch (err) {
      // Holatni bilmasak - xavfsiz tomonga: mashina to'xtaydi
      this.log.error(`sync: ${(err as Error).message}`);
      const live = this.live.get(carId);
      if (live) live.on = false;
      this.push(carId);
    }
  }

  private push(carId: string) {
    const live = this.live.get(carId);
    if (!live) return;
    const left = Math.max(0, Math.ceil((live.endsAt - Date.now()) / 1000));
    send(this.devices.get(carId)?.ws, {
      t: 'state',
      on: live.on && left > 0,
      seconds_left: left,
      remote: live.remote,
    });
    this.tellParent(carId);
  }

  private tellParent(carId: string) {
    const live = this.live.get(carId);
    const dev = this.devices.get(carId);
    if (!live) return;
    send(this.parents.get(carId)?.ws, {
      t: 'state',
      on: live.on,
      remote: live.remote,
      online: !!dev,
      drive: !!dev?.drive,
      battery: dev?.battery ?? null,
    });
  }

  private stop(carId: string) {
    const dev = this.devices.get(carId);
    if (dev?.drive) send(dev.ws, { t: 'd', x: 0, y: 0 });
  }

  // Javob bermay qolgan ulanishlarni uzish
  private dropSilent(now = Date.now()) {
    for (const d of this.devices.values()) {
      if (now - d.seenAt > DEVICE_SILENT_MS) d.ws.terminate();
    }
    for (const p of this.parents.values()) {
      if (now - p.seenAt > PARENT_SILENT_MS) p.ws.terminate();
    }
  }
}

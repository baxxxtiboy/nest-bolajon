import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { config } from '../config';

// Render bepul tarifi 15 daqiqa so'rov kelmasa serverni uxlatadi.
// Server har 5 daqiqada o'zining ochiq manziliga GET yuboradi - so'rov
// Render proksisi orqali kelgani uchun server "faol" hisoblanadi.
// O'chirish: KEEP_ALIVE=false. Manzil: RENDER_EXTERNAL_URL (Render o'zi beradi) yoki PUBLIC_URL.
export const KEEP_ALIVE_MS = 5 * 60_000;

@Injectable()
export class KeepAliveService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly log = new Logger('KeepAlive');
  private timer?: NodeJS.Timeout;

  onApplicationBootstrap(): void {
    const base = (
      process.env.RENDER_EXTERNAL_URL ||
      process.env.PUBLIC_URL ||
      ''
    ).replace(/\/+$/, '');
    const enabled =
      config.isProduction && process.env.KEEP_ALIVE !== 'false' && base;
    if (!enabled) return;
    const url = `${base}/api/v1/info`;
    this.timer = setInterval(() => void this.ping(url), KEEP_ALIVE_MS);
    this.timer.unref(); // jarayon to'xtashiga xalaqit bermasin
    this.log.log(`Har 5 daqiqada GET ${url}`);
  }

  async ping(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': 'bolajon-keep-alive' },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) this.log.warn(`GET ${url} -> ${res.status}`);
      return res.ok;
    } catch (e) {
      this.log.warn(`GET ${url} xato: ${(e as Error).message}`);
      return false;
    }
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }
}

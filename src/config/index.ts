import { config as loadEnv } from 'dotenv';

loadEnv({ quiet: true });

// Majburiy sozlama: .env da bo'lmasa, dastur umuman ishga tushmaydi
function required(name: string, minLength = 1): string {
  const value = process.env[name];
  if (!value || value.length < minLength) {
    throw new Error(`.env faylida ${name} kerak (kamida ${minLength} belgi)`);
  }
  return value;
}

const env = (name: string) => process.env[name]?.trim() || '';
const num = (name: string, fallback: number) => {
  const value = Number(env(name));
  return env(name) && Number.isFinite(value) ? value : fallback;
};

const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;

// SQLite faqat o'rganish uchun. Haqiqiy serverda Postgres shart.
if (isProduction) required('DB_URL');

// Postgres'da alohida sxema (bir bazada bir nechta loyiha bo'lsa)
const schema = env('DB_SCHEMA');
if (schema && !/^[a-z_][a-z0-9_]*$/.test(schema)) {
  throw new Error('DB_SCHEMA: faqat kichik lotin harf, raqam va _');
}

export const config = {
  port,
  isProduction,
  isTest: process.env.NODE_ENV === 'test',

  siteName: env('SITE_NAME') || 'Bolajon',

  db: {
    url: env('DB_URL'),
    schema,
    sqliteFile: env('SQLITE_FILE') || 'bolajon.sqlite',
    // Jadvallarni entity'lardan avtomatik yaratish.
    // Production'da o'chiq (migratsiya), lekin birinchi deploy uchun DB_SYNC=true.
    sync: !isProduction || env('DB_SYNC') === 'true',
  },

  token: {
    accessKey: required('ACCESS_TOKEN_KEY', 32),
    accessTime: '15m' as const,
    refreshKey: required('REFRESH_TOKEN_KEY', 32),
    refreshTime: '30d' as const,
    refreshMs: 30 * 24 * 60 * 60 * 1000,
  },

  admin: {
    email: required('ADMIN_EMAIL').toLowerCase(),
    password: required('ADMIN_PASSWORD', 6),
  },

  // Mashina qurilmalari (IoT) shu kalit bilan joylashuv/batareya yuboradi
  iot: {
    deviceKey: required('IOT_DEVICE_KEY', 16),
  },

  ride: {
    // Bron qilish uchun hamyonda kamida shuncha pul bo'lsin (eng arzon paket)
    minBalance: num('MIN_BALANCE', 15_000),
    // Batareya shundan past bo'lsa mashinani berib bo'lmaydi
    minBattery: num('MIN_BATTERY', 15),
    // Bron: bepul ushlab turish vaqti (daqiqa)
    reserveMinutes: num('RESERVE_MINUTES', 10),
    // Mashinani ota-onadan shuncha metr uzoqda yoqib bo'lmaydi
    // (bola yonida turishi kerak)
    maxUnlockDistance: num('MAX_UNLOCK_DISTANCE', 100),
    // Bir sayr (uzaytirishlar bilan) shu daqiqadan oshmaydi
    maxMinutes: num('MAX_RIDE_MINUTES', 60),
    // Qurilma shuncha soniya signal bermasa mashina "aloqada emas" -
    // ota-ona pul to'lab, mashina yoqilmay qolmasligi uchun.
    // Production'da yoqiq, kompyuterda sinashda o'chiq (REQUIRE_ONLINE).
    requireOnline: env('REQUIRE_ONLINE')
      ? env('REQUIRE_ONLINE') === 'true'
      : isProduction,
    offlineAfterSec: num('OFFLINE_AFTER_SEC', 60),
    // Pultdan haydaganda eng katta tezlik, motor kuchining foizi (10-100)
    driveMaxSpeed: Math.min(100, Math.max(10, num('DRIVE_MAX_SPEED', 60))),
    // Yaqin mashinalar qidiruvi: eng katta radius (metr)
    maxSearchRadius: 5_000,
  },

  // Hamyonni to'ldirish. Haqiqiy to'lov (Click/Payme) ulanmaguncha
  // DEMO rejim: mijoz o'zi xohlagancha to'ldira oladi (faqat sinash uchun).
  payment: {
    demo: env('PAYMENT_DEMO') ? env('PAYMENT_DEMO') === 'true' : !isProduction,
    maxTopUp: 1_000_000,
  },

  // Kartani ulash va kartadan to'ldirish. Kalitlar to'lov tizimining
  // merchant kabinetidan olinadi; berilmagan tizim saytda ko'rinmaydi.
  // Pul mijoz kartasidan merchant hisobingizga tushadi, u yerdan
  // to'lov tizimi shartnomadagi hisobingizga o'tkazadi.
  cards: {
    // Saytning ochiq manzili: Uzum sahifasidan qaytish va callback uchun
    publicUrl: env('PUBLIC_URL').replace(/\/+$/, ''),
    payme: {
      cashboxId: env('PAYME_CASHBOX_ID'),
      key: env('PAYME_KEY'),
      url:
        env('PAYME_API_URL') ||
        (env('PAYME_TEST') === 'true'
          ? 'https://checkout.test.paycom.uz/api'
          : 'https://checkout.paycom.uz/api'),
      // Kassa sozlamasidagi hisob maydoni nomi (receipts.create account)
      accountField: env('PAYME_ACCOUNT_FIELD') || 'order_id',
    },
    click: {
      serviceId: num('CLICK_SERVICE_ID', 0),
      merchantUserId: env('CLICK_MERCHANT_USER_ID'),
      secretKey: env('CLICK_SECRET_KEY'),
      url: env('CLICK_API_URL') || 'https://api.click.uz/v2/merchant',
    },
    uzum: {
      // Uzum ulanishda test va ishchi manzilni o'zi beradi
      url: env('UZUM_API_URL').replace(/\/+$/, ''),
      terminalId: env('UZUM_TERMINAL_ID'),
      apiKey: env('UZUM_API_KEY'),
    },
  },

  // Adminga Telegram xabar (ixtiyoriy): batareya tugayapti, majburiy tugatish
  telegram: {
    botToken: env('TELEGRAM_BOT_TOKEN'),
    chatId: env('TELEGRAM_ADMIN_CHAT_ID'),
  },
};

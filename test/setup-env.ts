// Testlar haqiqiy bazaga tegmaydi: har safar xotirada yangi SQLite ochiladi.
// Postgres'da sinash uchun: TEST_DB_URL=postgres://... npm test
// (DIQQAT: shu bazadagi hamma jadval o'chiriladi, alohida baza bering)
process.env.NODE_ENV = 'test';
process.env.DB_URL = process.env.TEST_DB_URL || '';
process.env.SQLITE_FILE = ':memory:';
process.env.ACCESS_TOKEN_KEY = 'test-access-key-'.repeat(3);
process.env.REFRESH_TOKEN_KEY = 'test-refresh-key-'.repeat(3);
process.env.ADMIN_EMAIL = 'super@test.uz';
process.env.ADMIN_PASSWORD = 'Admin123!';
process.env.DB_SCHEMA = '';
process.env.IOT_DEVICE_KEY = 'test-device-key-123';
process.env.MIN_BALANCE = '15000';
process.env.MIN_BATTERY = '15';
process.env.RESERVE_MINUTES = '10';
process.env.MAX_UNLOCK_DISTANCE = '100';
process.env.PAYMENT_DEMO = 'true';
process.env.TELEGRAM_BOT_TOKEN = '';
// Karta to'lovlari: soxta kalitlar. Haqiqiy so'rov ketmaydi —
// cards.e2e-spec.ts global fetch ni almashtiradi.
process.env.PUBLIC_URL = 'https://bolajon.test';
process.env.PAYME_CASHBOX_ID = 'test-cashbox';
process.env.PAYME_KEY = 'test-payme-key';
process.env.PAYME_TEST = 'true';
process.env.CLICK_SERVICE_ID = '777';
process.env.CLICK_MERCHANT_USER_ID = '55';
process.env.CLICK_SECRET_KEY = 'test-click-secret';
process.env.UZUM_API_URL = 'https://uzum.test';
process.env.UZUM_TERMINAL_ID = '11111111-1111-1111-1111-111111111111';
process.env.UZUM_API_KEY = 'test-uzum-key';

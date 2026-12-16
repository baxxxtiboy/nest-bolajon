# Bolajon — bolalar elektromashinalari ijarasi (NestJS + ESP32)

Bog'lar va sayilgohlardagi bolalar elektromashinalari uchun tizim.
Ota-ona telefonidan mashinadagi **QR kodni skanerlaydi**, **vaqt paketini**
tanlab hamyondan to'laydi va **mashina yoqiladi**. Vaqt tugasa mashina **o'zi o'chadi**.

- Ota-ona ilovasi: xarita, QR skaner, paketlar, katta taymer, "to'xtatish" tugmasi, vaqt qo'shish, chek.
- Admin panel: mashinalar, jonli sayrlar (darhol o'chirish), paketlar, o'yin maydonlari, mijozlar, to'lovlar.
- Qurilma: ESP32 + rele (`firmware/bolajon_car/`). Kompyuterda sinash uchun simulyator ham bor.

## Jonli versiya

- Sayt (ota-ona ilovasi): https://nest-bolajon.onrender.com
- Admin panel: https://nest-bolajon.onrender.com/admin/
- **Android ilova (APK):** https://github.com/baxxxtiboy/nest-bolajon/releases/latest/download/bolajon.apk

Render bepul tarifda server 15 daqiqa so'rov bo'lmasa uxlaydi. Shuning uchun server o'zi har 5 daqiqada
`GET /api/v1/info` qiladi (`src/api/keep-alive.service.ts`, o'chirish: `KEEP_ALIVE=false`).
Server qayta ishga tushayotganda sayt va Android ilovada "Yuklanmoqda…" ekrani chiqadi.

## Android ilova

`android/` — kutubxonasiz Kotlin ilova: WebView ichida saytni ochadi va unga
kamera (QR skaner), joylashuv va tebranish ruxsatlarini beradi. Telefon kamerasi bilan
mashinadagi QR (`https://nest-bolajon.onrender.com/?s=BM-0001`) skanerlansa, ilova shu mashina bilan ochiladi.
Internet yo'q bo'lsa — "Qayta urinish" sahifasi.

APK kompyuterda emas, **GitHub Actions**'da yig'iladi (`.github/workflows/apk.yml`): `android/` o'zgarsa
yangi Release chiqadi, versiya raqami oshadi va yangi APK eskisining ustiga o'rnatiladi.
Imzo kaliti GitHub secret'larida (`IMZO_B64`, `IMZO_PAROL`). Boshqa serverga ulash uchun repo
o'zgaruvchisi `SERVER_URL` ni qo'ying.

## Mashinalar uchun QR kodlar

```bash
npm run qr -- BM-0001 BM-0010      # qr-kodlar.html -> brauzerda ochib Ctrl+P
```

## Ishga tushirish

```bash
npm install
cp .env.example .env     # kalitlarni to'ldiring (izohlar ichida)
npm run start:dev
npm test                 # 54 ta e2e test
```

- Ota-ona ilovasi: http://localhost:3000/ (telefon uchun, xarita)
- Admin panel: http://localhost:3000/admin/ (`.env` dagi `ADMIN_EMAIL` / `ADMIN_PASSWORD`)
- API (Swagger): http://localhost:3000/api/v1
- Qurilma simulyatori: `npm run device:sim -- BM-0001` (haqiqiy ESP32 o'rniga, 🟢 YOQIQ / ⚪ O'CHIQ ko'rsatadi)

`DB_URL` bo'sh bo'lsa SQLite ishlatiladi va 5 ta sinov mashinasi (BM-0001 … BM-0005)
hamda 3 ta paket (5 daq — 15 000, 10 daq — 25 000, 15 daq — 35 000 so'm) avtomatik qo'shiladi.
Kompyuterda GPS bo'lmasa, xaritaga bosib joylashuvni belgilash mumkin.

## Sayr qanday ishlaydi

1. Ota-ona QR ni skanerlaydi (`GET /cars/:code`) yoki xaritadan mashina tanlaydi.
2. Paket tanlaydi va "Bolam o'tirdi, men yonidaman" ni belgilaydi.
3. `POST /rides` — tekshiruvlar: hamyonda paket puli bor, ota-ona mashinadan 100 m ichida,
   batareya 15% dan yuqori, qurilma aloqada (production'da), ochiq sayr yo'q.
   **Pul darhol yechiladi**, `ends_at = hozir + paket daqiqasi`.
4. Mashinadagi qurilma 3 soniya ichida "yoq" buyrug'ini oladi — bola yuradi.
5. Sayr davomida ota-ona:
   - **⏹ To'xtatish** (`POST /rides/:id/pause`) — motor darhol o'chadi, vaqt davom etadi (xavfsizlik);
   - **▶ Qayta yoqish** (`resume`);
   - **＋ Vaqt qo'shish** (`POST /rides/:id/extend`, `{ tariff_id }`) — paket narxi yechiladi,
     bir sayr `MAX_RIDE_MINUTES` (60) daqiqadan oshmaydi;
   - **Tugatish** (`finish`) — vaqtidan oldin, qolgan vaqt qaytarilmaydi.
6. Vaqt tugasa server sayrni o'zi yopadi (har 5 soniyada tekshiradi), qurilma o'chadi.
   Zaryadi kam mashina ta'mirga o'tadi va adminga Telegram xabar boradi.

Sayr boshlash, vaqt qo'shish va yopish — tranzaksiyada: ikki marta bosilsa ham pul bir marta
yechiladi, bitta mashinani ikki kishi ololmaydi.

## Yo'llar (`/api/v1`)

| Kim | Yo'l | Nima qiladi |
|---|---|---|
| hamma | `GET info`, `GET tariff`, `GET zones` | sozlamalar, paketlar, o'yin maydonlari |
| hamma | `GET cars/nearby?lat&lng&radius` | yaqin bo'sh mashinalar |
| hamma | `GET cars/:code` | QR skanerlanganda ma'lumot |
| hamma | `POST auth/register`, `signin`, `token`, `signout` | akkaunt (JWT) |
| ota-ona | `GET/PATCH users/me`, `PATCH users/me/password` | profil |
| ota-ona | `POST/DELETE cars/:code/reserve`, `GET cars/reserved` | bron (10 daq bepul) |
| ota-ona | `POST rides` (`code, tariff_id, lat, lng`), `GET rides/current`, `GET rides`, `GET rides/:id` | sayr |
| ota-ona | `POST rides/:id/pause`, `resume`, `extend`, `finish` | sayrni boshqarish |
| ota-ona | `GET wallet`, `POST wallet/topup`, `POST wallet/promo` | hamyon |
| qurilma | `POST iot/telemetry` (`X-Device-Key`) | batareya (+GPS) → javobda buyruq |
| admin | `GET admin/stats` | statistika |
| admin | `admin/cars` (CRUD) | mashinalar |
| admin | `GET admin/rides`, `PATCH admin/rides/:id/finish` | sayrlar, darhol o'chirish |
| admin | `admin/tariffs` (GET, POST, PATCH — `is_active` bilan yopish/ochish) | vaqt paketlari |
| admin | `admin/zones`, `admin/promos` (CRUD) | o'yin maydonlari, promokodlar |
| admin | `admin/users` (+ `/:id/balance`) | mijozlar, bloklash, balans (pul qaytarish) |

Adminlarni faqat bosh admin (`.env` dagi `ADMIN_EMAIL`) yaratadi.

## Pult: mashinani telefondan haydash

Ijara boshlangach ilova o'zi **pult** ekraniga o'tadi: joystik (oldinga/orqaga, burilish),
tezlik (Sekin/Tez) va katta **STOP**. Ota-ona istalgan payt tanlaydi:

- **🎮 Men haydayman** — mashina faqat joystikka bo'ysunadi, pedal ishlamaydi;
- **🧒 Bolam haydaydi** — bola pedal bilan haydaydi, ota-onada STOP qoladi.

Kompyuterda: strelkalar yoki WASD, probel — STOP. Kod: `public/pult.js`, `src/api/drive/`.

**Xavfsizlik:** barmoq olinsa, telefon qulflansa, ilovadan chiqilsa — to'xtaydi. Qurilma 0,5 soniya
buyruq olmasa o'zi to'xtaydi. Tezlikni server cheklaydi (`DRIVE_MAX_SPEED`, standart 60%), orqaga ikki
barobar sekin. Bitta mashinani bir vaqtda bitta telefon boshqaradi.

WebSocket:

| Yo'l | Kim | Xabarlar |
|---|---|---|
| `/ws/drive` | ota-ona | `{t:'auth',token,ride}`, `{t:'remote',on}`, `{t:'d',x,y}` (±100), `{t:'p',n}` |
| `/ws/device?code=BM-0001&drive=1` | qurilma (`X-Device-Key`) | yuboradi `{t:'tel',battery,lat?,lng?}`; oladi `{t:'state',on,seconds_left,remote}`, `{t:'d',x,y}` |

## Mashina qurilmasi (ESP32)

Sxema va kod: `firmware/bolajon_car/bolajon_car.ino` (kutubxonalar: ArduinoJson, WebSockets).

- `HAS_DRIVE = true`: ikkita BTS7960 (yurish va rul motori) + rele + saqlagich. Pult to'liq ishlaydi.
  Mashinada **rul motori** bo'lishi shart (pultli bolalar mashinalarida odatda bor).
- `HAS_DRIVE = false`: faqat rele. Mashina yoqiladi/o'chadi, pultda faqat STOP ishlaydi.

Qurilma internet uzilsa ham qolgan vaqtni o'zi sanaydi va vaqtida o'chadi. Birinchi sinovda
g'ildiraklar **yerdan ko'tarilgan** bo'lsin. Eski `POST /api/v1/iot/telemetry` (har 3 soniyada so'rash)
ham ishlaydi. Production'da qurilma 60 soniya signal bermasa, ota-ona mashinani yoqa olmaydi
(pul yechilmaydi) — `REQUIRE_ONLINE`, `OFFLINE_AFTER_SEC`.

## Karta ulash va to'lov (Payme, Click, Uzum)

Ota-ona hamyonni o'z kartasidan to'ldiradi. Kartaning raqami saytda **saqlanmaydi**:
to'lov tizimiga yuboriladi, bizda faqat token va niqoblangan raqam qoladi.

- **Payme, Click:** mijoz karta raqami va muddatini kiritadi. Bank SMS kod yuboradi,
  mijoz uni saytda kiritadi va karta ulanadi. Kod uzunligini bank belgilaydi.
- **Uzum:** mijoz Uzum'ning xavfsiz sahifasiga o'tadi, karta va SMS kod o'sha yerda kiritiladi.
  Uzum callback'iga ishonilmaydi: holat har doim Uzum'dan qayta so'raladi.
- **To'lov:** `POST /cards/:id/topup` — avval `pending`, to'lov tizimi "to'landi" desa `paid`
  va shundagina hamyonga qo'shiladi (bir marta). Javob kelmasa `pending` qoladi:
  mijoz ilovasi qayta so'raydi, admin "To'lovlar" bo'limida "Qayta tekshirish" bosadi.
- **Pul qayerga tushadi:** merchant (kassa) hisobingizga, u yerdan to'lov tizimi
  shartnomada ko'rsatilgan hisobingizga o'tkazadi. Kodda hech qanday karta raqami yo'q.
- **Ulash:** Payme Business / Click / Uzum'da merchant oching, kalitlarni `.env` ga
  (Render'da Environment'ga) yozing — `.env.example` ga qarang. Kaliti yo'q tizim ko'rinmaydi.
- **Tekshirilmagan:** Click hujjatida `payment_status` qiymatlari yozilmagan; kod faqat
  `2` ni "to'landi" deb oladi. Click test kassasida bir marta sinab tasdiqlang.

Yo'llar: `GET/POST /cards`, `POST /cards/:id/verify|resend|refresh|topup`,
`DELETE /cards/:id`, `GET /cards/payments/:id`, `POST /cards/uzum/callback`,
admin: `GET /admin/card-payments`, `POST /admin/card-payments/:id/recheck`.

## Hali yo'q narsalar

- **Haqiqiy qurilma sinovi.** Firmware (pult bilan) yozilgan, lekin haqiqiy ESP32 va mashinada sinalmagan
  (kompyuterda simulyator bilan sinalgan). Rele toki mashina motoriga mos bo'lsin (odatda 30A+).
- **Har bir qurilmaga alohida kalit.** Hozir hamma qurilma bitta `IOT_DEVICE_KEY` bilan kiradi.
- **Merchant kalitlari.** Karta to'lovi kodi tayyor, lekin Payme/Click/Uzum kalitlari
  berilmaguncha mijozga ko'rinmaydi. `PAYMENT_DEMO=true` bo'lsa ota-ona hamyonni sinov
  tariqasida o'zi to'ldiradi.
- Android ilova haqiqiy telefonda hali sinalmagan (APK yig'ilgan, server bilan ishlashi tekshirilgan).
- iPhone ilovasi yo'q (iPhone'da sayt brauzerda ishlaydi).
- Live'da `REQUIRE_ONLINE=false` — haqiqiy qurilmalar o'rnatilgach Render'da `true` qiling.

## Deploy (Render)

`render.yaml` tayyor. Render'da Postgres yarating, `DB_URL`, `ADMIN_PASSWORD`,
`IOT_DEVICE_KEY` ni qo'lda kiriting. Birinchi deploy'da `DB_SYNC=true` jadvallarni yaratadi.

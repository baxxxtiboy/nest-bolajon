// Mashina qurilmasi simulyatori: haqiqiy ESP32 bo'lmasa, kompyuterda sinash uchun.
//   node scripts/device-sim.js BM-0001
//   SERVER=https://sayt.onrender.com IOT_DEVICE_KEY=... node scripts/device-sim.js BM-0002
// Har 3 soniyada signal yuboradi va mashina holatini chiqaradi (🟢 YOQIQ / ⚪ O'CHIQ).
require('dotenv').config({ quiet: true });

const code = (process.argv[2] || 'BM-0001').toUpperCase();
const server = (process.env.SERVER || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
const key = process.env.IOT_DEVICE_KEY;
if (!key) {
  console.error("IOT_DEVICE_KEY kerak (.env da yoki muhit o'zgaruvchisida)");
  process.exit(1);
}

let battery = 95;
let last = null;

async function send() {
  try {
    const res = await fetch(`${server}/api/v1/iot/telemetry`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-device-key': key },
      body: JSON.stringify({ code, battery: Math.round(battery) }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.message || res.status);
    const { on, seconds_left } = body.data;
    if (on) battery = Math.max(0, battery - 0.05);
    const mm = String(Math.floor(seconds_left / 60)).padStart(2, '0');
    const ss = String(seconds_left % 60).padStart(2, '0');
    const line = on
      ? `🟢 YOQIQ   qoldi ${mm}:${ss}`
      : seconds_left
        ? `⏸  TO'XTATILGAN (${mm}:${ss})`
        : "⚪ O'CHIQ";
    if (line !== last || on) {
      console.log(`[${new Date().toLocaleTimeString()}] ${code} ${line}  🔋${Math.round(battery)}%`);
    }
    last = line;
  } catch (err) {
    console.log(`[${new Date().toLocaleTimeString()}] ${code} ❌ server bilan aloqa yo'q: ${err.message}`);
  }
}

console.log(`${code} qurilmasi -> ${server} (to'xtatish: Ctrl+C)`);
send();
setInterval(send, 3000);

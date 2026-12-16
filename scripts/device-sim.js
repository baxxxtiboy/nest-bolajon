// Mashina qurilmasi simulyatori: haqiqiy ESP32 bo'lmasa, kompyuterda sinash uchun.
//   node scripts/device-sim.js BM-0001
//   SERVER=https://sayt.onrender.com IOT_DEVICE_KEY=... node scripts/device-sim.js BM-0002
//   RELE=1 ... -> motor bloki yo'q, faqat releli mashina (pultdan haydab bo'lmaydi)
// Haqiqiy firmware kabi: WebSocket, har 3 soniyada signal, 0,5 s buyruq kelmasa to'xtaydi.
require('dotenv').config({ quiet: true });
const WebSocket = require('ws');

const code = (process.argv[2] || 'BM-0001').toUpperCase();
const server = (process.env.SERVER || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
const key = process.env.IOT_DEVICE_KEY;
const drive = process.env.RELE ? 0 : 1;
if (!key) {
  console.error("IOT_DEVICE_KEY kerak (.env da yoki muhit o'zgaruvchisida)");
  process.exit(1);
}

const DEADMAN_MS = 500;
let battery = 95;
let state = { on: false, remote: false, until: 0 };
let cmd = { x: 0, y: 0, at: 0 };
let last = '';

const time = () => new Date().toLocaleTimeString();

function connect() {
  const url = `${server.replace(/^http/, 'ws')}/ws/device?code=${encodeURIComponent(code)}&drive=${drive}`;
  const ws = new WebSocket(url, { headers: { 'X-Device-Key': key } });
  let tel;
  const signal = () => ws.send(JSON.stringify({ t: 'tel', battery: Math.round(battery) }));
  ws.on('open', () => {
    console.log(`[${time()}] ${code} serverga ulandi`);
    signal();
    tel = setInterval(signal, 3000);
  });
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'state') {
      state = { on: m.on, remote: m.remote, until: Date.now() + m.seconds_left * 1000 };
    } else if (m.t === 'd') cmd = { x: m.x, y: m.y, at: Date.now() };
  });
  ws.on('error', (e) => console.log(`[${time()}] ${code} ❌ ${e.message}`));
  ws.on('close', (c) => {
    clearInterval(tel);
    cmd = { x: 0, y: 0, at: 0 };
    if (c === 4001) {
      console.error(`${code}: bunday mashina yo'q`);
      process.exit(1);
    }
    setTimeout(connect, 2000);
  });
}

function show() {
  const now = Date.now();
  const left = Math.max(0, Math.ceil((state.until - now) / 1000));
  let line;
  if (!left) line = "⚪ O'CHIQ";
  else if (!state.on) line = "⏸  TO'XTATILGAN";
  else if (!state.remote) line = '🧒 BOLA HAYDAYDI (pedal ishlaydi)';
  else {
    const ok = now - cmd.at < DEADMAN_MS;
    const x = ok ? cmd.x : 0;
    const y = ok ? cmd.y : 0;
    if (y) battery = Math.max(0, battery - 0.002);
    const gas = y > 0 ? `⬆ oldinga ${y}%` : y < 0 ? `⬇ orqaga ${-y}%` : '⏹ turibdi';
    const rul = x > 0 ? ` ➡ o'ngga ${x}%` : x < 0 ? ` ⬅ chapga ${-x}%` : '';
    line = `🎮 PULT: ${gas}${rul}`;
  }
  if (line !== last) console.log(`[${time()}] ${code} ${line}  🔋${Math.round(battery)}%`);
  last = line;
}

console.log(`${code} qurilmasi -> ${server} (to'xtatish: Ctrl+C)`);
connect();
setInterval(show, 100);

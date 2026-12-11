// Mashinalarga yopishtiriladigan QR kodlar varag'i (A4, chop etish uchun).
//   node scripts/qr-sheet.js BM-0001 BM-0005            -> BM-0001 ... BM-0005
//   SERVER=https://nest-bolajon.onrender.com node scripts/qr-sheet.js BM-0001 BM-0010
// Natija: qr-kodlar.html (brauzerda ochib, Ctrl+P bilan chop eting)
const fs = require('fs');
const QRCode = require('qrcode');

const server = (process.env.SERVER || 'https://nest-bolajon.onrender.com').replace(/\/+$/, '');
const [from = 'BM-0001', to = from] = process.argv.slice(2).map((s) => s.toUpperCase());
const m1 = from.match(/^(.*?)(\d+)$/);
const m2 = to.match(/^(.*?)(\d+)$/);
if (!m1 || !m2 || m1[1] !== m2[1]) {
  console.error('Masalan: node scripts/qr-sheet.js BM-0001 BM-0010');
  process.exit(1);
}
const width = m1[2].length;
const codes = [];
for (let n = Number(m1[2]); n <= Number(m2[2]); n++) codes.push(m1[1] + String(n).padStart(width, '0'));

(async () => {
  const cards = [];
  for (const code of codes) {
    // QR ichida havola: telefon kamerasi ilovani (yoki saytni) shu mashina bilan ochadi
    const svg = await QRCode.toString(`${server}/?s=${code}`, {
      type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#101511', light: '#ffffff' },
    });
    cards.push(`<div class="card"><div class="top">🚗 Bolajon</div>${svg}
      <div class="code">${code}</div><div class="hint">Skanerlang → paket tanlang → mashina yoqiladi</div></div>`);
  }
  fs.writeFileSync('qr-kodlar.html', `<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><title>Bolajon QR kodlar</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { margin: 0; font-family: system-ui, sans-serif; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
  .card { border: 2px dashed #ff7a1a; border-radius: 6mm; padding: 5mm; text-align: center; break-inside: avoid; }
  .top { font-weight: 800; font-size: 16pt; color: #ff7a1a; margin-bottom: 3mm; }
  svg { width: 100%; height: auto; }
  .code { font: 800 20pt ui-monospace, Consolas, monospace; letter-spacing: 1px; margin-top: 3mm; }
  .hint { font-size: 8pt; color: #555; }
</style></head><body><div class="grid">${cards.join('')}</div></body></html>`);
  console.log(`qr-kodlar.html tayyor: ${codes.length} ta (${codes[0]} … ${codes.at(-1)}) -> ${server}`);
})();

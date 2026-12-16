'use strict';

// Ota-ona ilovasi: xarita -> mashina (QR) -> paket -> sayr (taymer) -> chek.
// Server: /api/v1 (common.js dagi createApi).

const api = createApi({
  onLogout: () => {
    S.user = null;
    S.ride = null;
    S.reservation = null;
    renderTop();
    render();
    // Login sahifasiga darhol otmaymiz: mashinani ijaraga olmoqchi bo'lganda so'raladi
  },
});

// Ilova holati
const S = {
  info: null,
  packages: [], // vaqt paketlari (GET /tariff)
  pkg: null, // tanlangan paket id
  user: null,
  ride: null, // hozirgi sayr (serverdan)
  reservation: null,
  receipt: null, // oxirgi tugagan sayr (chek ko'rsatish uchun)
  cars: [], // xaritadagi bo'sh mashinalar
  selected: null, // tanlangan mashina
  me: { lat: TASHKENT[0], lng: TASHKENT[1] }, // foydalanuvchi joylashuvi
  following: false, // GPS'ni kuzatyapmizmi
};

// Pult: mashinani telefondan haydash (pult.js)
const pult = createPult({
  api,
  ride: () => S.ride,
  left: () => (S.ride ? secondsLeft(S.ride) : 0),
  action: (name) => rideAction(name),
  onClose: () => render(),
});

const map = createMap('map');
const layers = {
  cars: L.layerGroup().addTo(map),
  zones: L.layerGroup().addTo(map),
};
const meMarker = L.marker([S.me.lat, S.me.lng], {
  icon: L.divIcon({
    className: '',
    html: '<div class="me-dot"></div>',
    iconSize: [20, 20],
  }),
  zIndexOffset: 1000,
  keyboard: false,
}).addTo(map);
let rideMarker = null;

// ---------- Yordamchilar ----------

function distance(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) *
      Math.cos(r(b.lat)) *
      Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

// Qolgan soniya: server bergan seconds_left + o'tgan vaqt (soat farqi ta'sir qilmaydi)
function secondsLeft(ride) {
  const passed = (Date.now() - ride._loadedAt) / 1000;
  return Math.max(0, Math.ceil(ride.seconds_left - passed));
}

function setRide(ride) {
  S.ride = ride ? { ...ride, _loadedAt: Date.now() } : null;
}

// Android ilova ichidami (WebView user-agent'iga "BolajonApp" qo'shiladi)
const IN_APP = /BolajonApp\//.test(navigator.userAgent);
const APK_URL =
  'https://github.com/baxxxtiboy/nest-bolajon/releases/latest/download/bolajon.apk';
const apkLink = () =>
  IN_APP
    ? ''
    : `<a class="small" href="${APK_URL}" rel="noopener">📱 Android ilovani yuklab olish</a>`;

const pkgById = (id) => S.packages.find((p) => p.id === id);

const FINISH_TEXT = {
  time_up: 'Vaqt tugadi, mashina o‘chdi',
  parent: 'Siz tugatdingiz',
  admin: 'Operator tugatdi',
};

function needLogin() {
  if (S.user) return false;
  goLogin();
  return true;
}

// Alohida kirish sahifasi (/login). Tanlangan mashina bo'lsa, kirgach unga qaytadi.
function goLogin(mode) {
  // Tanlangan mashina va paket saqlanadi: kirgach shu joyga qaytadi
  const back = new URLSearchParams();
  if (S.selected?.code) back.set('s', S.selected.code);
  if (S.selected?.code && S.pkg) back.set('p', S.pkg);
  const next = back.size ? '/?' + back : location.pathname + location.search;
  const q = new URLSearchParams({ next });
  if (mode) q.set('mode', mode);
  location.href = '/login?' + q;
}

async function guard(fn) {
  try {
    await fn();
  } catch (e) {
    toast(e.message, true);
  }
}

// ---------- Ma'lumot yuklash ----------

async function loadMe() {
  S.user = api.state.token ? (await api.get('/users/me')).data : null;
  renderTop();
}

async function loadRide() {
  if (!S.user) return;
  const had = S.ride;
  setRide((await api.get('/rides/current')).data);
  // Vaqt tugagan yoki operator tugatgan bo'lsa - chek
  if (had && !S.ride) {
    const done = (await api.get('/rides/' + had.id)).data;
    S.receipt = done;
    toast(FINISH_TEXT[done.finish_reason] ?? 'Sayr tugadi');
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    await Promise.all([loadMe(), loadNearby()]);
  }
}

async function loadReservation() {
  if (!S.user) return;
  S.reservation = (await api.get('/cars/reserved')).data;
}

async function loadNearby() {
  const c = map.getCenter();
  const res = await api.get(
    `/cars/nearby?lat=${c.lat.toFixed(6)}&lng=${c.lng.toFixed(6)}&radius=3000`,
  );
  S.cars = res.data;
  drawCars();
}

async function loadZones() {
  const zones = (await api.get('/zones')).data;
  layers.zones.clearLayers();
  for (const z of zones) {
    L.circle([z.lat, z.lng], {
      radius: z.radius_m,
      color: '#19c35a',
      weight: 2,
      fillColor: '#19c35a',
      fillOpacity: 0.08,
      dashArray: '6 6',
    })
      .bindTooltip('🎠 ' + z.name)
      .addTo(layers.zones);
  }
}

// ---------- Xarita ----------

function drawCars() {
  layers.cars.clearLayers();
  for (const s of S.cars) {
    const selected = S.selected?.code === s.code;
    L.marker([s.lat, s.lng], {
      icon: pinIcon(selected ? 'sel' : s.battery < 40 ? 'warn' : ''),
    })
      .on('click', () => select(s))
      .bindTooltip(`${s.code} · ${s.battery}%`, {
        direction: 'top',
        offset: [0, -30],
      })
      .addTo(layers.cars);
  }
  // Sayrdagi mashina
  rideMarker?.remove();
  rideMarker = null;
  if (S.ride?.car) {
    rideMarker = L.marker([S.ride.car.lat, S.ride.car.lng], {
      icon: pinIcon('sel'),
    }).addTo(map);
  }
}

function setMe(lat, lng) {
  S.me = { lat, lng };
  meMarker.setLatLng([lat, lng]);
  render(); // masofalar yangilanadi
}

// Xaritaga bosish: joylashuvni qo'lda belgilash (GPS bo'lmasa yoki sinov uchun)
map.on('click', (e) => {
  S.following = false;
  setMe(e.latlng.lat, e.latlng.lng);
});

let moveTimer;
map.on('moveend', () => {
  clearTimeout(moveTimer);
  moveTimer = setTimeout(() => !S.ride && guard(loadNearby), 300);
});

function followGps(ask) {
  if (!navigator.geolocation) return toast('Qurilmada GPS yo‘q', true);
  navigator.geolocation.getCurrentPosition(
    (p) => {
      S.following = true;
      setMe(p.coords.latitude, p.coords.longitude);
      map.setView([S.me.lat, S.me.lng], 16);
    },
    () =>
      ask &&
      toast('Joylashuvga ruxsat berilmadi. Xaritaga bosib belgilang.', true),
    { enableHighAccuracy: true, timeout: 10_000 },
  );
}

$('#locate-btn').onclick = () => {
  if (S.following) map.setView([S.me.lat, S.me.lng], 16);
  else followGps(true);
};

// ---------- Pastki panel ----------

const sheet = $('#sheet');
new ResizeObserver(() =>
  document.documentElement.style.setProperty(
    '--sheet-h',
    sheet.offsetHeight + 'px',
  ),
).observe(sheet);

function render() {
  pult.sync();
  if (S.ride) return renderRide();
  if (S.receipt) return renderReceipt();
  if (S.reservation) return renderReserved();
  if (S.selected) return renderCar();
  return renderIdle();
}

function packageLine() {
  if (!S.packages.length) return '';
  return `<p class="small muted">${S.packages.map((p) => `${p.minutes} daq — ${money(p.price)}`).join(' · ')}</p>`;
}

// Paket tanlash tugmalari
function pkgPicker(prefix = 'pkg') {
  if (!S.packages.some((p) => p.id === S.pkg)) {
    S.pkg = S.packages[Math.min(1, S.packages.length - 1)]?.id ?? null;
  }
  return `<div class="pkgs" role="radiogroup" aria-label="Vaqt paketi">${S.packages
    .map(
      (
        p,
      ) => `<button type="button" class="pkg ${p.id === S.pkg ? 'on' : ''}" role="radio" aria-checked="${p.id === S.pkg}" data-${prefix}="${p.id}">
        <b>${p.minutes}</b><span>daqiqa</span><small>${money(p.price)}</small></button>`,
    )
    .join('')}</div>`;
}

function bindPicker(prefix, onChange) {
  document.querySelectorAll(`[data-${prefix}]`).forEach((b) => {
    b.onclick = () => {
      S.pkg = b.dataset[prefix];
      onChange();
    };
  });
}

function renderIdle() {
  const count = S.cars.length;
  sheet.innerHTML = `
    <div class="stack">
      <div class="row between">
        <h2>Mashina tanlang</h2>
        <span class="badge ok">${count} ta yaqinda</span>
      </div>
      <button class="btn primary block" id="scan-btn">📷 QR kodni skanerlash</button>
      <p class="muted small">Mashinadagi QR kodni skanerlang — to‘lov qiling — mashina yoqiladi. Yoki xaritadagi 🚗 belgisini bosing.</p>
      <form class="code-form" id="code-form">
        <input name="code" placeholder="BM-0001" aria-label="Mashina kodi" maxlength="20" autocomplete="off" required>
        <button class="btn dark">Topish</button>
      </form>
      ${packageLine()}
      ${ratingLine()}
      ${apkLink()}
    </div>`;
  $('#scan-btn').onclick = scanQr;
  $('#rating-btn')?.addEventListener('click', openReviews);
  $('#code-form').onsubmit = (e) => {
    e.preventDefault();
    guard(() => findCar(new FormData(e.target).get('code')));
  };
}

async function findCar(code) {
  code = String(code).trim().toUpperCase();
  const s = (await api.get('/cars/' + encodeURIComponent(code))).data;
  map.setView([s.lat, s.lng], 17);
  select(s);
}

// QR ichida oddiy kod (BM-0001) yoki havola (https://sayt/?s=BM-0001) bo'lishi mumkin
function codeFromQr(text) {
  text = String(text).trim();
  try {
    const u = new URL(text);
    const q = u.searchParams.get('s') || u.searchParams.get('code');
    if (q) return q;
    const last = u.pathname.split('/').filter(Boolean).pop();
    if (last) return decodeURIComponent(last);
  } catch {
    /* havola emas */
  }
  return text;
}

// ---------- QR skaner (telefon kamerasi) ----------
let jsQrLoading;
function loadJsQr() {
  if (window.jsQR) return Promise.resolve();
  jsQrLoading ??= new Promise((ok, fail) => {
    const sc = document.createElement('script');
    sc.src = '/vendor/jsqr/jsQR.js';
    sc.onload = ok;
    sc.onerror = () => {
      jsQrLoading = null;
      fail(new Error('QR kutubxonasi yuklanmadi'));
    };
    document.head.append(sc);
  });
  return jsQrLoading;
}

function closeModal() {
  const box = $('#modal');
  box.hidden = true;
  box.innerHTML = '';
}

async function scanQr() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return toast('Bu brauzer kamerani ochmaydi. Kodni qo‘lda kiriting.', true);
  }
  modal(
    `<div class="row between"><h2>QR skanerlash</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <div class="scan-box"><video id="scan-video" playsinline muted></video><div class="scan-frame"></div></div>
     <p class="small muted">Mashinadagi QR kodni ramkaga to'g'rilang</p>`,
  );
  const box = $('#modal');
  const video = $('#scan-video');
  const closed = () => box.hidden || !video.isConnected;
  let stream;
  const stop = () => stream?.getTracks().forEach((t) => t.stop());
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
  } catch {
    if (!closed()) closeModal();
    return toast('Kameraga ruxsat berilmadi. Kodni qo‘lda kiriting.', true);
  }
  if (closed()) return stop();
  video.srcObject = stream;
  await video.play().catch(() => {});

  // Android Chrome'da tayyor BarcodeDetector bor; iPhone'da jsQR ishlatiladi
  let detector = null;
  if ('BarcodeDetector' in window) {
    try {
      const formats = await BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code'))
        detector = new BarcodeDetector({ formats: ['qr_code'] });
    } catch {
      detector = null;
    }
  }
  if (!detector) {
    try {
      await loadJsQr();
    } catch (e) {
      stop();
      if (!closed()) closeModal();
      return toast(e.message, true);
    }
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const read = async () => {
    if (detector) {
      const found = await detector.detect(video).catch(() => []);
      return found[0]?.rawValue;
    }
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;
    const scale = Math.min(1, 640 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return window.jsQR(img.data, img.width, img.height)?.data;
  };

  const loop = async () => {
    if (closed()) return stop(); // oyna yopildi: kamerani o'chiramiz
    const text = await read();
    if (text) {
      stop();
      closeModal();
      navigator.vibrate?.(60);
      return guard(() => findCar(codeFromQr(text)));
    }
    setTimeout(loop, 200);
  };
  loop();
}

// Telefonning oddiy kamerasi QR'dagi havolani ochsa: /?s=BM-0001
async function openFromLink() {
  const q = new URLSearchParams(location.search);
  const code = q.get('s');
  if (!code) return;
  // Login'dan qaytganda tanlangan paket (?p=...)
  if (q.get('p') && S.packages.some((p) => p.id === q.get('p')))
    S.pkg = q.get('p');
  history.replaceState(null, '', location.pathname);
  await guard(() => findCar(code));
}

function select(s) {
  S.selected = s;
  S.receipt = null;
  drawCars();
  render();
}

function startBlock(code, canStart) {
  const p = pkgById(S.pkg);
  return `
      ${pkgPicker()}
      <label class="check"><input type="checkbox" id="safe-ok"> Bolam mashinada o‘tirdi, men yonidaman</label>
      <button class="btn primary block" id="start-btn" ${canStart ? '' : 'disabled'}>🚗 Yoqish${p ? ' — ' + money(p.price) : ''}</button>
      ${S.user ? '' : '<p class="small muted" style="text-align:center;margin:6px 0 0">Yoqish uchun akkauntga kirasiz — 1 daqiqa</p>'}`;
}

function bindStart(code, rerender) {
  bindPicker('pkg', rerender);
  $('#start-btn').onclick = () => {
    if (!$('#safe-ok').checked) {
      toast(
        'Bola mashinada o‘tirganini va yonida ekaningizni tasdiqlang',
        true,
      );
      $('#safe-ok').focus();
      return;
    }
    startRide(code);
  };
}

function renderCar() {
  const s = S.selected;
  const far = distance(S.me, s);
  const maxD = S.info?.max_unlock_distance ?? 100;
  const tooFar = far > maxD;
  const available =
    s.available !== false && s.battery >= (S.info?.min_battery ?? 15);
  sheet.innerHTML = `
    <div class="stack">
      <div class="row between">
        <div>
          <h2 class="mono">${esc(s.code)}</h2>
          <p class="small muted">${esc(s.model)}</p>
        </div>
        <button class="btn small ghost" id="close-sel" aria-label="Yopish">✕</button>
      </div>
      <div class="facts">
        <div class="fact"><span>Zaryad</span><b>${batteryHtml(s.battery)}</b></div>
        <div class="fact"><span>Masofa</span><b>${meters(far)}</b></div>
      </div>
      ${!available ? '<p class="error">Bu mashina hozir band yoki zaryadi kam</p>' : ''}
      ${available && tooFar ? `<p class="small" style="color:var(--warn)">Yoqish uchun mashinadan ${maxD} m ichida bo'ling. Sinov uchun: xaritada mashina yoniga bosing.</p>` : ''}
      ${available ? startBlock(s.code, !tooFar) : ''}
      <button class="btn block" id="reserve-btn" ${available ? '' : 'disabled'}>Bron (${S.info?.reserve_minutes ?? 10} daq bepul)</button>
    </div>`;
  $('#close-sel').onclick = () => {
    S.selected = null;
    drawCars();
    render();
  };
  $('#reserve-btn').onclick = () => reserve(s.code);
  if (available) bindStart(s.code, renderCar);
}

function renderReserved() {
  const r = S.reservation;
  const far = distance(S.me, r);
  const tooFar = far > (S.info?.max_unlock_distance ?? 100);
  sheet.innerHTML = `
    <div class="stack">
      <div class="row between">
        <h2>Bron qilindi</h2>
        <span class="badge info mono">${esc(r.code)}</span>
      </div>
      <div class="facts">
        <div class="fact"><span>Qoldi</span><b id="r-left">--:--</b></div>
        <div class="fact"><span>Masofa</span><b>${meters(far)}</b></div>
        <div class="fact"><span>Zaryad</span><b>${batteryHtml(r.battery)}</b></div>
      </div>
      <p class="small muted">Mashina sizni kutyapti. Vaqt tugasa bron o'zi bekor bo'ladi.</p>
      ${tooFar ? '<p class="small" style="color:var(--warn)">Yoqish uchun mashina yoniga boring (sinov uchun: xaritada uning yoniga bosing).</p>' : ''}
      ${startBlock(r.code, !tooFar)}
      <button class="btn danger block" id="cancel-res">Bronni bekor qilish</button>
    </div>`;
  $('#cancel-res').onclick = () =>
    guard(async () => {
      await api.del(`/cars/${encodeURIComponent(r.code)}/reserve`);
      S.reservation = null;
      toast('Bron bekor qilindi');
      await loadNearby();
      render();
    });
  bindStart(r.code, renderReserved);
  tick();
}

function renderRide() {
  const r = S.ride;
  const paused = r.status === 'paused';
  sheet.innerHTML = `
    <div class="stack">
      <div class="ride-head">
        <span class="live ${paused ? 'paused' : ''}"></span>
        <b>${paused ? 'To‘xtatilgan' : 'Mashina yoqiq'}</b>
        <span class="badge mono">${esc(r.car?.code)}</span>
        <span class="grow"></span>
        ${r.car ? batteryHtml(r.car.battery) : ''}
      </div>
      <div class="countdown" id="t-box">
        <div class="small muted">Qolgan vaqt</div>
        <div class="timer" id="t-left">--:--</div>
        <div class="bar"><i id="t-bar"></i></div>
        <div class="small muted" id="t-warn">${paused ? 'Mashina to‘xtatilgan, vaqt davom etyapti' : ''}</div>
      </div>
      <div class="facts">
        <div class="fact"><span>Paket</span><b>${r.minutes} daq</b></div>
        <div class="fact"><span>To‘landi</span><b>${money(r.cost)}</b></div>
        <div class="fact"><span>Masofa</span><b>${meters(r.distance_m)}</b></div>
      </div>
      <button class="btn primary block big-btn" id="pult-btn">🎮 Pultni ochish</button>
      ${pult.parked() ? '<p class="small" style="color:var(--warn)">Pult yopiq, mashina turibdi. Bola o‘zi haydashi uchun pultda “Bolam haydaydi”ni tanlang.</p>' : ''}
      ${
        paused
          ? '<button class="btn block" id="resume-btn">▶ Qayta yoqish</button>'
          : '<button class="btn danger block big-btn" id="pause-btn">⏹ Mashinani to‘xtatish</button>'
      }
      <div class="row">
        <button class="btn grow" id="extend-btn">＋ Vaqt qo‘shish</button>
        <button class="btn dark grow" id="finish-btn">Tugatish</button>
      </div>
    </div>`;
  $('#pult-btn').onclick = () => pult.open();
  if (paused) $('#resume-btn').onclick = () => rideAction('resume');
  else $('#pause-btn').onclick = () => rideAction('pause');
  $('#extend-btn').onclick = openExtend;
  $('#finish-btn').onclick = finishRide;
  tick();
}

function renderReceipt() {
  const r = S.receipt;
  const used = r.finished_at
    ? Math.round((new Date(r.finished_at) - new Date(r.started_at)) / 60_000)
    : r.minutes;
  sheet.innerHTML = `
    <div class="stack">
      <div class="row between">
        <h2>Sayr tugadi ✓</h2>
        <span class="badge mono">${esc(r.car?.code ?? '')}</span>
      </div>
      <p class="small muted">${esc(FINISH_TEXT[r.finish_reason] ?? '')}</p>
      <div class="receipt stack">
        <div class="row"><span>Paket</span><span>${esc(r.package_name)}</span></div>
        ${r.extensions ? `<div class="row"><span>Vaqt qo‘shildi</span><span>${r.extensions} marta</span></div>` : ''}
        <div class="row"><span>Sotib olingan</span><span class="num">${r.minutes} daq</span></div>
        <div class="row"><span>Uchdi</span><span class="num">${Math.min(used, r.minutes)} daq</span></div>
        <div class="row"><span>Masofa</span><span class="num">${meters(r.distance_m)}</span></div>
        <div class="row total"><span>To‘landi</span><span class="num">${money(r.cost)}</span></div>
      </div>
      ${r.admin_note ? `<p class="small muted">Operator izohi: ${esc(r.admin_note)}</p>` : ''}
      ${reviewBox(r)}
      <button class="btn ${r.reviewed ? 'primary' : ''} block" id="done-btn">Yaxshi</button>
    </div>`;
  bindReview(r);
  $('#done-btn').onclick = () => {
    S.receipt = null;
    render();
  };
}

// ---------- Sharhlar ----------

const starsText = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const avgText = (n) => String(n).replace('.', ',');

// Asosiy ekrandagi umumiy baho (sharh bo'lmasa ko'rinmaydi)
function ratingLine() {
  const s = S.rating;
  if (!s?.count) return '';
  return `<button type="button" class="rating-line" id="rating-btn">
      <span class="stars" aria-hidden="true">${starsText(Math.round(s.average))}</span>
      <b>${avgText(s.average)}</b>
      <span class="muted">· ${s.count} ta sharh — o‘qish</span>
    </button>`;
}

async function loadRating() {
  S.rating = (await api.get('/reviews?limit=1')).summary;
}

function openReviews() {
  modal(
    `<div class="row between"><h2>Ota-onalar fikri</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <div id="review-list" class="list"><p class="empty">Yuklanmoqda…</p></div>`,
  );
  guard(async () => {
    const res = await api.get('/reviews?limit=30');
    const s = res.summary;
    $('#review-list').innerHTML = res.data.length
      ? `<p class="rating-big"><span class="stars">${starsText(Math.round(s.average))}</span> <b>${avgText(s.average)}</b> <span class="muted small">/ 5 · ${s.count} ta sharh</span></p>` +
        res.data
          .map(
            (r) => `<div class="review">
              <div class="row between"><b>${esc(r.name)}</b><span class="stars small" aria-label="${r.rating} yulduz">${starsText(r.rating)}</span></div>
              ${r.comment ? `<p>${esc(r.comment)}</p>` : ''}
              <div class="small muted">${dateTime(r.created_at)}${r.car ? ' · ' + esc(r.car) : ''}</div>
            </div>`,
          )
          .join('')
      : '<p class="empty">Hali sharh yo‘q</p>';
  });
}

// Chek ostidagi baho berish bloki
function reviewBox(r) {
  if (r.reviewed)
    return '<p class="review-thanks">Rahmat! Fikringiz boshqa ota-onalarga yordam beradi 💛</p>';
  const btns = [1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<button type="button" role="radio" aria-checked="false" data-star="${n}" aria-label="${n} yulduz">★</button>`,
    )
    .join('');
  return `<div class="review-box stack">
      <b>Bolangizga yoqdimi?</b>
      <div class="star-pick" role="radiogroup" aria-label="Baho">${btns}</div>
      <div id="review-more" hidden class="stack">
        <textarea id="review-text" rows="2" maxlength="500" placeholder="Izoh (ixtiyoriy): nima yoqdi, nimani yaxshilash kerak?"></textarea>
        <button type="button" class="btn primary block" id="review-send">Baho yuborish</button>
      </div>
    </div>`;
}

function bindReview(r) {
  if (r.reviewed) return;
  let rating = 0;
  const btns = $$('[data-star]');
  btns.forEach((b) => {
    b.onclick = () => {
      rating = Number(b.dataset.star);
      btns.forEach((x) => {
        const n = Number(x.dataset.star);
        x.classList.toggle('on', n <= rating);
        x.setAttribute('aria-checked', String(n === rating));
      });
      $('#review-more').hidden = false;
    };
  });
  $('#review-send').onclick = async (e) => {
    const btn = e.currentTarget;
    if (!rating) return;
    btn.disabled = true;
    try {
      const comment = $('#review-text').value.trim();
      await api.post(
        `/rides/${r.id}/review`,
        comment ? { rating, comment } : { rating },
      );
      r.reviewed = true;
      toast('Rahmat! ⭐');
      guard(loadRating);
      render();
    } catch (ex) {
      // Avval baho berilgan bo'lsa - qayta so'ramaymiz
      if (/berilgan/.test(ex.message)) {
        r.reviewed = true;
        render();
      } else toast(ex.message, true);
      btn.disabled = false;
    }
  };
}

// Vaqt qo'shish oynasi
function openExtend() {
  const draw = () => {
    const p = pkgById(S.pkg);
    return `<div class="row between"><h2>Vaqt qo‘shish</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
      <p class="small muted">Hamyondan yechiladi. Bir sayr ${S.info?.max_ride_minutes ?? 60} daqiqadan oshmaydi.</p>
      ${pkgPicker('ext')}
      <button class="btn primary block" id="ext-go">＋ ${p ? p.minutes + ' daqiqa — ' + money(p.price) : ''}</button>`;
  };
  modal(draw());
  const bind = () => {
    bindPicker('ext', () => {
      $('#modal .pkgs').outerHTML = pkgPicker('ext');
      const p = pkgById(S.pkg);
      $('#ext-go').textContent = `＋ ${p.minutes} daqiqa — ${money(p.price)}`;
      bind();
    });
  };
  bind();
  $('#ext-go').onclick = () =>
    guard(async () => {
      try {
        setRide(
          (await api.post(`/rides/${S.ride.id}/extend`, { tariff_id: S.pkg }))
            .data,
        );
      } catch (e) {
        if (/Hamyon/.test(e.message)) {
          closeModal();
          openWallet();
        }
        throw e;
      }
      closeModal();
      toast('Vaqt qo‘shildi');
      await loadMe();
      render();
    });
}

// Har soniyada: qolgan vaqt, bron vaqti
let refreshingRide = false;
function tick() {
  if (S.ride) {
    const left = secondsLeft(S.ride);
    const total = S.ride.minutes * 60;
    const set = (id, v) => {
      const el = $(id);
      if (el) el.textContent = v;
    };
    set('#t-left', clock(left));
    pult.tick(left);
    const bar = $('#t-bar');
    if (bar) bar.style.width = Math.min(100, (left / total) * 100) + '%';
    const box = $('#t-box');
    if (box) box.classList.toggle('ending', left <= 60);
    if (left <= 60 && left > 0 && S.ride.status === 'active') {
      set('#t-warn', '1 daqiqadan kam qoldi!');
    }
    // Vaqt tugadi: serverdan yangilaymiz (u sayrni yopadi, chek chiqadi)
    if (left === 0 && !refreshingRide) {
      refreshingRide = true;
      guard(async () => {
        await loadRide();
        render();
      }).finally(() => {
        refreshingRide = false;
      });
    }
  } else if (S.reservation) {
    const left =
      (new Date(S.reservation.reserved_until).getTime() - Date.now()) / 1000;
    const el = $('#r-left');
    if (el) el.textContent = clock(left);
    if (left <= 0) {
      S.reservation = null;
      toast('Bron vaqti tugadi');
      guard(loadNearby);
      render();
    }
  }
}
setInterval(tick, 1000);

// ---------- Amallar ----------

function reserve(code) {
  if (needLogin()) return;
  guard(async () => {
    S.reservation = (
      await api.post(`/cars/${encodeURIComponent(code)}/reserve`)
    ).data;
    S.selected = null;
    toast('Mashina bron qilindi');
    await loadNearby();
    render();
  });
}

function startRide(code) {
  if (needLogin()) return;
  guard(async () => {
    try {
      setRide(
        (
          await api.post('/rides', {
            code,
            tariff_id: S.pkg,
            lat: S.me.lat,
            lng: S.me.lng,
          })
        ).data,
      );
    } catch (e) {
      if (/Hamyon/.test(e.message)) openWallet();
      throw e;
    }
    S.selected = null;
    S.reservation = null;
    toast('Mashina yoqildi. Bolangiz maza qilsin! 🚗');
    render();
    pult.open(true); // ijaradan keyin darhol pultga o'tamiz
    await Promise.all([loadMe(), loadNearby()]);
    render();
  });
}

function rideAction(action) {
  return guard(async () => {
    setRide((await api.post(`/rides/${S.ride.id}/${action}`)).data);
    toast(action === 'pause' ? 'Mashina to‘xtatildi' : 'Mashina qayta yoqildi');
    render();
  });
}

function finishRide() {
  if (!confirm('Sayrni tugatasizmi? Qolgan vaqt qaytarilmaydi.')) return;
  guard(async () => {
    const btn = $('#finish-btn');
    if (btn) btn.disabled = true;
    try {
      S.receipt = (await api.post(`/rides/${S.ride.id}/finish`)).data;
      S.receipt.car = S.ride.car;
    } finally {
      if (btn) btn.disabled = false;
    }
    S.ride = null;
    await Promise.all([loadMe(), loadNearby()]);
    render();
  });
}

// ---------- Yuqori panel va menyu ----------

function renderTop() {
  const logged = Boolean(S.user);
  $('#balance-btn').hidden = !logged;
  $('#menu-btn').hidden = !logged;
  if (logged) {
    $('#balance').textContent = money(S.user.balance);
    $('#balance-btn').classList.toggle(
      'low',
      S.user.balance < (S.info?.min_balance ?? 0),
    );
  }
}

$('#balance-btn').onclick = () => openWallet();
$('#menu-btn').onclick = (e) => {
  e.stopPropagation();
  const old = $('.menu');
  if (old) return old.remove();
  const menu = document.createElement('div');
  menu.className = 'card menu';
  menu.innerHTML = `
    <div class="small muted" style="padding:6px 12px">${esc(S.user.full_name)}</div>
    <button data-a="wallet">💳 Hamyon</button>
    <button data-a="history">🧾 Sayrlarim</button>
    <button data-a="profile">👤 Profil</button>
    ${IN_APP ? '' : `<a href="${APK_URL}" rel="noopener" style="display:block;padding:10px 12px">📱 Android ilova</a>`}
    <button data-a="logout">↩ Chiqish</button>`;
  menu.onclick = (ev) => {
    const a = ev.target.closest('button')?.dataset.a;
    menu.remove();
    if (a === 'wallet') openWallet();
    if (a === 'history') openHistory();
    if (a === 'profile') openProfile();
    if (a === 'logout') logout();
  };
  document.body.append(menu);
  setTimeout(() =>
    document.addEventListener('click', () => menu.remove(), { once: true }),
  );
};

async function logout() {
  await api.signOut();
  Object.assign(S, {
    user: null,
    ride: null,
    reservation: null,
    receipt: null,
  });
  renderTop();
  drawCars();
  render();
}

// ---------- Kirishdan keyin ----------

async function afterLogin() {
  await loadMe();
  await Promise.all([loadRide(), loadReservation()]);
  drawCars();
  render();
}

// ---------- Hamyon ----------

async function openWallet(tab) {
  if (needLogin()) return;
  await guard(loadMe);
  const demo = S.info?.payment_demo;
  const hasCards = (S.info?.card_providers ?? []).length > 0;
  tab ??= hasCards ? 'cards' : 'topup';
  const body = {
    topup: demo
      ? `<form class="stack">
           <div class="row">${[10_000, 20_000, 50_000]
             .map(
               (n) =>
                 `<button type="button" class="btn small grow" data-amt="${n}">${n / 1000}k</button>`,
             )
             .join('')}</div>
           <div class="field"><label for="w-amt">Summa (so'm)</label><input id="w-amt" name="amount" type="number" min="1000" step="1000" value="20000" required></div>
           <p class="small muted">Sinov rejimi: haqiqiy to'lov ulanmagan, pul darhol tushadi.</p>
           <p class="error"></p>
           <button class="btn primary block">To'ldirish</button>
         </form>`
      : `<p class="muted">Onlayn to'lov tez orada. Hozircha hamyonni operator orqali to'ldiring.</p>`,
    promo: `<form class="stack">
           <div class="field"><label for="w-code">Promokod</label><input id="w-code" name="code" required maxlength="30" style="text-transform:uppercase" autocomplete="off"></div>
           <p class="error"></p>
           <button class="btn primary block">Qo'llash</button>
         </form>`,
    history:
      '<div id="tx-list" class="list"><p class="empty">Yuklanmoqda…</p></div>',
    cards: !hasCards
      ? `<div class="stack">
           <p>💳 Karta orqali to'lov hozircha ulanmagan.</p>
           <p class="small muted">Tez orada Payme, Click va Uzum kartalarini shu yerda ulab, hamyonni kartadan to'ldira olasiz. Hozircha hamyonni operator orqali to'ldiring.</p>
           <button type="button" class="btn block" disabled>+ Karta qo'shish</button>
         </div>`
      : `<form class="stack" id="card-topup" hidden>
           <div class="field"><label for="c-card">Karta</label><select id="c-card" name="card"></select></div>
           <div class="row">${[10_000, 20_000, 50_000]
             .map(
               (n) =>
                 `<button type="button" class="btn small grow" data-amt="${n}">${n / 1000}k</button>`,
             )
             .join('')}</div>
           <div class="field"><label for="w-amt">Summa (so'm)</label><input id="w-amt" name="amount" type="number" min="1000" step="1000" value="20000" required></div>
           <p class="error"></p>
           <button class="btn primary block">Kartadan to'ldirish</button>
         </form>
         <div id="card-list" class="list"><p class="empty">Yuklanmoqda…</p></div>
         <button type="button" class="btn block" id="add-card">+ Karta qo'shish</button>`,
  }[tab];

  modal(
    `<div class="row between"><h2>Hamyon</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <div><span class="small muted">Balans</span><div class="big num">${money(S.user.balance)}</div></div>
     <div class="tabs">
       <button type="button" data-t="cards" class="${tab === 'cards' ? 'on' : ''}">Kartalar</button>
       ${demo || !hasCards ? `<button type="button" data-t="topup" class="${tab === 'topup' ? 'on' : ''}">${hasCards ? 'Sinov' : "To'ldirish"}</button>` : ''}
       <button type="button" data-t="promo" class="${tab === 'promo' ? 'on' : ''}">Promokod</button>
       <button type="button" data-t="history" class="${tab === 'history' ? 'on' : ''}">Tarix</button>
     </div>
     ${body}`,
    async (data) => {
      if (tab === 'cards') {
        const r = await api.post(`/cards/${data.card}/topup`, {
          amount: Number(data.amount),
        });
        await afterCardPayment(r.data);
        return false;
      }
      if (tab === 'topup') {
        await api.post('/wallet/topup', { amount: Number(data.amount) });
        toast('Hamyon to‘ldirildi');
      } else {
        const r = await api.post('/wallet/promo', { code: data.code });
        toast(`Promokod qo'llandi: +${money(r.data.bonus)}`);
      }
      await loadMe();
      openWallet(tab);
      return false;
    },
  );
  $$('#modal [data-t]').forEach(
    (b) => (b.onclick = () => openWallet(b.dataset.t)),
  );
  $$('#modal [data-amt]').forEach(
    (b) => (b.onclick = () => ($('#w-amt').value = b.dataset.amt)),
  );

  if (tab === 'cards' && hasCards) {
    $('#add-card').onclick = openAddCard;
    guard(loadCardList);
  }

  if (tab === 'history') {
    guard(async () => {
      const res = await api.get('/wallet?limit=30');
      const TYPE = {
        topup: '💳 To‘ldirish',
        ride: '🚗 Sayr',
        promo: '🎁 Promokod',
        adjust: '🛠 Operator',
      };
      $('#tx-list').innerHTML = res.data.length
        ? res.data
            .map(
              (t) => `<div class="item">
                <div class="grow"><b>${TYPE[t.type] ?? t.type}</b><div class="small muted">${esc(t.note ?? '')} · ${dateTime(t.created_at)}</div></div>
                <span class="amount num ${t.amount > 0 ? 'plus' : 'minus'}">${t.amount > 0 ? '+' : ''}${money(t.amount)}</span>
              </div>`,
            )
            .join('')
        : '<p class="empty">Hali hech narsa yo‘q</p>';
    });
  }
}

// ---------- Kartalar (Payme, Click, Uzum) ----------
// Karta raqami to'lov tizimiga ketadi, bizda faqat niqoblangan raqam qoladi.
// SMS kodni bank yuboradi; uzunligini bank belgilaydi (odatda 5-6 xona).

const PROVIDER = { payme: 'Payme', click: 'Click', uzum: 'Uzum' };

async function loadCardList() {
  const res = await api.get('/cards');
  const active = res.data.filter((c) => c.status === 'active');
  const form = $('#card-topup');
  if (!form) return;
  form.hidden = !active.length;
  $('#c-card').innerHTML = active
    .map(
      (c) =>
        `<option value="${c.id}">${PROVIDER[c.provider]} · ${esc(c.masked)}</option>`,
    )
    .join('');
  $('#card-list').innerHTML = res.data.length
    ? res.data
        .map(
          (c) => `<div class="item">
            <div class="grow"><b>${PROVIDER[c.provider]}</b> <span class="num">${esc(c.masked)}</span>
              <div class="small">${c.status === 'active' ? badge('Ulangan', 'ok') : badge('Kod kutilmoqda', 'warn')}</div></div>
            ${c.status === 'pending' && c.provider !== 'uzum' ? `<button type="button" class="btn small" data-verify="${c.id}">Kod</button>` : ''}
            ${c.status === 'pending' && c.provider === 'uzum' ? `<button type="button" class="btn small" data-refresh="${c.id}">Tekshirish</button>` : ''}
            <button type="button" class="btn small ghost" data-del="${c.id}" aria-label="O'chirish">🗑</button>
          </div>`,
        )
        .join('')
    : '<p class="empty">Hali karta ulanmagan</p>';

  $$('#card-list [data-del]').forEach(
    (b) =>
      (b.onclick = () =>
        guard(async () => {
          if (!confirm("Kartani o'chirasizmi?")) return;
          await api.del(`/cards/${b.dataset.del}`);
          toast("Karta o'chirildi");
          openWallet('cards');
        })),
  );
  $$('#card-list [data-verify]').forEach(
    (b) =>
      (b.onclick = () => {
        const c = res.data.find((x) => x.id === b.dataset.verify);
        openVerifyCard(c, null);
      }),
  );
  $$('#card-list [data-refresh]').forEach(
    (b) => (b.onclick = () => guard(() => refreshUzumCard(b.dataset.refresh))),
  );
}

function openAddCard() {
  const list = S.info?.card_providers ?? [];
  modal(
    `<div class="row between"><h2>Karta qo'shish</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <form class="stack" autocomplete="off">
       <div class="tabs" role="radiogroup">${list
         .map(
           (p, i) =>
             `<label class="tab-radio"><input type="radio" name="provider" value="${p}" ${i ? '' : 'checked'}> ${PROVIDER[p]}</label>`,
         )
         .join('')}</div>
       <div id="card-fields" class="stack">
         <div class="field"><label for="k-num">Karta raqami</label><input id="k-num" name="number" inputmode="numeric" autocomplete="cc-number" placeholder="8600 0000 0000 0000" maxlength="19" required></div>
         <div class="field"><label for="k-exp">Amal qilish muddati</label><input id="k-exp" name="expire" inputmode="numeric" autocomplete="cc-exp" placeholder="OO/YY" maxlength="5" required></div>
         <p class="small muted">Karta raqami to'g'ridan-to'g'ri to'lov tizimiga yuboriladi, saytda saqlanmaydi. Bank telefoningizga tasdiqlash kodini yuboradi.</p>
       </div>
       <p class="small muted" id="uzum-note" hidden>Uzum'ning xavfsiz sahifasi ochiladi: karta va SMS kod o'sha yerda kiritiladi.</p>
       <p class="error"></p>
       <button class="btn primary block">Davom etish</button>
     </form>`,
    async (data) => {
      const uzum = data.provider === 'uzum';
      const r = await api.post(
        '/cards',
        uzum
          ? { provider: 'uzum' }
          : {
              provider: data.provider,
              number: data.number,
              expire: data.expire,
            },
      );
      if (uzum) {
        location.href = r.data.redirect_url;
        return false;
      }
      setTimeout(() => openVerifyCard(r.data.card, r.data.phone), 0);
    },
  );
  const sync = () => {
    const uzum = $('#modal [name=provider]:checked')?.value === 'uzum';
    $('#card-fields').hidden = uzum;
    $('#uzum-note').hidden = !uzum;
    $$('#card-fields input').forEach((i) => (i.disabled = uzum));
  };
  $$('#modal [name=provider]').forEach((r) => (r.onchange = sync));
  sync();
  // 8600123412341234 -> 8600 1234 1234 1234 ; 0528 -> 05/28
  $('#k-num').oninput = (e) =>
    (e.target.value = e.target.value
      .replace(/\D/g, '')
      .slice(0, 16)
      .replace(/(\d{4})(?=\d)/g, '$1 '));
  $('#k-exp').oninput = (e) => {
    const d = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
  };
}

function openVerifyCard(card, phone) {
  modal(
    `<div class="row between"><h2>SMS kod</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <p>${PROVIDER[card.provider]} · <span class="num">${esc(card.masked)}</span></p>
     <p class="muted">${phone ? `Bank <b>${esc(phone)}</b> raqamiga tasdiqlash kodini yubordi.` : 'Bank yuborgan tasdiqlash kodini kiriting.'}</p>
     <form class="stack" autocomplete="off">
       <div class="field"><label for="k-code">Kod</label><input id="k-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4,8}" maxlength="8" required class="num" style="font-size:24px;letter-spacing:6px;text-align:center"></div>
       <p class="error"></p>
       <button class="btn primary block">Tasdiqlash</button>
       ${card.provider === 'payme' ? '<button type="button" class="btn ghost block" id="k-resend">Kodni qayta yuborish</button>' : ''}
     </form>`,
    async (data) => {
      await api.post(`/cards/${card.id}/verify`, { code: data.code });
      toast('Karta ulandi ✅');
      setTimeout(() => openWallet('cards'), 0);
    },
  );
  const resend = $('#k-resend');
  if (resend)
    resend.onclick = () =>
      guard(async () => {
        resend.disabled = true;
        const r = await api.post(`/cards/${card.id}/resend`);
        toast(`Kod qayta yuborildi: ${r.data.phone ?? ''}`);
        setTimeout(() => (resend.disabled = false), 60_000);
      });
}

async function refreshUzumCard(id) {
  const r = await api.post(`/cards/${id}/refresh`);
  toast(
    r.data.status === 'active'
      ? 'Karta ulandi ✅'
      : 'Karta hali ulanmadi. Uzum sahifasida tugatgan bo‘lsangiz, birozdan keyin tekshiring.',
    r.data.status !== 'active',
  );
  if ($('#card-list')) openWallet('cards');
}

// To'lov natijasi. Kutilayotgan bo'lsa, bir necha marta qayta so'raymiz.
async function afterCardPayment(p) {
  for (let i = 0; p.status === 'pending' && i < 5; i++) {
    toast("To'lov tekshirilmoqda…");
    await new Promise((r) => setTimeout(r, 3000));
    p = (await api.get(`/cards/payments/${p.id}`)).data;
  }
  await loadMe();
  if (p.status === 'paid') toast(`Hamyon to'ldirildi: +${money(p.amount)}`);
  else if (p.status === 'failed') toast(p.error || "To'lov o'tmadi", true);
  else
    toast(
      "To'lov hali tasdiqlanmadi. Pul yechilgan bo'lsa, tasdiqlangach hamyonga tushadi.",
      true,
    );
  openWallet('cards');
}

// Uzum sahifasidan qaytish: /?card=<id> yoki /?pay=<id>
async function handlePaymentReturn() {
  const q = new URLSearchParams(location.search);
  const card = q.get('card');
  const pay = q.get('pay');
  if (!card && !pay) return;
  history.replaceState(null, '', location.pathname);
  if (!S.user) return;
  if (card) await guard(() => refreshUzumCard(card));
  if (pay)
    await guard(async () =>
      afterCardPayment((await api.get(`/cards/payments/${pay}`)).data),
    );
}

// ---------- Sayrlar tarixi va profil ----------

function openHistory() {
  modal(
    `<div class="row between"><h2>Sayrlarim</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <div id="ride-list" class="list"><p class="empty">Yuklanmoqda…</p></div>`,
  );
  guard(async () => {
    const res = await api.get('/rides?limit=30');
    $('#ride-list').innerHTML = res.data.length
      ? res.data
          .map(
            (r) => `<div class="item">
              <div class="grow"><b class="mono">${esc(r.car?.code)}</b>
                <div class="small muted">${dateTime(r.started_at)} · ${r.minutes} daq · ${meters(r.distance_m)}</div></div>
              ${r.status === 'finished' ? `<b class="num">${money(r.cost)}</b>` : badge('Davom etmoqda', 'ok')}
            </div>`,
          )
          .join('')
      : '<p class="empty">Hali sayr qilmagansiz</p>';
  });
}

function openProfile() {
  const u = S.user;
  modal(
    `<div class="row between"><h2>Profil</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <form class="stack">
       <div class="field"><label>Email</label><input value="${esc(u.email)}" disabled></div>
       <div class="field"><label for="p-name">Ism</label><input id="p-name" name="full_name" value="${esc(u.full_name)}" required minlength="2" maxlength="80"></div>
       <div class="field"><label for="p-phone">Telefon</label><input id="p-phone" name="phone" value="${esc(u.phone ?? '')}" placeholder="+998901234567"></div>
       <p class="error"></p>
       <button class="btn primary block">Saqlash</button>
     </form>`,
    async (data) => {
      if (!data.phone) delete data.phone;
      S.user = (await api.patch('/users/me', data)).data;
      renderTop();
      toast('Saqlandi');
    },
  );
}

// ---------- Ishga tushish ----------

// Yuklanish ekrani (index.html): server javob bergach yo'qoladi
function hideSplash() {
  const s = $('#splash');
  if (!s) return;
  s.classList.add('gone');
  setTimeout(() => s.remove(), 500);
}

async function boot() {
  render();
  await guard(async () => {
    const [info, packages] = await Promise.all([
      api.get('/info'),
      api.get('/tariff'),
    ]);
    S.info = info.data;
    S.packages = packages.data;
    $('#site-name').textContent = S.info.site_name.split(' ')[0];
    document.title = S.info.site_name;
  });
  hideSplash();
  guard(loadZones);
  guard(loadRating).then(() => !S.selected && !S.ride && render());
  if (await api.refresh()) await guard(afterLogin);
  // Ro'yxatdan o'tib qaytgan bo'lsa (/login -> /?welcome=1)
  const q = new URLSearchParams(location.search);
  if (q.has('welcome')) {
    q.delete('welcome');
    history.replaceState(null, '', location.pathname + (q.size ? '?' + q : ''));
    if (S.user) {
      toast('Xush kelibsiz! Hamyonni to‘ldiring.');
      setTimeout(openWallet, 300);
    }
  }
  handlePaymentReturn();
  await guard(loadNearby);
  render();
  if (S.ride) pult.open(); // sayr davom etyapti: pultga qaytamiz
  await openFromLink();

  // Joylashuvga ruxsat oldin berilgan bo'lsa - darhol GPS
  navigator.permissions
    ?.query({ name: 'geolocation' })
    .then((p) => p.state === 'granted' && followGps(false))
    .catch(() => {});

  // Davriy yangilash: sayr paytida holat (5 s), bo'lmasa xarita (10 s)
  setInterval(() => {
    if (document.hidden) return;
    if (S.ride)
      guard(async () => {
        await loadRide();
        render();
        drawCars();
      });
    else guard(loadNearby);
  }, 10_000);
}

boot();

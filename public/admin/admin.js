'use strict';

// Admin panel: statistika, xarita, mashinalar, sayrlar, paketlar,
// hududlar, promokodlar, mijozlar. Kutubxonasiz (faqat xarita uchun Leaflet).

const isAdminRole = (r) => r === 'admin' || r === 'superAdmin';
const api = createApi({ onLogout: showLogin, acceptRole: isAdminRole });

const PAGE = 15;
const state = { tab: 'stats', page: 1, filters: {} };
const view = $('#view');
const toolbar = $('#toolbar');
const pager = $('#pager');

const CAR_STATUS = {
  available: ['Bo‘sh', 'ok', ''],
  reserved: ['Bron', 'info', 'info'],
  in_ride: ['Sayrda', 'warn', 'sel'],
  maintenance: ['Ta’mirda', 'bad', 'bad'],
  offline: ['O‘chiq', '', 'grey'],
};
const FINISH = {
  time_up: 'vaqt tugadi',
  parent: 'ota-ona tugatdi',
  admin: 'operator',
};
const RIDE_STATUS = {
  active: ['Yoqiq', 'ok'],
  paused: ['To‘xtatilgan', 'warn'],
  finished: ['Tugagan', ''],
};
const PAY_STATUS = {
  pending: ['Kutilmoqda', 'warn'],
  paid: ["To'langan", 'ok'],
  failed: ['Rad etilgan', 'bad'],
};
const PROVIDER = { payme: 'Payme', click: 'Click', uzum: 'Uzum' };
const ROLE = { superAdmin: 'Bosh admin', admin: 'Admin', user: 'Mijoz' };
const sBadge = (map, key) => badge(...(map[key] ?? [key, '']).slice(0, 2));
const options = (map, selected) =>
  Object.entries(map)
    .map(
      ([k, v]) =>
        `<option value="${k}" ${k === selected ? 'selected' : ''}>${esc(Array.isArray(v) ? v[0] : v)}</option>`,
    )
    .join('');
const qs = (obj) =>
  Object.entries(obj)
    .filter(([, v]) => v !== '' && v != null)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');

function table(cols, rows, empty = 'Hech narsa topilmadi') {
  if (!rows.length) return `<div class="card empty">${empty}</div>`;
  return `<div class="table-wrap"><table>
    <thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>`;
}

function renderPager(res) {
  pager.innerHTML = '';
  if (!res || res.totalPages <= 1) return;
  pager.innerHTML = `
    <button class="btn small" ${state.page <= 1 ? 'disabled' : ''} data-p="${state.page - 1}">← Oldingi</button>
    <span class="small muted">${state.page} / ${res.totalPages} · jami ${res.totalElements}</span>
    <button class="btn small" ${state.page >= res.totalPages ? 'disabled' : ''} data-p="${state.page + 1}">Keyingi →</button>`;
  $$('[data-p]', pager).forEach(
    (b) => (b.onclick = () => ((state.page = Number(b.dataset.p)), load())),
  );
}

// Qidiruv / filtr maydonlari
function filters(html) {
  toolbar.innerHTML = html;
  $$('[data-f]', toolbar).forEach((el) => {
    el.value = state.filters[el.dataset.f] ?? '';
    const apply = () => {
      state.filters[el.dataset.f] = el.value.trim();
      state.page = 1;
      load();
    };
    el.oninput = el.tagName === 'SELECT' ? apply : debounce(apply, 350);
  });
}

function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

async function act(fn, ok) {
  try {
    await fn();
    if (ok) toast(ok);
    await load();
  } catch (e) {
    toast(e.message, true);
  }
}

// ---------- Kirish ----------

function showLogin() {
  $('#app').hidden = true;
  $('#login-wrap').hidden = false;
  $('#l-email').focus();
}

$('#login').onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  $('#login-error').textContent = '';
  try {
    await api.signIn('/auth/signin', data);
    start();
  } catch (ex) {
    $('#login-error').textContent = ex.message;
  }
};

$('#logout').onclick = async () => {
  await api.signOut();
  showLogin();
};

async function start() {
  $('#login-wrap').hidden = true;
  $('#app').hidden = false;
  const me = (await api.get('/users/me')).data;
  $('#me').textContent = `${me.email} · ${ROLE[me.role]}`;
  route();
}

// ---------- Bo'limlar ----------

const TABS = {
  stats: ['Statistika', loadStats],
  map: ['Xarita', loadMap],
  cars: ['Mashinalar', loadCars],
  rides: ['Sayrlar', loadRides],
  tariffs: ['Paketlar', loadTariffs],
  zones: ['Parkovka hududlari', loadZones],
  promos: ['Promokodlar', loadPromos],
  reviews: ['Sharhlar', loadReviews],
  payments: ["Karta to'lovlari", loadPayments],
  users: ['Mijozlar va adminlar', loadUsers],
};

function route() {
  const tab = location.hash.slice(1);
  state.tab = TABS[tab] ? tab : 'stats';
  state.page = 1;
  state.filters = {};
  toolbar.innerHTML = '';
  pager.innerHTML = '';
  $('#title').textContent = TABS[state.tab][0];
  $$('#tabs a').forEach((a) =>
    a.classList.toggle('on', a.dataset.tab === state.tab),
  );
  load();
}
window.addEventListener('hashchange', route);

async function load() {
  try {
    await TABS[state.tab][1]();
  } catch (e) {
    view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`;
  }
  refreshOpenCount();
}

async function refreshOpenCount() {
  try {
    const r = await api.get('/admin/rides?limit=1&status=active');
    const p = await api.get('/admin/rides?limit=1&status=paused');
    const n = r.totalElements + p.totalElements;
    const el = $('#open-count');
    el.textContent = n;
    el.hidden = !n;
  } catch {
    /* muhim emas */
  }
}

// ---------- Statistika ----------

async function loadStats() {
  const s = (await api.get('/admin/stats')).data;
  const sc = s.cars;
  const total = Object.values(sc).reduce((a, b) => a + b, 0);
  const card = (label, value, cls = '') =>
    `<div class="card stat ${cls}"><span>${label}</span><b>${value}</b></div>`;
  view.innerHTML = `
    <div class="stats">
      ${card('Bugungi tushum', money(s.today_revenue), 'accent')}
      ${card('Bugungi sayrlar', s.rides_today)}
      ${card('Hozir yo‘lda', s.rides_open)}
      ${card('Mijozlar', s.users)}
      ${card('Jami tushum', money(s.revenue))}
      ${card('Jami sayrlar', s.rides_finished)}
    </div>
    <h3 class="section-title">Mashinalar · ${total} ta</h3>
    <div class="stats">
      ${Object.entries(CAR_STATUS)
        .map(([k, v]) => card(badge(v[0], v[1]), sc[k] ?? 0))
        .join('')}
    </div>
    ${s.payment_demo ? '<p class="small muted" style="margin-top:18px">⚠ To‘lov DEMO rejimda: mijozlar hamyonni o‘zi to‘ldiryapti (PAYMENT_DEMO).</p>' : ''}
    <h3 class="section-title">To‘lov</h3>
    <div class="card stack">
      <div class="row between">
        <span>Karta orqali to‘lov: ${
          s.card_providers?.length
            ? s.card_providers
                .map((p) => badge(PROVIDER_NAME[p] ?? p, 'ok'))
                .join(' ')
            : badge('ulanmagan', 'warn')
        }</span>
        <button class="btn small dark" id="quick-bal">💰 Balans to‘ldirish</button>
      </div>
      ${
        s.card_providers?.length
          ? ''
          : '<p class="small muted">Mijoz kartasini ulashi uchun Payme, Click yoki Uzum merchant kalitlari serverga qo‘yilishi kerak. Ungacha mijoz pulni sizga naqd/o‘tkazma bilan beradi, siz shu tugma bilan hamyonini to‘ldirasiz.</p>'
      }
    </div>`;
  $('#quick-bal').onclick = quickBalance;
}

const PROVIDER_NAME = { payme: 'Payme', click: 'Click', uzum: 'Uzum' };

// ---------- Xarita ----------

let adminMap = null;
async function loadMap() {
  view.innerHTML = `
    <div class="legend" style="margin-bottom:10px">
      ${Object.values(CAR_STATUS)
        .map(
          (v) =>
            `<span><i style="background:${pinColor(v[2])}"></i>${v[0]}</span>`,
        )
        .join('')}
      <span>🎠 — o‘yin maydoni</span>
      <span class="grow"></span><span>Xaritaga bosing: shu joyga mashina yoki hudud qo‘shish</span>
    </div>
    <div id="admin-map" class="admin-map"></div>`;
  adminMap?.remove();
  adminMap = createMap($('#admin-map'));
  const [cars, zones] = await Promise.all([
    api.get('/admin/cars?limit=100'),
    api.get('/admin/zones'),
  ]);

  for (const z of zones.data) {
    L.circle([z.lat, z.lng], {
      radius: z.radius_m,
      color: z.is_active ? '#19c35a' : '#9aa39c',
      weight: 2,
      fillOpacity: 0.08,
      dashArray: '6 6',
    })
      .bindTooltip('🎠 ' + z.name + (z.is_active ? '' : ' (o‘chiq)'))
      .on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        zoneForm(z);
      })
      .addTo(adminMap);
  }
  const points = [];
  for (const s of cars.data) {
    points.push([s.lat, s.lng]);
    L.marker([s.lat, s.lng], { icon: pinIcon(CAR_STATUS[s.status]?.[2]) })
      .bindTooltip(`${s.code} · ${s.battery}% · ${CAR_STATUS[s.status]?.[0]}`)
      .on('click', () => carForm(s))
      .addTo(adminMap);
  }
  if (points.length)
    adminMap.fitBounds(points, { padding: [40, 40], maxZoom: 16 });

  adminMap.on('click', (e) => {
    const { lat, lng } = e.latlng;
    L.popup()
      .setLatLng(e.latlng)
      .setContent(
        `<div class="row"><button class="btn small" id="m-add-s">🚗 Mashina</button><button class="btn small" id="m-add-z">🎠 Maydon</button></div>`,
      )
      .openOn(adminMap);
    $('#m-add-s').onclick = () => carForm(null, { lat, lng });
    $('#m-add-z').onclick = () => zoneForm(null, { lat, lng });
  });
}

function pinColor(cls) {
  return {
    '': '#19c35a',
    info: '#2563eb',
    sel: '#101511',
    bad: '#d63b3b',
    grey: '#9aa39c',
  }[cls ?? ''];
}

// ---------- Mashinalar ----------

async function loadCars() {
  if (!toolbar.innerHTML) {
    filters(`
      <input data-f="search" placeholder="Kod bo‘yicha qidirish" aria-label="Qidirish">
      <select data-f="status" aria-label="Holat"><option value="">Barcha holatlar</option>${options(CAR_STATUS)}</select>
      <select data-f="battery_below" aria-label="Zaryad"><option value="">Har qanday zaryad</option><option value="20">20% dan kam</option><option value="50">50% dan kam</option></select>
      <button class="btn small dark" id="add-car">+ Mashina</button>`);
    $('#add-car').onclick = () => carForm();
  }
  const res = await api.get(
    `/admin/cars?${qs({ page: state.page, limit: PAGE, ...state.filters })}`,
  );
  view.innerHTML = table(
    ['Kod', 'Model', 'Holat', 'Zaryad', 'Joylashuv', 'Oxirgi signal', ''],
    res.data.map(
      (s) => `<tr>
        <td class="mono"><b>${esc(s.code)}</b></td>
        <td>${esc(s.model)}</td>
        <td>${sBadge(CAR_STATUS, s.status)}</td>
        <td>${batteryHtml(s.battery)}</td>
        <td class="small mono"><a href="https://maps.google.com/?q=${s.lat},${s.lng}" target="_blank" rel="noopener">${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</a></td>
        <td class="small muted">${s.last_seen_at ? dateTime(s.last_seen_at) : '—'}</td>
        <td class="actions"><button class="btn small" data-edit="${s.id}">Tahrirlash</button></td>
      </tr>`,
    ),
  );
  $$('[data-edit]', view).forEach(
    (b) =>
      (b.onclick = () =>
        carForm(res.data.find((s) => s.id === b.dataset.edit))),
  );
  renderPager(res);
}

function carForm(s, at) {
  const edit = Boolean(s);
  const pos = s ?? at ?? { lat: TASHKENT[0], lng: TASHKENT[1] };
  const statusField =
    edit && s.status !== 'in_ride' && s.status !== 'reserved'
      ? `<div class="field"><label for="s-status">Holat</label><select id="s-status" name="status">
           ${options({ available: 'Bo‘sh', maintenance: 'Ta’mirda', offline: 'O‘chiq' }, s.status)}</select></div>`
      : edit
        ? `<p class="small muted">Holat: ${sBadge(CAR_STATUS, s.status)} — tizim boshqaradi</p>`
        : '';
  modal(
    `<div class="row between"><h2>${edit ? 'Mashina ' + esc(s.code) : 'Yangi mashina'}</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <form class="stack">
       <div class="grid2">
         <div class="field"><label for="s-code">Kod (QR)</label><input id="s-code" name="code" value="${esc(s?.code ?? '')}" required maxlength="20" placeholder="BM-0010" style="text-transform:uppercase"></div>
         <div class="field"><label for="s-model">Model</label><input id="s-model" name="model" value="${esc(s?.model ?? 'Jip 12V')}" maxlength="60"></div>
       </div>
       <div class="grid2">
         <div class="field"><label for="s-lat">Kenglik (lat)</label><input id="s-lat" name="lat" type="number" step="any" value="${pos.lat.toFixed(6)}" required></div>
         <div class="field"><label for="s-lng">Uzunlik (lng)</label><input id="s-lng" name="lng" type="number" step="any" value="${pos.lng.toFixed(6)}" required></div>
       </div>
       <div class="field"><label for="s-bat">Zaryad (%)</label><input id="s-bat" name="battery" type="number" min="0" max="100" value="${s?.battery ?? 100}" required></div>
       ${statusField}
       <p class="error"></p>
       <div class="row">
         ${edit ? '<button type="button" class="btn danger" id="s-del">O‘chirish</button>' : ''}
         <span class="grow"></span>
         <button class="btn dark">${edit ? 'Saqlash' : 'Qo‘shish'}</button>
       </div>
     </form>`,
    async (d) => {
      const body = {
        code: d.code,
        model: d.model,
        lat: Number(d.lat),
        lng: Number(d.lng),
        battery: Number(d.battery),
      };
      if (d.status) body.status = d.status;
      if (edit) await api.patch('/admin/cars/' + s.id, body);
      else await api.post('/admin/cars', body);
      toast('Saqlandi');
      load();
    },
  );
  if (edit) {
    $('#s-del').onclick = () => {
      if (
        !confirm(
          `${s.code} o‘chirilsinmi? Sayrlar tarixi bo‘lsa, o‘chmaydi — "O‘chiq" holatiga o‘tkazing.`,
        )
      )
        return;
      act(() => api.del('/admin/cars/' + s.id), 'O‘chirildi').then(
        () => ($('#modal').hidden = true),
      );
    };
  }
}

// ---------- Sayrlar ----------

async function loadRides() {
  if (!toolbar.innerHTML) {
    filters(`
      <input data-f="search" placeholder="Mijoz ismi yoki email" aria-label="Qidirish">
      <select data-f="status" aria-label="Holat"><option value="">Barchasi</option>${options(RIDE_STATUS)}</select>`);
  }
  const res = await api.get(
    `/admin/rides?${qs({ page: state.page, limit: PAGE, ...state.filters })}`,
  );
  view.innerHTML = table(
    [
      'Boshlangan',
      'Mijoz',
      'Mashina',
      'Holat',
      'Paket / qoldi',
      'Masofa',
      'To‘landi',
      '',
    ],
    res.data.map((r) => {
      const open = r.status !== 'finished';
      const left = Math.max(
        0,
        Math.ceil((new Date(r.ends_at).getTime() - Date.now()) / 60_000),
      );
      const minutes =
        `${r.minutes} daq` +
        (r.extensions ? ` (+${r.extensions})` : '') +
        (open
          ? ` · ${left} daq qoldi`
          : FINISH[r.finish_reason]
            ? ` · ${FINISH[r.finish_reason]}`
            : '');
      return `<tr>
        <td class="small">${dateTime(r.started_at)}</td>
        <td><b>${esc(r.user?.full_name)}</b><div class="small muted">${esc(r.user?.email)}${r.user?.phone ? ' · ' + esc(r.user.phone) : ''}</div></td>
        <td class="mono">${esc(r.car?.code)}</td>
        <td>${sBadge(RIDE_STATUS, r.status)}${r.admin_note ? `<div class="small muted" title="${esc(r.admin_note)}">admin tugatgan</div>` : ''}</td>
        <td class="small">${minutes}</td>
        <td class="small">${meters(r.distance_m)}</td>
        <td class="num"><b>${money(r.cost)}</b></td>
        <td class="actions">${open ? `<button class="btn small danger" data-finish="${r.id}">⏹ O‘chirish</button>` : ''}</td>
      </tr>`;
    }),
  );
  $$('[data-finish]', view).forEach(
    (b) =>
      (b.onclick = () =>
        modal(
          `<h2>Mashinani darhol o‘chirish</h2>
           <p class="small muted">Sayr tugaydi, mashina keyingi signalda (3 soniya ichida) o‘chadi. Pul avtomatik qaytarilmaydi — kerak bo‘lsa “Foydalanuvchilar” bo‘limida balansga qo‘shing.</p>
           <form class="stack">
             <div class="field"><label for="f-note">Sabab</label><textarea id="f-note" name="note" required minlength="2" maxlength="200"></textarea></div>
             <p class="error"></p>
             <div class="row"><button type="button" class="btn" data-close>Bekor</button><span class="grow"></span><button class="btn danger fill">Tugatish</button></div>
           </form>`,
          async (d) => {
            await api.patch(`/admin/rides/${b.dataset.finish}/finish`, {
              note: d.note,
            });
            toast('Sayr tugatildi');
            load();
          },
        )),
  );
  renderPager(res);
}

// ---------- Karta to'lovlari ----------
// "Kutilmoqda" — to'lov tizimi hali aniq javob bermagan. "Qayta tekshirish"
// holatni Payme/Click/Uzum'dan so'raydi; to'langan bo'lsa hamyonga tushadi.

async function loadPayments() {
  if (!toolbar.innerHTML) {
    filters(
      `<select data-f="status" aria-label="Holat"><option value="">Barchasi</option>${options(PAY_STATUS)}</select>`,
    );
  }
  const res = await api.get(
    `/admin/card-payments?${qs({ page: state.page, limit: PAGE, ...state.filters })}`,
  );
  view.innerHTML = table(
    ['Vaqt', 'Mijoz', 'Karta', 'Summa', 'Holat', ''],
    res.data.map(
      (p) => `<tr>
        <td class="small">${dateTime(p.created_at)}</td>
        <td><b>${esc(p.user?.full_name)}</b><div class="small muted">${esc(p.user?.email)}</div></td>
        <td class="small">${PROVIDER[p.provider] ?? esc(p.provider)} <span class="mono">${esc(p.card_masked)}</span>${p.external_id ? `<div class="small muted mono">${esc(p.external_id)}</div>` : ''}</td>
        <td class="num"><b>${money(p.amount)}</b></td>
        <td>${sBadge(PAY_STATUS, p.status)}${p.error ? `<div class="small muted">${esc(p.error)}</div>` : ''}</td>
        <td class="actions">${p.status === 'pending' ? `<button class="btn small" data-recheck="${p.id}">Qayta tekshirish</button>` : ''}</td>
      </tr>`,
    ),
  );
  $$('[data-recheck]', view).forEach(
    (b) =>
      (b.onclick = () =>
        act(
          () => api.post(`/admin/card-payments/${b.dataset.recheck}/recheck`),
          'Tekshirildi',
        )),
  );
  renderPager(res);
}

// ---------- Vaqt paketlari ----------

async function loadTariffs() {
  toolbar.innerHTML =
    '<button class="btn small dark" id="add-tariff">+ Paket</button>';
  $('#add-tariff').onclick = () => tariffForm();
  const res = await api.get('/admin/tariffs');
  view.innerHTML =
    table(
      ['Nomi', 'Daqiqa', 'Narx', '1 daqiqasi', 'Holat', ''],
      res.data.map(
        (t) => `<tr>
          <td><b>${esc(t.name)}</b></td>
          <td class="num">${t.minutes}</td>
          <td class="num"><b>${money(t.price)}</b></td>
          <td class="num small muted">${money(Math.round(t.price / t.minutes))}</td>
          <td>${t.is_active ? badge('Sotuvda', 'ok') : badge('Yopiq')}</td>
          <td class="actions">
            <button class="btn small" data-toggle="${t.id}" data-on="${t.is_active}">${t.is_active ? 'Yopish' : 'Ochish'}</button>
            <button class="btn small" data-edit="${t.id}">Tahrirlash</button>
          </td>
        </tr>`,
      ),
    ) +
    '<p class="small muted" style="margin-top:12px">Ota-ona paketni tanlab oldindan to‘laydi, vaqt tugaganda mashina o‘zi o‘chadi. Narx o‘zgarsa, boshlangan sayrlarga ta’sir qilmaydi.</p>';
  $$('[data-toggle]', view).forEach(
    (b) =>
      (b.onclick = () =>
        act(
          () =>
            api.patch(`/admin/tariffs/${b.dataset.toggle}`, {
              is_active: b.dataset.on !== 'true',
            }),
          'Saqlandi',
        )),
  );
  $$('[data-edit]', view).forEach(
    (b) =>
      (b.onclick = () =>
        tariffForm(res.data.find((t) => t.id === b.dataset.edit))),
  );
}

function tariffForm(t) {
  modal(
    `<div class="row between"><h2>${t ? 'Paketni tahrirlash' : 'Yangi paket'}</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <form class="stack">
       <div class="field"><label for="t-name">Nomi</label><input id="t-name" name="name" value="${esc(t?.name ?? '')}" placeholder="10 daqiqa" required minlength="2" maxlength="60"></div>
       <div class="grid2">
         <div class="field"><label for="t-min">Daqiqa</label><input id="t-min" name="minutes" type="number" min="1" max="120" value="${t?.minutes ?? 10}" required></div>
         <div class="field"><label for="t-price">Narx (so‘m)</label><input id="t-price" name="price" type="number" min="0" value="${t?.price ?? 25000}" required></div>
       </div>
       <p class="error"></p>
       <button class="btn dark block">Saqlash</button>
     </form>`,
    async (d) => {
      const body = { name: d.name, minutes: +d.minutes, price: +d.price };
      if (t) await api.patch('/admin/tariffs/' + t.id, body);
      else await api.post('/admin/tariffs', body);
      toast('Saqlandi');
      load();
    },
  );
}

// ---------- Hududlar ----------

async function loadZones() {
  toolbar.innerHTML =
    '<a class="btn small" href="#map">Xaritada qo‘shish</a><button class="btn small dark" id="add-zone">+ Hudud</button>';
  $('#add-zone').onclick = () => zoneForm();
  const res = await api.get('/admin/zones');
  view.innerHTML =
    table(
      ['Nomi', 'Markaz', 'Radius', 'Holat', ''],
      res.data.map(
        (z) => `<tr>
          <td><b>${esc(z.name)}</b></td>
          <td class="small mono"><a href="https://maps.google.com/?q=${z.lat},${z.lng}" target="_blank" rel="noopener">${z.lat.toFixed(5)}, ${z.lng.toFixed(5)}</a></td>
          <td>${meters(z.radius_m)}</td>
          <td>${z.is_active ? badge('Faol', 'ok') : badge('O‘chiq')}</td>
          <td class="actions"><button class="btn small" data-edit="${z.id}">Tahrirlash</button></td>
        </tr>`,
      ),
      'Hudud yo‘q — mijozlar mashinani istalgan joyda qoldira oladi',
    ) +
    '<p class="small muted" style="margin-top:12px">O‘yin maydonlari ota-onalar ilovasidagi xaritada ko‘rsatiladi.</p>';
  $$('[data-edit]', view).forEach(
    (b) =>
      (b.onclick = () =>
        zoneForm(res.data.find((z) => z.id === b.dataset.edit))),
  );
}

function zoneForm(z, at) {
  const pos = z ?? at ?? { lat: TASHKENT[0], lng: TASHKENT[1] };
  modal(
    `<div class="row between"><h2>${z ? 'Hududni tahrirlash' : 'Yangi o‘yin maydoni'}</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <form class="stack">
       <div class="field"><label for="z-name">Nomi</label><input id="z-name" name="name" value="${esc(z?.name ?? '')}" required minlength="2" maxlength="80" placeholder="Amir Temur xiyoboni"></div>
       <div class="grid2">
         <div class="field"><label for="z-lat">Kenglik (lat)</label><input id="z-lat" name="lat" type="number" step="any" value="${pos.lat.toFixed(6)}" required></div>
         <div class="field"><label for="z-lng">Uzunlik (lng)</label><input id="z-lng" name="lng" type="number" step="any" value="${pos.lng.toFixed(6)}" required></div>
       </div>
       <div class="field"><label for="z-r">Radius (metr)</label><input id="z-r" name="radius_m" type="number" min="10" max="20000" value="${z?.radius_m ?? 150}" required></div>
       <label class="row small"><input type="checkbox" name="is_active" style="width:auto;min-height:0" ${z?.is_active === false ? '' : 'checked'}> Faol</label>
       <p class="error"></p>
       <div class="row">
         ${z ? '<button type="button" class="btn danger" id="z-del">O‘chirish</button>' : ''}
         <span class="grow"></span>
         <button class="btn dark">Saqlash</button>
       </div>
     </form>`,
    async (d) => {
      const body = {
        name: d.name,
        lat: +d.lat,
        lng: +d.lng,
        radius_m: +d.radius_m,
        is_active: d.is_active === 'on',
      };
      if (z) await api.patch('/admin/zones/' + z.id, body);
      else await api.post('/admin/zones', body);
      toast('Saqlandi');
      load();
    },
  );
  if (z) {
    $('#z-del').onclick = () => {
      if (!confirm(`"${z.name}" o‘chirilsinmi?`)) return;
      act(() => api.del('/admin/zones/' + z.id), 'O‘chirildi').then(
        () => ($('#modal').hidden = true),
      );
    };
  }
}

// ---------- Promokodlar ----------

async function loadPromos() {
  toolbar.innerHTML =
    '<button class="btn small dark" id="add-promo">+ Promokod</button>';
  $('#add-promo').onclick = () => promoForm();
  const res = await api.get(
    `/admin/promos?${qs({ page: state.page, limit: PAGE })}`,
  );
  view.innerHTML = table(
    ['Kod', 'Bonus', 'Ishlatilgan', 'Muddati', 'Holat', ''],
    res.data.map((p) => {
      const expired = p.expires_at && new Date(p.expires_at) < new Date();
      const full = p.max_uses != null && p.used_count >= p.max_uses;
      const st = !p.is_active
        ? badge('O‘chiq')
        : expired
          ? badge('Muddati o‘tgan', 'bad')
          : full
            ? badge('Tugagan', 'warn')
            : badge('Faol', 'ok');
      return `<tr>
        <td class="mono"><b>${esc(p.code)}</b></td>
        <td class="num">${money(p.amount)}</td>
        <td class="num">${p.used_count} / ${p.max_uses ?? '∞'}</td>
        <td class="small">${p.expires_at ? dateTime(p.expires_at) : 'cheksiz'}</td>
        <td>${st}</td>
        <td class="actions">
          <button class="btn small" data-toggle="${p.id}">${p.is_active ? 'O‘chirish' : 'Yoqish'}</button>
          <button class="btn small danger" data-del="${p.id}" aria-label="O‘chirib tashlash">✕</button>
        </td>
      </tr>`;
    }),
    'Promokod yo‘q. Reklama kampaniyasi uchun yarating.',
  );
  $$('[data-toggle]', view).forEach((b) => {
    const p = res.data.find((x) => x.id === b.dataset.toggle);
    b.onclick = () =>
      act(
        () => api.patch('/admin/promos/' + p.id, { is_active: !p.is_active }),
        'Saqlandi',
      );
  });
  $$('[data-del]', view).forEach(
    (b) =>
      (b.onclick = () =>
        confirm('Promokod butunlay o‘chirilsinmi?') &&
        act(() => api.del('/admin/promos/' + b.dataset.del), 'O‘chirildi')),
  );
  renderPager(res);
}

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

async function loadReviews() {
  toolbar.innerHTML = '';
  const res = await api.get(
    `/admin/reviews?${qs({ page: state.page, limit: PAGE })}`,
  );
  const s = res.summary;
  toolbar.innerHTML = `<span class="small muted">O‘rtacha baho: <b>${s.average ?? '—'}</b> ⭐ · saytdagi sharhlar: <b>${s.count}</b></span>`;
  view.innerHTML = table(
    ['Baho', 'Izoh', 'Ota-ona', 'Mashina', 'Sana', 'Holat', ''],
    res.data.map(
      (r) => `<tr>
        <td style="color:#e8a400;white-space:nowrap" aria-label="${r.rating} yulduz">${stars(r.rating)}</td>
        <td>${r.comment ? esc(r.comment) : '<span class="muted">—</span>'}</td>
        <td class="small">${esc(r.user?.full_name ?? '')}<br><span class="muted">${esc(r.user?.email ?? '')}</span></td>
        <td class="mono">${esc(r.car ?? '')}</td>
        <td class="small">${dateTime(r.created_at)}</td>
        <td>${r.is_hidden ? badge('Yashirin') : badge('Saytda', 'ok')}</td>
        <td class="actions">
          <button class="btn small" data-hide="${r.id}">${r.is_hidden ? 'Ko‘rsatish' : 'Yashirish'}</button>
          <button class="btn small danger" data-del="${r.id}" aria-label="O‘chirib tashlash">✕</button>
        </td>
      </tr>`,
    ),
    'Hali sharh yo‘q. Ota-onalar sayr tugagach baho qoldiradi.',
  );
  $$('[data-hide]', view).forEach((b) => {
    const r = res.data.find((x) => x.id === b.dataset.hide);
    b.onclick = () =>
      act(
        () => api.patch('/admin/reviews/' + r.id, { is_hidden: !r.is_hidden }),
        'Saqlandi',
      );
  });
  $$('[data-del]', view).forEach(
    (b) =>
      (b.onclick = () =>
        confirm('Sharh butunlay o‘chirilsinmi?') &&
        act(() => api.del('/admin/reviews/' + b.dataset.del), 'O‘chirildi')),
  );
  renderPager(res);
}

function promoForm() {
  modal(
    `<div class="row between"><h2>Yangi promokod</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <form class="stack">
       <div class="field"><label for="p-code">Kod</label><input id="p-code" name="code" required maxlength="30" placeholder="RUSH2026" style="text-transform:uppercase"></div>
       <div class="field"><label for="p-amt">Bonus (so‘m)</label><input id="p-amt" name="amount" type="number" min="100" max="1000000" value="10000" required></div>
       <div class="grid2">
         <div class="field"><label for="p-max">Necha kishi (bo‘sh — cheksiz)</label><input id="p-max" name="max_uses" type="number" min="1"></div>
         <div class="field"><label for="p-exp">Tugash sanasi</label><input id="p-exp" name="expires_at" type="date"></div>
       </div>
       <p class="error"></p>
       <button class="btn dark block">Yaratish</button>
     </form>`,
    async (d) => {
      const body = { code: d.code, amount: +d.amount };
      if (d.max_uses) body.max_uses = +d.max_uses;
      if (d.expires_at)
        body.expires_at = new Date(d.expires_at + 'T23:59:59').toISOString();
      await api.post('/admin/promos', body);
      toast('Promokod yaratildi');
      load();
    },
  );
}

// ---------- Mijozlar ----------

async function loadUsers() {
  if (!toolbar.innerHTML) {
    filters(`
      <input data-f="search" placeholder="Ism, email yoki telefon" aria-label="Qidirish">
      <select data-f="role" aria-label="Rol"><option value="">Barcha rollar</option>${options(ROLE)}</select>
      <button class="btn small primary" id="quick-bal">💰 Balans to‘ldirish</button>
      ${api.state.role === 'superAdmin' ? '<button class="btn small dark" id="add-admin">+ Admin</button>' : ''}`);
    $('#add-admin')?.addEventListener('click', adminForm);
    $('#quick-bal').addEventListener('click', quickBalance);
  }
  const res = await api.get(
    `/admin/users?${qs({ page: state.page, limit: PAGE, ...state.filters })}`,
  );
  view.innerHTML = table(
    ['Ism', 'Aloqa', 'Rol', 'Balans', 'Holat', "Ro'yxatdan o'tgan", ''],
    res.data.map(
      (u) => `<tr>
        <td><b>${esc(u.full_name)}</b></td>
        <td class="small">${esc(u.email)}${u.phone ? '<div class="muted">' + esc(u.phone) + '</div>' : ''}</td>
        <td>${badge(ROLE[u.role], u.role === 'user' ? '' : 'info')}</td>
        <td class="num" style="${u.balance < 0 ? 'color:var(--bad)' : ''}">${money(u.balance)}</td>
        <td>${u.is_active ? badge('Faol', 'ok') : badge('Bloklangan', 'bad')}</td>
        <td class="small muted">${dateTime(u.created_at)}</td>
        <td class="actions">${
          u.role === 'superAdmin'
            ? ''
            : `<button class="btn small" data-bal="${u.id}">Balans</button>
               <button class="btn small ${u.is_active ? 'danger' : ''}" data-block="${u.id}">${u.is_active ? 'Bloklash' : 'Ochish'}</button>`
        }</td>
      </tr>`,
    ),
  );
  $$('[data-block]', view).forEach((b) => {
    const u = res.data.find((x) => x.id === b.dataset.block);
    b.onclick = () =>
      act(
        () => api.patch('/admin/users/' + u.id, { is_active: !u.is_active }),
        u.is_active ? 'Bloklandi' : 'Blokdan chiqarildi',
      );
  });
  $$('[data-bal]', view).forEach(
    (b) =>
      (b.onclick = () =>
        balanceForm(res.data.find((x) => x.id === b.dataset.bal))),
  );
  renderPager(res);
}

function balanceForm(u) {
  modal(
    `<div class="row between"><h2>Balans: ${esc(u.full_name)}</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <p class="small muted">${esc(u.email)}${u.phone ? ' · ' + esc(u.phone) : ''}</p>
     <p>Hozir: <b>${money(u.balance)}</b></p>
     <form class="stack">
       <div class="row">${[10_000, 20_000, 50_000, 100_000]
         .map(
           (n) =>
             `<button type="button" class="btn small grow" data-amt="${n}">+${n / 1000}k</button>`,
         )
         .join('')}</div>
       <div class="field"><label for="b-amt">Summa (so‘m). Manfiy bo‘lsa — yechiladi</label><input id="b-amt" name="amount" type="number" required value="20000" placeholder="10000 yoki -5000"></div>
       <div class="field"><label for="b-note">Izoh (mijoz tarixida ko‘rinadi)</label><input id="b-note" name="note" required minlength="2" maxlength="200" value="Naqd to‘lov qabul qilindi"></div>
       <p class="error"></p>
       <button class="btn dark block">Saqlash</button>
     </form>`,
    async (d) => {
      const r = await api.post(`/admin/users/${u.id}/balance`, {
        amount: Number(d.amount),
        note: d.note,
      });
      toast('Yangi balans: ' + money(r.data.balance));
      load();
    },
  );
  $$('#modal [data-amt]').forEach(
    (b) => (b.onclick = () => ($('#b-amt').value = b.dataset.amt)),
  );
}

// Mijozni email/telefon/ism bo'yicha topib, darhol balansini to'ldirish
function quickBalance() {
  modal(
    `<div class="row between"><h2>💰 Balans to‘ldirish</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <div class="field"><label for="qb-q">Mijoz: telefon, email yoki ism</label><input id="qb-q" placeholder="+99890... yoki ali@mail.uz" autocomplete="off"></div>
     <div id="qb-list" class="stack"><p class="small muted">Kamida 2 ta belgi yozing</p></div>`,
  );
  const input = $('#qb-q');
  const list = $('#qb-list');
  input.focus();
  let timer;
  let seq = 0;
  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = input.value.trim();
      if (q.length < 2) {
        list.innerHTML = '<p class="small muted">Kamida 2 ta belgi yozing</p>';
        return;
      }
      const my = ++seq;
      try {
        const res = await api.get(
          `/admin/users?${qs({ search: q, role: 'user', limit: 8, page: 1 })}`,
        );
        if (my !== seq || !list.isConnected) return;
        list.innerHTML = res.data.length
          ? res.data
              .map(
                (
                  u,
                ) => `<button type="button" class="btn block" data-pick="${u.id}" style="justify-content:space-between;display:flex">
                  <span style="text-align:left"><b>${esc(u.full_name)}</b><br><span class="small muted">${esc(u.phone ?? u.email)}</span></span>
                  <span class="num">${money(u.balance)}</span></button>`,
              )
              .join('')
          : '<p class="small muted">Topilmadi</p>';
        $$('[data-pick]', list).forEach(
          (b) =>
            (b.onclick = () =>
              balanceForm(res.data.find((x) => x.id === b.dataset.pick))),
        );
      } catch (e) {
        if (list.isConnected)
          list.innerHTML = `<p class="error">${esc(e.message)}</p>`;
      }
    }, 250);
  };
}

function adminForm() {
  modal(
    `<div class="row between"><h2>Yangi admin</h2><button class="btn small ghost" data-close aria-label="Yopish">✕</button></div>
     <form class="stack">
       <div class="field"><label for="a-name">Ism</label><input id="a-name" name="full_name" required minlength="2" maxlength="80"></div>
       <div class="field"><label for="a-email">Email</label><input id="a-email" name="email" type="email" required></div>
       <div class="field"><label for="a-pass">Parol</label><input id="a-pass" name="password" type="password" required autocomplete="new-password">
         <span class="small muted">Kamida 8 belgi: katta va kichik harf, raqam, belgi</span></div>
       <p class="error"></p>
       <button class="btn dark block">Yaratish</button>
     </form>`,
    async (d) => {
      await api.post('/admin/users', { ...d, role: 'admin' });
      toast('Admin yaratildi');
      load();
    },
  );
}

// ---------- Ishga tushish ----------

// /admin har ochilganda (yoki yangilanganda) email va parol so'raladi:
// eski sessiya (cookie) bilan avtomatik kirilmaydi. Kirilgandan keyin
// sahifa ochiq turgan paytda token o'zi yangilanadi.
showLogin();

// Ochiq sayrlar soni va statistika har 30 soniyada yangilanadi
setInterval(() => {
  if (document.hidden || $('#app').hidden || !$('#modal').hidden) return;
  if (state.tab === 'stats' || state.tab === 'rides') load();
  else refreshOpenCount();
}, 30_000);

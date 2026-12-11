'use strict';

// Mijoz ilovasi va admin panel uchun umumiy yordamchilar.
// Access token faqat xotirada (15 daqiqa), refresh token httpOnly cookie'da.

const API = '/api/v1';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );

const money = (n) => Number(n || 0).toLocaleString('ru-RU') + " so'm";
const dateTime = (d) =>
  d
    ? new Date(d).toLocaleString('ru-RU', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '';
const meters = (m) =>
  m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
const clock = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${m}:${s}` : `${m}:${s}`;
};

function batteryHtml(pct) {
  const color = pct < 15 ? 'var(--bad)' : pct < 40 ? 'var(--warn)' : '#0b7a36';
  return `<span class="battery" style="color:${color}"><i><b style="width:calc(${pct}% - 2px)"></b></i>${pct}%</span>`;
}

function badge(text, cls = '') {
  return `<span class="badge ${cls}">${esc(text)}</span>`;
}

let toastTimer;
function toast(text, bad = false) {
  const el = $('#toast');
  el.textContent = text;
  el.className = 'toast' + (bad ? ' bad' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3500);
}

// Modal oyna: html ichida <form> bo'lsa, submit -> onSubmit(FormData obyekti)
function modal(html, onSubmit) {
  const box = $('#modal');
  box.innerHTML = `<div class="card stack" role="dialog" aria-modal="true">${html}</div>`;
  box.hidden = false;
  const close = () => {
    box.hidden = true;
    box.innerHTML = '';
  };
  box.onclick = (e) => {
    if (e.target === box || e.target.closest('[data-close]')) close();
  };
  const form = $('form', box);
  if (form && onSubmit) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit], button:not([type])', form);
      const err = $('.error', form);
      if (err) err.textContent = '';
      if (btn) btn.disabled = true;
      try {
        const done = await onSubmit(Object.fromEntries(new FormData(form)));
        if (done !== false) close();
      } catch (ex) {
        if (err) err.textContent = ex.message;
        else toast(ex.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    };
  }
  $('input, select, textarea', box)?.focus();
  return close;
}

// Bir xil API mijozi. onLogout: token yangilanmasa chaqiriladi.
function createApi({ onLogout, acceptRole = () => true }) {
  const state = { token: null, role: null };

  async function raw(path, { method = 'GET', body } = {}) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    const res = await fetch(API + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  }

  // Sahifa ochilganda yoki token tugaganda: cookie'dagi refresh token orqali
  async function refresh() {
    const r = await raw('/auth/token', { method: 'POST' });
    if (!r.ok || !acceptRole(r.json.data?.role)) return false;
    state.token = r.json.data.token;
    state.role = r.json.data.role;
    return true;
  }

  async function call(path, opts) {
    let r = await raw(path, opts);
    if (r.status === 401 && state.token && (await refresh()))
      r = await raw(path, opts);
    if (r.status === 401 && state.token) {
      state.token = null;
      onLogout?.();
      throw new Error('Qaytadan kiring');
    }
    if (!r.ok) throw new Error(r.json.error?.message || 'Xatolik yuz berdi');
    return r.json;
  }

  async function signIn(path, body) {
    const r = await raw(path, { method: 'POST', body });
    if (!r.ok) throw new Error(r.json.error?.message || 'Xatolik yuz berdi');
    if (!acceptRole(r.json.data.role)) {
      await raw('/auth/signout', { method: 'POST' });
      throw new Error('Bu akkauntga bu yerda kirish mumkin emas');
    }
    state.token = r.json.data.token;
    state.role = r.json.data.role;
  }

  async function signOut() {
    await raw('/auth/signout', { method: 'POST' }).catch(() => {});
    state.token = null;
    state.role = null;
  }

  return {
    state,
    refresh,
    signIn,
    signOut,
    get: (p) => call(p),
    post: (p, body = {}) => call(p, { method: 'POST', body }),
    patch: (p, body = {}) => call(p, { method: 'PATCH', body }),
    del: (p) => call(p, { method: 'DELETE' }),
  };
}

// Leaflet xaritasi (OpenStreetMap)
const TASHKENT = [41.3111, 69.2797];
function createMap(el, center = TASHKENT, zoom = 15) {
  const map = L.map(el, { zoomControl: false }).setView(center, zoom);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  return map;
}

function pinIcon(cls = '', emoji = '🚗') {
  return L.divIcon({
    className: '',
    html: `<div class="pin ${cls}"><span>${emoji}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
  });
}

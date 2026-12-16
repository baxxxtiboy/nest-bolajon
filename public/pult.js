'use strict';

// Mashina pulti: joystik -> WebSocket (/ws/drive) -> server -> mashinadagi ESP32.
// Barmoq olinsa, oyna yopilsa yoki aloqa sekinlashsa, buyruq 0 bo'ladi.

function createPult({ api, ride, left, action, onClose }) {
  const SEND_MS = 80; // buyruq oralig'i
  const PING_MS = 400;
  const STALE_MS = 1500; // shuncha vaqt javob bo'lmasa haydab bo'lmaydi
  const RETRY_MS = 1200;

  const root = $('#pult');
  const joy = $('#joy');
  const knob = $('#joy-knob');

  let ws = null;
  let opened = false;
  let state = null; // serverdan: { on, remote, online, drive, battery }
  let wantRemote = null; // ochilganda so'raladigan rejim (bir marta)
  let parkedRide = null; // "Men haydayman"da pult yopilgan sayr
  let pingN = 0;
  let pings = new Map();
  let pongAt = 0;
  let rtt = null;
  let retry = null;
  let timers = [];
  let speed = 0.5;
  let pos = { x: 0, y: 0 }; // -1..1, y: + oldinga
  let moving = false;
  let wakeLock = null;
  let problem = ''; // qayta ulanib bo'lmaydigan sabab

  const live = () => ws?.readyState === WebSocket.OPEN;
  const fresh = () => live() && Date.now() - pongAt < STALE_MS;
  const canDrive = () =>
    fresh() && !!state && state.on && state.remote && state.online && state.drive;
  const put = (msg) => live() && ws.send(JSON.stringify(msg));

  // ---------- Ulanish ----------

  async function connect() {
    clearTimeout(retry);
    const r = ride();
    if (!opened || !r || ws) return;
    const mine = {};
    connect.last = mine;
    try {
      // Token eskirgan bo'lsa shu so'rov uni yangilaydi
      await api.get('/rides/' + r.id);
    } catch {
      return again();
    }
    if (!opened || connect.last !== mine || ws) return;

    const sock = new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/drive`,
    );
    ws = sock;
    sock.onopen = () =>
      sock.send(
        JSON.stringify({ t: 'auth', token: api.state.token, ride: r.id }),
      );
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      const m = JSON.parse(e.data);
      if (m.t === 'p') {
        const at = pings.get(m.n);
        pings.delete(m.n);
        pongAt = Date.now();
        if (at) rtt = pongAt - at;
      } else if (m.t === 'state') {
        state = m;
        pongAt = Date.now();
        // Faqat mashina ulangach so'raymiz, aks holda server rad etadi
        if (wantRemote && m.online && m.drive) {
          wantRemote = null;
          put({ t: 'remote', on: true });
        }
        if (!canDrive()) release();
      }
      draw();
    };
    sock.onclose = (e) => {
      if (ws !== sock) return;
      ws = null;
      state = null;
      pings = new Map();
      release();
      if (e.code === 4002) {
        problem = 'Pult boshqa telefonda ochildi';
        draw();
      } else again();
    };
  }

  function again() {
    draw();
    clearTimeout(retry);
    if (opened && ride() && !problem) retry = setTimeout(connect, RETRY_MS);
  }

  function disconnect() {
    clearTimeout(retry);
    const old = ws;
    ws = null;
    state = null;
    old?.close();
  }

  // ---------- Joystik ----------

  function release() {
    const was = moving;
    moving = false;
    pos = { x: 0, y: 0 };
    keys.clear();
    if (was) put({ t: 'd', x: 0, y: 0 });
    knob.style.transform = '';
    joy.classList.remove('on');
  }

  function setPos(x, y) {
    if (!canDrive()) return release();
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    // Markazdagi kichik "o'lik zona": qo'l titrasa mashina yurmaydi
    pos = { x: Math.abs(x) < 0.15 ? 0 : x, y: Math.abs(y) < 0.15 ? 0 : y };
    moving = true;
    joy.classList.add('on');
    const R = joy.clientWidth / 2 - knob.clientWidth / 2;
    knob.style.transform = `translate(${x * R}px, ${-y * R}px)`;
  }

  function fromPointer(e) {
    const b = joy.getBoundingClientRect();
    const R = b.width / 2 - knob.clientWidth / 2;
    setPos(
      (e.clientX - b.left - b.width / 2) / R,
      -(e.clientY - b.top - b.height / 2) / R,
    );
  }

  let pointer = null;
  joy.onpointerdown = (e) => {
    if (pointer !== null) return;
    e.preventDefault();
    if (!canDrive()) return draw();
    pointer = e.pointerId;
    joy.setPointerCapture(e.pointerId);
    navigator.vibrate?.(15);
    fromPointer(e);
  };
  joy.onpointermove = (e) => e.pointerId === pointer && fromPointer(e);
  const up = (e) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    release();
  };
  joy.onpointerup = up;
  joy.onpointercancel = up;
  joy.onlostpointercapture = up;
  joy.oncontextmenu = (e) => e.preventDefault();

  // Kompyuterda: strelkalar yoki WASD, probel = STOP
  const keys = new Set();
  const KEY = {
    ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd',
    ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r',
  };
  const fromKeys = () => {
    if (!keys.size) return release();
    const ax = (a, b) => Number(keys.has(a)) - Number(keys.has(b));
    setPos(ax('r', 'l'), ax('u', 'd'));
  };
  const typing = (e) => !$('#modal').hidden || e.ctrlKey || e.metaKey || e.altKey;
  addEventListener('keydown', (e) => {
    if (!opened || typing(e)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) stop();
    } else if (KEY[e.code]) {
      e.preventDefault();
      if (e.repeat) return;
      keys.add(KEY[e.code]);
      fromKeys();
    }
  });
  addEventListener('keyup', (e) => {
    if (opened && KEY[e.code] && keys.delete(KEY[e.code])) fromKeys();
  });

  // Telefon qulflansa, boshqa ilovaga o'tilsa - to'xtaydi
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
    else if (opened) {
      keepAwake();
      if (!ws && !problem) connect();
    }
  });

  function loop() {
    if (!moving) return;
    if (!canDrive()) return release();
    // Tarmoq tiqilgan bo'lsa eski buyruqlarni navbatga qo'shmaymiz
    if (ws.bufferedAmount > 0) return;
    put({
      t: 'd',
      x: Math.round(pos.x * 100),
      y: Math.round(pos.y * 100 * speed),
    });
  }

  function ping() {
    if (live() && state) {
      pings.set(++pingN, Date.now());
      if (pings.size > 20) pings.delete(pings.keys().next().value);
      put({ t: 'p', n: pingN });
    }
    draw();
  }

  // ---------- Tugmalar ----------

  let stoppedAt = 0;
  function stop() {
    release();
    put({ t: 'd', x: 0, y: 0 });
    const paused = ride()?.status === 'paused';
    // Vahimada ikki marta bosilsa, ikkinchisi mashinani qayta yoqib yubormasin
    if (Date.now() - stoppedAt < 1500) return;
    if (!paused) stoppedAt = Date.now();
    navigator.vibrate?.(60);
    action(paused ? 'resume' : 'pause');
  }
  $('#pult-stop').onclick = stop;
  $('#pult-close').onclick = () => close();
  $('#pult-me').onclick = () => put({ t: 'remote', on: true });
  $('#pult-kid').onclick = () => {
    release();
    put({ t: 'remote', on: false });
  };
  $$('[data-speed]', root).forEach((b) => {
    b.onclick = () => {
      speed = Number(b.dataset.speed);
      draw();
    };
  });

  // ---------- Ko'rinish ----------

  function message() {
    if (problem) return [problem, 'bad'];
    if (!live() || !state) return ['Ulanmoqda…', ''];
    if (!fresh()) return ['Aloqa uzildi, mashina to‘xtatildi', 'bad'];
    if (ride()?.status === 'paused' || !state.on)
      return ['Mashina to‘xtatilgan. Davom etish uchun tugmani bosing', 'warn'];
    if (!state.online) return ['Mashina bilan aloqa yo‘q', 'bad'];
    if (!state.drive)
      return ['Bu mashinada pult bloki yo‘q: bola o‘zi haydaydi, siz to‘xtata olasiz', 'warn'];
    if (!state.remote) return ['Bolangiz pedal bilan o‘zi haydayapti', ''];
    return ['Joystikni suring: mashina yuradi', 'ok'];
  }

  let drawn = '';
  function draw() {
    if (!opened) return;
    const r = ride();
    const paused = r?.status === 'paused';
    const [text, kind] = message();
    const net = !fresh()
      ? ['Aloqa yo‘q', 'bad']
      : !state?.online
        ? ['Mashina ulanmagan', 'bad']
        : rtt === null
          ? ['Ulandi', 'ok']
          : [`Aloqa ${rtt} ms`, rtt > 500 ? 'warn' : 'ok'];
    const key = JSON.stringify([text, kind, net, paused, state, speed, canDrive(), r?.id]);
    if (key === drawn) return;
    drawn = key;

    $('#pult-code').textContent = r?.car?.code ?? '';
    $('#pult-msg').textContent = text;
    $('#pult-msg').className = 'pult-msg ' + kind;
    $('#pult-net').textContent = net[0];
    $('#pult-net').className = 'pult-net ' + net[1];
    const bat = state?.battery ?? r?.car?.battery;
    $('#pult-bat').innerHTML = bat == null ? '' : batteryHtml(bat);
    const seg = (el, on, disabled) => {
      el.classList.toggle('on', on);
      el.setAttribute('aria-checked', String(on));
      el.disabled = disabled;
    };
    const usable = fresh() && !!state?.online && !!state?.drive;
    seg($('#pult-me'), !!state?.remote, !usable);
    seg($('#pult-kid'), !!state && !state.remote, !usable);
    $$('[data-speed]', root).forEach((b) =>
      seg(b, Number(b.dataset.speed) === speed, false),
    );
    joy.classList.toggle('off', !canDrive());
    $('#pult-stop').textContent = paused ? '▶ Davom etish' : 'STOP';
    $('#pult-stop').classList.toggle('go', paused);
  }

  async function keepAwake() {
    try {
      wakeLock = await navigator.wakeLock?.request('screen');
      if (!opened) wakeLock?.release();
    } catch {
      /* ruxsat bo'lmasa ham pult ishlaydi */
    }
  }

  // ---------- Ochish / yopish ----------

  // auto: ijaradan keyin o'zi ochildi -> darhol "Men haydayman"
  function open(auto = false) {
    if (opened || !ride()) return;
    opened = true;
    problem = '';
    drawn = '';
    rtt = null;
    parkedRide = null;
    wantRemote = auto;
    root.hidden = false;
    document.body.classList.add('pult-on');
    timers = [setInterval(loop, SEND_MS), setInterval(ping, PING_MS)];
    keepAwake();
    tick(left());
    draw();
    connect();
    joy.focus({ preventScroll: true });
  }

  function close() {
    if (!opened) return;
    release();
    if (state?.remote && ride()) parkedRide = ride().id;
    opened = false;
    timers.forEach(clearInterval);
    wakeLock?.release?.();
    wakeLock = null;
    disconnect();
    root.hidden = true;
    document.body.classList.remove('pult-on');
    onClose();
  }

  function tick(sec) {
    if (!opened) return;
    const el = $('#pult-time');
    el.textContent = clock(sec);
    el.classList.toggle('ending', sec <= 60);
  }

  return {
    open,
    tick,
    // Sayr holati yangilandi: tugagan bo'lsa pult yopiladi
    sync() {
      if (!opened) return;
      if (!ride()) {
        opened = false;
        timers.forEach(clearInterval);
        release();
        wakeLock?.release?.();
        wakeLock = null;
        disconnect();
        root.hidden = true;
        document.body.classList.remove('pult-on');
      } else draw();
    },
    parked: () => !!parkedRide && parkedRide === ride()?.id,
  };
}

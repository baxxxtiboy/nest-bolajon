/* winter-kit.js — qor effekti + dark mode + til (uz/ru/en). Bitta fayl, kutubxonasiz.
   Ulash: <script>window.WK_I18N={ru:{"Asl matn":"Перевод"},en:{"Asl matn":"Translation"}}</script>
          <script src="winter-kit.js" defer></script>
   Sozlash (script tegida): data-lang="off" — sayt o'z tarjimasiga ega bo'lsa;
   data-bottom="70px" — panelni pastki menyudan yuqoriga ko'tarish; data-top="10px" — panelni tepaga qo'yish. */
(function () {
  if (window.__wk) return; window.__wk = 1;
  var me = document.currentScript || document.querySelector('script[src*="winter-kit"]');
  var opt = (me && me.dataset) || {};
  var LS = window.localStorage, get = function (k, d) { try { return LS.getItem('wk_' + k) || d; } catch (e) { return d; } };
  var set = function (k, v) { try { LS.setItem('wk_' + k, v); } catch (e) {} };
  var root = document.documentElement;

  /* ---------- uslub ---------- */
  var css = document.createElement('style');
  css.textContent =
    'html.wk-dark{filter:invert(.92) hue-rotate(180deg);background:#fff}' +
    'html.wk-dark img,html.wk-dark video,html.wk-dark canvas,html.wk-dark iframe,html.wk-dark svg image,html.wk-dark [data-wk-keep],html.wk-dark .wk-bar{filter:invert(1) hue-rotate(180deg)}' +
    '#wk-snow{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000}' +
    '.wk-bar{position:fixed;left:10px;bottom:10px;z-index:2147483001;display:flex;gap:4px;padding:4px;border-radius:999px;' +
    'background:rgba(20,24,33,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:0 4px 14px rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.16);font:600 12px/1 system-ui,sans-serif}' +
    '.wk-bar button{all:unset;cursor:pointer;min-width:30px;height:30px;padding:0 6px;border-radius:999px;color:#fff;text-align:center;box-sizing:border-box;display:flex;align-items:center;justify-content:center}' +
    '.wk-bar button:hover{background:rgba(255,255,255,.14)}.wk-bar button:focus-visible{outline:2px solid #8ab4ff}' +
    '.wk-bar button[aria-pressed="false"]{opacity:.5}';
  document.head.appendChild(css);

  /* ---------- dark mode ---------- */
  // Sayt allaqachon qorong'i bo'lsa, tugma uni yorug' qiladi (bir xil invert).
  function bgDark() {
    var c = getComputedStyle(document.body).backgroundColor.match(/\d+/g);
    if (!c || (c[3] !== undefined && +c[3] === 0)) c = getComputedStyle(root).backgroundColor.match(/\d+/g);
    if (!c || (c[3] !== undefined && +c[3] === 0)) return false;
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) < 110;
  }
  var nativeDark;
  function applyTheme(flip) { root.classList.toggle('wk-dark', flip); }

  /* ---------- qor ---------- */
  var cv, ctx, flakes = [], raf = 0, W = 0, H = 0;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function resize() { var r = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; ctx.setTransform(r, 0, 0, r, 0, 0); }
  function flake(top) { return { x: Math.random() * W, y: top ? -10 : Math.random() * H, r: 1 + Math.random() * 2.6, s: (.4 + Math.random() * 1.1) * (reduce ? .45 : 1), d: Math.random() * 6.28, o: .45 + Math.random() * .5 }; }
  var frame = 0;
  function paintColor() { ctx.fillStyle = (bgDark() !== root.classList.contains('wk-dark')) ? '#fff' : '#9fb6d6'; }
  function tick() {
    if (++frame % 120 === 0) paintColor(); // sayt o'z temasini almashtirsa, qor rangi ham moslashadi
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i]; f.d += .01; f.y += f.s; f.x += Math.sin(f.d) * .45;
      if (f.y > H + 5) flakes[i] = flake(true);
      ctx.globalAlpha = f.o; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
    }
    raf = requestAnimationFrame(tick);
  }
  function snow(on) {
    if (on && !cv) {
      cv = document.createElement('canvas'); cv.id = 'wk-snow'; cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cv); ctx = cv.getContext('2d'); resize(); addEventListener('resize', resize);
      var n = Math.round(Math.min(90, W * H / 14000) * (reduce ? .5 : 1)); // harakat kamaytirilgan bo'lsa: kamroq va sekinroq
      for (var i = 0; i < n; i++) flakes.push(flake(false));
    }
    if (!cv) return;
    cv.style.display = on ? '' : 'none';
    cancelAnimationFrame(raf); raf = 0;
    if (on) { paintColor(); tick(); }
  }
  document.addEventListener('visibilitychange', function () { if (get('snow', '1') === '1') { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) snow(true); } });

  /* ---------- til ---------- */
  var DICT = window.WK_I18N || {}, LANGS = ['uz', 'ru', 'en'];
  var orig = new WeakMap(), shown = new WeakMap(), lang = 'uz';
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1 };
  function tr(s) {
    if (lang === 'uz' || !s) return s;
    var d = DICT[lang] || {}, t = s.trim();
    if (!t) return s;
    var v = d[t.replace(/\s+/g, ' ')];
    if (v != null) return s.replace(t, v);
    var r = d._r; // shablonlar: ["^(\\d+) kishiga kichik$", "мал для $1 чел."]
    if (r) for (var i = 0; i < r.length; i++) { var re = r[i][2] || (r[i][2] = new RegExp(r[i][0])); if (re.test(t)) { s = s.replace(t, t.replace(re, r[i][1])); break; } }
    var w = d._w; // shablondan keyin ham: "Старт 3 000 so'm" -> "Старт 3 000 сум" // matn ichidagi so'zlar: "420 000 so'm" -> "420 000 сум"
    if (w) for (var k in w) if (s.indexOf(k) > -1) s = s.split(k).join(w[k]);
    return s;
  }
  function doText(n) {
    var cur = n.nodeValue;
    if (shown.get(n) !== cur) orig.set(n, cur); // yangi matn — asl deb saqlaymiz
    var out = tr(orig.get(n)); if (out !== cur) n.nodeValue = out; shown.set(n, out);
  }
  function doEl(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i]; if (!el.hasAttribute(a)) continue;
      var k = 'wkO' + a.replace('-', ''), cur = el.getAttribute(a);
      if (el.dataset[k + 'S'] !== cur) el.dataset[k] = cur;
      var out = tr(el.dataset[k]); if (out !== cur) el.setAttribute(a, out); el.dataset[k + 'S'] = out;
    }
  }
  function walk(node) {
    if (node.nodeType === 3) { if (node.parentNode && !SKIP[node.parentNode.nodeName]) doText(node); return; }
    if (node.nodeType !== 1 || SKIP[node.nodeName] || node.classList.contains('wk-bar')) return;
    doEl(node);
    for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
  }
  function setLang(l) {
    lang = l; set('lang', l); root.lang = l;
    walk(document.body);
    if (window.WK_onLang) try { WK_onLang(l); } catch (e) {}
  }
  var obs = new MutationObserver(function (ms) {
    if (lang === 'uz') return;
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m.type === 'characterData') walk(m.target);
      else if (m.type === 'attributes') doEl(m.target);
      else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
    }
  });

  /* ---------- panel ---------- */
  function btn(label, title, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; return b; }
  function start() {
    nativeDark = bgDark();
    var bar = document.createElement('div'); bar.className = 'wk-bar'; bar.setAttribute('role', 'toolbar');
    var flip = !nativeDark && opt.theme !== 'off' && get('flip', '0') === '1'; applyTheme(flip); // o'zi qorong'i saytga tugma kerak emas
    var tb = btn('', 'Dark mode', function () { flip = !flip; set('flip', flip ? '1' : '0'); applyTheme(flip); paint(); if (cv && raf) snow(true); });
    var sOn = get('snow', '1') === '1';
    var sb = btn('❄', 'Qor', function () { sOn = !sOn; set('snow', sOn ? '1' : '0'); sb.setAttribute('aria-pressed', sOn); snow(sOn); });
    sb.setAttribute('aria-pressed', sOn);
    function paint() { tb.textContent = (nativeDark !== flip) ? '☀' : '🌙'; }
    paint(); bar.appendChild(sb); if (!nativeDark && opt.theme !== 'off') bar.appendChild(tb); // data-theme="off": saytning o'z dark mode'i bor
    if (opt.lang !== 'off' && (DICT.ru || DICT.en)) {
      var lb = btn('', 'Til / Язык / Language', function () { setLang(LANGS[(LANGS.indexOf(lang) + 1) % 3]); lb.textContent = lang.toUpperCase(); });
      bar.appendChild(lb);
      obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      var l = get('lang', 'uz'); lb.textContent = l.toUpperCase(); if (l !== 'uz') setLang(l);
    }
    if (opt.bottom) bar.style.bottom = opt.bottom; // pastki menyusi bor saytlar uchun
    if (opt.top) { bar.style.top = opt.top; bar.style.bottom = 'auto'; } // pastda joystik bo'lsa
    document.body.appendChild(bar);
    snow(sOn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.WK = { setLang: function (l) { setLang(l); }, get lang() { return lang; } };
})();

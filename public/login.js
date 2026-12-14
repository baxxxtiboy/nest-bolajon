'use strict';

// Kirish sahifasi: /login?next=/?s=BM-0001&mode=register
// Muvaffaqiyatli kirilgach refresh token cookie'da qoladi va asosiy sahifa uni o'zi oladi.

const api = createApi({});
const params = new URLSearchParams(location.search);

// Faqat shu saytdagi manzilga qaytaramiz (boshqa saytga yo'naltirib bo'lmasin)
function safeNext() {
  const n = params.get('next') || '/';
  return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\')
    ? n
    : '/';
}

function go(extra) {
  const url = new URL(safeNext(), location.origin);
  if (extra) url.searchParams.set(extra, '1');
  location.replace(url.pathname + url.search);
}

const card = $('.auth-card');
const form = $('#auth-form');
let mode = 'signin';

function setMode(m) {
  mode = m === 'register' ? 'register' : 'signin';
  const reg = mode === 'register';
  card.classList.toggle('reg', reg);
  $$('.tabs [data-m]').forEach((b) => {
    b.classList.toggle('on', b.dataset.m === mode);
    b.setAttribute('aria-selected', String(b.dataset.m === mode));
  });
  $('#auth-title').textContent = reg ? 'Akkaunt ochish' : 'Xush kelibsiz!';
  const car = new URLSearchParams(safeNext().split('?')[1] || '').get('s');
  $('#auth-sub').textContent = car
    ? `${car} mashinasini yoqish uchun ${reg ? "ro'yxatdan o'ting" : 'akkauntingizga kiring'}`
    : reg
      ? "Bir daqiqada ro'yxatdan o'ting"
      : 'Akkauntingizga kiring';
  $('#submit').textContent = reg ? 'Akkaunt ochish' : 'Kirish';
  $('#f-name').required = reg;
  $('#f-pass').autocomplete = reg ? 'new-password' : 'current-password';
  $('.error', form).textContent = '';
  (reg ? $('#f-name') : $('#f-email')).focus();
}

$$('.tabs [data-m]').forEach((b) => (b.onclick = () => setMode(b.dataset.m)));

$('#eye').onclick = (e) => {
  const inp = $('#f-pass');
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  e.currentTarget.setAttribute('aria-pressed', String(show));
};

// "Kirmasdan ko'rish" ham qaytish manziliga olib boradi
$('.skip').href = safeNext();
if (/[?&]s=/.test(safeNext())) $('.skip').textContent = '← Orqaga, mashinaga';

form.onsubmit = async (e) => {
  e.preventDefault();
  const err = $('.error', form);
  err.textContent = '';
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  const reg = mode === 'register';
  if (!reg) {
    delete data.full_name;
    delete data.phone;
  } else if (!data.phone) delete data.phone;

  const btn = $('#submit');
  btn.disabled = true;
  btn.textContent = 'Kutilmoqda…';
  try {
    await api.signIn(reg ? '/auth/register' : '/auth/signin', data);
    go(reg ? 'welcome' : null);
  } catch (ex) {
    err.textContent = ex.message;
    btn.disabled = false;
    btn.textContent = reg ? 'Akkaunt ochish' : 'Kirish';
  }
};

// Allaqachon kirgan bo'lsa - darhol qaytarib yuboramiz
(async () => {
  setMode(params.get('mode'));
  try {
    if (await api.refresh()) go();
  } catch {
    /* kirmagan */
  }
})();

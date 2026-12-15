import { firebaseConfig } from './firebase-config.js';

/* ---------- ثوابت ---------- */
const CATS = [
  { id: 'food',  label: 'بقالة' },
  { id: 'veg',   label: 'خضار وفاكهة' },
  { id: 'meat',  label: 'لحوم وفراخ' },
  { id: 'clean', label: 'منظفات' },
  { id: 'kids',  label: 'أطفال' },
  { id: 'home',  label: 'البيت' },
  { id: 'other', label: 'تانية' }
];
const CAT_LABEL = Object.fromEntries(CATS.map(c => [c.id, c.label]));
// تخمين القسم من اسم الطلب
const GUESS = {
  veg: ['طماطم','خيار','بطاطس','بصل','ثوم','جزر','فلفل','ليمون','موز','تفاح','برتقال','عنب','فراولة','بطيخ','كوسة','باذنجان','خس','جرجير','بقدونس','كزبرة','شبت','نعناع','فاكهة','خضار','مانجا','جوافة','يوسفي','كرنب','قرنبيط','بسلة','فاصوليا','بامية','سبانخ'],
  meat: ['لحم','لحمة','فراخ','فرخة','دجاج','سمك','جمبري','كبدة','مفروم','سجق','بانيه','صدور','ورك','كفتة','برجر','لانشون'],
  clean: ['صابون','مسحوق','كلور','ديتول','منظف','مناديل','فوط','اسفنج','سلك','معطر','شامبو','معجون','فرشة','جل','بريل','فيري','اكياس زبالة','أكياس زبالة','مطهر'],
  kids: ['حفاض','بامبرز','لبن أطفال','لبن اطفال','سيريلاك','بيبي','رضاعة','ببرونة','مناديل مبللة'],
  home: ['لمبة','بطارية','حجارة','شمع','كهربا','مفتاح','مسمار','شريط','غاز','انبوبة','أنبوبة']
};
function guessCat(name) {
  const n = name.trim();
  for (const k of ['kids', 'meat', 'veg', 'clean', 'home']) if (GUESS[k].some(w => n.includes(w))) return k;
  return 'food';
}
const DEFAULT_QUICK = ['عيش', 'لبن', 'بيض', 'طماطم', 'سكر', 'مناديل'];
const ICON_CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';

/* ---------- مساعدات ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('localStorage', e); return false; } }
};
const toArDigits = s => String(s).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
function ago(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'دلوقتي';
  if (m < 60) return m === 1 ? 'من دقيقة' : m === 2 ? 'من دقيقتين' : `من ${toArDigits(m)} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : `من ${toArDigits(h)} ساعات`;
  const d = Math.round(h / 24);
  return d === 1 ? 'امبارح' : d === 2 ? 'من يومين' : `من ${toArDigits(d)} أيام`;
}
// "٢ كيلو طماطم" ← كمية + اسم
function parseQuick(text) {
  const t = text.trim().replace(/\s+/g, ' ');
  const m = t.match(/^([\d٠-٩.,½¼]+\s*(?:كيلو|كيلوجرام|جرام|جم|لتر|كرتونة|كراتين|علبة|علب|كيس|أكياس|اكياس|ربطة|رغيف|أرغفة|ارغفة|عبوة|زجاجة|ازازة|إزازة|حبة|حبات|طبق|باكو|بواكي|دستة)?)\s+(.+)$/);
  if (m) return { qty: m[1].trim(), name: m[2].trim() };
  const m2 = t.match(/^(نص كيلو|ربع كيلو|كيلو|علبة|كيس|كرتونة|طبق)\s+(.+)$/);
  if (m2) return { qty: m2[1], name: m2[2] };
  return { qty: '', name: t };
}

/* ---------- الحالة ---------- */
const S = {
  me: ls.get('beit.me', ''),
  home: ls.get('beit.home', ''),
  theme: ls.get('beit.theme', 'light'),
  items: [], status: {}, tab: 'list', cat: 'all', urgentOnly: false, urgentDraft: false,
  editing: null, form: {}, loaded: false
};
const isConfigured = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('PUT_');

/* ---------- طبقة البيانات ---------- */
let store;
function localStore(home) {
  const K = `beit.demo.${home}.items`, KS = `beit.demo.${home}.status`;
  let itemsCb = () => {}, statusCb = () => {};
  const emit = () => { itemsCb(ls.get(K, []), []); statusCb(ls.get(KS, {})); };
  window.addEventListener('storage', e => { if (e.key === K || e.key === KS) emit(); });
  const save = fn => { const arr = fn(ls.get(K, [])); ls.set(K, arr); emit(); };
  return {
    online: false,
    subscribe(cb) { itemsCb = cb; setTimeout(emit); },
    subscribeStatus(cb) { statusCb = cb; },
    add(it) { const id = 'l' + Date.now() + Math.random().toString(36).slice(2, 6); save(a => [...a, { ...it, id }]); return Promise.resolve(id); },
    update(id, p) { save(a => a.map(x => x.id === id ? { ...x, ...p } : x)); return Promise.resolve(); },
    remove(id) { save(a => a.filter(x => x.id !== id)); return Promise.resolve(); },
    setStatus(p) { ls.set(KS, { ...ls.get(KS, {}), ...p }); emit(); return Promise.resolve(); }
  };
}
async function firebaseStore(home) {
  const V = '10.12.2', base = `https://www.gstatic.com/firebasejs/${V}`;
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  const fs = await import(`${base}/firebase-firestore.js`);
  const au = await import(`${base}/firebase-auth.js`);
  const app = initializeApp(firebaseConfig);
  const db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  const auth = au.getAuth(app);
  // نستنى تسجيل الدخول يخلص قبل أي قراءة (عشان قواعد الأمان)
  await new Promise((res, rej) => {
    const off = au.onAuthStateChanged(auth, u => { if (u) { off(); res(u); } });
    au.signInAnonymously(auth).catch(e => { off(); rej(e); });
  });
  const itemsCol = fs.collection(db, 'homes', home, 'items');
  const statusDoc = fs.doc(db, 'homes', home, 'meta', 'status');
  return {
    online: true,
    subscribe(cb) {
      fs.onSnapshot(itemsCol, { includeMetadataChanges: true }, snap => {
        setSync(!snap.metadata.fromCache && !snap.metadata.hasPendingWrites);
        const changes = snap.docChanges().filter(c => c.type === 'added').map(c => ({ id: c.doc.id, ...c.doc.data() }));
        cb(snap.docs.map(d => ({ id: d.id, ...d.data() })), changes);
      }, err => { console.error(err); setSync(false); toast('مشكلة في الاتصال بالسحابة'); });
    },
    subscribeStatus(cb) { fs.onSnapshot(statusDoc, d => cb(d.data() || {})); },
    add(it) { return fs.addDoc(itemsCol, it).then(r => r.id); },
    update(id, p) { return fs.updateDoc(fs.doc(itemsCol, id), p); },
    remove(id) { return fs.deleteDoc(fs.doc(itemsCol, id)); },
    setStatus(p) { return fs.setDoc(statusDoc, p, { merge: true }); }
  };
}
function setSync(ok) {
  $('sync').classList.toggle('off', !ok);
  $('syncTxt').textContent = !store?.online ? 'على الجهاز بس' : ok ? 'متزامن' : (navigator.onLine ? 'بيتزامن…' : 'من غير نت — هيتزامن بعدين');
}
window.addEventListener('online', () => setSync(true));
window.addEventListener('offline', () => setSync(false));

/* ---------- الإشعارات ---------- */
async function notify(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'ar', dir: 'rtl', tag: 'beit-' + Date.now() });
    else new Notification(title, { body });
  } catch (e) { console.warn(e); }
}
function onRemoteAdded(list) {
  if (!S.loaded) return;
  const theirs = list.filter(i => i.by && i.by !== S.me && !i.done);
  if (!theirs.length) return;
  const names = theirs.map(i => i.name).join('، ');
  const urgent = theirs.some(i => i.urgent);
  const who = theirs[0].by;
  if (document.hidden) notify(urgent ? `${who} طلب عاجل` : `${who} أضاف طلب`, names);
  else toast(`${who} أضاف: ${names}`);
}

/* ---------- الرسم ---------- */
const whoClass = by => (by === S.me ? 'me' : 'her');
function itemHTML(i) {
  const extra = [];
  if (i.urgent && !i.done) extra.push('<span class="tag">عاجل</span>');
  const meta = i.done ? `جابه ${esc(i.doneBy || '')} · ${ago(i.doneAt)}` : `${esc(CAT_LABEL[i.cat] || '')}${i.price ? ' · ' + toArDigits(i.price) + ' ج' : ''} · ${ago(i.createdAt)}`;
  return `<div class="item${i.done ? ' done' : ''}" data-id="${esc(i.id)}">
    <button class="check" data-act="toggle" aria-label="${i.done ? 'رجّعه' : 'اتجاب'}">${ICON_CHECK}</button>
    <button class="body" data-act="edit">
      <span class="nm">${esc(i.name)}${i.qty ? ` <span class="q">— ${esc(i.qty)}</span>` : ''} ${extra.join('')}</span>
      ${i.note ? `<span class="note">${esc(i.note)}</span>` : ''}
      <span class="meta">${meta}</span>
    </button>
    <span class="who ${whoClass(i.by)}">${esc(i.by || '')}</span>
  </div>`;
}
function render() {
  const open = S.items.filter(i => !i.done), done = S.items.filter(i => i.done);
  const total = S.items.length;
  $('ringTxt').textContent = `${toArDigits(done.length)} من ${toArDigits(total)}`;
  $('ring').style.setProperty('--deg', (total ? done.length / total * 360 : 0) + 'deg');
  $('cOpen').textContent = toArDigits(open.length);
  $('cUrg').textContent = toArDigits(open.filter(i => i.urgent).length);
  $('cDone').textContent = toArDigits(done.length);
  $('tList').textContent = `الطلبات (${toArDigits(open.length)})`;
  $('tList').classList.toggle('on', S.tab === 'list');
  $('tLog').classList.toggle('on', S.tab === 'log');
  $('listView').classList.toggle('hidden', S.tab !== 'list');
  $('logView').classList.toggle('hidden', S.tab !== 'log');

  // الأقسام
  const used = new Set(open.map(i => i.cat));
  const cats = [{ id: 'all', label: 'الكل' }, { id: 'urgent', label: 'عاجل' }, ...CATS.filter(c => used.has(c.id))];
  if (S.cat !== 'all' && S.cat !== 'urgent' && !used.has(S.cat)) S.cat = 'all';
  $('cats').innerHTML = cats.map(c => `<button class="chip${S.cat === c.id ? ' on' : ''}" data-cat="${c.id}">${c.label}</button>`).join('');

  // الإضافة السريعة: أكتر حاجات اتطلبت ومش موجودة دلوقتي
  const openNames = new Set(open.map(i => i.name));
  const freq = {};
  S.items.forEach(i => { freq[i.name] = (freq[i.name] || 0) + 1 + (i.done ? 1 : 0); });
  let q = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
  DEFAULT_QUICK.forEach(n => { if (!q.includes(n)) q.push(n); });
  q = q.filter(n => !openNames.has(n)).slice(0, 6);
  $('quick').classList.toggle('hidden', !q.length);
  $('quickRow').innerHTML = q.map(n => `<button class="qbtn" data-quick="${esc(n)}">+ ${esc(n)}</button>`).join('');

  // القائمة مجمّعة بالقسم
  let shown = open;
  if (S.cat === 'urgent') shown = open.filter(i => i.urgent);
  else if (S.cat !== 'all') shown = open.filter(i => i.cat === S.cat);
  const sorted = [...shown].sort((a, b) => (b.urgent - a.urgent) || (b.createdAt - a.createdAt));
  const groups = CATS.map(c => ({ ...c, items: sorted.filter(i => (i.cat || 'other') === c.id) })).filter(g => g.items.length);
  $('list').innerHTML = groups.length ? groups.map(g => `<section class="group">
      <div class="ghead"><b>${g.label}</b><span>${toArDigits(g.items.length)} ${g.items.length > 2 && g.items.length < 11 ? 'طلبات' : 'طلب'}</span></div>
      ${g.items.map(itemHTML).join('')}</section>`).join('')
    : `<div class="empty"><b>${open.length ? 'مفيش طلبات هنا' : 'مفيش طلبات'}</b>${open.length ? 'جرّب قسم تاني' : 'كل حاجة اتجابت، تسلم إيدك'}</div>`;
  const est = open.reduce((s, i) => s + (Number(i.price) || 0), 0);
  $('est').textContent = est ? `تقدير الفاتورة: حوالي ${toArDigits(Math.round(est))} ج` : '';

  // اللي اتجاب
  const log = [...done].sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 80);
  $('log').innerHTML = log.length ? `<section class="group">${log.map(i => `<div class="item done" data-id="${esc(i.id)}">
      <button class="check" data-act="toggle" aria-label="رجّعه">${ICON_CHECK}</button>
      <div class="body"><span class="nm">${esc(i.name)}${i.qty ? ` <span class="q">— ${esc(i.qty)}</span>` : ''}</span><span class="meta">جابه ${esc(i.doneBy || '')} · ${ago(i.doneAt)}</span></div>
      <button class="again" data-act="again">اطلبها تاني</button></div>`).join('')}</section>`
    : '<div class="empty"><b>لسه مفيش</b>اللي يتجاب هيظهر هنا</div>';

  // السوق
  const mk = S.status.market;
  const inMarket = mk && mk.on && Date.now() - mk.at < 3 * 3600e3;
  $('mkBtn').classList.toggle('on', !!(inMarket && mk.by === S.me));
  $('mkBtn').textContent = inMarket && mk.by === S.me ? 'خلصت السوق' : 'أنا في السوق';
  $('market').classList.toggle('hidden', !(inMarket && mk.by !== S.me));
  if (inMarket && mk.by !== S.me) $('marketTxt').textContent = `${mk.by} في السوق دلوقتي (${ago(mk.at)}) — زوّد أي حاجة ناقصة بسرعة`;
}

/* ---------- العمليات ---------- */
function addItem(data) {
  const name = (data.name || '').trim();
  if (!name) return;
  const it = { name, qty: (data.qty || '').trim(), cat: data.cat || guessCat(name), note: (data.note || '').trim(),
    price: Number(String(data.price || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))) || 0,
    urgent: !!data.urgent, by: S.me, createdAt: Date.now(), done: false, doneBy: '', doneAt: 0 };
  store.add(it).catch(e => { console.error(e); toast('ماتحفظش، جرّب تاني'); });
}
function toggle(id) {
  const i = S.items.find(x => x.id === id); if (!i) return;
  const p = i.done ? { done: false, doneBy: '', doneAt: 0 } : { done: true, doneBy: S.me, doneAt: Date.now() };
  store.update(id, p);
  if (!i.done) toast(`${i.name} اتجاب`, 'تراجع', () => store.update(id, { done: false, doneBy: '', doneAt: 0 }));
}
function again(id) {
  const i = S.items.find(x => x.id === id); if (!i) return;
  store.update(id, { done: false, doneBy: '', doneAt: 0, by: S.me, createdAt: Date.now() });
  toast(`${i.name} رجع للطلبات`);
}

/* ---------- الشيت ---------- */
function openSheet(item, prefill = {}) {
  S.editing = item ? item.id : null;
  S.form = item ? { ...item } : { name: prefill.name || '', qty: prefill.qty || '', cat: prefill.name ? guessCat(prefill.name) : 'food', note: '', price: '', urgent: S.urgentDraft };
  $('shTitle').textContent = item ? 'تعديل الطلب' : 'طلب جديد';
  $('fName').value = S.form.name; $('fQty').value = S.form.qty || ''; $('fNote').value = S.form.note || '';
  $('fPrice').value = S.form.price || '';
  $('fDel').classList.toggle('hidden', !item);
  drawSheet();
  $('veil').classList.remove('hidden');
  setTimeout(() => $('fName').focus(), 50);
}
function drawSheet() {
  $('fCats').innerHTML = CATS.map(c => `<button type="button" class="chip${S.form.cat === c.id ? ' on' : ''}" data-fcat="${c.id}">${c.label}</button>`).join('');
  $('fUrg').classList.toggle('on', !!S.form.urgent);
}
function closeSheet() { $('veil').classList.add('hidden'); S.editing = null; }
function saveSheet() {
  const f = { ...S.form, name: $('fName').value, qty: $('fQty').value, note: $('fNote').value, price: $('fPrice').value };
  if (!f.name.trim()) { $('fName').focus(); return; }
  if (S.editing) {
    const price = Number(String(f.price).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))) || 0;
    store.update(S.editing, { name: f.name.trim(), qty: f.qty.trim(), note: f.note.trim(), cat: f.cat, urgent: !!f.urgent, price });
  } else { addItem(f); S.urgentDraft = false; $('urgBtn').classList.remove('on'); $('quickIn').value = ''; }
  closeSheet();
}

/* ---------- توست ---------- */
let toastT;
function toast(msg, btn, fn) {
  $('toastTxt').textContent = msg;
  $('toastBtn').textContent = btn || '';
  $('toastBtn').classList.toggle('hidden', !btn);
  $('toastBtn').onclick = () => { fn && fn(); $('toast').classList.add('hidden'); };
  $('toast').classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.add('hidden'), 3500);
}

/* ---------- الثيم ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  $('themeColor').content = S.theme === 'dark' ? '#121419' : '#FBF6EC';
}

/* ---------- البداية ---------- */
function randCode() { const w = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = 'beit-'; for (let i = 0; i < 6; i++) s += w[Math.floor(Math.random() * w.length)]; return s; }
function showSetup() {
  $('setup').classList.remove('hidden'); $('app').classList.add('hidden'); $('bar').classList.add('hidden');
  let who = S.me;
  const draw = () => { $('whoChips').innerHTML = ['محمد', 'المدام'].map(n => `<button type="button" class="chip${who === n ? ' on' : ''}" data-who="${n}">${n}</button>`).join(''); };
  draw();
  $('whoChips').onclick = e => { const b = e.target.closest('[data-who]'); if (b) { who = b.dataset.who; $('whoInput').value = ''; draw(); } };
  $('whoInput').oninput = () => { who = $('whoInput').value.trim(); draw(); };
  $('homeInput').value = S.home || randCode();
  $('genCode').onclick = () => { $('homeInput').value = randCode(); };
  $('enterBtn').onclick = () => {
    const home = $('homeInput').value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!who) { toast('اختار اسمك الأول'); return; }
    if (home.length < 4) { toast('كود البيت قصير'); return; }
    ls.set('beit.me', who); ls.set('beit.home', home);
    location.reload();
  };
}
async function start() {
  applyTheme();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!S.me || !S.home) { showSetup(); return; }
  $('app').classList.remove('hidden'); $('bar').classList.remove('hidden');
  const h = new Date().getHours();
  $('hello').textContent = `${h < 12 ? 'صباح الخير' : 'مساء الخير'} يا ${S.me}`;
  try { store = isConfigured ? await firebaseStore(S.home) : localStore(S.home); }
  catch (e) { console.error(e); toast('تعذّر الاتصال بـ Firebase — شغالين على الجهاز مؤقتًا'); store = localStore(S.home); }
  $('demo').classList.toggle('hidden', store.online);
  setSync(true);
  store.subscribe((items, added) => { S.items = items; onRemoteAdded(added || []); S.loaded = true; render(); });
  store.subscribeStatus(st => {
    const prev = S.status.market;
    S.status = st;
    const mk = st.market;
    if (S.loaded && mk && mk.on && mk.by !== S.me && (!prev || !prev.on)) { document.hidden ? notify(`${mk.by} في السوق`, 'لو ناقص حاجة ضيفها دلوقتي') : toast(`${mk.by} في السوق دلوقتي`); }
    render();
  });
  setInterval(render, 60000);
  bind();
}

function bind() {
  const quickAdd = () => {
    const v = $('quickIn').value; if (!v.trim()) return;
    const p = parseQuick(v);
    addItem({ ...p, urgent: S.urgentDraft });
    $('quickIn').value = ''; S.urgentDraft = false; $('urgBtn').classList.remove('on');
    toast(`اتضاف: ${p.name}`);
  };
  $('addBtn').onclick = quickAdd;
  $('quickIn').addEventListener('keydown', e => { if (e.key === 'Enter') quickAdd(); });
  $('urgBtn').onclick = () => { S.urgentDraft = !S.urgentDraft; $('urgBtn').classList.toggle('on', S.urgentDraft); };
  $('moreBtn').onclick = () => openSheet(null, parseQuick($('quickIn').value));
  $('mkBtn').onclick = () => {
    const mk = S.status.market; const mine = mk && mk.on && mk.by === S.me;
    store.setStatus({ market: { on: !mine, by: S.me, at: Date.now() } });
    toast(mine ? 'تمام، خلّصت السوق' : 'هيوصل للتاني إنك في السوق');
  };
  $('tList').onclick = () => { S.tab = 'list'; render(); };
  $('tLog').onclick = () => { S.tab = 'log'; render(); };
  document.querySelector('.stats').onclick = e => {
    const b = e.target.closest('[data-jump]'); if (!b) return;
    const j = b.dataset.jump;
    if (j === 'log') S.tab = 'log'; else { S.tab = 'list'; S.cat = j; }
    render();
  };
  $('cats').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) { S.cat = b.dataset.cat; render(); } };
  $('quickRow').onclick = e => {
    const b = e.target.closest('[data-quick]'); if (!b) return;
    const n = b.dataset.quick;
    const old = S.items.find(i => i.name === n && i.done);
    if (old) again(old.id); else { addItem({ name: n }); toast(`اتضاف: ${n}`); }
  };
  const listClick = e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'toggle') toggle(id);
    else if (b.dataset.act === 'again') again(id);
    else if (b.dataset.act === 'edit') openSheet(S.items.find(i => i.id === id));
  };
  $('list').onclick = listClick; $('log').onclick = listClick;

  // الشيت
  $('fCats').onclick = e => { const b = e.target.closest('[data-fcat]'); if (b) { S.form.cat = b.dataset.fcat; drawSheet(); } };
  $('fName').addEventListener('input', () => { if (!S.editing) { S.form.cat = guessCat($('fName').value); drawSheet(); } });
  $('fUrg').onclick = () => { S.form.urgent = !S.form.urgent; drawSheet(); };
  $('fSave').onclick = saveSheet; $('fCancel').onclick = closeSheet;
  $('veil').onclick = e => { if (e.target === $('veil')) closeSheet(); };
  $('fDel').onclick = () => {
    const it = S.items.find(i => i.id === S.editing); if (!it) return;
    if (!confirm(`تمسح "${it.name}"؟`)) return;
    const copy = { ...it }; delete copy.id;
    store.remove(it.id); closeSheet();
    toast('اتمسح', 'تراجع', () => store.add(copy));
  };

  // الثيم والإعدادات
  $('themeBtn').onclick = () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; ls.set('beit.theme', S.theme); applyTheme(); };
  $('setBtn').onclick = () => { $('sWho').textContent = S.me; $('sHome').textContent = S.home; $('notifBtn').textContent = ('Notification' in window && Notification.permission === 'granted') ? 'الإشعارات شغالة' : 'تشغيل الإشعارات'; $('setVeil').classList.remove('hidden'); };
  $('setClose').onclick = () => $('setVeil').classList.add('hidden');
  $('setVeil').onclick = e => { if (e.target === $('setVeil')) $('setVeil').classList.add('hidden'); };
  $('shareBtn').onclick = () => {
    const msg = `نزّلي تطبيق طلبات البيت من الرابط ده:\n${location.origin + location.pathname}\nوادخلي بكود البيت: ${S.home}`;
    if (navigator.share) navigator.share({ text: msg }).catch(() => {}); else window.open('https://wa.me/?text=' + encodeURIComponent(msg));
  };
  $('notifBtn').onclick = async () => {
    if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم الإشعارات'); return; }
    const p = await Notification.requestPermission();
    $('notifBtn').textContent = p === 'granted' ? 'الإشعارات شغالة' : 'الإشعارات مقفولة من المتصفح';
    if (p === 'granted') notify('طلبات البيت', 'الإشعارات اشتغلت');
  };
  $('clearDone').onclick = () => {
    const done = S.items.filter(i => i.done);
    if (!done.length) { toast('السجل فاضي'); return; }
    if (!confirm(`تمسح ${toArDigits(done.length)} حاجة من سجل اللي اتجاب؟`)) return;
    done.forEach(i => store.remove(i.id)); toast('السجل اتمسح');
  };
  $('switchBtn').onclick = () => { $('setVeil').classList.add('hidden'); showSetup(); };

  // الصوت
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) $('micBtn').classList.add('hidden');
  else {
    let rec = null;
    $('micBtn').onclick = () => {
      if (rec) { rec.stop(); return; }
      rec = new SR(); rec.lang = 'ar-EG'; rec.interimResults = true;
      $('micBtn').classList.add('rec');
      rec.onresult = e => { $('quickIn').value = Array.from(e.results).map(r => r[0].transcript).join(' '); };
      rec.onend = () => { $('micBtn').classList.remove('rec'); rec = null; if ($('quickIn').value.trim()) $('quickIn').focus(); };
      rec.onerror = () => toast('ماسمعتش كويس، جرّب تاني');
      rec.start();
    };
  }
}

start();

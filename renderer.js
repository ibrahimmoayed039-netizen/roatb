const DEF = () => ({ settings: { currency: 'د.ع', company: 'اسم المنشأة', alertPct: 80, pin: '', overMode: 'block', showAnnual: false }, employees: [], moves: [], users: [], seq: 1 });
let db = DEF();
/* دمج القيم الافتراضية مع بيانات قديمة أو نسخة احتياطية ناقصة لتجنب الأعطال */
function normDb(d) {
  const b = DEF(), o = { ...b, ...d, settings: { ...b.settings, ...(d.settings || {}) } };
  o.employees = Array.isArray(o.employees) ? o.employees : []; o.moves = Array.isArray(o.moves) ? o.moves : []; o.users = Array.isArray(o.users) ? o.users : [];
  const mx = Math.max(0, ...o.employees.map(e => +e.id || 0), ...o.moves.map(m => +m.id || 0), ...o.users.map(u => +u.id || 0));
  if (!(o.seq > mx)) o.seq = mx + 1; /* لا يتكرر رقم تعريف */
  return o;
}
/* تاريخ اليوم بالتوقيت المحلي (toISOString يعطي UTC فيتأخر يوماً بعد منتصف الليل في العراق) */
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
/* الوقت الحالي (ساعة:دقيقة) بالتوقيت المحلي، ودالة عرض التاريخ مع الوقت وترتيب الحركات زمنياً */
const nowT = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return p(d.getHours()) + ':' + p(d.getMinutes()); };
const dtx = x => x.date + (x.time ? ' ' + x.time : '');
const byDT = (a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '') || a.id - b.id;
let month = today().slice(0, 7);
let lic = { activated: false, max: 5, device: '' };
let cu = null; /* المستخدم الحالي */
let tab = 'dash', fEmp = '', fType = '', fq = '';
const AL = () => +db.settings.alertPct || 80;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = n => (Number(n) || 0).toLocaleString('en-US') + ' ' + esc(db.settings.currency);
const T = { withdraw: 'سحب', buy: 'شراء', deduct: 'خصم', bonus: 'مكافأة', repay: 'تسديد دين (من الراتب)', cash: 'تسديد دين كاش' };
/* الصلاحيات: إذا لم يُفعَّل نظام المستخدمين يعمل البرنامج كما كان (الكل مدير) */
const usersOn = () => !!(db.users && db.users.length);
const isAdmin = () => !usersOn() || (cu && cu.role === 'admin');
const ROLES = { admin: 'مدير', acct: 'محاسب' };
/* صلاحيات المحاسب: يختارها المدير لكل محاسب من نافذة «تعديل مستخدم». المدير له كل الصلاحيات دائماً */
const PERMS = [
  ['addMove', 'تسجيل الحركات (سحب، مكافأة، خصم، تسديد دين، دفع كاش)'],
  ['delMove', 'حذف الحركات'],
  ['editEmp', 'إضافة وتعديل الموظفين واستيراد Excel'],
  ['delEmp', 'حذف الموظفين وسجل الراتب'],
  ['payroll', 'عرض كشف الرواتب والقسائم وطباعتها'],
  ['acct', 'عرض كشف حساب موظف'],
  ['annual', 'عرض الكشف السنوي'],
  ['settings', 'الإعدادات (اسم المنشأة والعملة والتنبيه)'],
  ['backup', 'حفظ نسخة احتياطية وفتح مجلد النسخ التلقائية']
];
const PERM_DEF = { addMove: 1, payroll: 1, acct: 1, annual: 1 }; /* الافتراضي لمحاسب لم تُحدَّد صلاحياته */
const can = k => isAdmin() || !!(cu && (cu.perms ? cu.perms[k] : PERM_DEF[k]));
const permCount = u => PERMS.filter(([k]) => u.perms ? u.perms[k] : PERM_DEF[k]).length;
function denied() { notice('ليست لديك صلاحية لهذا الإجراء.'); return false; }
const emp = id => db.employees.find(e => e.id === id);
const startMo = e => (e.start || '').slice(0, 7);
const worked = (e, mo) => !startMo(e) || mo >= startMo(e); /* لا راتب قبل شهر المباشرة */
/* راتب شهر المباشرة بنسبة الأيام: من يوم المباشرة حتى نهاية الشهر (يوم المباشرة يُحسب) ÷ عدد أيام الشهر. يُطبَّق فقط على الموظف الذي عليه العلامة pro (الجدد)، أما الموظفون الحاليون فيبقون على الراتب الكامل */
const daysIn = mo => new Date(+mo.slice(0, 4), +mo.slice(5, 7), 0).getDate();
const startDay = e => { const m = (e.start || '').match(/^\d{4}-\d{2}-(\d{2})/); return m ? +m[1] : 1; };
const propInfo = (e, mo) => { if (!e.pro || !e.start || startMo(e) !== mo) return null; const n = daysIn(mo), sd = startDay(e); return sd > 1 && sd <= n ? { days: n - sd + 1, of: n } : null; };
const salEff = (e, mo) => { const s = salAt(e, mo), p = propInfo(e, mo); return p ? Math.round(s * p.days / p.of) : s; };
const propNoteEmp = (e, mo) => { const p = propInfo(e, mo); return p ? `<br><small style="color:var(--mut)">فعلي: ${salEff(e, mo).toLocaleString('en-US')}<br>${p.days} من ${p.of} يوماً</small>` : ''; };
const propNote = (e, mo, full) => { const p = propInfo(e, mo); return p ? `<br><small style="color:var(--mut)" title="الراتب الكامل ${esc(salAt(e, mo))}">${p.days} من ${p.of} يوماً${full ? ' (الراتب الكامل ' + fmt(salAt(e, mo)) + ')' : ''}</small>` : ''; };
const active = () => db.employees.filter(e => e.active !== false && worked(e, month));
const save = () => api.save(db);
let driveSt = { dir: '' };
async function driveRefresh() { try { driveSt = await api.driveStatus(); } catch (e) {} render(); }
async function driveChoose() { const r = await api.driveChoose(); if (r && r.error) await notice(r.error); else if (r && r.ok) await notice('تم الربط ونسخ البيانات إلى مجلد Google Drive. ستُرفع تلقائياً عند توفر الإنترنت.'); await driveRefresh(); }
async function driveNow() { const r = await api.driveNow(); await notice(r.ok ? 'تم النسخ إلى مجلد Google Drive.' : (r.error || 'تعذر النسخ')); await driveRefresh(); }
async function driveOff() { if (await notice('إيقاف النسخ التلقائي إلى Google Drive؟ (الملفات الموجودة على Drive لن تُحذف)', true)) { await api.driveOff(); await driveRefresh(); } }
const monthName = m => new Date(m + '-01').toLocaleDateString('ar', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const nextMonth = mo => { let [y, m] = mo.split('-').map(Number); m++; if (m > 12) { m = 1; y++; } return y + '-' + String(m).padStart(2, '0'); };
const prevMonth = mo => { let [y, m] = mo.split('-').map(Number); m--; if (m < 1) { m = 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
/* سجل الرواتب: e.sals = [{from:'YYYY-MM', amount}] والأول from:'0000-00' (الراتب منذ البداية). بدون سجل يُستخدم e.salary */
const salIdx = (e, mo) => { let k = 0; (e.sals || []).forEach((x, i) => { if (x.from <= mo) k = i; }); return k; };
const salAt = (e, mo) => (e.sals && e.sals.length ? e.sals[salIdx(e, mo)].amount : e.salary);
function setSalary(e, amount, from) { /* from فارغ = تصحيح الراتب الساري في الشهر المحدد في البرنامج، وإلا تسري الزيادة من ذلك الشهر */
  amount = +amount;
  if (!e.sals || !e.sals.length) { if (e.salary === amount) return; if (!from) { e.salary = amount; return; } e.sals = [{ from: '0000-00', amount: e.salary }]; }
  if (!from) e.sals[salIdx(e, month)].amount = amount;
  else { const x = e.sals.find(x => x.from === from); if (x) x.amount = amount; else if (salAt(e, from) !== amount) e.sals.push({ from, amount }); }
  e.sals.sort((a, b) => a.from.localeCompare(b.from)); e.salary = e.sals[e.sals.length - 1].amount;
}
function mstat(e, mo) {
  const m = db.moves.filter(x => x.emp === e.id && x.date.startsWith(mo));
  const s = t => m.filter(x => x.type === t).reduce((a, x) => a + x.amount, 0);
  const p = s('buy'), w = s('withdraw') + p, d = s('deduct'), b = s('bonus'), r = s('repay'), c = s('cash'); /* c = دفع كاش من الموظف: يقلل الدين فقط ولا يمسّ الراتب */
  const base = (worked(e, mo) ? salEff(e, mo) : 0) + b - w - d; /* قبل التسديد */
  return { w, p, d, b, r, c, base, net: base - r, n: m.filter(x => x.type === 'withdraw' || x.type === 'buy').length };
}
/* الدين المتبقي = الدين السابق + ما زاد من السحوبات عن الراتب (يُرحَّل للشهر التالي) − التسديدات */
function stats(e) {
  const since0 = e.since || month, since = startMo(e) > since0 ? startMo(e) : since0;
  let debt = 0;
  if (month >= since) {
    debt = e.debt0 || 0;
    for (let mo = since; mo < month; mo = nextMonth(mo)) { const x = mstat(e, mo); debt = Math.max(0, debt + Math.max(0, -x.base) - x.r - x.c); }
  }
  /* التسديد يُخصم من الراتب المتاح فقط، وما زاد عنه يُعدّ مبلغاً مدفوعاً نقداً من الموظف (مثلاً تسديد دين سحبٍ زاد عن الراتب في نفس الشهر) */
  const x = mstat(e, month), short = Math.max(0, -x.base);
  return { ...x, net: Math.max(0, x.base - x.r), prev: debt, short, debt: Math.max(0, debt + short - x.r - x.c) };
}
function totals() {
  return active().reduce((t, e) => { const s = stats(e); t.sal += salEff(e, month); t.w += s.w; t.d += s.d; t.b += s.b; t.r += s.r; t.net += s.net; t.debt += s.debt; return t; }, { sal: 0, w: 0, d: 0, b: 0, r: 0, net: 0, debt: 0 });
}

/* نوافذ تنبيه وتأكيد داخل البرنامج (بدل alert/confirm الأصلية التي تُفقد التركيز على ويندوز) */
function notice(msg, ask) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'modal on'; d.style.zIndex = 120;
    d.innerHTML = `<div class="dlg" style="width:380px"><p style="font-size:16px;line-height:1.8">${esc(msg)}</p><div class="act">${ask ? '<button class="btn" id="y">تأكيد</button><button class="btn alt" id="n">إلغاء</button>' : '<button class="btn" id="y">حسناً</button>'}</div></div>`;
    document.body.appendChild(d);
    const done = v => { d.remove(); res(v); };
    d.querySelector('#y').onclick = () => done(true);
    const n = d.querySelector('#n'); if (n) n.onclick = () => done(false);
    d.querySelector('#y').focus();
  });
}

/* ---------- الصفحات: 12 سطراً في كل صفحة ---------- */
const PAGE = 12, pages = { emps: 1, moves: 1, dash: 1, payroll: 1 };
let printAll = false; /* عند الطباعة تُعرض كل الأسطر */
function paged(key, list) {
  const pc = Math.max(1, Math.ceil(list.length / PAGE)); if (pages[key] > pc) pages[key] = pc;
  return printAll ? list : list.slice((pages[key] - 1) * PAGE, pages[key] * PAGE);
}
function pager(key, n) {
  if (n <= PAGE || printAll) return '';
  const pc = Math.ceil(n / PAGE), cp = pages[key], a = (cp - 1) * PAGE + 1, b = Math.min(n, cp * PAGE), nums = [];
  for (let i = 1; i <= pc; i++) if (i === 1 || i === pc || Math.abs(i - cp) <= 2) nums.push(i);
  const btn = (p, t, on, off) => `<button class="btn ${on ? '' : 'alt'} sm" ${off ? 'disabled' : ''} onclick="goPage('${key}',${p})">${t}</button>`;
  let h = btn(cp - 1, 'السابق', false, cp === 1);
  nums.forEach((p, i) => { if (i && p - nums[i - 1] > 1) h += '<span class="pg-dots">…</span>'; h += btn(p, p, p === cp, false); });
  h += btn(cp + 1, 'التالي', false, cp === pc);
  return `<div class="pager noprint">${h}<span class="pg-info">${a}–${b} من ${n}</span></div>`;
}
function goPage(key, p) { pages[key] = p; render(); }
function resetPages() { Object.keys(pages).forEach(k => pages[k] = 1); }
function payPrint() { printAll = true; render(); window.print(); printAll = false; render(); api.refocus(); }

/* ---------- نافذة النماذج ---------- */
function form(title, fields, onOk) {
  const m = $('#modal');
  m.innerHTML = `<div class="dlg"><h2>${title}</h2>` + fields.map(f => f.head ? `<label style="margin-top:16px;color:#222"><b>${f.head}</b></label>` : f.chk ? `<label style="display:flex;align-items:center;gap:8px;margin:6px 0;color:inherit;font-size:14px"><input type="checkbox" id="f_${f.k}" ${f.v ? 'checked' : ''} style="width:auto;margin:0"> ${esc(f.l)}</label>` : `<label>${f.l}</label>` + (f.opts
    ? `<select id="f_${f.k}">${f.opts.map(o => `<option value="${o[0]}" ${o[0] == f.v ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`
    : `<input id="f_${f.k}" type="${f.t || 'text'}" value="${esc(f.v ?? '')}">`)).join('') +
    `<div class="act"><button class="btn" id="ok">حفظ</button><button class="btn alt" id="no">إلغاء</button></div></div>`;
  m.classList.add('on');
  $('#no').onclick = () => m.classList.remove('on');
  $('#ok').onclick = () => {
    const v = {}; fields.forEach(f => { if (f.head) return; v[f.k] = f.chk ? $('#f_' + f.k).checked : $('#f_' + f.k).value.trim(); });
    if (onOk(v) !== false) m.classList.remove('on');
  };
  const first = m.querySelector('input,select'); if (first) first.focus();
}

/* ---------- الموظفون ---------- */
function empForm(id) {
  if (!can('editEmp')) return denied();
  const e = id ? emp(id) : {};
  form(id ? 'تعديل بيانات الموظف' : 'إضافة موظف', [
    { k: 'name', l: 'اسم الموظف', v: e.name }, { k: 'job', l: 'الوظيفة', v: e.job },
    { k: 'salary', l: id ? 'الراتب الشهري (الساري في الشهر المختار)' : 'الراتب الشهري', t: 'number', v: id ? salAt(e, month) : e.salary },
    ...(id ? [{ k: 'from', l: 'إذا تغيّر الراتب فيسري من شهر (اتركه فارغاً لتصحيح الراتب الساري دون سجل جديد)', t: 'month', v: month }] : []),
    { k: 'phone', l: 'رقم الهاتف', v: e.phone },
    { k: 'addr', l: 'العنوان (السكن)', v: e.addr },
    { k: 'debt0', l: 'دين سابق على الموظف (إن وجد)', t: 'number', v: e.debt0 },
    { k: 'inst', l: 'القسط الشهري المتفق عليه لتسديد الدين', t: 'number', v: e.inst },
    { k: 'start', l: 'تاريخ مباشرة العمل (يُحسب الراتب من شهر المباشرة)', t: 'date', v: id ? (e.start || '') : (today().slice(0, 7) === month ? today() : month + '-01') },
    { k: 'pro', l: 'احتساب راتب شهر المباشرة بنسبة أيام العمل (للموظف الجديد)', chk: true, v: id ? !!e.pro : true },
    { k: 'since', l: 'الدين محسوب اعتباراً من شهر', t: 'month', v: e.since || month },
    { k: 'active', l: 'الحالة', v: e.active === false ? '0' : '1', opts: [['1', 'يعمل حالياً'], ['0', 'متوقف']] }
  ], v => {
    if (!v.name || !(+v.salary >= 0) || v.salary === '') { notice('أدخل اسم الموظف وراتبه'); return false; }
    const o = { name: v.name, job: v.job, salary: +v.salary, phone: v.phone, addr: (v.addr || '').trim(), pro: !!v.pro, active: v.active === '1', debt0: +v.debt0 || 0, inst: +v.inst || 0, since: v.since || month, start: v.start || '' };
    if (!id && !canAdd(1)) { notice(trialMsg()); return false; }
    if (id) { const { salary, ...rest } = o; Object.assign(e, rest); setSalary(e, salary, v.from); } else db.employees.push({ id: db.seq++, ...o });
    save(); render();
  });
}
function salHistory(id) {
  const e = emp(id); if (!e || !e.sals) return;
  const m = $('#modal');
  m.innerHTML = `<div class="dlg"><h2>سجل راتب ${esc(e.name)}</h2><table><tr><th>يسري من</th><th>الراتب</th><th></th></tr>
  ${e.sals.map(x => `<tr><td>${x.from === '0000-00' ? 'من البداية' : monthName(x.from)}</td><td>${fmt(x.amount)}</td><td>${x.from === '0000-00' ? '' : `<button class="btn del sm" onclick="delSal(${e.id},'${x.from}')">حذف</button>`}</td></tr>`).join('')}</table>
  <p class="note">يُحسب راتب كل شهر من آخر سطر يسري في ذلك الشهر أو قبله، فلا تتغير الأشهر السابقة عند الزيادة.</p>
  <div class="act"><button class="btn alt" id="no">إغلاق</button></div></div>`;
  m.classList.add('on'); $('#no').onclick = () => m.classList.remove('on');
}
async function delSal(id, from) {
  if (!can('delEmp')) return denied();
  const e = emp(id); if (!e || !await notice('حذف هذا السطر؟ سيعود راتب أشهره إلى السطر الذي قبله.', true)) return;
  e.sals = e.sals.filter(x => x.from !== from); e.salary = e.sals[e.sals.length - 1].amount;
  if (e.sals.length === 1) { e.salary = e.sals[0].amount; delete e.sals; }
  save(); render(); if (e.sals) salHistory(id); else $('#modal').classList.remove('on');
}
/* ---------- استيراد الموظفين من Excel ---------- */
let impRows = [];
async function excelTpl() {
  try {
    const r = await api.excelTemplate();
    if (r === true) notice('تم حفظ القالب وفتح مكانه. املأ الأسماء ثم اضغط «استيراد من Excel».');
    else if (r && r.error) notice('تعذر إنشاء القالب: ' + r.error + '. جرّب الحفظ في مجلد آخر مثل المستندات أو سطح المكتب.');
  } catch (e) { notice('تعذر إنشاء القالب: ' + (e.message || e)); }
}
const num = v => { if (typeof v === 'number') return v; const s = String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,،\s]/g, ''); return s === '' ? 0 : Number(s); };
const HEAD = [['start', ['مباشر', 'تعيين', 'بدء', 'بداية', 'start']], ['inst', ['قسط', 'inst']], ['debt0', ['دين', 'debt']], ['salary', ['راتب', 'salary']], ['phone', ['هاتف', 'جوال', 'موبايل', 'phone']], ['addr', ['عنوان', 'سكن', 'address', 'addr']], ['job', ['وظيف', 'مهنة', 'job']], ['name', ['اسم', 'name']]];
function parseStart(v) {
  const s = String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim(), p = n => String(n).padStart(2, '0');
  let m = s.match(/^(\d{4})[-\/.](\d{1,2})(?:[-\/.](\d{1,2}))?/); if (m) return m[1] + '-' + p(m[2]) + '-' + p(m[3] || 1);
  m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/); if (m) return m[3] + '-' + p(m[2]) + '-' + p(m[1]);
  return '';
}
async function importEmps() {
  if (!can('editEmp')) return denied();
  const r = await api.importExcel(); if (!r) return;
  if (r.error) { notice('تعذرت قراءة الملف: ' + r.error); return; }
  let rows = r.rows.filter(a => a.some(c => String(c).trim() !== ''));
  let map = { name: 0, job: 1, salary: 2, phone: 3, debt0: 4, inst: 5, start: 6, addr: 7 };
  if (rows.length) { // اكتشاف صف العناوين
    const m = {}; rows[0].forEach((c, i) => { const t = String(c).trim().toLowerCase(); const h = HEAD.find(([k, ws]) => !(k in m) && ws.some(w => t.includes(w))); if (h) m[h[0]] = i; });
    if ('name' in m) { map = { name: -1, job: -1, salary: -1, phone: -1, debt0: -1, inst: -1, start: -1, addr: -1, ...m }; rows = rows.slice(1); }
  }
  const seen = new Set(db.employees.map(e => e.name.trim()));
  impRows = rows.map(a => {
    const g = k => map[k] >= 0 ? a[map[k]] : '';
    let phone = String(g('phone') ?? '').trim(); if (/^7\d{9}$/.test(phone)) phone = '0' + phone;
    const o = { name: String(g('name')).trim(), job: String(g('job')).trim(), salary: num(g('salary')), phone, debt0: num(g('debt0')), inst: num(g('inst')), start: parseStart(g('start')), addr: String(g('addr') ?? '').trim() };
    let st = 'ok';
    if (!o.name) st = 'err:الاسم فارغ'; else if (isNaN(o.salary) || isNaN(o.debt0) || isNaN(o.inst) || o.salary < 0) st = 'err:رقم غير صحيح';
    else if (seen.has(o.name)) st = 'dup'; else seen.add(o.name);
    return { ...o, st };
  });
  if (!impRows.length) { notice('لم أجد أي صفوف بيانات في الملف.'); return; }
  const ok = impRows.filter(x => x.st === 'ok').length, dup = impRows.filter(x => x.st === 'dup').length, er = impRows.filter(x => x.st.startsWith('err')).length;
  const lab = x => x.st === 'ok' ? '<span class="tag bonus">جديد</span>' : x.st === 'dup' ? '<span class="tag deduct">موجود مسبقاً</span>' : `<span class="tag withdraw">${esc(x.st.slice(4))}</span>`;
  const m = $('#modal');
  m.innerHTML = `<div class="dlg" style="width:780px;max-width:94vw"><h2>معاينة الاستيراد</h2>
  <p class="sub">جديد: <b>${ok}</b> — موجود مسبقاً: <b>${dup}</b> — به خطأ: <b>${er}</b></p>
  <div style="max-height:46vh;overflow:auto"><table><tr><th>الاسم</th><th>الوظيفة</th><th>الراتب</th><th>الهاتف</th><th>العنوان</th><th>الدين</th><th>المباشرة</th><th>الحالة</th></tr>
  ${impRows.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.job)}</td><td>${fmt(x.salary)}</td><td>${esc(x.phone)}</td><td>${esc(x.addr)}</td><td>${fmt(x.debt0)}</td><td>${esc(x.start)}</td><td>${lab(x)}</td></tr>`).join('')}</table></div>
  ${dup ? `<label>الموظفون الموجودون مسبقاً (بنفس الاسم)</label><select id="f_dupmode"><option value="skip">تجاهلهم</option><option value="update">تحديث بياناتهم</option></select>` : ''}
  <div class="act"><button class="btn" id="ok">استيراد</button><button class="btn alt" id="no">إلغاء</button></div></div>`;
  m.classList.add('on');
  $('#no').onclick = () => m.classList.remove('on');
  $('#ok').onclick = () => {
    if (!canAdd(ok)) { notice(trialMsg() + ' (تحاول إضافة ' + ok + ' موظف)'); return; }
    const upd = $('#f_dupmode') && $('#f_dupmode').value === 'update'; let a = 0, u = 0;
    impRows.forEach(x => {
      const o = { name: x.name, job: x.job, salary: x.salary, phone: x.phone, addr: x.addr, debt0: x.debt0, inst: x.inst, start: x.start };
      if (!o.addr) delete o.addr; // لا نمسح عنواناً محفوظاً عند التحديث
      if (!o.start) delete o.start;
      if (x.st === 'ok') { db.employees.push({ id: db.seq++, ...o, pro: true, active: true, since: month }); a++; }
      else if (x.st === 'dup' && upd) { const e = db.employees.find(e => e.name.trim() === x.name); if (e) { const { salary, ...rest } = o; Object.assign(e, rest); setSalary(e, salary, ''); u++; } }
    });
    m.classList.remove('on'); save(); render();
    notice('تمت إضافة ' + a + ' موظف' + (u ? ' وتحديث ' + u : '') + '.');
  };
}

async function delEmp(id) {
  if (!can('delEmp')) return denied();
  if (!await notice('حذف الموظف مع كل سحوباته؟', true)) return;
  db.employees = db.employees.filter(e => e.id !== id); db.moves = db.moves.filter(m => m.emp !== id); save(); render();
}

/* ---------- الحركات ---------- */
function moveForm(empId) {
  if (!can('addMove')) return denied();
  const list = active(); /* الموظف المحدد يُضاف للقائمة حتى لو لم يبدأ عمله بعد في الشهر المعروض، لئلا تُسجَّل الحركة على موظف آخر */
  if (empId && emp(empId) && !list.some(e => e.id === empId)) list.push(emp(empId));
  if (!list.length) { notice('أضف موظفاً أولاً'); return; }
  const td = today();
  let wantPrint = false; /* ضُغط زر «حفظ وطباعة الوصل» */
  form('تسجيل حركة', [
    { k: 'emp', l: 'الموظف', v: empId || list[0].id, opts: list.map(e => [e.id, e.name]) },
    { k: 'type', l: 'نوع الحركة', v: 'withdraw', opts: Object.entries(T) },
    { k: 'date', l: 'التاريخ', t: 'date', v: td.startsWith(month) ? td : month + '-01' },
    { k: 'time', l: 'الوقت', t: 'time', v: nowT() },
    { k: 'amount', l: 'المبلغ', t: 'number' }, { k: 'note', l: 'ملاحظة (إلزامية عند الشراء: اكتب ماذا تم شراؤه)' }
  ], v => {
    if (!(+v.amount > 0) || !v.date) { notice('أدخل مبلغاً صحيحاً وتاريخاً'); return false; }
    if (v.type === 'repay' || v.type === 'cash') { // لا يُقبل تسديد دين إلا إذا كان على الموظف دين، وبحدود المتبقي
      const e = emp(+v.emp), left = statsAt(e, v.date.slice(0, 7)).debt; /* الدين المتبقي بما فيه ما زاد من السحوبات عن الراتب في نفس الشهر */
      if (left <= 0) { notice('لا يوجد دين على ' + e.name + ' في هذا الشهر، فلا يمكن تسجيل تسديد دين.'); return false; }
      if (v.type === 'repay') { const avail = Math.max(0, mstat(e, v.date.slice(0, 7)).net); if (+v.amount > avail) { notice('التسديد من الراتب لا يزيد عن المتبقي من راتب ' + e.name + ' (' + avail.toLocaleString('en-US') + ' ' + db.settings.currency + '). سجّل الباقي بنوع «تسديد دين كاش».'); return false; } }
      if (+v.amount > left) { notice('المبلغ أكبر من الدين المتبقي على ' + e.name + ' (' + left.toLocaleString('en-US') + ' ' + db.settings.currency + ').'); return false; }
    }
    if (v.type === 'buy' && !String(v.note || '').trim()) { notice('اكتب ماذا تم شراؤه (تفاصيل الشراء) في خانة الملاحظة.'); return false; }
    const pr = wantPrint;
    const add = () => { db.moves.push({ id: db.seq++, emp: +v.emp, type: v.type, date: v.date, time: v.time || '', amount: +v.amount, note: v.note, by: cu ? cu.name : '' }); save(); render(); if (pr) printRcpt(db.moves[db.moves.length - 1].id); };
    if (v.type === 'withdraw' || v.type === 'buy') { // سحب أو شراء أكثر من المتبقي من الراتب
      const what = v.type === 'buy' ? 'الشراء' : 'السحب', e = emp(+v.emp), left = Math.max(0, mstat(e, v.date.slice(0, 7)).net);
      if (+v.amount > left) {
        const L = left.toLocaleString('en-US') + ' ' + db.settings.currency;
        if (db.settings.overMode !== 'debt') { notice(what + ' أكبر من المتبقي من راتب ' + e.name + ' لهذا الشهر (' + L + '). لا يمكن تسجيله.'); return false; }
        notice(what + ' أكبر من المتبقي من راتب ' + e.name + ' (' + L + '). سيُسجَّل الفرق ديناً عليه ويُرحَّل للشهر التالي. هل تريد المتابعة؟', true).then(ok => { if (ok) { add(); $('#modal').classList.remove('on'); } });
        return false;
      }
    }
    add();
  });
  const pb = document.createElement('button'); pb.className = 'btn brass'; pb.id = 'okp'; pb.textContent = 'حفظ وطباعة الوصل';
  pb.onclick = () => { wantPrint = true; $('#ok').click(); wantPrint = false; };
  $('#ok').after(pb);
}
async function delMove(id) { if (!can('delMove')) return denied(); if (await notice('حذف هذه الحركة؟', true)) { db.moves = db.moves.filter(m => m.id !== id); save(); render(); } }
/* ---------- وصولات الحركات: وصل مستقل لكل حركة ---------- */
const canRcpt = () => can('payroll') || can('addMove') || can('acct');
const rcptNames = { withdraw: 'وصل سحب', buy: 'وصل شراء', deduct: 'إشعار خصم', bonus: 'وصل مكافأة', repay: 'وصل تسديد دين من الراتب', cash: 'وصل تسديد دين نقداً' };
function rcptHTML(m) {
  const e = emp(m.emp) || {};
  const row = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
  return `<div class="rc"><div class="rc-h"><b>${esc(db.settings.company)}</b><h2>${rcptNames[m.type]}</h2><span>رقم الوصل: ${m.id}</span></div>
  <table>${row('اسم الموظف', esc(e.name))}${e.job ? row('الوظيفة', esc(e.job)) : ''}${row('التاريخ', `<bdi dir="ltr">${esc(dtx(m))}</bdi>`)}${row('المبلغ', `<b class="rc-am">${fmt(m.amount)}</b>`)}${row(m.type === 'buy' ? 'تفاصيل الشراء' : 'ملاحظة', esc(m.note) || '—')}${m.by ? row('سجّلها', esc(m.by)) : ''}</table>
  <div class="rc-s"><span>توقيع المحاسب: ..............</span><span>توقيع الموظف: ..............</span></div></div>`;
}
function printRcpts(list) {
  if (!canRcpt()) return denied();
  if (!list.length) return notice('لا توجد حركات للطباعة.');
  const d = document.createElement('div'); d.id = 'receipts'; d.innerHTML = list.map(rcptHTML).join('');
  document.body.appendChild(d); document.body.classList.add('rcpt');
  window.print();
  document.body.classList.remove('rcpt'); d.remove(); api.refocus();
}
const printRcpt = id => printRcpts(db.moves.filter(m => m.id === id));
const movesList = () => db.moves.filter(m => m.date.startsWith(month) && (!fEmp || m.emp == fEmp) && (!fType || m.type === fType)).sort((a, b) => byDT(b, a));
/* نافذة وصولات موظف واحد: حسب الشهر، مع إمكانية طباعة وصل واحد أو الكل */
function empRcpts(id, type = '', mo = month) {
  if (!canRcpt()) return denied();
  const e = emp(id), months = [...new Set([month, ...db.moves.filter(m => m.emp === id).map(m => m.date.slice(0, 7))])].sort().reverse();
  const list = db.moves.filter(m => m.emp === id && (!type || m.type === type) && (!mo || m.date.startsWith(mo))).sort((a, b) => byDT(b, a));
  const m = $('#modal');
  m.innerHTML = `<div class="dlg" style="width:640px;max-height:85vh;overflow:auto"><h2>وصولات — ${esc(e.name)}</h2>
  <select id="rm"><option value="">كل الأشهر</option>${months.map(x => `<option value="${x}" ${x === mo ? 'selected' : ''}>${monthName(x)}</option>`).join('')}</select>
  <select id="rt"><option value="">كل الأنواع</option>${Object.entries(T).map(([k, v]) => `<option value="${k}" ${type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <table><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th></th></tr>${list.map(r => `<tr><td>${dtx(r)}</td><td>${T[r.type]}${r.note ? `<small style="display:block">${esc(r.note)}</small>` : ''}</td><td>${fmt(r.amount)}</td><td><button class="btn alt sm" onclick="printRcpt(${r.id})">طباعة الوصل</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty">لا توجد حركات</td></tr>'}</table>
  <div class="act"><button class="btn brass" id="all">طباعة الكل (${list.length}) </button><button class="btn alt" id="no">إغلاق</button></div></div>`;
  m.classList.add('on');
  $('#rt').onchange = x => empRcpts(id, x.target.value, mo);
  $('#rm').onchange = x => empRcpts(id, type, x.target.value);
  $('#all').onclick = () => printRcpts([...list].reverse());
  $('#no').onclick = () => m.classList.remove('on');
}
function statement(id) {
  if (!can('payroll')) return denied();
  const e = emp(id), s = stats(e);
  const rows = db.moves.filter(x => x.emp === id && x.date.startsWith(month)).sort(byDT);
  const m = $('#modal');
  m.innerHTML = `<div class="dlg"><p class="sub" style="margin:0 0 4px">${esc(db.settings.company)}</p><h2>قسيمة راتب — ${esc(e.name)} — ${monthName(month)}</h2>
  <table><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th></tr>${rows.map(r => `<tr><td>${dtx(r)}</td><td><span class="tag ${r.type}">${T[r.type]}</span>${r.type === 'buy' && r.note ? `<small style="display:block;color:#5a6b69">${esc(r.note)}</small>` : ''}</td><td>${fmt(r.amount)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">لا توجد حركات هذا الشهر</td></tr>'}</table>
  ${(() => { const p = propInfo(e, month); if (!p) return `<p style="margin-top:14px">الراتب: <b>${fmt(salEff(e, month))}</b> — صافي المستحق: <b class="pos">${fmt(s.net)}</b> — الدين المتبقي: <b class="${s.debt ? 'neg' : 'pos'}">${fmt(s.debt)}</b></p>`; return `<table style="margin-top:14px"><tr><td>الراتب الشهري الكامل</td><td style="white-space:nowrap"><b>${fmt(salAt(e, month))}</b></td></tr>
    <tr><td>أيام العمل (من يوم ${startDay(e)} إلى ${p.of})</td><td style="white-space:nowrap"><b>${p.days} من ${p.of} يوماً</b></td></tr>
    <tr><td>راتب أيام العمل</td><td style="white-space:nowrap"><b>${fmt(salEff(e, month))}</b></td></tr>
    ${s.b ? `<tr><td>+ مكافآت</td><td style="white-space:nowrap">${fmt(s.b)}</td></tr>` : ''}${s.w ? `<tr><td>− سحوبات${s.p ? ' (منها مشتريات ' + fmt(s.p) + ')' : ''}</td><td style="white-space:nowrap">${fmt(s.w)}</td></tr>` : ''}${s.d ? `<tr><td>− خصومات</td><td style="white-space:nowrap">${fmt(s.d)}</td></tr>` : ''}${s.r ? `<tr><td>− تسديد دين</td><td style="white-space:nowrap">${fmt(s.r)}</td></tr>` : ''}
    <tr><td><b>صافي المستحق</b></td><td style="white-space:nowrap"><b class="pos">${fmt(s.net)}</b></td></tr>
    <tr><td>الدين المتبقي</td><td style="white-space:nowrap"><b class="${s.debt ? 'neg' : 'pos'}">${fmt(s.debt)}</b></td></tr></table>`; })()}
  <p style="margin-top:34px;display:flex;justify-content:space-between"><span>توقيع المحاسب: ..........</span><span>توقيع الموظف: ..........</span></p><div class="act"><button class="btn brass" id="pr">طباعة القسيمة</button><button class="btn alt" id="no">إغلاق</button></div></div>`;
  m.classList.add('on'); $('#no').onclick = () => m.classList.remove('on');
  $('#pr').onclick = () => { document.body.classList.add('slip'); window.print(); document.body.classList.remove('slip'); api.refocus(); };
}

/* ---------- عرض التبويبات ---------- */
function alertBox(bars) {
  const hot = bars.filter(b => b.p >= AL());
  return hot.length ? `<div class="alert">تنبيه: ${hot.map(b => esc(b.e.name) + ' (' + Math.round(b.p) + '%)').join('، ')} وصلوا إلى ${AL()}% أو أكثر من رواتبهم هذا الشهر</div>` : '';
}
function trendBox() {
  const ms = []; let mo = month;
  for (let i = 0; i < 6; i++) { ms.unshift(mo); mo = prevMonth(mo); }
  const v = ms.map(m => active().reduce((a, e) => a + mstat(e, m).w, 0)), mx = Math.max(...v, 1);
  return `<h3 style="margin-bottom:10px">سحوبات آخر 6 أشهر</h3><div class="box trend">${ms.map((m, i) => `<div class="col"><small>${v[i].toLocaleString('en-US')}</small><i class="${m === month ? 'cur' : ''}" style="height:${Math.round(v[i] / mx * 110) + 4}px"></i><span>${monthName(m)}</span></div>`).join('')}</div>`;
}
function viewDash() {
  const t = totals(), list = active();
  const bars = list.map(e => { const s = stats(e), sa = salEff(e, month), p = sa ? Math.min(100, s.w / sa * 100) : 0; return { e, s, p }; }).sort((a, b) => b.p - a.p);
  return `<h1>لوحة المتابعة</h1><p class="sub">${monthName(month)}</p>
  <div class="cards">
    <div class="k"><small>عدد الموظفين</small><strong>${list.length}</strong></div>
    <div class="k b"><small>إجمالي الرواتب</small><strong>${fmt(t.sal)}</strong></div>
    <div class="k r"><small>إجمالي السحوبات</small><strong>${fmt(t.w)}</strong></div>
    <div class="k g"><small>صافي المتبقي للدفع</small><strong>${fmt(t.net)}</strong></div>
    <div class="k r"><small>إجمالي الديون على الموظفين</small><strong>${fmt(t.debt)}</strong></div>
  </div>
  ${alertBox(bars)}${trendBox()}<h3 style="margin-bottom:10px">نسبة السحب من الراتب لكل موظف</h3>
  <div class="box"><table><tr><th>الموظف</th><th>السحوبات</th><th>عدد مرات السحب</th><th>النسبة من الراتب</th><th>الدين المتبقي</th></tr>
  ${paged('dash', bars).map(({ e, s, p }) => `<tr><td>${esc(e.name)}</td><td>${fmt(s.w)}</td><td>${s.n}</td>
  <td><div style="display:flex;align-items:center;gap:10px"><div class="meter" style="flex:1"><i class="${p >= AL() ? 'hi' : p >= AL() * 0.6 ? 'mid' : ''}" style="width:${p}%"></i></div><span>${Math.round(p)}%</span></div></td><td class="${s.debt ? 'neg' : ''}">${fmt(s.debt)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">أضف موظفين من تبويب «الموظفون» لتبدأ المتابعة</td></tr>'}</table></div>${pager('dash', bars.length)}`;
}
const empList = () => db.employees.filter(e => !fq || (e.name + ' ' + (e.job || '') + ' ' + (e.addr || '')).includes(fq));
function viewEmps() {
  return `<h1>الموظفون</h1><p class="sub">بيانات الموظفين ورواتبهم الأساسية</p>
  <div class="bar">${can('editEmp') ? `<button class="btn" onclick="empForm()">إضافة موظف</button> <button class="btn alt" onclick="importEmps()">استيراد من Excel</button> <button class="btn alt" onclick="excelTpl()">قالب Excel</button>` : ''}${can('acct') ? `<button class="btn brass" onclick="waAll()">إرسال الكشف للجميع (واتساب)</button>` : ''}<input id="fq" placeholder="بحث بالاسم أو الوظيفة أو العنوان" value="${esc(fq)}" oninput="fq=this.value;pages.emps=1;render();const i=$('#fq');i.focus();i.setSelectionRange(fq.length,fq.length)"></div>
  <div class="box"><table><tr><th>الاسم</th><th>الوظيفة</th><th>الراتب</th><th>صافي المستحق</th><th>الدين المتبقي</th><th>الحالة</th><th></th></tr>
  ${paged('emps', empList()).map(e => `<tr><td><b>${esc(e.name)}</b>${e.addr ? `<small style="display:block;max-width:150px;white-space:normal;line-height:1.4;color:var(--mut)">${esc(e.addr)}</small>` : ''}${e.start ? `${e.addr ? '' : '<br>'}<small style="color:var(--mut)">باشر: <bdi dir="ltr">${esc(e.start)}</bdi></small>` : ''}</td><td>${esc(e.job)}</td><td>${fmt(salAt(e, month))}${propNoteEmp(e, month)}</td><td><b class="pos">${fmt(stats(e).net)}</b></td><td class="${stats(e).debt ? 'neg' : ''}">${fmt(stats(e).debt)}</td><td>${e.active === false ? 'متوقف' : 'يعمل'}</td>
  <td>${e.active === false || !can('addMove') ? '' : `<button class="btn sm" onclick="moveForm(${e.id})">تسجيل حركة</button> `}${can('payroll') ? `<button class="btn alt sm" onclick="statement(${e.id})">قسيمة الراتب</button> ` : ''}${can('acct') ? `<button class="btn alt sm" onclick="acctOpen(${e.id})">كشف حساب</button> <button class="btn alt sm" onclick="waAll(${e.id})">واتساب</button> ` : ''}${can('editEmp') ? `${e.sals && e.sals.length > 1 ? `<button class="btn alt sm" onclick="salHistory(${e.id})">سجل الراتب</button> ` : ''}<button class="btn alt sm" onclick="empForm(${e.id})">تعديل</button> ` : ''}${can('delEmp') ? `<button class="btn del sm" onclick="delEmp(${e.id})">حذف</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">لا يوجد موظفون بعد. اضغط «إضافة موظف».</td></tr>'}</table></div>${pager('emps', empList().length)}`;
}
function viewMoves() {
  const rows = movesList();
  return `<h1>السحوبات والحركات</h1><p class="sub">${monthName(month)} — سحوبات ومشتريات وخصومات ومكافآت</p>
  <div class="bar">${can('addMove') ? '<button class="btn" onclick="moveForm()">تسجيل سحب / شراء / حركة</button>' : ''}
  <select onchange="fEmp=this.value;pages.moves=1;render()"><option value="">كل الموظفين</option>${db.employees.map(e => `<option value="${e.id}" ${fEmp == e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
  <select onchange="fType=this.value;pages.moves=1;render()"><option value="">كل الأنواع</option>${Object.entries(T).map(([k, v]) => `<option value="${k}" ${fType === k ? 'selected' : ''}>${v}</option>`).join('')}</select>${canRcpt() ? ' <button class="btn brass" onclick="printRcpts(movesList().reverse())">طباعة كل الوصولات المعروضة</button>' : ''}</div>
  <div class="box"><table><tr><th>التاريخ</th><th>الموظف</th><th>النوع</th><th>المبلغ</th><th>ملاحظة</th>${usersOn() ? '<th>سجّلها</th>' : ''}<th></th></tr>
  ${paged('moves', rows).map(r => `<tr><td>${dtx(r)}</td><td>${esc(emp(r.emp)?.name)}</td><td><span class="tag ${r.type}">${T[r.type]}</span></td><td>${fmt(r.amount)}</td><td>${esc(r.note)}</td>${usersOn() ? `<td>${esc(r.by)}</td>` : ''}<td>${canRcpt() ? `<button class="btn alt sm" onclick="printRcpt(${r.id})">طباعة وصل</button> ` : ''}${can('delMove') ? `<button class="btn del sm" onclick="delMove(${r.id})">حذف</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">لا توجد حركات في هذا الشهر</td></tr>'}</table></div>${pager('moves', rows.length)}`;
}
function viewPayroll() {
  const t = totals();
  return `<div class="ph"><h1>${esc(db.settings.company)}</h1></div><h1>كشف رواتب ${monthName(month)}</h1><p class="sub">الراتب + المكافآت − السحوبات − الخصومات − تسديد الدين = صافي المستحق. ما زاد من السحوبات عن الراتب يُرحَّل كدين للشهر التالي</p>
  <div class="bar noprint"><button class="btn brass" onclick="payPrint()">طباعة الكشف</button><button class="btn alt" onclick="exportCsv()">تصدير Excel (CSV)</button></div>
  <div class="box"><table class="pt"><tr><th>الموظف</th><th>الراتب</th><th>مكافآت</th><th>السحوبات</th><th>خصومات</th><th>تسديد دين</th><th>صافي المستحق</th><th>الدين المتبقي</th></tr>
  ${paged('payroll', active()).map(e => { const s = stats(e); return `<tr><td><b>${esc(e.name)}</b> <button class="btn alt sm noprint" onclick="statement(${e.id})">قسيمة</button></td><td>${fmt(salEff(e, month))}${propNote(e, month)}</td><td>${fmt(s.b)}</td><td class="neg">${fmt(s.w)}</td><td>${fmt(s.d)}</td><td>${fmt(s.r)}${s.c ? `<br><small style="color:var(--mut)">+ كاش ${fmt(s.c)}</small>` : ''}${e.inst > 0 && s.prev > 0 && !s.r ? ` <button class="btn alt sm noprint" onclick="payInst(${e.id})">خصم القسط</button>` : ''}</td><td><b class="pos">${fmt(s.net)}</b></td><td class="${s.debt ? 'neg' : ''}">${fmt(s.debt)}</td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">لا يوجد موظفون</td></tr>'}
  <tfoot><tr><td>الإجمالي</td><td>${fmt(t.sal)}</td><td>${fmt(t.b)}</td><td>${fmt(t.w)}</td><td>${fmt(t.d)}</td><td>${fmt(t.r)}</td><td>${fmt(t.net)}</td><td>${fmt(t.debt)}</td></tr></tfoot></table></div>${pager('payroll', active().length)}`;
}
function payInst(id) {
  if (!can('addMove')) return denied();
  const e = emp(id), s = stats(e), td = today(), amt = Math.min(e.inst, s.prev, Math.max(0, s.net));
  if (!(amt > 0)) { notice('لا يوجد راتب متبقٍ لخصم القسط منه. سجّل الدفع بنوع «تسديد دين كاش».'); return; }
  db.moves.push({ id: db.seq++, emp: id, type: 'repay', date: td.startsWith(month) ? td : month + '-01', time: nowT(), amount: amt, note: 'قسط شهري', by: cu ? cu.name : '' });
  save(); render();
}
function exportCsv() {
  const h = ['الموظف', 'الراتب', 'مكافآت', 'السحوبات', 'خصومات', 'تسديد دين', 'الصافي', 'الدين المتبقي'];
  const r = active().map(e => { const s = stats(e); return [/^[=+\-@]/.test(e.name) ? "'" + e.name : e.name, salEff(e, month), s.b, s.w, s.d, s.r, s.net, s.debt]; });
  api.saveText(`كشف-رواتب-${month}.csv`, [h, ...r].map(x => x.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n'));
}
/* ---------- الكشف السنوي ---------- */
let yr = String(new Date().getFullYear());
const ANCSS = `.an{--ink:#12312f;--ink2:#1d4a46;--brass:#b8862b;--red:#b23a48;--green:#2f7d5b;--line:#d5dedc;--mut:#62807c;--soft:#f4f7f6;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:var(--ink);direction:rtl;font-size:13px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.an *{box-sizing:border-box}
.an-head{background:var(--ink);color:#fff;border-radius:12px;padding:22px 26px;display:flex;justify-content:space-between;align-items:center;border-bottom:5px solid var(--brass);margin-bottom:16px}
.an-head small{color:#9fb9b5;display:block;font-size:13px}
.an-head h1{font-size:24px;margin:4px 0 0;color:#fff}
.an-year{font-size:40px;font-weight:800;color:var(--brass);text-align:left;line-height:1}
.an-year small{font-size:11px;font-weight:400;margin-top:8px;color:#9fb9b5}
.an-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:6px}
.an-kpis>div{background:#fff;border:1px solid var(--line);border-top:4px solid var(--ink);border-radius:10px;padding:12px 14px}
.an-kpis>.r{border-top-color:var(--red)}.an-kpis>.g{border-top-color:var(--green)}.an-kpis>.b{border-top-color:var(--brass)}
.an-kpis small{color:var(--mut)}.an-kpis b{display:block;font-size:17px;margin-top:4px}
.an-h{font-size:16px;margin:22px 0 10px;padding-right:10px;border-right:4px solid var(--brass)}
.an-h small{color:var(--mut);font-weight:400;font-size:12px;margin-right:8px}
.an-t{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line)}
.an-t th{background:var(--ink);color:#fff;padding:9px 8px;font-size:12px;font-weight:600;text-align:center;border:1px solid var(--ink2)}
.an-t td{padding:8px;border:1px solid #e3ebe9;text-align:center;font-variant-numeric:tabular-nums}
.an-t td:first-child,.an-t th:first-child{text-align:right}
.an-t tbody tr:nth-child(even) td{background:var(--soft)}
.an-t tfoot td{background:#e6eeec;font-weight:700;border-top:2px solid var(--brass)}
.an-t .neg{color:var(--red)}.an-t .pos{color:var(--green);font-weight:700}.an-t .mut{color:#9db3af}
.an-card{background:#fff;border:1px solid var(--line);border-radius:10px;margin-bottom:16px;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
.an-ch{display:flex;justify-content:space-between;align-items:center;padding:11px 14px;background:var(--soft);border-bottom:2px solid var(--brass)}
.an-ch b{font-size:15px}.an-ch span{color:var(--mut);font-size:12px;margin-right:8px}
.an-chips{display:flex;gap:8px}.an-chips i{font-style:normal;background:#fff;border:1px solid var(--line);border-radius:20px;padding:3px 11px;font-size:12px}
.an-card .an-t{border:0}
.an-foot{color:var(--mut);font-size:11px;margin-top:14px;text-align:center}
.an-click{cursor:pointer}.an-click:hover td{background:#e3eeeb!important}
.an-hint{color:var(--mut);font-size:12px;margin:-2px 2px 8px}
.dlg.an .an-h{margin-top:18px}
.ac{--g1:#17403d}
.ac-top{display:flex;align-items:center;gap:18px;background:#fff;border:1px solid var(--line);border-top:6px solid var(--brass);border-radius:14px;padding:20px 22px;margin-bottom:14px}
.ac-av{width:68px;height:68px;border-radius:50%;background:linear-gradient(145deg,#d4a14a,#a8781f);color:#fff;font-size:32px;font-weight:800;display:flex;align-items:center;justify-content:center;flex:none;box-shadow:0 4px 10px rgba(125,87,18,.35),inset 0 1px 0 rgba(255,255,255,.4)}
.ac-id{flex:1;min-width:0}.ac-id small{color:var(--mut);font-size:12px}.ac-id h1{font-size:26px;margin:2px 0 8px;color:var(--ink)}
.ac-chips{display:flex;gap:8px;flex-wrap:wrap}.ac-chips i{font-style:normal;background:var(--soft);border:1px solid var(--line);border-radius:20px;padding:3px 12px;font-size:12px}
.ac-per{text-align:center;border-right:1px dashed var(--line);padding-right:20px;display:flex;flex-direction:column;gap:2px}
.ac-per small{color:var(--mut);font-size:11px}.ac-per b{font-size:15px}.ac-per span{color:var(--brass);font-size:12px}
.ac-debt{display:flex;align-items:center;justify-content:space-around;background:linear-gradient(180deg,#1a4744,#0f2b29);color:#fff;border-radius:14px;padding:16px 20px;margin-bottom:14px;border-bottom:5px solid var(--brass)}
.ac-debt small{display:block;color:#9fb9b5;font-size:12px}.ac-debt b{font-size:22px}.ac-end b{color:#f3c978}.ac-arrow{font-size:30px;color:var(--brass)}
.ac-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-bottom:6px}
.ac-t{background:#fff;border:1px solid var(--line);border-right:5px solid var(--ink);border-radius:10px;padding:10px 12px}
.ac-t.r{border-right-color:var(--red)}.ac-t.g{border-right-color:var(--green)}.ac-t.b{border-right-color:var(--brass)}
.ac-t small{color:var(--mut);font-size:11px}.ac-t b{display:block;font-size:16px;margin-top:3px}.ac-t b i{font-style:normal;font-size:10px;color:var(--mut);margin-right:4px;font-weight:400}
.ac-h{font-size:16px;margin:22px 0 10px;display:flex;align-items:center;gap:10px}.ac-h:before{content:"";width:34px;height:4px;border-radius:2px;background:var(--brass)}.ac-h small{color:var(--mut);font-weight:400;font-size:12px}
.ac-tb{width:100%;border-collapse:separate;border-spacing:0;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.ac-tb th{background:#eaf1ef;color:var(--ink2);padding:9px 8px;font-size:12px;text-align:center;border-bottom:2px solid var(--brass)}
.ac-tb td{padding:9px 8px;text-align:center;border-bottom:1px solid #edf2f1;font-variant-numeric:tabular-nums}
.ac-tb th:first-child,.ac-tb td:first-child{text-align:right}.ac-tb tbody tr:nth-child(even) td{background:#f8fbfa}
.ac-tb tfoot td{background:#e3ece9;font-weight:700;border-bottom:0}
.ac-net{background:#dcefe6;color:var(--green);font-weight:700;border-radius:20px;padding:2px 12px;display:inline-block}
.ac-tb .neg{color:var(--red)}.ac-tb .mut,.ac .mut{color:#9db3af}
.ac-mo{background:#fff;border:1px solid var(--line);border-radius:10px;margin-bottom:12px;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
.ac-mh{display:flex;justify-content:space-between;align-items:center;background:#eaf1ef;padding:8px 14px;border-bottom:2px solid var(--brass)}.ac-mh span{color:var(--mut);font-size:12px}
.ac-row{display:grid;grid-template-columns:110px 96px 1fr 120px 130px;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid #edf2f1}.ac-row:last-child{border-bottom:0}
.ac-dt small{display:block;color:var(--mut);font-size:11px}
.ac-p{justify-self:start;font-size:12px;font-weight:700;border-radius:20px;padding:2px 12px}
.ac-p.withdraw{background:#f7e3e6;color:var(--red)}.ac-p.buy{background:#dff0f3;color:#1b6577}.ac-p.deduct{background:#f5ead2;color:#8a6118}.ac-p.cash{background:#e6e0f3;color:#5a3f8c}.ac-p.repay{background:#dde7f3;color:#2b5a8c}.ac-p.bonus{background:#dcefe6;color:var(--green)}
.ac-nt{color:#4a625f;font-size:12.5px}.ac-am{font-weight:800;font-size:15px;text-align:left;font-variant-numeric:tabular-nums}.ac .pos{color:var(--green)}.ac .neg{color:var(--red)}
.ac-rm{text-align:left;font-variant-numeric:tabular-nums;font-size:13px}.ac-rm small{display:block;color:var(--mut);font-size:10px}
.ac-sig{margin-top:36px;display:flex;justify-content:space-between}.ac-sig span{width:200px;border-top:1px solid var(--ink);padding-top:6px;text-align:center;color:var(--mut);font-size:12px}`;
const PDFCSS = `body{margin:0;background:#fff}.an-h.pb{break-before:page;page-break-before:always}.an-card{margin-bottom:14px}`;
{ const st = document.createElement('style'); st.textContent = ANCSS; document.head.appendChild(st); }

function statsAt(e, mo) { const keep = month; month = mo; try { return stats(e); } finally { month = keep; } }
function annualData(y) {
  const cur = today().slice(0, 7);
  const months = Array.from({ length: 12 }, (_, i) => y + '-' + String(i + 1).padStart(2, '0'));
  const hasMoves = (e, mo) => db.moves.some(m => m.emp === e.id && m.date.startsWith(mo));
  const list = db.employees.filter(e => (!startMo(e) || startMo(e) <= y + '-12') && (e.active !== false || hasMoves(e, y + '-')));
  const Z = () => ({ sal: 0, b: 0, w: 0, d: 0, r: 0, net: 0 }), all = Z();
  const emps = list.map(e => {
    const tot = Z();
    const rows = months.map(mo => {
      const label = new Date(mo + '-01').toLocaleDateString('ar', { month: 'long', timeZone: 'UTC' });
      if (mo > cur || !worked(e, mo) || (e.active === false && !hasMoves(e, mo))) return { mo, label, empty: true };
      const s = statsAt(e, mo), r = { mo, label, sal: salEff(e, mo), b: s.b, w: s.w, d: s.d, r: s.r, net: s.net, debt: s.debt };
      ['sal', 'b', 'w', 'd', 'r', 'net'].forEach(k => { tot[k] += r[k]; all[k] += r[k]; });
      return r;
    });
    const lastMo = months[11] <= cur ? months[11] : (months[0] > cur ? null : cur);
    return { id: e.id, name: e.name, job: e.job || '', salary: salAt(e, lastMo || months[11]), start: e.start || '', rows, tot, debt: lastMo && worked(e, lastMo) ? statsAt(e, lastMo).debt : 0 };
  });
  return { year: y, company: db.settings.company, currency: db.settings.currency, printed: today(), emps, tot: all, debt: emps.reduce((a, e) => a + e.debt, 0) };
}
const an = n => n ? Number(n).toLocaleString('en-US') : '<span class="mut">–</span>';
const anTable = e => `<table class="an-t"><thead><tr><th>الشهر</th><th>الراتب</th><th>مكافآت</th><th>السحوبات</th><th>خصومات</th><th>تسديد دين</th><th>الصافي المستحق</th><th>الدين المتبقي</th></tr></thead><tbody>
    ${e.rows.map(r => r.empty ? `<tr><td>${r.label}</td>${'<td class="mut">–</td>'.repeat(7)}</tr>` : `<tr><td>${r.label}</td><td>${an(r.sal)}</td><td>${an(r.b)}</td><td class="neg">${an(r.w)}</td><td>${an(r.d)}</td><td>${an(r.r)}</td><td class="pos">${an(r.net)}</td><td class="${r.debt ? 'neg' : ''}">${an(r.debt)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td>الإجمالي</td><td>${an(e.tot.sal)}</td><td>${an(e.tot.b)}</td><td class="neg">${an(e.tot.w)}</td><td>${an(e.tot.d)}</td><td>${an(e.tot.r)}</td><td class="pos">${an(e.tot.net)}</td><td class="${e.debt ? 'neg' : ''}">${an(e.debt)}</td></tr></tfoot></table>`;
const anChips = e => `<div class="an-chips">${e.start ? `<i>باشر العمل: <b><bdi dir="ltr">${esc(e.start)}</bdi></b></i>` : ''}<i>الراتب الشهري: <b>${Number(e.salary).toLocaleString('en-US')}</b></i><i>الدين المتبقي: <b class="${e.debt ? 'neg' : ''}">${Number(e.debt).toLocaleString('en-US')}</b></i></div>`;
function annualHTML(D, pdf) {
  const cur = esc(D.currency), k = (t, v, c) => `<div class="${c}"><small>${t}</small><b>${Number(v).toLocaleString('en-US')} ${cur}</b></div>`;
  const sumRows = D.emps.map((e, i) => `<tr${pdf ? '' : ` class="an-click" onclick="annualDetail(${i})" title="اضغط لعرض السحوبات والتفاصيل"`}><td><b>${esc(e.name)}</b></td><td>${esc(e.job) || '<span class="mut">–</span>'}</td><td>${an(e.tot.sal)}</td><td>${an(e.tot.b)}</td><td class="neg">${an(e.tot.w)}</td><td>${an(e.tot.d)}</td><td>${an(e.tot.r)}</td><td class="pos">${an(e.tot.net)}</td><td class="${e.debt ? 'neg' : ''}">${an(e.debt)}</td></tr>`).join('');
  const cards = pdf ? D.emps.map(e => `<div class="an-card"><div class="an-ch"><div><b>${esc(e.name)}</b><span>${esc(e.job)}</span></div>${anChips(e)}</div>${anTable(e)}</div>`).join('') : '';
  return `<div class="an"><div class="an-head"><div><small>${esc(D.company)}</small><h1>الكشف السنوي للرواتب</h1></div><div class="an-year">${D.year}<small>تاريخ الإصدار ${D.printed}</small></div></div>
  <div class="an-kpis">${k('إجمالي الرواتب', D.tot.sal, '')}${k('إجمالي السحوبات', D.tot.w, 'r')}${k('إجمالي الصافي المستحق', D.tot.net, 'g')}${k('الدين المتبقي', D.debt, 'b')}</div>
  <h2 class="an-h">ملخص الموظفين<small>المبالغ بالـ ${cur}</small></h2>${pdf ? '' : '<p class="an-hint">اضغط على أي موظف لعرض سحوباته وتفاصيله الشهرية.</p>'}
  <table class="an-t"><thead><tr><th>الموظف</th><th>الوظيفة</th><th>الراتب السنوي</th><th>مكافآت</th><th>السحوبات</th><th>خصومات</th><th>تسديد دين</th><th>الصافي المستحق</th><th>الدين المتبقي</th></tr></thead><tbody>${sumRows}</tbody>
  <tfoot><tr><td colspan="2">الإجمالي</td><td>${an(D.tot.sal)}</td><td>${an(D.tot.b)}</td><td class="neg">${an(D.tot.w)}</td><td>${an(D.tot.d)}</td><td>${an(D.tot.r)}</td><td class="pos">${an(D.tot.net)}</td><td class="${D.debt ? 'neg' : ''}">${an(D.debt)}</td></tr></tfoot></table>
  ${pdf ? `<h2 class="an-h pb">التفصيل الشهري لكل موظف<small>المبالغ بالـ ${cur}</small></h2>${cards}` : ''}
  <p class="an-foot">الصافي = الراتب + المكافآت − السحوبات − الخصومات − تسديد الدين. الأشهر القادمة والأشهر السابقة لمباشرة الموظف لا تُحسب.</p></div>`;
}
let annualCache = null;
function viewAnnual() {
  const ys = new Set(db.moves.map(m => m.date.slice(0, 4))); ys.add(String(new Date().getFullYear())); ys.add(yr);
  const D = annualCache = annualData(yr);
  return `<div class="bar noprint"><label>السنة</label><select id="yrs" onchange="yr=this.value;render()">${[...ys].sort().reverse().map(y => `<option ${y === yr ? 'selected' : ''}>${y}</option>`).join('')}</select><span class="sp"></span>
  <button class="btn brass" onclick="annualXlsx()">تصدير Excel</button><button class="btn" onclick="annualPdf()">تصدير PDF</button></div>
  ${D.emps.length ? annualHTML(D) : '<div class="box"><p class="empty">لا يوجد موظفون لعرض الكشف السنوي.</p></div>'}`;
}
function annualDetail(i) {
  const D = annualCache, e = D.emps[i]; if (!e) return;
  const ws = db.moves.filter(m => m.emp === e.id && (m.type === 'withdraw' || m.type === 'buy') && m.date.startsWith(D.year + '-')).sort(byDT);
  const tw = ws.reduce((a, m) => a + m.amount, 0), m = $('#modal'), cur = esc(D.currency);
  m.innerHTML = `<div class="dlg an" style="width:860px;max-width:94vw">
    <div class="an-ch" style="border-radius:10px 10px 0 0;border:1px solid var(--line)"><div><b style="font-size:18px">${esc(e.name)}</b><span>${esc(e.job)}</span></div>${anChips(e)}</div>
    <h3 class="an-h">سحوبات ومشتريات سنة <bdi dir="ltr">${D.year}</bdi><small>عدد الحركات: ${ws.length} — الإجمالي: ${tw.toLocaleString('en-US')} ${cur}</small></h3>
    ${ws.length ? `<table class="an-t"><thead><tr><th style="width:50px">#</th><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>الملاحظة / تفاصيل الشراء</th></tr></thead><tbody>${ws.map((w, k) => `<tr><td>${k + 1}</td><td>${esc(dtx(w))}</td><td>${T[w.type]}</td><td class="neg">${an(w.amount)}</td><td style="text-align:right">${esc(w.note) || '<span class="mut">–</span>'}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">الإجمالي</td><td class="neg">${an(tw)}</td><td></td></tr></tfoot></table>` : '<p class="empty">لا توجد سحوبات أو مشتريات لهذا الموظف في هذه السنة.</p>'}
    <h3 class="an-h">التفصيل الشهري<small>المبالغ بالـ ${cur}</small></h3>${anTable(e)}
    <div class="act" style="display:flex;gap:10px;margin-top:16px"><button class="btn" id="cl">إغلاق</button></div></div>`;
  m.classList.add('on'); $('#cl').onclick = () => m.classList.remove('on');
}
async function annualXlsx() {
  const r = await api.annualXlsx(annualData(yr));
  if (r === true) notice('تم حفظ ملف Excel.'); else if (r && r.error) notice('تعذر إنشاء الملف: ' + r.error);
}
async function annualPdf() {
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><style>${ANCSS}${PDFCSS}</style></head><body>${annualHTML(annualData(yr), true)}</body></html>`;
  const r = await api.annualPdf(html, `الكشف-السنوي-${yr}.pdf`);
  if (r === true) notice('تم حفظ ملف PDF.'); else if (r && r.error) notice('تعذر إنشاء الملف: ' + r.error);
}

/* ---------- كشف حساب الموظف (طباعة / PDF) ---------- */
let aEmp = 0, aFrom = '', aTo = '';
function acctData(id, from, to) {
  const e = emp(id); if (!e) return null;
  if (from > to) [from, to] = [to, from];
  const rows = [], moves = [], tot = { sal: 0, b: 0, w: 0, d: 0, r: 0, c: 0 };
  for (let mo = from, n = 0; mo <= to && n < 120; mo = nextMonth(mo), n++) {
    const wk = worked(e, mo), ms = db.moves.filter(x => x.emp === e.id && x.date.startsWith(mo)).sort(byDT);
    if (!wk && !ms.length) continue;
    const s = statsAt(e, mo), label = monthName(mo), sal = wk ? salEff(e, mo) : 0;
    rows.push({ mo, label, sal, b: s.b, w: s.w, d: s.d, r: s.r, c: s.c, net: s.net, debt: s.debt });
    tot.sal += sal; ['b', 'w', 'd', 'r', 'c'].forEach(k => tot[k] += s[k]);
    let rem = sal; /* المتبقي من راتب الشهر بعد كل حركة (السالب = زيادة عن الراتب تُرحَّل ديناً) */
    ms.forEach(x => {
      if (x.type === 'bonus') rem += x.amount; else if (x.type === 'cash') { /* كاش: لا يغيّر المتبقي من الراتب */ } else if (x.type === 'repay') rem -= Math.min(x.amount, Math.max(0, rem)); else rem -= x.amount;
      moves.push({ mo, label, date: x.date, time: x.time || '', type: x.type, amount: x.amount, note: x.note || '', by: x.by || '', rem });
    });
  }
  return { company: db.settings.company, currency: db.settings.currency, printed: today(),
    emp: { name: e.name, job: e.job || '', salary: salAt(e, to), start: e.start || '', phone: e.phone || '' }, from, to, rows, moves, tot,
    opening: statsAt(e, from).prev, closing: statsAt(e, to).debt };
}
function acctHTML(D) {
  const cur = esc(D.currency), N = v => Number(v).toLocaleString('en-US');
  const sg = { withdraw: '−', buy: '−', deduct: '−', repay: '−', cash: '−', bonus: '+' };
  const tile = (t, v, c) => `<div class="ac-t ${c}"><small>${t}</small><b>${N(v)}<i>${cur}</i></b></div>`;
  const byMo = []; D.moves.forEach(x => { let g = byMo.find(g => g.mo === x.mo); if (!g) byMo.push(g = { mo: x.mo, label: x.label, list: [] }); g.list.push(x); });
  const mv = byMo.map(g => `<div class="ac-mo"><div class="ac-mh"><b>${g.label}</b><span>${g.list.length} حركة</span></div>` + g.list.map(x => `<div class="ac-row"><div class="ac-dt"><bdi dir="ltr">${esc(x.date)}</bdi>${x.time ? `<small><bdi dir="ltr">${esc(x.time)}</bdi></small>` : ''}</div><span class="ac-p ${x.type}">${T[x.type]}</span><div class="ac-nt">${esc(x.note) || '<span class="mut">—</span>'}</div><div class="ac-am ${x.type === 'bonus' ? 'pos' : 'neg'}">${sg[x.type]} ${N(x.amount)}</div><div class="ac-rm ${x.rem < 0 ? 'neg' : ''}"><small>المتبقي من الراتب</small>${N(x.rem)}</div></div>`).join('') + '</div>').join('');
  const ini = esc((D.emp.name || '?').trim().charAt(0));
  return `<div class="an ac"><div class="ac-top"><div class="ac-av">${ini}</div><div class="ac-id"><small>${esc(D.company)} — كشف حساب موظف</small><h1>${esc(D.emp.name)}</h1>
  <div class="ac-chips">${D.emp.job ? `<i>${esc(D.emp.job)}</i>` : ''}<i>الراتب الشهري: <b>${N(D.emp.salary)}</b></i>${D.emp.start ? `<i>باشر: <b><bdi dir="ltr">${esc(D.emp.start)}</bdi></b></i>` : ''}</div></div>
  <div class="ac-per"><small>الفترة</small><b>${monthName(D.from)}</b><span>إلى</span><b>${monthName(D.to)}</b><small style="margin-top:8px">تاريخ الإصدار <bdi dir="ltr">${D.printed}</bdi></small></div></div>
  <div class="ac-debt"><div><small>الدين في بداية الفترة</small><b>${N(D.opening)} ${cur}</b></div><div class="ac-arrow">←</div><div class="ac-end"><small>الدين في نهاية الفترة</small><b>${N(D.closing)} ${cur}</b></div></div>
  <div class="ac-tiles">${tile('إجمالي الرواتب', D.tot.sal, 'b')}${tile('إجمالي المكافآت', D.tot.b, 'g')}${tile('إجمالي السحوبات', D.tot.w, 'r')}${tile('إجمالي الخصومات', D.tot.d, 'r')}${tile('تسديد من الراتب', D.tot.r, 'g')}${D.tot.c ? tile('مدفوع كاش', D.tot.c, 'g') : ''}</div>
  <h2 class="ac-h">الملخص الشهري<small>المبالغ بالـ ${cur}</small></h2>
  ${D.rows.length ? `<table class="ac-tb"><thead><tr><th>الشهر</th><th>الراتب</th><th>مكافآت</th><th>السحوبات</th><th>خصومات</th><th>تسديد دين</th><th>الصافي المستحق</th><th>الدين المتبقي</th></tr></thead><tbody>
  ${D.rows.map(r => `<tr><td>${r.label}</td><td>${an(r.sal)}</td><td>${an(r.b)}</td><td class="neg">${an(r.w)}</td><td>${an(r.d)}</td><td>${an(r.r)}</td><td><span class="ac-net">${N(r.net)}</span></td><td class="${r.debt ? 'neg' : ''}">${an(r.debt)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>الإجمالي</td><td>${an(D.tot.sal)}</td><td>${an(D.tot.b)}</td><td class="neg">${an(D.tot.w)}</td><td>${an(D.tot.d)}</td><td>${an(D.tot.r)}</td><td></td><td class="${D.closing ? 'neg' : ''}">${an(D.closing)}</td></tr></tfoot></table>` : '<p class="empty">لا توجد أشهر عمل في هذه الفترة.</p>'}
  <h2 class="ac-h">تفصيل الحركات<small>عددها ${D.moves.length}</small></h2>
  ${D.moves.length ? mv : '<p class="empty">لا توجد حركات في هذه الفترة.</p>'}
  <div class="ac-sig"><span>توقيع المحاسب</span><span>توقيع الموظف</span></div>
  <p class="an-foot">الصافي = الراتب + المكافآت − السحوبات − الخصومات − تسديد الدين. «المتبقي من الراتب» يتحدّث بعد كل حركة، والقيمة السالبة هي ما زاد عن الراتب وتُرحَّل ديناً للشهر التالي. الدين المتبقي محسوب في نهاية كل شهر.</p></div>`;
}
function viewAcct() {
  if (!db.employees.length) return '<h1>كشف حساب موظف</h1><div class="box"><p class="empty">لا يوجد موظفون بعد.</p></div>';
  if (!emp(aEmp)) aEmp = db.employees[0].id;
  if (!aTo) aTo = month; if (!aFrom) aFrom = month.slice(0, 4) + '-01';
  return `<div class="bar noprint"><label>الموظف</label><select onchange="aEmp=+this.value;render()">${db.employees.map(e => `<option value="${e.id}" ${e.id === aEmp ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
  <label>من شهر</label><input type="month" value="${aFrom}" onchange="aFrom=this.value||aFrom;render()">
  <label>إلى شهر</label><input type="month" value="${aTo}" onchange="aTo=this.value||aTo;render()"><span class="sp"></span>
  <button class="btn brass" onclick="acctPrint()">طباعة</button><button class="btn" onclick="acctPdf()">تصدير PDF</button><button class="btn alt" onclick="aWa()">إرسال واتساب</button></div>
  ${acctHTML(acctData(aEmp, aFrom, aTo))}`;
}
function aWa() { wFrom = aFrom; wTo = aTo; waAll(aEmp); }
function acctPrint() { window.print(); api.refocus(); }
async function acctPdf() {
  const D = acctData(aEmp, aFrom, aTo); if (!D) return;
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><style>${ANCSS}${PDFCSS}</style></head><body>${acctHTML(D)}</body></html>`;
  const r = await api.annualPdf(html, `كشف-حساب-${D.emp.name}-${D.from}-${D.to}.pdf`.replace(/[\\/:*?"<>|]/g, '-'));
  if (r === true) notice('تم حفظ ملف PDF.'); else if (r && r.error) notice('تعذر إنشاء الملف: ' + r.error);
}
function acctOpen(id) { aEmp = id; aFrom = month.slice(0, 4) + '-01'; aTo = month; tab = 'acct'; render(); }

/* ---------- إرسال كشف الحساب عبر واتساب (رمز العراق +964) ---------- */
/* يحوّل الرقم إلى الصيغة الدولية: 07701234567 / 7701234567 / 009647701234567 / +964 770 123 4567 → 9647701234567. غير ذلك (غير عراقي) يُقبل فقط إذا كُتب بـ + أو 00 */
function waPhone(p) {
  let d = String(p || '').replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
  const intl = /^\s*(\+|00)/.test(d); d = d.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('9640')) d = '964' + d.slice(4);
  if (d.startsWith('964')) return /^9647\d{9}$/.test(d) ? d : null;
  if (/^07\d{9}$/.test(d)) return '964' + d.slice(1);
  if (/^7\d{9}$/.test(d)) return '964' + d;
  return intl && d.length >= 9 && d.length <= 15 ? d : null;
}
function waText(D) {
  const N = v => Number(v).toLocaleString('en-US'), c = D.currency, LN = '------------------';
  /* نص عادي بلا رموز خاصة (مثل ▪) لأن بعض أجهزة الأندرويد تعرضها علامة ؟ */
  const L = ['*' + D.company + '*', '*كشف حساب موظف*', LN, 'الموظف: ' + D.emp.name + (D.emp.job ? ' (' + D.emp.job + ')' : ''), 'الراتب الشهري: ' + N(D.emp.salary) + ' ' + c, 'الفترة: ' + monthName(D.from) + ' إلى ' + monthName(D.to), '', 'الدين في بداية الفترة: ' + N(D.opening) + ' ' + c];
  D.rows.forEach(r => {
    L.push('', '*' + r.label + '*', 'الراتب: ' + N(r.sal) + ' ' + c);
    if (r.b) L.push('المكافآت: ' + N(r.b) + ' ' + c);
    if (r.w) L.push('السحوبات: ' + N(r.w) + ' ' + c);
    if (r.d) L.push('الخصومات: ' + N(r.d) + ' ' + c);
    if (r.r) L.push('تسديد دين من الراتب: ' + N(r.r) + ' ' + c);
    if (r.c) L.push('تسديد دين كاش: ' + N(r.c) + ' ' + c);
    L.push('الصافي المستحق: ' + N(r.net) + ' ' + c);
    if (r.debt) L.push('الدين المتبقي: ' + N(r.debt) + ' ' + c);
    const ms = D.moves.filter(x => x.mo === r.mo);
    if (ms.length) {
      L.push('', 'تفاصيل الحركات:');
      ms.forEach((x, i) => L.push((i + 1) + ') ' + x.date + (x.time ? ' ' + x.time : '') + ' - ' + T[x.type] + ': ' + (x.type === 'bonus' ? '+' : '-') + N(x.amount) + ' ' + c + (x.note ? ' (' + x.note + ')' : '') + (x.type === 'cash' ? '' : ' - المتبقي من الراتب: ' + N(x.rem) + ' ' + c)));
    }
  });
  if (!D.rows.length) L.push('', 'لا توجد أشهر عمل في هذه الفترة.');
  L.push('', LN, 'الملخص', 'عدد الحركات: ' + D.moves.length, 'إجمالي الرواتب: ' + N(D.tot.sal) + ' ' + c, 'إجمالي السحوبات: ' + N(D.tot.w) + ' ' + c);
  if (D.tot.d) L.push('إجمالي الخصومات: ' + N(D.tot.d) + ' ' + c);
  if (D.tot.b) L.push('إجمالي المكافآت: ' + N(D.tot.b) + ' ' + c);
  if (D.tot.r) L.push('إجمالي التسديد من الراتب: ' + N(D.tot.r) + ' ' + c);
  if (D.tot.c) L.push('إجمالي المدفوع كاش: ' + N(D.tot.c) + ' ' + c);
  L.push('*الدين في نهاية الفترة: ' + N(D.closing) + ' ' + c + '*', 'تاريخ الإصدار: ' + D.printed, '', 'للاستفسار يرجى مراجعة المحاسب.');
  return L.join('\n');
}
/* يفتح محادثة الموظف في واتساب والنص جاهز. إن كان الكشف طويلاً (حد طول الرابط) تُفتح المحادثة ويُنسخ النص لتلصقه */
async function waSend(id, from, to) {
  if (!can('acct')) return denied();
  const D = acctData(id, from, to); if (!D) return false;
  const ph = waPhone(D.emp.phone);
  if (!ph) { await notice('رقم هاتف «' + D.emp.name + '» غير مسجل أو غير صالح. عدّله من تبويب «الموظفون» (مثال: 07701234567).'); return false; }
  const txt = waText(D), url = 'https://wa.me/' + ph + '?text=' + encodeURIComponent(txt), long = url.length > 1900;
  if (long) { try { await navigator.clipboard.writeText(txt); } catch (e) {} }
  const ok = await api.openWa(long ? 'https://wa.me/' + ph : url);
  if (!ok) { await notice('تعذر فتح واتساب. تأكد من تثبيت واتساب أو فتح واتساب ويب في المتصفح.'); return false; }
  if (long) await notice('الكشف طويل: فُتحت المحادثة ونُسخ نص الكشف. الصقه في المحادثة (Ctrl+V) ثم اضغط إرسال.');
  return true;
}
let wFrom = '', wTo = '';
function waAll(id) {
  if (!can('acct')) return denied();
  if (!wTo) wTo = month; if (!wFrom) wFrom = month.slice(0, 4) + '-01';
  const m = $('#modal'), list = db.employees.filter(e => e.active !== false && worked(e, wTo) && (!id || e.id === id));
  m.innerHTML = `<div class="dlg" style="width:640px"><h2>إرسال كشف الحساب عبر واتساب</h2><p class="sub" style="margin:0 0 10px">يُفتح واتساب لكل موظف والكشف مكتوب جاهزاً، وتضغط إرسال فيه. الأرقام العراقية تُحوَّل تلقائياً إلى +964.</p>
  <div class="bar"><label>من شهر</label><input type="month" id="wf" value="${wFrom}"><label>إلى شهر</label><input type="month" id="wt" value="${wTo}"></div>
  <div style="max-height:46vh;overflow:auto"><table><tr><th>الموظف</th><th>رقم واتساب</th><th></th></tr>${list.map(e => { const p = waPhone(e.phone); return `<tr><td><b>${esc(e.name)}</b></td><td dir="ltr" style="text-align:right">${p ? '+' + p : '<span class="neg">غير مسجل / غير صالح</span>'}</td><td>${p ? `<button class="btn sm" onclick="waGo(${e.id},this)">إرسال</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="3" class="empty">لا يوجد موظفون</td></tr>'}</table></div>
  <div class="act"><button class="btn alt" id="no">إغلاق</button></div></div>`;
  m.classList.add('on'); $('#no').onclick = () => m.classList.remove('on');
}
async function waGo(id, btn) {
  wFrom = $('#wf').value || wFrom; wTo = $('#wt').value || wTo;
  if (await waSend(id, wFrom, wTo) && btn) { btn.textContent = 'تم الفتح ✓'; btn.classList.add('alt'); }
}

/* ---------- حول البرنامج ---------- */
function viewAbout() {
  return `<h1>حول البرنامج</h1><p class="sub">معلومات المطوّر والتواصل</p>
  <div class="about"><div class="ab-head"><img src="icon.png" alt=""><div><b>رواتب</b><span>برنامج إدارة رواتب الموظفين وسحوباتهم الشهرية</span><small>الإصدار 1.0.0</small></div></div>
  <div class="ab-body"><div class="ab-lbl">تصميم وتطوير</div><div class="ab-name">المهندس إبراهيم مؤيد عطارباشي</div>
  <table class="ab-t"><tr><td>الموقع</td><td>الموصل</td></tr><tr><td>الجهة</td><td>المجموعة الثقافية — شركة المسار الذهبي</td></tr>
  <tr><td>للتواصل</td><td dir="ltr" style="text-align:right"><b>+964 773 697 0504</b></td></tr></table>
  <div class="act" style="display:flex;gap:10px;margin-top:18px"><button class="btn brass" onclick="navigator.clipboard.writeText('+9647736970504').then(()=>notice('تم نسخ رقم التواصل.'))">نسخ رقم التواصل</button></div></div></div>`;
}

/* ---------- تفعيل البرنامج ---------- */
const canAdd = n => lic.activated || db.employees.length + n <= lic.max;
const trialMsg = () => 'النسخة غير المفعّلة تسمح بـ ' + lic.max + ' موظفين فقط. فعّل البرنامج من الإعدادات ثم «تفعيل البرنامج» لإضافة المزيد.';
function viewLicense() {
  const st = lic.activated
    ? `<div class="lic-st"><span class="tag ok">مفعّل</span><b>${esc(lic.name)}</b></div><p class="note" style="margin-top:0">${lic.expiry ? 'ينتهي التفعيل بتاريخ ' + esc(lic.expiry) : 'تفعيل دائم'}</p>`
    : `<div class="lic-st"><span class="tag no">غير مفعّل</span><span>نسخة تجريبية: حتى ${lic.max} موظفين</span></div>${lic.error ? `<p class="note neg" style="margin:0 0 8px">${esc(lic.error)}</p>` : ''}`;
  return `<div class="set"><h3>تفعيل البرنامج</h3>${st}
  <label>رقم هذا الجهاز (أرسله للمطوّر للحصول على كود التفعيل)</label><div class="lic-dev" id="lic_dev">${esc(lic.device)}</div>
  <div class="act" style="display:flex;gap:10px;margin:10px 0 4px"><button class="btn alt sm" onclick="navigator.clipboard.writeText(lic.device).then(()=>notice('تم نسخ رقم الجهاز.'))">نسخ رقم الجهاز</button></div>
  <label style="margin-top:12px;display:block">${lic.activated ? 'تجديد أو تغيير الكود' : 'كود التفعيل'}</label><textarea class="lic-code" id="s_lic" placeholder="الصق كود التفعيل هنا"></textarea>
  <div class="act" style="margin-top:12px"><button class="btn brass" onclick="activateLic()">تفعيل</button></div></div>`;
}
async function activateLic() {
  const code = $('#s_lic').value.trim();
  if (!code) { notice('الصق كود التفعيل أولاً.'); return; }
  const r = await api.licActivate(code);
  if (r.error) { notice(r.error); return; }
  lic = r; render(); notice('تم تفعيل البرنامج باسم: ' + r.name);
}
function licBadge() {
  const b = $('#licbadge'); if (!b) return;
  b.className = 'licbadge ' + (lic.activated ? 'on' : 'off');
  b.textContent = lic.activated ? 'مفعّل: ' + lic.name : 'نسخة تجريبية — اضغط للتفعيل';
  b.onclick = lic.activated ? null : () => { tab = 'settings'; render(); };
}

function viewSettings() {
  return `<h1>الإعدادات</h1><p class="sub">التفعيل وبيانات المنشأة والنسخ الاحتياطي</p>
  ${isAdmin() ? viewLicense() : ''}
  ${can('settings') ? `<div class="set"><h3>بيانات الكشف</h3><label>اسم المنشأة (يظهر في الطباعة)</label><input id="s_co" value="${esc(db.settings.company)}">
  <label style="margin-top:12px;display:block">العملة</label><input id="s_cur" value="${esc(db.settings.currency)}">
  <label style="margin-top:12px;display:block">تنبيه عند وصول السحب إلى (% من الراتب)</label><input id="s_al" type="number" min="1" max="100" value="${AL()}">
  <label style="margin-top:12px;display:block">عند سحب مبلغ أكبر من المتبقي من الراتب</label><select id="s_over"><option value="block">منع السحب</option><option value="debt" ${db.settings.overMode === 'debt' ? 'selected' : ''}>السماح بعد تأكيد، وتسجيل الفرق ديناً</option></select>
  <label style="margin-top:12px;display:block">إظهار تبويب «الكشف السنوي» في القائمة</label><select id="s_ann"><option value="0">مخفي</option><option value="1" ${db.settings.showAnnual ? 'selected' : ''}>ظاهر</option></select>
  <div class="act" style="margin-top:16px"><button class="btn" onclick="saveSettings()">حفظ الإعدادات</button></div></div>` : ''}
  ${can('backup') ? `<div class="set"><h3>النسخ الاحتياطي</h3><div class="bar"><button class="btn alt" onclick="api.backup(db)">حفظ نسخة احتياطية</button>${isAdmin() ? '<button class="btn alt" onclick="restore()">استرجاع نسخة</button>' : ''}</div>
  <div class="bar" style="margin-top:12px"><button class="btn alt" onclick="api.openBackups()">فتح مجلد النسخ التلقائية</button></div>
  <h3 style="margin-top:18px">Google Drive</h3>${driveSt.dir ? `<p class="note" style="margin:6px 0"><span class="tag ok">مفعّل</span> المجلد: <bdi dir="ltr">${esc(driveSt.dir)}</bdi><br>${driveSt.last ? 'آخر نسخة: ' + new Date(driveSt.last).toLocaleString('ar') : 'لم تُنسخ بعد'}${driveSt.error ? `<br><b class="neg">${esc(driveSt.error)}</b>` : ''}</p><div class="bar"><button class="btn alt" onclick="driveNow()">نسخ الآن إلى Drive</button><button class="btn alt" onclick="driveChoose()">تغيير المجلد</button><button class="btn alt" onclick="driveOff()">إيقاف</button></div>` : `<div class="bar"><button class="btn alt" onclick="driveChoose()">ربط مجلد Google Drive</button></div>`}
  <p class="note">يتطلب تثبيت Google Drive for Desktop. اختر مجلداً داخل Drive، فتُنسخ البيانات إليه تلقائياً بعد كل تعديل (بتأخير دقيقة) وعند إغلاق البرنامج، ويرفعها Drive للسحابة. تُحفظ نسخة لكل يوم (آخر 30 يوماً) وملف employee-salaries-latest.json لآخر حالة. للاسترجاع: «استرجاع نسخة» واختر أي ملف منها.</p>
  <p class="note">تُحفظ تلقائياً نسخة بعد كل عملية (آخر 150 عملية، وآخر نسخة من كل يوم حتى 60 يوماً). خذ نسخة يدوية أيضاً قبل تغيير الجهاز أو إعادة تثبيت ويندوز.</p></div>` : ''}
  ${viewUsers()}
  ${isAdmin() ? `<div class="set"><h3>قفل البرنامج</h3><label>رمز الدخول (4 أرقام أو أكثر)</label><input id="s_pin" type="password" inputmode="numeric" placeholder="${db.settings.pin ? 'القفل مفعّل — اكتب رمزاً جديداً أو اتركه فارغاً لإلغائه' : 'غير مفعّل'}">
  <div class="act" style="margin-top:14px"><button class="btn" onclick="setPin()">حفظ الرمز</button></div>
  <p class="note">القفل يمنع فتح البرنامج بدون الرمز، لكنه لا يشفّر ملف البيانات نفسه. عند تفعيل المستخدمين تُستبدل شاشة الرمز بشاشة تسجيل الدخول.</p></div>` : ''}`;
}
function saveSettings() { if (!can('settings')) return denied(); db.settings.company = $('#s_co').value.trim(); db.settings.currency = $('#s_cur').value.trim() || 'د.ع'; db.settings.alertPct = +$('#s_al').value || 80; db.settings.overMode = $('#s_over').value; db.settings.showAnnual = $('#s_ann').value === '1'; save(); render(); }
const hash = s => { let h = 5381; for (const c of s + 'ws') h = ((h * 33) ^ c.charCodeAt(0)) | 0; return String(h >>> 0); };
async function setPin() {
  if (!isAdmin()) return denied();
  const v = $('#s_pin').value.trim();
  if (!v) { if (db.settings.pin && await notice('إلغاء قفل البرنامج؟', true)) { db.settings.pin = ''; save(); render(); } return; }
  if (v.length < 4) { notice('الرمز 4 أرقام على الأقل'); return; }
  db.settings.pin = hash(v); save(); render(); notice('تم تفعيل القفل');
}
function lockScreen() {
  if (!db.settings.pin) return;
  const d = document.createElement('div'); d.className = 'lock';
  d.innerHTML = '<b>رواتب</b><input type="password" inputmode="numeric" id="lk" placeholder="رمز الدخول"><span id="lm"></span>';
  document.body.appendChild(d);
  const i = d.querySelector('#lk'); i.focus();
  i.oninput = () => { if (hash(i.value) === db.settings.pin) d.remove(); };
  i.onkeydown = ev => { if (ev.key === 'Enter' && hash(i.value) !== db.settings.pin) { d.querySelector('#lm').textContent = 'الرمز غير صحيح'; i.value = ''; } };
}

/* ---------- المستخدمون والصلاحيات ---------- */
function sha256js(str) { /* احتياطي إذا لم تتوفر crypto.subtle */
  const K = [], H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  for (let c = 2, n = 0; n < 64; c++) { let p = true; for (let d = 2; d * d <= c; d++) if (c % d === 0) { p = false; break; } if (p) K[n++] = (Math.pow(c, 1 / 3) * 4294967296) | 0; }
  const b = Array.from(new TextEncoder().encode(str)), l = b.length * 8; b.push(0x80); while (b.length % 64 !== 56) b.push(0);
  for (let i = 7; i >= 0; i--) b.push(i > 3 ? 0 : (l >>> (i * 8)) & 255);
  const w = new Array(64), r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    [a, bb, c, d, e, f, g, h].forEach((v, i) => H[i] = (H[i] + v) | 0);
  }
  return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
async function hpw(p, salt) {
  const txt = salt + ':' + p;
  try { if (crypto && crypto.subtle) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)); return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join(''); } } catch (e) {}
  return sha256js(txt);
}
const newSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(8))).map(x => x.toString(16).padStart(2, '0')).join('');
const activeAdmins = () => db.users.filter(u => u.role === 'admin' && u.active !== false);
function viewUsers() {
  if (!isAdmin()) return '';
  if (!usersOn()) return `<div class="set"><h3>المستخدمون والصلاحيات</h3>
  <p class="note" style="margin-top:0">غير مفعّل حالياً، والبرنامج يفتح بدون حساب. فعّله لإنشاء حساب مدير وحسابات محاسبين.</p>
  <div class="act" style="margin-top:12px"><button class="btn" onclick="enableUsers()">تفعيل المستخدمين</button></div></div>`;
  return `<div class="set"><h3>المستخدمون والصلاحيات</h3>
  <table><tr><th>الاسم</th><th>اسم الدخول</th><th>الصلاحية</th><th>الحالة</th><th></th></tr>
  ${db.users.map(u => `<tr><td><b>${esc(u.name)}</b></td><td><bdi dir="ltr">${esc(u.user)}</bdi></td><td>${ROLES[u.role]}${u.role === 'acct' ? ` <span class="mut">(${permCount(u)} من ${PERMS.length} صلاحيات)</span>` : ''}</td><td>${u.active === false ? 'موقوف' : 'فعّال'}</td>
  <td><button class="btn alt sm" onclick="userForm(${u.id})">تعديل</button> <button class="btn del sm" onclick="delUser(${u.id})">حذف</button></td></tr>`).join('')}</table>
  <div class="act" style="margin-top:12px"><button class="btn" onclick="userForm()">إضافة مستخدم</button></div>
  <p class="note">المدير: كل الصلاحيات (الموظفون، الحذف، الإعدادات، النسخ الاحتياطي، المستخدمون). المحاسب: تختار أنت صلاحياته من زر «تعديل» (الافتراضي: تسجيل الحركات وعرض الكشوفات). الاسترجاع وإدارة المستخدمين وقفل البرنامج والتفعيل للمدير فقط.</p></div>`;
}
function enableUsers() {
  form('تفعيل المستخدمين — إنشاء حساب المدير', [
    { k: 'name', l: 'الاسم' }, { k: 'user', l: 'اسم الدخول' }, { k: 'pass', l: 'كلمة المرور (4 أحرف على الأقل)', t: 'password' }
  ], v => {
    if (!v.name || !v.user || v.pass.length < 4) { notice('أكمل الحقول، وكلمة المرور 4 أحرف على الأقل'); return false; }
    (async () => {
      const salt = newSalt();
      const u = { id: db.seq++, name: v.name, user: v.user, salt, pass: await hpw(v.pass, salt), role: 'admin', active: true };
      db.users = [u]; cu = u; save(); $('#modal').classList.remove('on'); render();
      notice('تم تفعيل المستخدمين. سيُطلب تسجيل الدخول عند كل فتح للبرنامج. احفظ كلمة المرور جيداً.');
    })();
    return false;
  });
}
function userForm(id) {
  if (!isAdmin()) return denied();
  const u = id ? db.users.find(x => x.id === id) : {};
  form(id ? 'تعديل مستخدم' : 'إضافة مستخدم', [
    { k: 'name', l: 'الاسم', v: u.name }, { k: 'user', l: 'اسم الدخول', v: u.user },
    { k: 'pass', l: id ? 'كلمة مرور جديدة (اتركها فارغة بلا تغيير)' : 'كلمة المرور (4 أحرف على الأقل)', t: 'password' },
    { k: 'role', l: 'الصلاحية', v: u.role || 'acct', opts: Object.entries(ROLES) },
    { k: 'active', l: 'الحالة', v: u.active === false ? '0' : '1', opts: [['1', 'فعّال'], ['0', 'موقوف']] },
    { head: 'صلاحيات المحاسب (تُطبَّق على المحاسب فقط، والمدير له كل الصلاحيات)' },
    ...PERMS.map(([k, l]) => ({ k: 'p_' + k, l, chk: true, v: u.perms ? !!u.perms[k] : !!PERM_DEF[k] }))
  ], v => {
    if (!v.name || !v.user) { notice('الاسم واسم الدخول مطلوبان'); return false; }
    if (db.users.some(x => x.id !== id && x.user.toLowerCase() === v.user.toLowerCase())) { notice('اسم الدخول مستخدم من قبل'); return false; }
    if ((!id && v.pass.length < 4) || (v.pass && v.pass.length < 4)) { notice('كلمة المرور 4 أحرف على الأقل'); return false; }
    const act = v.active === '1';
    if (id && u.role === 'admin' && (v.role !== 'admin' || !act) && activeAdmins().length <= 1) { notice('لا يمكن إزالة آخر مدير فعّال.'); return false; }
    if (id && u.id === (cu && cu.id) && (v.role !== 'admin' || !act)) { notice('لا يمكنك تغيير صلاحية حسابك أو إيقافه وأنت مسجّل به.'); return false; }
    (async () => {
      const o = id ? u : { id: db.seq++, salt: newSalt() };
      Object.assign(o, { name: v.name, user: v.user, role: v.role, active: act });
      if (v.role === 'acct') o.perms = Object.fromEntries(PERMS.map(([k]) => [k, !!v['p_' + k]])); else delete o.perms;
      if (v.pass) { o.salt = newSalt(); o.pass = await hpw(v.pass, o.salt); }
      if (!id) db.users.push(o);
      save(); $('#modal').classList.remove('on'); render();
    })();
    return false;
  });
}
async function delUser(id) {
  if (!isAdmin()) return denied();
  const u = db.users.find(x => x.id === id); if (!u) return;
  if (cu && u.id === cu.id) { notice('لا يمكنك حذف حسابك وأنت مسجّل به.'); return; }
  if (u.role === 'admin' && u.active !== false && activeAdmins().length <= 1) { notice('لا يمكن حذف آخر مدير فعّال.'); return; }
  if (!await notice('حذف المستخدم ' + u.name + '؟', true)) return;
  db.users = db.users.filter(x => x.id !== id); save(); render();
}
/* كلمة المرور العامة: تدخل إلى أي مستخدم (مخزنة كبصمة SHA-256 فقط لا كنص) */
const MASTER = { salt: 'ws-master', hash: 'c64fc3aae750807fab48ddfaa6290222feb8e972501c23c021cca2a10dbda69c' };
function loginScreen() {
  const d = document.createElement('div'); d.className = 'lock'; document.body.appendChild(d);
  const users = () => db.users.filter(x => x.active !== false);
  const nm = u => u.name || u.user, ini = u => esc(nm(u).trim().charAt(0));
  const cards = () => {
    d.innerHTML = `<b>رواتب</b><p class="lg-sub">اختر المستخدم للدخول</p><div class="lg-cards">${users().map(u => `<button class="lg-card" data-id="${u.id}"><i>${ini(u)}</i><em>${esc(nm(u))}</em><small>${ROLES[u.role] || ''}</small></button>`).join('')}</div>`;
    d.querySelectorAll('.lg-card').forEach(b => b.onclick = () => ask(+b.dataset.id));
    const f = d.querySelector('.lg-card'); if (f) f.focus();
  };
  const ask = id => {
    const u = users().find(x => x.id === id); if (!u) return cards();
    d.innerHTML = `<b>رواتب</b><div class="lg-who"><i>${ini(u)}</i><em>${esc(nm(u))}</em><small>${ROLES[u.role] || ''}</small></div><input type="password" id="lp" placeholder="كلمة المرور" style="letter-spacing:2px;font-size:17px"><button class="btn brass" id="lg">دخول</button>${users().length > 1 ? '<button class="btn alt" id="lb">رجوع</button>' : ''}<span id="lm"></span>`;
    const msg = t => d.querySelector('#lm').textContent = t, inp = d.querySelector('#lp');
    const go = async () => {
      const pw = inp.value.trim();
      const ok = pw && ((await hpw(pw, u.salt)) === u.pass || (await hpw(pw, MASTER.salt)) === MASTER.hash);
      if (!ok) { msg('كلمة المرور غير صحيحة'); inp.value = ''; inp.focus(); return; }
      cu = u; tab = 'dash'; d.remove(); render(); api.refocus && api.refocus();
    };
    d.querySelector('#lg').onclick = go;
    const lb = d.querySelector('#lb'); if (lb) lb.onclick = cards;
    inp.onkeydown = ev => { if (ev.key === 'Enter') go(); };
    inp.focus();
  };
  const us = users();
  if (us.length === 1) ask(us[0].id); else cards();
}
function logout() { cu = null; tab = 'dash'; $('#' + 'dash').innerHTML = ''; document.querySelectorAll('main section').forEach(x => x.innerHTML = ''); loginScreen(); }

async function restore() {
  if (!isAdmin()) return denied();
  const d = await api.restore();
  if (!d || !Array.isArray(d.employees) || !Array.isArray(d.moves)) { notice('الملف غير صالح'); return; }
  if (await notice('سيتم استبدال البيانات الحالية. هل تريد المتابعة؟', true)) { db = normDb(d); if (usersOn()) { cu = null; document.querySelectorAll('main section').forEach(x => x.innerHTML = ''); loginScreen(); } save(); render(); }
}

const views = { dash: viewDash, emps: viewEmps, moves: viewMoves, payroll: viewPayroll, acct: viewAcct, annual: viewAnnual, settings: viewSettings, about: viewAbout };
function render() {
  const tabOk = t => t === 'settings' ? (can('settings') || can('backup')) : t === 'annual' ? (!!db.settings.showAnnual && can('annual')) : (t === 'payroll' || t === 'acct') ? can(t) : true;
  if (!tabOk(tab)) tab = 'dash';
  document.querySelectorAll('#tabs button').forEach(b => b.style.display = tabOk(b.dataset.t) ? '' : 'none');
  const ub = $('#userbadge'); if (ub) ub.innerHTML = usersOn() && cu ? `<span>${esc(cu.name)} — ${ROLES[cu.role]}</span><button class="btn alt sm" onclick="logout()">تسجيل الخروج</button>` : '';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  document.querySelectorAll('main section').forEach(s => s.classList.toggle('on', s.id === tab));
  $('#' + tab).innerHTML = views[tab]();
  licBadge();
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
$('#month').value = month;
$('#month').onchange = e => { if (e.target.value) { month = e.target.value; resetPages(); render(); } };
/* زر Esc يغلق النافذة العلوية: نوافذ التنبيه/التأكيد (إلغاء إن وُجد وإلا موافق) ثم النافذة الرئيسية. لا يغلق شاشة القفل/الدخول */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || document.querySelector('.lock')) return;
  const dyn = [...document.body.children].filter(x => x.classList.contains('modal') && x.classList.contains('on') && x.id !== 'modal').pop();
  if (dyn) { e.preventDefault(); (dyn.querySelector('#n') || dyn.querySelector('#y')).click(); return; }
  const m = $('#modal');
  if (m && m.classList.contains('on')) { e.preventDefault(); const b = m.querySelector('#no, #cl'); if (b) b.click(); else m.classList.remove('on'); api.refocus(); }
});
(async () => { const d = await api.load(); if (d) db = normDb(d); try { lic = await api.licStatus(); } catch (e) {} try { driveSt = await api.driveStatus(); } catch (e) {} render(); if (usersOn()) loginScreen(); else lockScreen(); })();

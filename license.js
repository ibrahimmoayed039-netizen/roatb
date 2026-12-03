/* التحقق من كود التفعيل (توقيع ECDSA P-256). المفتاح العام فقط داخل البرنامج؛ المفتاح الخاص في ملف المولّد لدى المطوّر. */
const crypto = require('crypto'), os = require('os'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const TRIAL_MAX = 5; // أقصى عدد موظفين في النسخة غير المفعّلة
const PUB = {"kty":"EC","x":"xsuSr7wogTeHGVMqTDXF_5Igoh9h5a_GDZTQJ22fJHc","y":"fvdss4YGtrensEtTZYRqVrjeQTBMwOV9tS_rJ1QNGXs","crv":"P-256"};
const KEY = crypto.createPublicKey({ key: PUB, format: 'jwk' });
const norm = x => String(x || '').replace(/[^0-9A-Z]/gi, '').toUpperCase();

function deviceId() {
  let raw = '';
  try {
    if (process.platform === 'win32') {
      const o = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true });
      const m = o.match(/MachineGuid\s+REG_SZ\s+(\S+)/); if (m) raw = m[1];
    }
  } catch (e) {}
  if (!raw) raw = os.hostname() + '|' + ((os.cpus()[0] || {}).model || '') + '|' + os.totalmem();
  return crypto.createHash('sha256').update('sal|' + raw).digest('hex').slice(0, 16).toUpperCase().match(/.{4}/g).join('-');
}
function verifyCode(code, dev) {
  const clean = String(code || '').replace(/\s+/g, ''), [p, s] = clean.split('.');
  if (!p || !s) return { error: 'الكود غير صالح. انسخه كاملاً كما وصلك.' };
  let ok = false;
  try { ok = crypto.verify('sha256', Buffer.from(p), { key: KEY, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')); } catch (e) {}
  if (!ok) return { error: 'كود التفعيل غير صحيح.' };
  let d; try { d = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); } catch (e) { return { error: 'الكود غير صالح.' }; }
  if (d.d && norm(d.d) !== norm(dev)) return { error: 'هذا الكود مخصص لجهاز آخر.' };
  if (d.e && (() => { const n = new Date(), p = x => String(x).padStart(2, '0'); return n.getFullYear() + '-' + p(n.getMonth() + 1) + '-' + p(n.getDate()); })() > d.e) return { error: 'انتهت صلاحية الكود بتاريخ ' + d.e + '.' };
  return { ok: true, name: d.n || '', expiry: d.e || '', issued: d.t || '' };
}
/* نسخ إضافية من كود التفعيل خارج مجلد بيانات التطبيق، لتبقى بعد حذف مجلد AppData أو إعادة التنصيب. الكود موقّع ومربوط بالجهاز فنسخه آمن */
const extraFiles = () => [process.env.PROGRAMDATA, process.env.LOCALAPPDATA].filter(Boolean).map(d => path.join(d, 'EmployeeSalaries', 'license.json'));
const readCode = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).code || null; } catch (e) { return null; } };
function saveCopies(code, file) {
  const body = JSON.stringify({ code });
  [file, ...extraFiles()].forEach(f => { try { if (readCode(f) !== code) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); } } catch (e) {} });
}
function status(file) {
  const device = deviceId(), base = { activated: false, device, max: TRIAL_MAX };
  let err = '';
  for (const f of [file, ...extraFiles()]) {
    const code = readCode(f); if (!code) continue;
    const r = verifyCode(code, device);
    if (r.ok) { saveCopies(code, file); /* يعيد كتابة الملف الأصلي إن كان مفقوداً */ return { ...base, activated: true, name: r.name, expiry: r.expiry, issued: r.issued }; }
    err = err || r.error;
  }
  return err ? { ...base, error: err } : base;
}
function activate(file, code) {
  const r = verifyCode(code, deviceId());
  if (!r.ok) return { error: r.error };
  const clean = String(code).replace(/\s+/g, '');
  fs.writeFileSync(file, JSON.stringify({ code: clean }));
  saveCopies(clean, file);
  return status(file);
}
module.exports = { status, activate, verifyCode, deviceId, TRIAL_MAX };

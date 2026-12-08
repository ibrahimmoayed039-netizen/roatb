const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
let win;
const refocus = () => { if (win) { win.focus(); win.webContents.focus(); } };
const dataFile = () => path.join(app.getPath('userData'), 'data.json');

/* تحميل آمن: إذا تلف data.json يُحفظ نسخة منه ويُسترجع آخر نسخة احتياطية صالحة بدل البدء ببيانات فارغة التي كانت ستُكتب فوق الملف عند أول حفظ */
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
ipcMain.handle('load', () => {
  const f = dataFile();
  if (!fs.existsSync(f)) return null;
  try { return readJson(f); } catch (e) {}
  try { fs.copyFileSync(f, path.join(app.getPath('userData'), 'data.corrupt-' + Date.now() + '.json')); } catch (e) {}
  try {
    const dir = backupDir(), files = fs.readdirSync(dir).filter(x => /^data-.*\.json$/.test(x)).sort().reverse();
    for (const x of files) { try { const d = readJson(path.join(dir, x)); if (d && d.employees) return d; } catch (e) {} }
  } catch (e) {}
  return null;
});
const backupDir = () => path.join(app.getPath('userData'), 'backups');
/* نسخة احتياطية بعد كل عملية حفظ: ملف مستقل باسم التاريخ والوقت المحليين (لا يُكتب فوق ما قبله) */
const KEEP_OPS = 150, KEEP_DAYS = 60;
const pad2 = n => String(n).padStart(2, '0');
const stamp = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + '_' + pad2(d.getHours()) + '-' + pad2(d.getMinutes()) + '-' + pad2(d.getSeconds()) + '-' + String(d.getMilliseconds()).padStart(3, '0'); };
let lastSnap = '';
/* التنظيف: يبقى آخر KEEP_OPS عملية كاملة، ومن الأقدم تبقى آخر نسخة من كل يوم (حتى KEEP_DAYS يوماً) */
function rotateBackups() {
  const dir = backupDir(), all = fs.readdirSync(dir).filter(x => /^data-.*\.json$/.test(x)).sort().reverse();
  const keep = new Set(all.slice(0, KEEP_OPS)), days = new Set();
  for (const x of all) { const day = x.slice(5, 15); if (!days.has(day) && days.size < KEEP_DAYS) { days.add(day); keep.add(x); } }
  all.forEach(x => { if (!keep.has(x)) { try { fs.unlinkSync(path.join(dir, x)); } catch (e) {} } });
  fs.readdirSync(dir).filter(x => /^before-restore-.*\.json$/.test(x)).sort().reverse().slice(10).forEach(x => { try { fs.unlinkSync(path.join(dir, x)); } catch (e) {} });
}
ipcMain.handle('save', (e, d) => {
  const json = JSON.stringify(d, null, 2);
  const tmpf = dataFile() + '.tmp'; fs.writeFileSync(tmpf, json); fs.renameSync(tmpf, dataFile()); /* كتابة ذرّية: لا يتلف الملف إذا انقطع التيار أثناء الحفظ */
  try {
    if (json !== lastSnap) { /* لا تُكرَّر نسخة إذا لم يتغير شيء */
      fs.mkdirSync(backupDir(), { recursive: true });
      fs.writeFileSync(path.join(backupDir(), 'data-' + stamp() + '.json'), json);
      lastSnap = json; rotateBackups();
    }
  } catch (err) {}
  driveSchedule(json);
  return true;
});

/* ---------- نسخة احتياطية على Google Drive ----------
   الطريقة: مجلد داخل Google Drive for Desktop يُختار مرة واحدة، وتُنسخ البيانات إليه تلقائياً فيرفعها Drive للسحابة.
   (بدون حساب أو ربط API: لا مفاتيح ولا صلاحيات إضافية) */
const driveCfg = () => path.join(app.getPath('userData'), 'drive.json');
const driveDir = () => { try { return JSON.parse(fs.readFileSync(driveCfg(), 'utf8')).dir || ''; } catch (e) { return ''; } };
let driveLast = { time: 0, error: '' }, drivePending = null, driveTimer = null;
function driveCopy(json) {
  const dir = driveDir(); if (!dir) return { ok: false, error: 'لم يُحدَّد مجلد Google Drive' };
  try {
    if (!fs.existsSync(dir)) throw new Error('المجلد غير موجود حالياً. تأكد أن Google Drive for Desktop يعمل ثم أعد المحاولة.');
    const day = stamp().slice(0, 10);
    fs.writeFileSync(path.join(dir, 'employee-salaries-' + day + '.json'), json); /* نسخة لكل يوم (تُكتب فوق نسخة نفس اليوم) */
    fs.writeFileSync(path.join(dir, 'employee-salaries-latest.json'), json);
    fs.readdirSync(dir).filter(x => /^employee-salaries-\d{4}-\d\d-\d\d\.json$/.test(x)).sort().reverse().slice(30).forEach(x => { try { fs.unlinkSync(path.join(dir, x)); } catch (e) {} }); /* آخر 30 يوماً */
    driveLast = { time: Date.now(), error: '' }; return { ok: true };
  } catch (err) { driveLast = { time: driveLast.time, error: err.message }; return { ok: false, error: err.message }; }
}
function driveSchedule(json) { /* تأخير دقيقة بعد آخر حفظ حتى لا يُرفع الملف مع كل ضغطة */
  if (!driveDir()) return;
  drivePending = json; clearTimeout(driveTimer);
  driveTimer = setTimeout(() => { const j = drivePending; drivePending = null; if (j) driveCopy(j); }, 60000);
}
app.on('before-quit', () => { if (drivePending) { driveCopy(drivePending); drivePending = null; } });
const driveGuess = () => { /* يحاول إيجاد مجلد Google Drive الشائع ليفتح النافذة عليه */
  const c = [path.join(app.getPath('home'), 'Google Drive'), path.join(app.getPath('home'), 'My Drive')];
  if (process.platform === 'win32') for (const L of 'GHIJKLMNOPQRSTUVWXYZDEF') c.push(L + ':\\My Drive');
  return c.find(x => { try { return fs.existsSync(x); } catch (e) { return false; } }) || app.getPath('home');
};
ipcMain.handle('driveStatus', () => ({ dir: driveDir(), last: driveLast.time, error: driveLast.error }));
ipcMain.handle('driveChoose', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'اختر مجلداً داخل Google Drive', defaultPath: driveGuess(), properties: ['openDirectory', 'createDirectory'] }); refocus();
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  fs.writeFileSync(driveCfg(), JSON.stringify({ dir: r.filePaths[0] }));
  try { return driveCopy(fs.readFileSync(dataFile(), 'utf8')); } catch (e) { return driveCopy(JSON.stringify({}, null, 2)); }
});
ipcMain.handle('driveNow', () => { try { return driveCopy(fs.readFileSync(dataFile(), 'utf8')); } catch (e) { return { ok: false, error: 'لا توجد بيانات محفوظة بعد' }; } });
ipcMain.handle('driveOff', () => { try { fs.unlinkSync(driveCfg()); } catch (e) {} drivePending = null; return true; });
ipcMain.handle('refocus', () => refocus());
ipcMain.handle('openBackups', () => { fs.mkdirSync(backupDir(), { recursive: true }); return shell.openPath(backupDir()); });
ipcMain.handle('backup', async (e, d) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: 'نسخة-احتياطية-الرواتب.json' }); refocus();
  if (r.canceled) return false; fs.writeFileSync(r.filePath, JSON.stringify(d, null, 2)); return true;
});
ipcMain.handle('restore', async () => {
  fs.mkdirSync(backupDir(), { recursive: true });
  const r = await dialog.showOpenDialog(win, { defaultPath: backupDir(), filters: [{ name: 'JSON', extensions: ['json'] }] }); refocus();
  if (r.canceled) return null;
  let d; try { d = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch (e) { return null; }
  try { if (fs.existsSync(dataFile())) fs.copyFileSync(dataFile(), path.join(backupDir(), 'before-restore-' + stamp() + '.json')); } catch (e) {} /* نسخة أمان من البيانات الحالية قبل الاستبدال */
  return d;
});
ipcMain.handle('saveText', async (e, name, text) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name }); refocus();
  if (r.canceled) return false; fs.writeFileSync(r.filePath, '\uFEFF' + text); return true;
});

/* ---------- استيراد الموظفين من Excel ---------- */
const cellVal = v => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') { if (v.richText) return v.richText.map(t => t.text).join(''); if ('result' in v) return v.result ?? ''; if (v.text) return v.text; return ''; }
  return v;
};
ipcMain.handle('importExcel', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Excel / CSV', extensions: ['xlsx', 'csv'] }], properties: ['openFile'] }); refocus();
  if (r.canceled) return null;
  try {
    const ExcelJS = require('./vendor/exceljs.js'), f = r.filePaths[0], wb = new ExcelJS.Workbook();
    if (/\.csv$/i.test(f)) await wb.csv.readFile(f); else await wb.xlsx.readFile(f);
    const ws = wb.worksheets[0], rows = [];
    if (!ws) return { error: 'الملف لا يحتوي على أي ورقة.' };
    ws.eachRow({ includeEmpty: false }, row => { const a = []; for (let i = 1; i <= Math.max(row.cellCount, 7); i++) a.push(cellVal(row.getCell(i).value)); rows.push(a); });
    return { rows };
  } catch (e) { return { error: String(e.message || e) }; }
});
ipcMain.handle('excelTemplate', async () => {
  const r = await dialog.showSaveDialog(win, { defaultPath: 'قالب-استيراد-الموظفين.xlsx', filters: [{ name: 'Excel', extensions: ['xlsx'] }] }); refocus();
  if (r.canceled || !r.filePath) return false;
  try {
    const ExcelJS = require('./vendor/exceljs.js'), wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('الموظفون', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    ws.columns = [{ header: 'الاسم', width: 28 }, { header: 'الوظيفة', width: 22 }, { header: 'الراتب', width: 16 }, { header: 'الهاتف', width: 18, style: { numFmt: '@' } }, { header: 'دين سابق', width: 14 }, { header: 'القسط الشهري', width: 16 }, { header: 'تاريخ المباشرة', width: 18, style: { numFmt: 'yyyy-mm-dd' } }, { header: 'العنوان', width: 30 }];
    ws.getRow(1).height = 24;
    ws.getRow(1).eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12312F' } }; c.alignment = { horizontal: 'center', vertical: 'middle' }; });
    const hp = wb.addWorksheet('تعليمات', { views: [{ rightToLeft: true, showGridLines: false }] });
    hp.getColumn(1).width = 90;
    ['طريقة الاستخدام:', '1) اكتب الموظفين في الورقة الأولى «الموظفون» تحت العناوين، موظف في كل سطر (لا تحذف صف العناوين).', '2) الاسم إلزامي. الباقي اختياري. الراتب والدين والقسط أرقام فقط، وتاريخ المباشرة بصيغة 2026-03-15 (لا يُحسب الراتب قبل شهر المباشرة، وإن تُرك فارغاً يُحسب من بداية السجل).', '3) في البرنامج اضغط «استيراد من Excel» واختر هذا الملف، ثم راجع المعاينة واضغط «استيراد».', '4) الموظف الذي اسمه موجود مسبقاً يُتجاهل أو يُحدَّث حسب اختيارك.', '', 'مثال لسطر: أحمد علي | محاسب | 750000 | 07701234567 | 0 | 0 | 2026-03-15'].forEach((t, i) => { const c = hp.getCell(i + 1, 1); c.value = t; c.alignment = { wrapText: true, vertical: 'middle' }; if (i === 0) c.font = { bold: true, size: 13 }; });
    await wb.xlsx.writeFile(r.filePath);
    shell.showItemInFolder(r.filePath);
    return true;
  } catch (err) { return { error: String(err.message || err) }; }
});

/* ---------- الكشف السنوي: تصدير Excel و PDF ---------- */
ipcMain.handle('annualXlsx', async (e, D) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: `الكشف-السنوي-${D.year}.xlsx`, filters: [{ name: 'Excel', extensions: ['xlsx'] }] }); refocus();
  if (r.canceled) return false;
  try { await require('./annual-xlsx').buildAnnual(D, r.filePath); return true; } catch (err) { return { error: String(err.message || err) }; }
});
ipcMain.handle('annualPdf', async (e, html, name) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }] }); refocus();
  if (r.canceled) return false;
  const tmp = path.join(os.tmpdir(), 'annual-' + Date.now() + '.html'); let w;
  try {
    fs.writeFileSync(tmp, html);
    w = new BrowserWindow({ show: false, width: 1000, height: 1400, webPreferences: { sandbox: true, javascript: false } });
    await w.loadFile(tmp);
    const buf = await w.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, displayHeaderFooter: true, margins: { top: 0.4, bottom: 0.6, left: 0.4, right: 0.4 },
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font-size:8px;font-family:Tahoma,Arial;color:#62807c;text-align:center;direction:rtl"><span class="pageNumber"></span> / <span class="totalPages"></span></div>'
    });
    fs.writeFileSync(r.filePath, buf); return true;
  } catch (err) { return { error: String(err.message || err) }; }
  finally { if (w) w.destroy(); try { fs.unlinkSync(tmp); } catch (x) {} }
});

/* ---------- فتح محادثة واتساب (روابط wa.me فقط) ---------- */
ipcMain.handle('openWa', async (e, url) => {
  if (typeof url !== 'string' || !/^https:\/\/wa\.me\/\d{8,15}(\?text=[^\s]*)?$/.test(url)) return false;
  try { await shell.openExternal(url); return true; } catch (err) { return false; }
});

/* ---------- التفعيل ---------- */
const licFile = () => path.join(app.getPath('userData'), 'license.json');
ipcMain.handle('licStatus', () => require('./license').status(licFile()));
ipcMain.handle('licActivate', (e, code) => require('./license').activate(licFile(), code));

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 980, minHeight: 640, autoHideMenuBar: true, title: 'رواتب الموظفين', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());

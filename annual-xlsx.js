/* بناء ملف Excel للكشف السنوي: ورقة ملخص + ورقة لكل موظف */
const ExcelJS = require('./vendor/exceljs.js');
const INK = 'FF12312F', BRASS = 'FFB8862B', SOFT = 'FFF4F7F6', TOT = 'FFE6EEEC', MUT = 'FF62807C', RED = 'FFB23A48', GREEN = 'FF2F7D5B';
const thin = { style: 'thin', color: { argb: 'FFD5DEDC' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const NUM = '#,##0;-#,##0;"–"';
const FONT = 'Segoe UI';

function addSheet(wb, name, title, sub, headers, rows, opts) {
  const ws = wb.addWorksheet(name, {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 4, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: opts.landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4', margins: { left: .4, right: .4, top: .5, bottom: .6, header: .3, footer: .3 } },
    headerFooter: { oddFooter: '&C&P / &N' }
  });
  const n = headers.length, last = String.fromCharCode(64 + n);
  ws.columns = headers.map((h, i) => ({ width: opts.widths[i] }));
  // العنوان
  ws.mergeCells(`A1:${last}1`); ws.getCell('A1').value = title;
  ws.getCell('A1').font = { name: FONT, size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } };
  ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
  ws.getRow(1).height = 34;
  ws.mergeCells(`A2:${last}2`); ws.getCell('A2').value = sub;
  ws.getCell('A2').font = { name: FONT, size: 10, color: { argb: MUT } };
  ws.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT } };
  ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
  ws.getRow(2).height = 22;
  ws.getRow(3).height = 6;
  // رأس الجدول
  const hr = ws.getRow(4); hr.height = 26;
  headers.forEach((h, i) => {
    const c = hr.getCell(i + 1); c.value = h;
    c.font = { name: FONT, size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } };
    c.alignment = { vertical: 'middle', horizontal: i < opts.textCols ? 'right' : 'center', wrapText: true };
    c.border = BORDER;
  });
  // الصفوف
  rows.forEach((r, ri) => {
    const row = ws.getRow(5 + ri); row.height = 21;
    r.forEach((v, i) => {
      const c = row.getCell(i + 1); c.value = (v === null || v === undefined) ? null : v; c.border = BORDER;
      const num = i >= opts.textCols;
      c.alignment = { vertical: 'middle', horizontal: num ? 'center' : 'right', indent: num ? 0 : 1 };
      if (num) c.numFmt = NUM;
      let color = 'FF12312F', bold = false;
      if (num && opts.redCols.includes(i)) color = RED;
      if (num && i === opts.netCol) { color = GREEN; bold = true; }
      if (r.future) color = 'FF9DB3AF';
      c.font = { name: FONT, size: 11, color: { argb: color }, bold: bold || (i === 0 && opts.boldFirst) };
      if (ri % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT } };
    });
  });
  // صف الإجماليات (معادلات SUM حية)
  const f = 5, l = 4 + rows.length, tr = ws.getRow(l + 1); tr.height = 25;
  headers.forEach((h, i) => {
    const c = tr.getCell(i + 1), col = String.fromCharCode(65 + i);
    if (i === 0) c.value = 'الإجمالي';
    else if (i >= opts.textCols) {
      let res = 0; rows.forEach(r => { if (typeof r[i] === 'number') res += r[i]; });
      c.value = opts.noSumCols.includes(i) ? (opts.debtTotal || 0) : { formula: `SUM(${col}${f}:${col}${l})`, result: res };
      c.numFmt = NUM;
    }
    c.font = { name: FONT, size: 11, bold: true, color: { argb: i >= opts.textCols && opts.redCols.includes(i) ? RED : (i === opts.netCol ? GREEN : 'FF12312F') } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOT } };
    c.alignment = { vertical: 'middle', horizontal: i < opts.textCols ? 'right' : 'center', indent: i < opts.textCols ? 1 : 0 };
    c.border = { top: { style: 'medium', color: { argb: BRASS } }, left: thin, right: thin, bottom: thin };
  });
  return ws;
}

async function buildAnnual(D, file) {
  const wb = new ExcelJS.Workbook(); wb.creator = D.company; wb.created = new Date();
  const sub = `السنة ${D.year}   |   المبالغ بالـ ${D.currency}   |   تاريخ الإصدار ${D.printed}`;
  // ورقة الملخص
  addSheet(wb, 'الملخص', `${D.company} — الكشف السنوي للرواتب ${D.year}`, sub,
    ['الموظف', 'الوظيفة', 'الراتب السنوي', 'مكافآت', 'السحوبات', 'خصومات', 'تسديد دين', 'الصافي المستحق', 'الدين المتبقي'],
    D.emps.map(e => [e.name, e.job, e.tot.sal, e.tot.b, e.tot.w, e.tot.d, e.tot.r, e.tot.net, e.debt]),
    { widths: [26, 18, 16, 14, 14, 14, 14, 17, 16], textCols: 2, redCols: [4, 8], netCol: 7, boldFirst: true, landscape: true, noSumCols: [], debtTotal: null });
  // ورقة لكل موظف
  const used = new Set(['الملخص']);
  D.emps.forEach((e, k) => {
    let nm = e.name.replace(/[\\\/\?\*\[\]:]/g, ' ').trim().slice(0, 27) || 'موظف'; let u = nm, c = 2;
    while (used.has(u.toLowerCase())) u = nm + ' ' + (c++); used.add(u.toLowerCase());
    const rows = e.rows.map(r => { const a = r.empty ? [r.label, null, null, null, null, null, null, null] : [r.label, r.sal, r.b, r.w, r.d, r.r, r.net, r.debt]; if (r.empty) a.future = true; return a; });
    addSheet(wb, u, `${e.name} — كشف ${D.year}`, `${e.job ? e.job + '   |   ' : ''}${e.start ? 'باشر العمل: ' + e.start + '   |   ' : ''}الراتب الشهري: ${Number(e.salary).toLocaleString('en-US')} ${D.currency}   |   المبالغ بالـ ${D.currency}`,
      ['الشهر', 'الراتب', 'مكافآت', 'السحوبات', 'خصومات', 'تسديد دين', 'الصافي المستحق', 'الدين المتبقي'], rows,
      { widths: [16, 15, 14, 14, 14, 14, 17, 16], textCols: 1, redCols: [3, 7], netCol: 6, boldFirst: true, landscape: false, noSumCols: [7], debtTotal: e.debt });
  });
  await wb.xlsx.writeFile(file);
}
module.exports = { buildAnnual };

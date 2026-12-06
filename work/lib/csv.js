'use strict';
/** 极简 CSV / TSV 解析与生成（兼容 Excel 导出的引号包裹与 BOM）。 */

function parseDelim(text, delim) {
  let s = String(text || '');
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i += 1; } else { inQuotes = false; }
      } else { cell += c; }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delim) {
      row.push(cell); cell = '';
    } else if (c === '\n') {
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else if (c !== '\r') { cell += c; }
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

function parse(text) { return parseDelim(text, ','); }

/** 自动识别 Tab / 逗号分隔（从 Excel 直接复制粘贴得到的通常是 TSV）。 */
function parseAuto(text) {
  const s = String(text || '');
  return parseDelim(s, s.indexOf('\t') >= 0 ? '\t' : ',');
}

function cell(v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; }

function stringify(rows) { return rows.map((r) => r.map(cell).join(',')).join('\r\n'); }

module.exports = { parse, parseAuto, stringify, cell };

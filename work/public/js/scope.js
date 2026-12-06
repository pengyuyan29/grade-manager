/**
 * 考试查看范围（教师/学生端通用）
 *  - 把考试的「学期」文本解析成可比较的学年/学期坐标（高一上 → 高一 · 上学期）
 *  - 生成范围下拉选项（本次考试 / 本学期 / 本学年 / 全部 / 单场 / 指定学期 / 指定学年）
 *  - 把范围 token 解析成实际考试列表
 * 范围内含多场考试时，跨卷对比一律用「得分率」，避免不同满分不可比。
 */

const CN2NUM = { 一: 1, 二: 2, 三: 3 };
const NUM2CN = { 1: '一', 2: '二', 3: '三' };
const NONE_TERM = '__none__';

function toLevel(v) {
  if (CN2NUM[v]) return CN2NUM[v];
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** 学生端不显示班级学期时，仍可用考试学期兜底 */
export function parseTerm(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  let level = null;
  let half = null;
  let m = s.match(/高\s*([一二三123])\s*(?:年级)?\s*[（(【\[]?\s*(上|下)/);
  if (m) { level = toLevel(m[1]); half = m[2] === '上' ? 1 : 2; }
  if (level === null) { m = s.match(/高\s*([一二三123])\s*年级/); if (m) level = toLevel(m[1]); }
  if (level === null) { m = s.match(/([一二三123])\s*年级/); if (m) level = toLevel(m[1]); }
  if (level === null) { m = s.match(/高\s*([一二三123])/); if (m) level = toLevel(m[1]); }
  if (half === null) { if (/上/.test(s)) half = 1; else if (/下/.test(s)) half = 2; }
  return {
    raw: s,
    level,
    half,
    key: level ? `g${level}s${half || 0}` : (half ? `s${half}` : null),
    yearKey: level ? `g${level}` : null,
    label: termLabel(level, half, s),
  };
}

export function termLabel(level, half, fallback) {
  if (level && half) return `高${NUM2CN[level] || level}${half === 1 ? '上' : '下'}学期`;
  if (level) return `高${NUM2CN[level] || level}年级`;
  if (half) return half === 1 ? '上学期' : '下学期';
  return fallback || '未标注学期';
}

export function yearLabel(level) {
  return level ? `高${NUM2CN[level] || level}学年` : null;
}

export function termOrder(p) {
  if (!p) return 999;
  if (!p.level) return p.half ? 900 + p.half : 999;
  return p.level * 10 + (p.half || 0);
}

export function termShort(raw) {
  const p = parseTerm(raw);
  if (!p) return '';
  if (p.level && p.half) return `高${NUM2CN[p.level] || p.level}${p.half === 1 ? '上' : '下'}`;
  if (p.level) return `高${NUM2CN[p.level] || p.level}`;
  return raw;
}

function anchorFor(list, ctx) {
  const classTerm = (ctx && ctx.classTerm ? String(ctx.classTerm) : '').trim();
  const last = list.length ? list[list.length - 1] : null;
  const lastTerm = last ? String(last.term || '').trim() : '';
  // 「本学期」优先跟随最近一次考试的学期，保证 本学期 ⊇ 本次考试；
  // 考试未标学期时才退回班级自己填的学期。
  return { classTerm, last, lastTerm, raw: lastTerm || classTerm };
}

/** 生成范围下拉的 optgroup 结构。singleOnly=true 时只给单场考试（用于成绩录入）。 */
export function scopeOptions(exams, ctx, opts) {
  const o = opts || {};
  const list = exams || [];
  const { raw, last } = anchorFor(list, ctx);
  const ap = parseTerm(raw);
  const lp = last ? parseTerm(last.term) : null;
  const yearP = ap && ap.yearKey ? ap : lp;
  const groups = [];

  const common = [];
  if (last) common.push({ token: 'latest', label: `本次考试（${last.name}）` });
  if (!o.singleOnly) {
    if (raw) common.push({ token: 'curterm', label: `本学期（${ap ? ap.label : raw}）` });
    if (yearP && yearP.yearKey) common.push({ token: 'curyear', label: `本学年（${yearLabel(yearP.level)}）` });
    common.push({ token: 'all', label: `全部（共 ${list.length} 场）` });
  }
  if (last) groups.push({ label: o.singleOnly ? '常用' : '常用范围', items: common });

  if (!o.singleOnly) {
    const tmap = new Map();
    list.forEach((e) => {
      const r = String(e.term || '').trim();
      const k = r || NONE_TERM;
      if (!tmap.has(k)) tmap.set(k, { raw: r, p: parseTerm(r), n: 0 });
      tmap.get(k).n += 1;
    });
    const ts = Array.from(tmap.values()).sort((a, b) => termOrder(a.p) - termOrder(b.p) || String(a.raw).localeCompare(String(b.raw)));
    // 只要有考试标过学期就把「按学期」列出来（哪怕只有一个学期），
    // 这样用户始终能明确点到「高一上学期 / 高一下学期」这一档。
    if (ts.some((t) => t.raw)) {
      groups.push({
        label: '按学期',
        items: ts.map((t) => ({
          token: `term:${t.raw || NONE_TERM}`,
          label: `${t.raw ? (t.p ? t.p.label : t.raw) : '未标注学期'}（${t.n} 场）`,
        })),
      });
    }

    const ymap = new Map();
    list.forEach((e) => {
      const p = parseTerm(e.term);
      if (!p || !p.yearKey) return;
      if (!ymap.has(p.yearKey)) ymap.set(p.yearKey, { level: p.level, n: 0 });
      ymap.get(p.yearKey).n += 1;
    });
    const ys = Array.from(ymap.entries()).sort((a, b) => a[1].level - b[1].level);
    if (ys.length > 1) {
      groups.push({
        label: '按学年',
        items: ys.map(([yk, v]) => ({ token: `year:${yk}`, label: `${yearLabel(v.level)}（${v.n} 场）` })),
      });
    }
  }

  groups.push({
    label: o.singleOnly ? '全部考试' : '单场考试',
    items: list.map((e) => ({ token: `exam:${e.id}`, label: `${e.name}${e.term ? `（${e.term}）` : ''}` })),
  });
  return groups.filter((g) => g.items.length);
}

/** 把范围 token 解析成实际考试列表（保持时间顺序）。 */
export function resolveScope(token, exams, ctx) {
  const list = exams || [];
  const tok = String(token == null ? '' : token);
  if (!list.length) return { token: tok, exams: [], label: '暂无考试', single: false, note: '' };
  const last = list[list.length - 1];
  let out = [];
  let label = '';

  if (tok === 'all') {
    out = list.slice();
    label = `全部 ${out.length} 场考试`;
  } else if (tok.startsWith('exam:')) {
    const id = tok.slice(5);
    out = list.filter((e) => String(e.id) === id);
    label = out[0] ? out[0].name : '';
  } else if (tok === 'curterm') {
    const anchor = anchorFor(list, ctx);
    let raw = anchor.raw;
    if (raw) out = list.filter((e) => String(e.term || '').trim() === raw);
    if (!out.length && anchor.classTerm && anchor.classTerm !== raw) {
      raw = anchor.classTerm;
      out = list.filter((e) => String(e.term || '').trim() === raw);
    }
    const p = parseTerm(raw);
    label = `本学期 · ${p ? p.label : (raw || '未标注学期')}`;
    if (!out.length) { out = [last]; label = '本学期未标注学期，已回退到本次考试'; }
  } else if (tok === 'curyear') {
    let p = parseTerm(last.term);
    if (!p || !p.yearKey) p = parseTerm((ctx && ctx.classTerm) || '');
    if (p && p.yearKey) {
      out = list.filter((e) => { const q = parseTerm(e.term); return q && q.yearKey === p.yearKey; });
      label = `本学年 · ${yearLabel(p.level)}`;
    }
    if (!out.length) { out = [last]; label = '本学年未标注学年，已回退到本次考试'; }
  } else if (tok.startsWith('term:')) {
    const raw = tok.slice(5);
    if (raw === NONE_TERM) {
      out = list.filter((e) => !String(e.term || '').trim());
      label = '未标注学期';
    } else {
      out = list.filter((e) => String(e.term || '').trim() === raw);
      const p = parseTerm(raw);
      label = p ? p.label : raw;
    }
  } else if (tok.startsWith('year:')) {
    const yk = tok.slice(5);
    out = list.filter((e) => { const q = parseTerm(e.term); return q && q.yearKey === yk; });
    const lvl = Number(String(yk).replace(/[^\d]/g, '')) || null;
    label = yearLabel(lvl) || yk;
  } else {
    out = [last];
    label = last.name;
  }

  let fellback = false;
  if (!out.length) {
    fellback = true;
    out = [last];
    label = `${label || '本次考试'}（无匹配，已回退到本次考试）`;
  }
  return { token: tok, exams: out, label, single: out.length === 1, fellback };
}

/** 范围内考试的时间跨度描述。 */
export function scopeSpan(exams) {
  if (!exams || !exams.length) return '';
  const a = termShort(exams[0].term) || exams[0].name;
  const b = termShort(exams[exams.length - 1].term) || exams[exams.length - 1].name;
  return a === b ? a : `${a} → ${b}`;
}

export { NONE_TERM };

'use strict';
/**
 * 成就系统（服务端）：定义 · 求值 · 时效 · 持久化。
 *
 * 设计要点：
 *  - 76 枚成就 = 8 维度 × 5 稀有度 × 2 时效（permanent 永久 / timed 限时称号）。
 *  - 求值必须在服务端：学生账号拿到的 dataset 只含自己，且单科名次数据里没有，需全班数据现算。
 *  - 口径沿用全局约定：跨卷一律折「得分率」；缺考留空不计 0 分；名次同分并列。
 *  - 限时称号「有效期至下一次考试」：再次达标自动续期，否则在下一场失效；
 *    hold 记「当前连续持有场次」，best 记「历史最长连续持有场次」，history 记分段获得史。
 */

const store = require('./store');

/* ============================ 常量表 ============================ */

const RARITY = {
  common: { key: 'common', label: '普通', points: 5, order: 0, shape: 'circle', color: '#888780', bg: '#F1EFE8', ink: '#444441' },
  rare: { key: 'rare', label: '稀有', points: 15, order: 1, shape: 'hex', color: '#378ADD', bg: '#E6F1FB', ink: '#185FA5' },
  epic: { key: 'epic', label: '史诗', points: 30, order: 2, shape: 'shield', color: '#7F77DD', bg: '#EEEDFE', ink: '#534AB7' },
  legend: { key: 'legend', label: '传说', points: 60, order: 3, shape: 'star', color: '#BA7517', bg: '#FAEEDA', ink: '#854F0B' },
  mythic: { key: 'mythic', label: '神话', points: 100, order: 4, shape: 'laurel', color: '#E24B4A', bg: '#FCEBEB', ink: '#A32D2D' },
};

const CATS = [
  { key: 'academic', label: '学业里程碑' },
  { key: 'subject', label: '学科专精' },
  { key: 'growth', label: '进步成长' },
  { key: 'steady', label: '稳定专注' },
  { key: 'challenge', label: '挑战突破' },
  { key: 'persist', label: '坚持积累' },
  { key: 'collective', label: '班级集体' },
  { key: 'special', label: '特殊趣味' },
];

const LEVELS = [
  { key: 'bronze', label: '青铜', min: 0 },
  { key: 'silver', label: '白银', min: 100 },
  { key: 'gold', label: '黄金', min: 250 },
  { key: 'platinum', label: '铂金', min: 500 },
  { key: 'diamond', label: '钻石', min: 800 },
  { key: 'king', label: '王者', min: 1200 },
];

const SUBJ_ORDER = ['yw', 'sx', 'yy', 'wl', 'hx', 'sw', 'zz', 'ls', 'dl'];
const SUBJ_FALLBACK = {
  yw: '语文', sx: '数学', yy: '英语', wl: '物理', hx: '化学', sw: '生物', zz: '政治', ls: '历史', dl: '地理',
};

/* ============================ 工具 ============================ */

function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : null; }
function ratio(v, full) { const a = num(v); const b = num(full); return a === null || !b ? null : (a / b) * 100; }
function orderExams(exams) {
  return (exams || []).slice().sort((a, b) => ((a.order_index || 0) - (b.order_index || 0)) || (Number(a.id) - Number(b.id)));
}

/** 同分并列名次：rank = 1 + 比他高的人数。pairs = [{ key, val }] */
function ranksOf(pairs) {
  const sorted = pairs.slice().sort((a, b) => b.val - a.val);
  const map = new Map();
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j < sorted.length && sorted[j].val === sorted[i].val) j += 1;
    for (let t = i; t < j; t += 1) map.set(sorted[t].key, i + 1);
    i = j;
  }
  return map;
}

/** 连续段：flags 为布尔序列 → [{ from, to, count }] */
function segmentsOf(flags) {
  const segs = [];
  let i = 0;
  while (i < flags.length) {
    if (!flags[i]) { i += 1; continue; }
    let j = i;
    while (j + 1 < flags.length && flags[j + 1]) j += 1;
    segs.push({ from: i, to: j, count: j - i + 1 });
    i = j + 1;
  }
  return segs;
}

function levelOf(points) {
  let cur = LEVELS[0];
  for (const l of LEVELS) if (points >= l.min) cur = l;
  const idx = LEVELS.indexOf(cur);
  const next = LEVELS[idx + 1] || null;
  return {
    key: cur.key, label: cur.label, min: cur.min,
    next: next ? next.label : null, nextMin: next ? next.min : null,
    gap: next ? next.min - points : 0,
    pct: next ? Math.min(100, Math.round(((points - cur.min) / (next.min - cur.min)) * 100)) : 100,
  };
}

/* ============================ 求值索引 ============================ */

/**
 * 预计算：每场考试的总分班名次、单科班名次、各科满分。
 * 名次一律自算（同分并列），不依赖导入数据 —— 导入数据可能缺 cr/gr。
 */
function buildIndex(exams, students, scores) {
  const exs = orderExams(exams);
  const byES = new Map();
  scores.forEach((r) => byES.set(String(r.exam_id) + '|' + String(r.student_id), r));

  const totalRank = new Map();   // eid -> Map(sid -> rank)
  const subjRank = new Map();    // eid|k -> Map(sid -> rank)

  exs.forEach((e) => {
    const eid = String(e.id);
    const totals = [];
    students.forEach((s) => {
      const r = byES.get(eid + '|' + String(s.id));
      const v = r && r.total ? num(r.total.s) : null;
      if (v !== null) totals.push({ key: String(s.id), val: v });
    });
    if (totals.length) totalRank.set(eid, ranksOf(totals));

    Object.keys(e.subjects || {}).forEach((k) => {
      const rows = [];
      students.forEach((s) => {
        const r = byES.get(eid + '|' + String(s.id));
        const sub = r && r.subs ? r.subs[k] : null;
        const v = sub ? num(sub.s) : null;
        if (v !== null) rows.push({ key: String(s.id), val: v });
      });
      if (rows.length) subjRank.set(eid + '|' + k, ranksOf(rows));
    });
  });

  return { exs, byES, totalRank, subjRank };
}

function makeCtx(st, idx, examMap) {
  const sid = String(st.id);
  const rec = (eid) => idx.byES.get(String(eid) + '|' + sid) || null;
  const participated = idx.exs.filter((e) => rec(e.id));
  const hitSeq = new Set();

  return {
    st,
    sid,
    exs: idx.exs,
    participated,
    examMap,
    rec,
    // 总分
    total(eid) { const r = rec(eid); return r && r.total ? num(r.total.s) : null; },
    rate(eid) { const e = examMap.get(String(eid)); const r = rec(eid); return e && r && r.total ? ratio(num(r.total.s), e.total_full) : null; },
    totalFull(eid) { const e = examMap.get(String(eid)); return e ? num(e.total_full) : null; },
    /** 班名次：优先自算，缺失时退回数据自带的 cr */
    cr(eid) {
      const m = idx.totalRank.get(String(eid));
      const own = m ? m.get(sid) : undefined;
      if (own !== undefined) return own;
      const r = rec(eid); return r && r.total ? num(r.total.cr) : null;
    },
    /** 级名次：只有数据自带的 gr（本班数据无法自算年级） */
    gr(eid) { const r = rec(eid); return r && r.total ? num(r.total.gr) : null; },
    // 单科
    subjVal(eid, k) { const r = rec(eid); const s = r && r.subs ? r.subs[k] : null; return s ? num(s.s) : null; },
    subjFull(eid, k) { const e = examMap.get(String(eid)); return e && e.subjects[k] ? num(e.subjects[k].full) : null; },
    subjRate(eid, k) { return ratio(this.subjVal(eid, k), this.subjFull(eid, k)); },
    subjRank(eid, k) { const m = idx.subjRank.get(String(eid) + '|' + k); return m ? (m.get(sid) === undefined ? null : m.get(sid)) : null; },
    ekeys(eid) { const e = examMap.get(String(eid)); return e ? Object.keys(e.subjects || {}) : []; },
    subjName(k) {
      for (const e of idx.exs) if (e.subjects && e.subjects[k] && e.subjects[k].name) return e.subjects[k].name;
      return SUBJ_FALLBACK[k] || k;
    },
    takers(eid) { const m = idx.totalRank.get(String(eid)); return m ? m.size : 0; },
    mark(eid) { hitSeq.add(String(eid)); },
    hitSeq,
  };
}

/* ============================ 成就定义 ============================ */

const ACHIEVEMENTS = [];
function def(o) { ACHIEVEMENTS.push(o); return o; }

/** series 型：逐场判定，返回命中的考试 id 列表。 */
function series(hits) { return { hits: hits.map((e) => e.id) }; }

const SUBJ_ALL = SUBJ_ORDER.slice();

/* ---- A. 学业里程碑 ---- */
def({
  id: 'first_exam', name: '首战告捷', cat: 'academic', rarity: 'common', mode: 'permanent', goal: 1, unit: '场',
  desc: '完成第 1 场考试',
  run(ctx) { return { done: ctx.participated.length >= 1, value: Math.min(ctx.participated.length, 1), goal: 1 }; },
});
def({
  id: 'full_attend', name: '全员到齐', cat: 'academic', rarity: 'common', mode: 'permanent', goal: 1, unit: '场',
  desc: '某场考试的所考科目全部参加',
  run(ctx) {
    const hits = ctx.participated.filter((e) => {
      const ks = ctx.ekeys(e.id);
      return ks.length > 0 && ks.every((k) => ctx.subjVal(e.id, k) !== null);
    });
    return { ...series(hits), value: hits.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'rank3', name: '班级第三', cat: 'academic', rarity: 'rare', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分班级第 3 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => ctx.cr(e.id) === 3); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'rank2', name: '班级第二', cat: 'academic', rarity: 'epic', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分班级第 2 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => ctx.cr(e.id) === 2); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'rank1', name: '班级第一', cat: 'academic', rarity: 'legend', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分班级第 1 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => ctx.cr(e.id) === 1); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'g300', name: '年级前三百', cat: 'academic', rarity: 'common', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分年级前 300 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => { const g = ctx.gr(e.id); return g !== null && g <= 300; }); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'g100', name: '年级前百', cat: 'academic', rarity: 'rare', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分年级前 100 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => { const g = ctx.gr(e.id); return g !== null && g <= 100; }); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'g50', name: '年级前五十', cat: 'academic', rarity: 'epic', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分年级前 50 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => { const g = ctx.gr(e.id); return g !== null && g <= 50; }); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'g10', name: '年级前十', cat: 'academic', rarity: 'legend', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分年级前 10 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => { const g = ctx.gr(e.id); return g !== null && g <= 10; }); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'g1', name: '年级第一', cat: 'academic', rarity: 'mythic', mode: 'timed', goal: 1, unit: '场',
  desc: '单场考试总分年级第 1 名', hint: '有效期至下一次考试',
  run(ctx) { const h = ctx.participated.filter((e) => ctx.gr(e.id) === 1); return { ...series(h), value: h.length, goal: 1 }; },
});
def({
  id: 'perfect', name: '满分传奇', cat: 'academic', rarity: 'mythic', mode: 'permanent', goal: 1, unit: '次',
  desc: '任一单科考到该科满分',
  run(ctx) {
    const h = ctx.participated.filter((e) => ctx.ekeys(e.id).some((k) => {
      const v = ctx.subjVal(e.id, k); const f = ctx.subjFull(e.id, k);
      return v !== null && f !== null && f > 0 && v >= f;
    }));
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});

/* ---- B. 学科专精 ---- */
// 每科 × 班级前三（第一＝史诗 / 第二＝稀有 / 第三＝普通）
SUBJ_ALL.forEach((k) => {
  const nm = SUBJ_FALLBACK[k];
  [[1, 'epic', '第一'], [2, 'rare', '第二'], [3, 'common', '第三']].forEach(([r, rar, cn]) => {
    def({
      id: 'subj_' + k + '_r' + r, name: nm + '班级' + cn, cat: 'subject', rarity: rar, mode: 'timed', goal: 1, unit: '场',
      desc: nm + '单科班级第 ' + r + ' 名', hint: '有效期至下一次考试',
      run(ctx) { const h = ctx.participated.filter((e) => ctx.subjRank(e.id, k) === r); return { ...series(h), value: h.length, goal: 1 }; },
    });
  });
});
// 九科达人：该科得分率 ≥90%
SUBJ_ALL.forEach((k) => {
  def({
    id: 'subj_' + k + '_star', name: SUBJ_FALLBACK[k] + '达人', cat: 'subject', rarity: 'rare', mode: 'permanent', goal: 1, unit: '次',
    desc: SUBJ_FALLBACK[k] + '单科得分率 ≥ 90%',
    run(ctx) {
      const h = ctx.participated.filter((e) => { const v = ctx.subjRate(e.id, k); return v !== null && v >= 90; });
      return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
    },
  });
});
def({
  id: 'five_strong', name: '五科全能', cat: 'subject', rarity: 'epic', mode: 'permanent', goal: 1, unit: '场',
  desc: '同一场考试中 ≥5 个科目得分率 ≥ 85%',
  run(ctx) {
    const h = ctx.participated.filter((e) => ctx.ekeys(e.id).filter((k) => {
      const v = ctx.subjRate(e.id, k); return v !== null && v >= 85;
    }).length >= 5);
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});

/* ---- C. 进步成长 ---- */
/** 相邻两场（均参加）的班名次序列 */
function rankSteps(ctx) {
  const arr = ctx.participated.map((e) => ({ e, r: ctx.cr(e.id) }));
  const out = [];
  for (let i = 1; i < arr.length; i += 1) {
    if (arr[i].r !== null && arr[i - 1].r !== null) out.push({ e: arr[i].e, prev: arr[i - 1], cur: arr[i] });
  }
  return out;
}
def({
  id: 'up10', name: '进步之星', cat: 'growth', rarity: 'common', mode: 'permanent', goal: 1, unit: '次',
  desc: '单场班名次较上一场前进 ≥10 名',
  run(ctx) { const h = rankSteps(ctx).filter((s) => s.prev.r - s.cur.r >= 10).map((s) => s.e); return { ...series(h), value: h.length ? 1 : 0, goal: 1 }; },
});
def({
  id: 'up30', name: '逆袭大师', cat: 'growth', rarity: 'epic', mode: 'permanent', goal: 1, unit: '次',
  desc: '单场班名次较上一场前进 ≥30 名',
  run(ctx) { const h = rankSteps(ctx).filter((s) => s.prev.r - s.cur.r >= 30).map((s) => s.e); return { ...series(h), value: h.length ? 1 : 0, goal: 1 }; },
});
def({
  id: 'up2', name: '节节攀升', cat: 'growth', rarity: 'rare', mode: 'permanent', goal: 3, unit: '场',
  desc: '连续 3 场班名次逐场上升',
  run(ctx) {
    const arr = ctx.participated.map((e) => ctx.cr(e.id));
    const hit = [];
    let best = 0;
    for (let i = 1; i < arr.length; i += 1) {
      if (arr[i] === null || arr[i - 1] === null || !(arr[i] < arr[i - 1])) continue;
      let chain = 2;
      let j = i;
      while (j - 1 >= 1 && arr[j - 1] !== null && arr[j - 2] !== null && arr[j - 1] < arr[j - 2]) { chain += 1; j -= 1; }
      best = Math.max(best, chain);
      if (chain >= 3) hit.push(ctx.participated[i]);
    }
    return { ...series(hit), done: best >= 3, value: best, goal: 3 };
  },
});
def({
  id: 'up3', name: '步步高升', cat: 'growth', rarity: 'rare', mode: 'permanent', goal: 3, unit: '场',
  desc: '连续 3 场总分得分率上升',
  run(ctx) {
    const arr = ctx.participated.map((e) => ctx.rate(e.id));
    const hit = [];
    for (let i = 2; i < arr.length; i += 1) {
      if (arr[i] !== null && arr[i - 1] !== null && arr[i - 2] !== null
        && arr[i] > arr[i - 1] && arr[i - 1] > arr[i - 2]) hit.push(ctx.participated[i]);
    }
    return { ...series(hit), done: hit.length > 0, value: hit.length ? 3 : 0, goal: 3 };
  },
});
def({
  id: 'beat_zhongkao', name: '超越中考', cat: 'growth', rarity: 'rare', mode: 'permanent', goal: 1, unit: '次',
  desc: '年级名次追平或优于入学（中考）名次',
  run(ctx) {
    const h = ctx.participated.filter((e) => {
      const r = ctx.rec(e.id);
      const zk = r && r.extra ? num(r.extra.zhongkao_rank) : null;
      const g = ctx.gr(e.id);
      return zk !== null && g !== null && g <= zk;
    });
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'half_up', name: '半程翻倍', cat: 'growth', rarity: 'epic', mode: 'permanent', goal: 1, unit: '次',
  desc: '班名次跨过班级中位（从中位之后进入前半）',
  run(ctx) {
    const h = rankSteps(ctx).filter((s) => {
      const n = ctx.takers(s.e.id);
      if (!n) return false;
      const mid = Math.ceil(n / 2);
      return s.prev.r > mid && s.cur.r <= mid;
    }).map((s) => s.e);
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'comeback', name: '东山再起', cat: 'growth', rarity: 'legend', mode: 'permanent', goal: 1, unit: '次',
  desc: '班名次跌出班级后 50% 后，2 场内回到前 30%',
  run(ctx) {
    const seq = ctx.participated.map((e) => ({ e, r: ctx.cr(e.id), n: ctx.takers(e.id) }));
    const hit = [];
    for (let i = 0; i < seq.length; i += 1) {
      const cur = seq[i];
      if (cur.r === null || !cur.n) continue;
      if (cur.r > cur.n * 0.5) continue;
      if (cur.r <= Math.max(1, Math.ceil(cur.n * 0.3))) {
        for (let j = Math.max(0, i - 2); j < i; j += 1) {
          const prev = seq[j];
          if (prev.r !== null && prev.n && prev.r > prev.n * 0.5) { hit.push(cur.e); break; }
        }
      }
    }
    return { ...series(hit), value: hit.length ? 1 : 0, goal: 1 };
  },
});

/* ---- D. 稳定专注 ---- */
def({
  id: 'attend_all', name: '全勤王', cat: 'steady', rarity: 'common', mode: 'permanent', goal: 1, unit: '场',
  desc: '所在班级的全部考试场次均参加',
  run(ctx) {
    const done = ctx.exs.length > 0 && ctx.participated.length === ctx.exs.length;
    return { hits: [], done, value: ctx.participated.length, goal: Math.max(1, ctx.exs.length) };
  },
});
def({
  id: 'iron', name: '铁人', cat: 'steady', rarity: 'rare', mode: 'permanent', goal: 5, unit: '场',
  desc: '连续 5 场考试全部参加',
  run(ctx) {
    const flags = ctx.exs.map((e) => !!ctx.rec(e.id));
    const best = Math.max(0, ...segmentsOf(flags).map((s) => s.count));
    return { hits: [], done: best >= 5, value: best, goal: 5 };
  },
});
def({
  id: 'steady3', name: '稳定输出', cat: 'steady', rarity: 'rare', mode: 'permanent', goal: 3, unit: '场',
  desc: '连续 3 场总分得分率波动 ≤ 5%',
  run(ctx) {
    const arr = ctx.participated.map((e) => ctx.rate(e.id));
    let best = 0;
    for (let i = 2; i < arr.length; i += 1) {
      const w = arr.slice(i - 2, i + 1);
      if (w.every((x) => x !== null) && (Math.max(...w) - Math.min(...w)) <= 5) best = 3;
    }
    return { hits: [], done: best >= 3, value: best, goal: 3 };
  },
});
def({
  id: 'excel3', name: '优秀常客', cat: 'steady', rarity: 'epic', mode: 'permanent', goal: 3, unit: '场',
  desc: '累计 ≥3 场总分得分率 ≥ 80%',
  run(ctx) {
    const n = ctx.participated.filter((e) => { const v = ctx.rate(e.id); return v !== null && v >= 80; }).length;
    return { hits: [], done: n >= 3, value: n, goal: 3 };
  },
});
def({
  id: 'never_drop', name: '从不掉队', cat: 'steady', rarity: 'epic', mode: 'permanent', goal: 1, unit: '场',
  desc: '所有参加场次的总分得分率均 ≥ 60%',
  run(ctx) {
    const rates = ctx.participated.map((e) => ctx.rate(e.id)).filter((v) => v !== null);
    const done = rates.length >= 2 && rates.every((v) => v >= 60);
    return { hits: [], done, value: rates.filter((v) => v >= 60).length, goal: Math.max(2, rates.length) };
  },
});

/* ---- E. 挑战突破 ---- */
def({
  id: 'all80', name: '单场全优', cat: 'challenge', rarity: 'rare', mode: 'permanent', goal: 1, unit: '场',
  desc: '单场考试所有科目得分率 ≥ 80%',
  run(ctx) {
    const h = ctx.participated.filter((e) => { const ks = ctx.ekeys(e.id); return ks.length > 0 && ks.every((k) => { const v = ctx.subjRate(e.id, k); return v !== null && v >= 80; }); });
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'all70', name: '稳如磐石', cat: 'challenge', rarity: 'epic', mode: 'permanent', goal: 1, unit: '场',
  desc: '单场考试所有科目得分率 ≥ 70%（偏科指数为 0）',
  run(ctx) {
    const h = ctx.participated.filter((e) => { const ks = ctx.ekeys(e.id); return ks.length >= 2 && ks.every((k) => { const v = ctx.subjRate(e.id, k); return v !== null && v >= 70; }); });
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'top3x5', name: '稳居前列', cat: 'challenge', rarity: 'epic', mode: 'permanent', goal: 5, unit: '场',
  desc: '累计 5 场班名次进入前三',
  run(ctx) {
    const n = ctx.participated.filter((e) => { const r = ctx.cr(e.id); return r !== null && r <= 3; }).length;
    return { hits: [], done: n >= 5, value: n, goal: 5 };
  },
});
def({
  id: 'double_full', name: '双科满分', cat: 'challenge', rarity: 'legend', mode: 'permanent', goal: 1, unit: '场',
  desc: '同一场考试 ≥2 个科目考到满分',
  run(ctx) {
    const h = ctx.participated.filter((e) => ctx.ekeys(e.id).filter((k) => {
      const v = ctx.subjVal(e.id, k); const f = ctx.subjFull(e.id, k);
      return v !== null && f !== null && f > 0 && v >= f;
    }).length >= 2);
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'rate95', name: '百尺竿头', cat: 'challenge', rarity: 'legend', mode: 'permanent', goal: 1, unit: '场',
  desc: '单场总分得分率 ≥ 95%',
  run(ctx) { const h = ctx.participated.filter((e) => { const v = ctx.rate(e.id); return v !== null && v >= 95; }); return { ...series(h), value: h.length ? 1 : 0, goal: 1 }; },
});
def({
  id: 'perfect_all', name: '完美主义', cat: 'challenge', rarity: 'mythic', mode: 'permanent', goal: 1, unit: '场',
  desc: '单场考试所有科目得分率 ≥ 90%',
  run(ctx) {
    const h = ctx.participated.filter((e) => { const ks = ctx.ekeys(e.id); return ks.length >= 2 && ks.every((k) => { const v = ctx.subjRate(e.id, k); return v !== null && v >= 90; }); });
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});

/* ---- F. 坚持积累 ---- */
def({
  id: 'n5', name: '参战五场', cat: 'persist', rarity: 'common', mode: 'permanent', goal: 5, unit: '场',
  desc: '累计参加 5 场考试',
  run(ctx) { return { hits: [], done: ctx.participated.length >= 5, value: ctx.participated.length, goal: 5 }; },
});
def({
  id: 'n10', name: '参战十场', cat: 'persist', rarity: 'rare', mode: 'permanent', goal: 10, unit: '场',
  desc: '累计参加 10 场考试',
  run(ctx) { return { hits: [], done: ctx.participated.length >= 10, value: ctx.participated.length, goal: 10 }; },
});
def({
  id: 'n20', name: '沙场老将', cat: 'persist', rarity: 'epic', mode: 'permanent', goal: 20, unit: '场',
  desc: '累计参加 20 场考试',
  run(ctx) { return { hits: [], done: ctx.participated.length >= 20, value: ctx.participated.length, goal: 20 }; },
});
def({
  id: 'term_full', name: '学期全勤', cat: 'persist', rarity: 'rare', mode: 'permanent', goal: 1, unit: '学期',
  desc: '某一学期内的全部考试均参加',
  run(ctx) {
    const byTerm = new Map();
    ctx.exs.forEach((e) => { const t = e.term || ''; if (!t) return; if (!byTerm.has(t)) byTerm.set(t, []); byTerm.get(t).push(e); });
    let hit = null;
    byTerm.forEach((list, t) => { if (!hit && list.length >= 2 && list.every((e) => ctx.rec(e.id))) hit = t; });
    return { hits: [], done: !!hit, value: hit ? 1 : 0, goal: 1 };
  },
});

/* ---- G. 班级集体（班级口径，由班级求值单独处理） ---- */
def({
  id: 'cls_up', name: '班级上扬', cat: 'collective', rarity: 'rare', mode: 'permanent', goal: 2, unit: '次',
  desc: '连续三场同科目考试中，同一批至少 3 名总分完整的学生，平均得分率逐场上升', scope: 'class',
  run() { return { hits: [], done: false, value: 0, goal: 2 }; },
});
def({
  id: 'cls_all_pass', name: '全面开花', cat: 'collective', rarity: 'epic', mode: 'permanent', goal: 1, unit: '场',
  desc: '某场考试班级所有科目及格率 ≥ 80%', scope: 'class',
  run() { return { hits: [], done: false, value: 0, goal: 1 }; },
});
def({
  id: 'cls_top3', name: '三甲同班', cat: 'collective', rarity: 'epic', mode: 'permanent', goal: 1, unit: '场',
  desc: '某场考试班内 ≥3 人进入年级前 50', scope: 'class',
  run() { return { hits: [], done: false, value: 0, goal: 1 }; },
});

/* ---- H. 特殊趣味 ---- */
def({
  id: 'tie_score', name: '旗鼓相当', cat: 'special', rarity: 'rare', mode: 'permanent', goal: 1, unit: '次',
  desc: '与同学总分完全相同（同分巧合）',
  run(ctx) {
    const hit = [];
    ctx.participated.forEach((e) => {
      const mine = ctx.total(e.id);
      if (mine === null) return;
      const m = ctx.sameTotal ? ctx.sameTotal(e.id, mine) : 0;
      if (m > 0) hit.push(e.id);
    });
    return { ...series(hit.map((id) => ({ id }))), value: hit.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'nine_all', name: '九科齐发', cat: 'special', rarity: 'rare', mode: 'permanent', goal: 1, unit: '场',
  desc: '单场考试 9 个科目全部有成绩',
  run(ctx) {
    const h = ctx.participated.filter((e) => ctx.ekeys(e.id).length >= 9 && ctx.ekeys(e.id).every((k) => ctx.subjVal(e.id, k) !== null));
    return { ...series(h), value: h.length ? 1 : 0, goal: 1 };
  },
});
def({
  id: 'bottom_up', name: '触底反弹', cat: 'special', rarity: 'legend', mode: 'permanent', goal: 1, unit: '次',
  desc: '班名次曾落至班级后 20%，之后回到前 20%',
  run(ctx) {
    const seq = ctx.participated.map((e) => ({ e, r: ctx.cr(e.id), n: ctx.takers(e.id) }));
    let hit = null;
    for (let i = 0; i < seq.length && !hit; i += 1) {
      const cur = seq[i];
      if (cur.r === null || !cur.n) continue;
      if (cur.r > Math.max(1, Math.floor(cur.n * 0.8))) {
        for (let j = i + 1; j < seq.length; j += 1) {
          const nx = seq[j];
          if (nx.r !== null && nx.n && nx.r <= Math.max(1, Math.ceil(nx.n * 0.2))) { hit = nx.e; break; }
        }
      }
    }
    return { ...series(hit ? [hit] : []), value: hit ? 1 : 0, goal: 1 };
  },
});

/* ============================ 求值 ============================ */

// 只有连续且同科目的场次可比较，每个窗口内固定参考学生。
function classRiseProgress(exams, students, idx) {
  const observations = exams.map(exam => {
    const keys = Object.keys(exam.subjects || {}).sort();
    const totals = students.map(s => {
      const record = idx.byES.get(String(exam.id) + '|' + String(s.id));
      const total = num(record?.total?.s), full = num(exam.total_full);
      if (!keys.length || total === null || !(full > 0) || total < 0 || total > full) return null;
      if (keys.some(k => {
        const score = num(record.subs?.[k]?.s), max = num(exam.subjects[k].full);
        return score === null || !(max > 0) || score < 0 || score > max;
      })) return null;
      return ratio(total, full);
    });
    return { signature: JSON.stringify(keys), totals };
  });
  function rising(window) {
    if (!window.every(row => row.signature === window[0].signature)) return false;
    const sums = window.map(() => 0);
    let n = 0;
    for (let i = 0; i < students.length; i += 1) {
      if (window.some(row => row.totals[i] === null)) continue;
      n += 1;
      window.forEach((row, j) => { sums[j] += row.totals[i]; });
    }
    return n >= 3 && sums.slice(1).every((sum, j) => (sum - sums[j]) / n > 1e-8);
  }
  let best = 0;
  for (let i = 1; i < observations.length; i += 1) {
    if (i >= 2 && rising(observations.slice(i - 2, i + 1))) return 2;
    if (best === 0 && rising(observations.slice(i - 1, i + 1))) best = 1;
  }
  return best;
}

/** 班级口径成就（G 类）单独求值，返回 { [achId]: {done, value, goal} } */
function evalClassAchievements(students, idx) {
  const exs = idx.exs;
  const upCount = classRiseProgress(exs, students, idx);

  // 全面开花：某场所有科目及格率 ≥80%
  let allPass = false;
  exs.forEach((e) => {
    const ks = Object.keys(e.subjects || {});
    if (!ks.length) return;
    const ok = ks.every((k) => {
      const full = num(e.subjects[k].full);
      if (!full) return false;
      const vals = students.map((s) => {
        const r = idx.byES.get(String(e.id) + '|' + String(s.id));
        const sub = r && r.subs ? r.subs[k] : null;
        return sub ? num(sub.s) : null;
      }).filter((v) => v !== null);
      if (vals.length < 3) return false;
      return (vals.filter((v) => v >= full * 0.6).length / vals.length) >= 0.8;
    });
    if (ok) allPass = true;
  });

  // 三甲同班：某场 ≥3 人进年级前 50
  let top3 = false;
  exs.forEach((e) => {
    const n = students.filter((s) => {
      const r = idx.byES.get(String(e.id) + '|' + String(s.id));
      const g = r && r.total ? num(r.total.gr) : null;
      return g !== null && g <= 50;
    }).length;
    if (n >= 3) top3 = true;
  });

  return {
    cls_up: { done: upCount >= 2, value: upCount, goal: 2 },
    cls_all_pass: { done: allPass, value: allPass ? 1 : 0, goal: 1 },
    cls_top3: { done: top3, value: top3 ? 1 : 0, goal: 1 },
  };
}

/** 统一的成就条目结构（学生条目与班级条目共用）。 */
function itemOf(a, st) {
  const goal = st.goal || a.goal || 1;
  const value = Math.round(Number(st.value || 0) * 10) / 10;
  return {
    id: a.id, name: a.name, cat: a.cat, rarity: a.rarity, rarityLabel: RARITY[a.rarity].label, mode: a.mode,
    unit: a.unit || '', hint: a.hint || '', desc: a.desc,
    color: RARITY[a.rarity].color, bg: RARITY[a.rarity].bg, ink: RARITY[a.rarity].ink, shape: RARITY[a.rarity].shape,
    points: RARITY[a.rarity].points,
    unlocked: !!st.unlocked,
    status: st.status || (st.unlocked ? 'active' : 'locked'),
    hold: st.hold || 0, best: st.best || 0,
    value, goal,
    hist: st.hist || [], expiresAfter: st.expiresAfter || null, firstAt: st.firstAt || null,
    progress: st.progress !== undefined ? st.progress : Math.min(100, Math.round((value / goal) * 100)),
  };
}

/** 单个学生的求值结果（未落盘） */
function evaluateStudent(st, idx, opts) {
  const examMap = new Map(idx.exs.map((e) => [String(e.id), e]));
  const sameTotal = (eid, val) => {
    let n = 0;
    idx.byES.forEach((r, key) => {
      if (key.indexOf(String(eid) + '|') !== 0) return;
      if (String(r.student_id) === String(st.id)) return;
      if (r.total && num(r.total.s) === val) n += 1;
    });
    return n;
  };
  const ctx = makeCtx(st, idx, examMap);
  ctx.sameTotal = sameTotal;

  const participatedIds = ctx.participated.map((e) => e.id);

  const items = ACHIEVEMENTS.filter((a) => a.scope !== 'class').map((a) => {
    let r = { hits: [], done: false, value: 0, goal: a.goal || 1 };
    try { r = Object.assign(r, a.run(ctx) || {}); } catch (e) { /* 单条异常不影响整体 */ }
    const hits = (r.hits || []).slice();
    const unlocked = hits.length > 0 || !!r.done;

    // 时效：限时称号按「参加的场次」求连续段
    let status = 'locked';
    let hold = 0;
    let best = 0;
    let firstAt = null;
    let lastAt = null;
    let hist = [];
    let expiresAfter = null;

    if (unlocked) {
      if (a.mode === 'timed') {
        const hitSet = new Set(hits.map(String));
        const flags = ctx.participated.map((e) => hitSet.has(String(e.id)));
        const segs = segmentsOf(flags);
        best = segs.reduce((m, s) => Math.max(m, s.count), 0);
        const lastSeg = segs[segs.length - 1];
        const active = lastSeg && lastSeg.to === flags.length - 1;
        hold = active ? lastSeg.count : 0;
        status = active ? 'active' : 'expired';
        hist = segs.map((s, i) => ({
          start_exam_id: ctx.participated[s.from].id, start_exam_name: ctx.participated[s.from].name,
          end_exam_id: ctx.participated[s.to].id, end_exam_name: ctx.participated[s.to].name,
          count: s.count,
          active: i === segs.length - 1 && active,
        }));
        const lastHitIdx = ctx.participated.findIndex((e) => String(e.id) === String(hits[hits.length - 1]));
        const after = lastHitIdx >= 0 ? ctx.participated[lastHitIdx + 1] : null;
        const globalAfter = lastHitIdx >= 0 ? ctx.exs[ctx.exs.indexOf(ctx.participated[lastHitIdx]) + 1] : null;
        expiresAfter = (globalAfter || after) ? (globalAfter || after).name : '下一次考试';
        if (active) best = Math.max(best, hold);
      } else {
        status = 'active';
        hold = 0;
        best = hits.length;
        hist = hits.length ? [{ start_exam_id: hits[0], start_exam_name: (examMap.get(String(hits[0])) || {}).name || '', end_exam_id: hits[hits.length - 1], end_exam_name: (examMap.get(String(hits[hits.length - 1])) || {}).name || '', count: hits.length, active: true }] : [];
      }
      const firstEid = hits.length ? hits[0] : null;
      const ex0 = firstEid !== null ? examMap.get(String(firstEid)) : null;
      firstAt = ex0 && ex0.date ? ex0.date : null;
    }

    const value = unlocked ? (a.mode === 'timed' ? best : (r.value || 0)) : (r.value || 0);
    return itemOf(a, {
      unlocked, status, hold, best, value,
      goal: r.goal || a.goal || 1, hist, expiresAfter, firstAt,
      progress: r.goal ? Math.min(100, Math.round(((r.value || 0) / r.goal) * 100)) : (unlocked ? 100 : 0),
    });
  });

  const unlockedItems = items.filter((x) => x.unlocked);
  const activeItems = unlockedItems.filter((x) => x.status === 'active');
  const points = activeItems.reduce((a, b) => a + b.points, 0);

  return {
    student_id: st.id,
    name: st.name,
    points,
    level: levelOf(points),
    unlocked: unlockedItems.length,
    active: activeItems.length,
    total: items.length,
    items,
  };
}

/** 全班求值（含班级口径成就） */
function evaluateClass(classId, opts) {
  opts = opts || {};
  const students = (opts.students || store.all('students')).filter((s) => Number(s.class_id) === Number(classId));
  const classes = store.all('classes').filter((c) => Number(c.id) === Number(classId));
  const exams = orderExams((opts.exams || store.all('exams')).filter((e) => (e.class_ids || []).map(Number).indexOf(Number(classId)) >= 0));
  const examIds = new Set(exams.map((e) => Number(e.id)));
  const studentIds = new Set(students.map((s) => Number(s.id)));
  const scores = (opts.scores || store.all('scores')).filter((r) => examIds.has(Number(r.exam_id)) && studentIds.has(Number(r.student_id)));

  const idx = buildIndex(exams, students, scores);
  const classBox = evalClassAchievements(students, idx);

  const rows = students.map((s) => evaluateStudent(s, idx, opts));
  // 把班级成就追加进每个学生的档案（同一班级共享）
  const collDefs = ACHIEVEMENTS.filter((a) => a.scope === 'class');
  rows.forEach((row) => {
    row.items = row.items.concat(collDefs.map((a) => {
      const cb = classBox[a.id] || { done: false, value: 0, goal: a.goal || 1 };
      return itemOf(a, {
        unlocked: !!cb.done, status: cb.done ? 'active' : 'locked',
        value: cb.value, goal: cb.goal,
        progress: Math.min(100, Math.round(((cb.value || 0) / (cb.goal || 1)) * 100)),
      });
    }));
    const act = row.items.filter((x) => x.unlocked && x.status === 'active');
    row.points = act.reduce((a, b) => a + b.points, 0);
    row.level = levelOf(row.points);
    row.unlocked = row.items.filter((x) => x.unlocked).length;
    row.active = act.length;
    row.total = row.items.length;
  });

  return {
    class: classes[0] || { id: classId, name: '' },
    exams: exams.map((e) => ({ id: e.id, name: e.name, term: e.term || '', date: e.date || '', order_index: e.order_index || 0 })),
    students: rows,
    meta: { achievements: ACHIEVEMENTS.length, cats: CATS, rarities: RARITY, levels: LEVELS },
  };
}

/* ============================ 持久化 ============================ */

/**
 * 把求值结果与 db.achievements 比对落盘。
 * 只写「变化」：新获得 / 续期(延长) / 失效。首次获得时间一旦写入不再漂移。
 */
function syncClass(classId) {
  const box = evaluateClass(classId);
  const existing = new Map();
  store.all('achievements').forEach((r) => existing.set(String(r.student_id) + '|' + r.ach_id, r));

  const now = new Date().toISOString();
  let created = 0; let updated = 0; let expired = 0;

  box.students.forEach((row) => {
    row.items.forEach((it) => {
      if (!it.unlocked && it.status === 'locked') return;
      const key = String(row.student_id) + '|' + it.id;
      const prev = existing.get(key);
      const hist = (it.hist || []).map((h) => [h.start_exam_id, h.end_exam_id, h.count]);
      const firstEid = it.hist && it.hist.length ? it.hist[0].start_exam_id : null;
      const lastEid = it.hist && it.hist.length ? it.hist[it.hist.length - 1].end_exam_id : null;

      if (!prev) {
        store.insert('achievements', {
          student_id: row.student_id, ach_id: it.id,
          first_at: now, last_at: now, first_exam_id: firstEid, last_exam_id: lastEid,
          status: it.status, hold: it.hold, best: it.best, hist,
        });
        created += 1;
        return;
      }
      const changed = prev.status !== it.status || prev.hold !== it.hold || prev.best !== it.best
        || JSON.stringify(prev.hist || []) !== JSON.stringify(hist);
      if (!changed) return;
      if (prev.status === 'active' && it.status === 'expired') expired += 1;
      store.update('achievements', prev.id, {
        status: it.status, hold: it.hold, best: it.best, hist,
        last_at: now, last_exam_id: lastEid,
      });
      updated += 1;
    });
  });

  return { ...box, sync: { created, updated, expired } };
}

/** 某个学生的档案（先同步其班级） */
function forStudent(studentId) {
  const st = store.get('students', studentId);
  if (!st) return null;
  const box = syncClass(st.class_id);
  return box.students.find((r) => String(r.student_id) === String(studentId)) || null;
}

/** 存储层的持久记录（用于展示「首次获得日期」等） */
function recordsFor(studentId) {
  return store.all('achievements').filter((r) => String(r.student_id) === String(studentId));
}

module.exports = {
  RARITY, CATS, LEVELS, ACHIEVEMENTS,
  buildIndex, evaluateStudent, evaluateClass, syncClass, forStudent, recordsFor, levelOf,
};

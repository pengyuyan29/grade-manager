import {icon} from './icons.js';
/**
 * 成就展示层：徽章图形、徽章墙、等级卡、获得时间线。
 * 定义与求值在服务端（lib/achievement.js），前端只负责渲染。
 */
import { esc, fmt } from './util.js';

/* ------------------------------ 徽章形状 ------------------------------ */

/** 八角星（传说）：外半径 30、内半径 13.5 交替取点。 */
function starPath() {
  const cx = 32; const cy = 32; const R = 30; const r = 13.5; const n = 8;
  const pts = [];
  for (let i = 0; i < n * 2; i += 1) {
    const a = (-Math.PI / 2) + (i * Math.PI) / n;
    const rad = i % 2 === 0 ? R : r;
    pts.push((cx + rad * Math.cos(a)).toFixed(1) + ' ' + (cy + rad * Math.sin(a)).toFixed(1));
  }
  return 'M' + pts.join(' L') + ' Z';
}

/** 五种外圈形状（按稀有度）：圆 / 六边 / 盾 / 八角星 / 桂冠环。 */
function shapeSvg(shape, color, bg, muted) {
  const fill = muted ? 'var(--surface-2, #f1efe8)' : bg;
  const stroke = muted ? 'var(--line-2, #d3d1c7)' : color;
  const dash = (muted && shape !== 'star') ? ' stroke-dasharray="4 4"' : '';
  switch (shape) {
    case 'hex':
      return `<path d="M32 3 L57.2 17.6 L57.2 46.4 L32 61 L6.8 46.4 L6.8 17.6 Z" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"${dash}/>`;
    case 'shield':
      return `<path d="M32 3 L58 12 V32 C58 45 47 55 32 61 C17 55 6 45 6 32 V12 Z" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"${dash}/>`;
    case 'star':
      return `<path d="${starPath()}" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"${dash}/>`;
    case 'laurel':
      return `<circle cx="32" cy="32" r="29" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`
        + `<circle cx="32" cy="32" r="31.6" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-dasharray="${muted ? '3 5' : '3 3'}"/>`;
    default:
      return `<circle cx="32" cy="32" r="30" fill="${fill}" stroke="${stroke}" stroke-width="2"${dash}/>`;
  }
}

/** 成就名 → 徽章内的「上方小字 + 主体文案」。 */
export function badgeLabel(name) {
  const s = String(name || '');
  const m = s.match(/^([\u4e00-\u9fa5]{2})(班级|年级)/);
  if (m) return { sub: m[1], main: s.slice(m[1].length) };
  return { sub: '', main: s };
}

/** 成就卡（徽章 + 名称 + 状态脚注）。 */
export function badgeHtml(item, idx) {
  const state = !item.unlocked ? 'locked' : (item.status === 'expired' ? 'expired' : 'active');
  const muted = state !== 'active';
  const lb = badgeLabel(item.name);
  const size = lb.main.length > 4 ? 'xs' : (lb.main.length > 2 ? 'sm' : 'lg');

  let meta = '';
  if (state === 'locked') {
    meta = item.goal > 1 ? `${item.value}/${item.goal}${esc(item.unit)}` : '未解锁';
  } else if (state === 'expired') {
    meta = `已失效 · 持有 ${item.best}${esc(item.unit)}`;
  } else if (item.mode === 'timed') {
    meta = `有效至${esc(item.expiresAfter || '下一次考试')}`;
  } else {
    meta = `${item.points} 点`;
  }

  const prog = state === 'locked' && item.goal > 1
    ? `<div class="ach-p"><i style="width:${Math.max(2, item.progress)}%"></i></div>` : '';

  const delay = Number.isFinite(idx) ? ` style="animation-delay:${Math.min(idx, 30) * 26}ms"` : '';
  return `<button type="button" class="ach ${state}" data-ach="${esc(item.id)}" title="${esc(item.name)} · ${esc(item.desc)}"${delay}>
    <span class="ach-b">
      <svg viewBox="0 0 64 64" aria-hidden="true">${shapeSvg(item.shape, item.color, item.bg, muted)}</svg>
      <span class="ach-t" style="color:${muted ? 'var(--muted)' : item.ink}">
        ${lb.sub ? `<i>${esc(lb.sub)}</i>` : ''}<b class="${size}">${esc(lb.main)}</b>
      </span>
    </span>
    <span class="ach-n">${esc(item.name)}</span>
    <span class="ach-m">${meta}</span>
    ${prog}
  </button>`;
}

/* ------------------------------ 成就胶囊 ------------------------------ */

const RAR_WEIGHT = { mythic: 4, legend: 3, epic: 2, rare: 1, common: 0 };

/** 排序：生效在前 → 稀有度高的在前 → 点数高的在前 → 名称。 */
export function sortPills(items) {
  return (items || []).slice().sort((a, b) => {
    const ea = a.status === 'expired' ? 1 : 0;
    const eb = b.status === 'expired' ? 1 : 0;
    if (ea !== eb) return ea - eb;
    const ra = RAR_WEIGHT[a.rarity] || 0;
    const rb = RAR_WEIGHT[b.rarity] || 0;
    if (ra !== rb) return rb - ra;
    if ((b.points || 0) !== (a.points || 0)) return (b.points || 0) - (a.points || 0);
    return String(a.name).localeCompare(String(b.name), 'zh-CN');
  });
}

/**
 * 单枚成就胶囊：稀有度圆点 + 名称 + 可选小标。
 * opts.interactive === false 时输出 <span>（用于回顾故事等非交互场景）。
 * opts.tag 为小标文案（如「限时」「已失效」）。
 */
export function pillHtml(item, opts) {
  opts = opts || {};
  const state = !item.unlocked ? 'locked' : (item.status === 'expired' ? 'expired' : 'active');
  const cls = `ach-pill ${state}${item.mode === 'timed' ? ' timed' : ''}`;
  const style = `--pc:${item.color};--pb:${item.bg};--pi:${item.ink}`;
  const title = `${item.name} · ${item.rarityLabel || item.rarity} · ${item.desc}`;
  const inner = `<i class="ap-dot"></i><span class="ap-n">${esc(item.name)}</span>`
    + (opts.tag ? `<em>${esc(opts.tag)}</em>` : '');
  if (opts.interactive === false) {
    return `<span class="${cls}" style="${style}" title="${esc(title)}">${inner}</span>`;
  }
  return `<button type="button" class="${cls}" style="${style}" data-ach="${esc(item.id)}" title="${esc(title)}">${inner}</button>`;
}

/** 胶囊云。opts: { interactive, limit, sorted=false 表示不再排序, tagFor(item), tailLabel } */
export function pillCloudHtml(items, opts) {
  opts = opts || {};
  const list = opts.sorted === false ? (items || []).slice() : sortPills(items);
  const cap = opts.limit || list.length;
  const shown = list.slice(0, cap);
  const html = shown.map((x) => pillHtml(x, {
    interactive: opts.interactive,
    tag: opts.tagFor ? opts.tagFor(x) : '',
  })).join('');
  const rest = list.length - shown.length;
  return html + (rest > 0 && opts.tailLabel !== false ? `<span class="ach-pill more">等 ${rest} 枚</span>` : '');
}

/** 胶囊小标：限时称号与已失效称号各给一个标记。 */
export function pillTag(item) {
  if (!item.unlocked) return '';
  if (item.status === 'expired') return '已失效';
  return item.mode === 'timed' ? '限时' : '';
}

/* ------------------------------ 等级 ------------------------------ */

const LEVEL_COLOR = {
  bronze: ['#F5C4B3', '#993C1D'],
  silver: ['#D3D1C7', '#444441'],
  gold: ['#FAC775', '#854F0B'],
  platinum: ['#9FE1CB', '#0F6E56'],
  diamond: ['#B5D4F4', '#185FA5'],
  king: ['#F7C1C1', '#A32D2D'],
};

export function levelCardHtml(archive) {
  const lv = archive.level || { label: '青铜', pct: 0, gap: 0, next: null, nextMin: null };
  const c = LEVEL_COLOR[lv.key] || LEVEL_COLOR.bronze;
  return `<div class="lvcard">
    <div class="lv-mark" style="background:${c[0]};border-color:${c[1]};color:${c[1]}">
      <span>等级</span><b>${esc(lv.label)}</b>
    </div>
    <div class="lv-body">
      <div class="lv-top"><b>${esc(archive.name || '')} · 成就档案</b><span>${archive.points} 点</span></div>
      <div class="lv-bar"><i style="width:${lv.pct}%;background:${c[1]}"></i></div>
      <div class="lv-foot">
        已解锁 <b>${archive.active}</b> / ${archive.total} 枚生效
        <span class="dot">·</span> 累计解锁 ${archive.unlocked} 枚
        ${lv.next ? `<span class="dot">·</span> 距${esc(lv.next)}还需 <b>${lv.gap}</b> 点` : '<span class="dot">·</span> 已达顶级'}
      </div>
    </div>
    <div class="lv-ring">
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="18" fill="none" stroke="var(--line)" stroke-width="4"/>
        <circle cx="22" cy="22" r="18" fill="none" stroke="${c[1]}" stroke-width="4" stroke-linecap="round"
          stroke-dasharray="${(2 * Math.PI * 18).toFixed(1)}" stroke-dashoffset="${(2 * Math.PI * 18 * (1 - lv.pct / 100)).toFixed(1)}"
          transform="rotate(-90 22 22)"/>
      </svg>
      <span>${lv.pct}%</span>
    </div>
  </div>`;
}

const RAR_ORDER = ['common', 'rare', 'epic', 'legend', 'mythic'];
const RAR_LABEL = { common: '普通', rare: '稀有', epic: '史诗', legend: '传说', mythic: '神话' };
const RAR_COLOR = { common: '#888780', rare: '#378ADD', epic: '#7F77DD', legend: '#BA7517', mythic: '#E24B4A' };

function donutViz(segs, unitText) {
  const total = segs.reduce((a, b) => a + b.value, 0);
  if (!total) return '<div class="empty">暂无数据。</div>';
  const R = 54; const SW = 16; const C = 2 * Math.PI * R;
  let acc = 0;
  const arcs = segs.filter((s) => s.value > 0).map((s) => {
    const frac = s.value / total;
    const seg = `<circle class="ck-ring-segment" cx="64" cy="64" r="${R}" fill="none" stroke="${s.color}" stroke-width="${SW}"
      stroke-dasharray="${(C * frac).toFixed(2)} ${(C * (1 - frac)).toFixed(2)}"
      stroke-dashoffset="${(-C * acc).toFixed(2)}" transform="rotate(-90 64 64)" stroke-linecap="butt"/>`;
    acc += frac;
    return seg;
  }).join('');
  const legend = segs.map((s) => `<div class="dl"><i style="background:${s.color}"></i>
    <span class="t">${esc(s.label)}</span><span class="n">${s.value} ${esc(unitText)}</span>
    <span class="p">${total ? Math.round((s.value / total) * 100) : 0}%</span></div>`).join('');
  return `<div class="viz"><div class="chart donut">
      <svg viewBox="0 0 128 128" role="img" aria-label="稀有度分布">${arcs}
        <text class="ck-lbl" x="64" y="60" text-anchor="middle" font-size="26" font-weight="800" fill="var(--ink)">${total}</text>
        <text class="ck-lbl" x="64" y="78" text-anchor="middle" font-size="11" fill="var(--muted)">合计</text>
      </svg>
    </div><div class="dlegend">${legend}</div></div>`;
}

/** 个人：已解锁成就的稀有度分布。 */
export function rarityDonut(items) {
  const segs = RAR_ORDER.map((k) => ({
    label: RAR_LABEL[k], color: RAR_COLOR[k],
    value: items.filter((x) => x.rarity === k && x.unlocked).length,
  }));
  return donutViz(segs, '枚');
}

/** 班级：全班累计解锁的成就按稀有度分布（人次）。 */
export function classRarityHtml(box) {
  const segs = RAR_ORDER.map((k) => ({
    label: RAR_LABEL[k], color: RAR_COLOR[k],
    value: (box.tally || []).filter((t) => t.rarity === k).reduce((a, t) => a + t.unlocked, 0),
  }));
  return donutViz(segs, '人次');
}

/* ------------------------------ 详情弹层 ------------------------------ */

/** 获得历史时间线（限时称号按「连续段」展示）。 */
export function historyHtml(item) {
  if (!item.hist || !item.hist.length) {
    return item.unlocked
      ? '<p class="hint">该成就为一次性达成，无分段记录。</p>'
      : '<p class="hint">尚未达成。</p>';
  }
  const rows = item.hist.map((h) => {
    const same = String(h.start_exam_name) === String(h.end_exam_name);
    const range = same ? esc(h.start_exam_name) : `${esc(h.start_exam_name)} → ${esc(h.end_exam_name)}`;
    const tag = h.active
      ? '<em class="on">进行中</em>'
      : (item.mode === 'timed' ? '<em class="off">已失效</em>' : '<em>已达成</em>');
    return `<div class="ah-row"><span class="ah-dot${h.active ? ' on' : ''}"></span>
      <span class="ah-t">${range}</span><span class="ah-c">${h.count} ${esc(item.unit || '场')}</span>${tag}</div>`;
  }).join('');
  const bestNote = item.mode === 'timed'
    ? `<p class="hint">最长连续持有 <b>${item.best}</b> ${esc(item.unit || '场')}${item.status === 'active' ? `，当前已连续 <b>${item.hold}</b> ${esc(item.unit || '场')}` : ''}。</p>`
    : '';
  return `<div class="ach-hist">${rows}</div>${bestNote}`;
}

export function detailHtml(item) {
  const lb = badgeLabel(item.name);
  const c = LEVEL_COLOR[item.rarity] || null;
  const stateText = item.unlocked
    ? (item.status === 'expired' ? '已失效' : '生效中')
    : '未解锁';
  const stateClass = item.unlocked ? (item.status === 'expired' ? 'expired' : 'active') : 'locked';
  return `<div class="ach-detail">
    <div class="ad-head">
      <span class="ach-b big">
        <svg viewBox="0 0 64 64" aria-hidden="true">${shapeSvg(item.shape, item.color, item.bg, stateClass !== 'active')}</svg>
        <span class="ach-t" style="color:${stateClass === 'active' ? item.ink : 'var(--muted)'}">
          ${lb.sub ? `<i>${esc(lb.sub)}</i>` : ''}<b class="${lb.main.length > 4 ? 'xs' : 'sm'}">${esc(lb.main)}</b>
        </span>
      </span>
      <div class="ad-info">
        <h4>${esc(item.name)} <span class="pill ${stateClass}">${stateText}</span></h4>
        <p class="hint">${esc(item.desc)}${item.hint ? ' · ' + esc(item.hint) : ''}</p>
        <div class="ad-tags">
          <span class="pill rar" style="background:${item.bg};color:${item.ink}">${esc(item.rarityLabel || item.rarity)}</span>
          <span class="pill">${item.points} 点</span>
          <span class="pill">${item.mode === 'timed' ? '限时称号' : '永久成就'}</span>
          ${item.mode === 'timed' && item.status === 'active' ? `<span class="pill">有效至${esc(item.expiresAfter || '下一次考试')}</span>` : ''}
        </div>
      </div>
    </div>
    ${!item.unlocked && item.goal > 1 ? `<div class="ad-prog"><div class="lv-bar"><i style="width:${item.progress}%;background:${item.color}"></i></div>
      <span>进度 ${item.value} / ${item.goal} ${esc(item.unit)}</span></div>` : ''}
    <h5 class="ad-sub">获得历史</h5>
    ${historyHtml(item)}
  </div>`;
}

/* ------------------------------ 班级端 ------------------------------ */

/** 班级成就榜（每人一行）。 */
export function classBoardHtml(box) {
  const rows = box.students.map((s, i) => {
    const medals = ['①', '②', '③'];
    const rank = i < 3 ? `<b class="rkmedal m${i + 1}">${medals[i]}</b>` : `<span class="dim">${i + 1}</span>`;
    return `<tr>
      <td class="l">${rank}${esc(s.name)}</td>
      <td><b>${s.points}</b></td>
      <td><span class="pill lv">${esc(s.level.label)}</span></td>
      <td>${s.active}<span class="dim">/${s.total}</span></td>
      <td class="dim">${s.unlocked}</td>
      <td><button class="btn ghost small icon-only" data-ach-stu="${s.student_id}" aria-label="查看${esc(s.name)}成就明细" title="查看成就明细">${icon('search')}</button></td>
    </tr>`;
  }).join('');
  return `<div class="twrap" tabindex="0" role="region" aria-label="班级成就榜"><table>
    <thead><tr><th>学生</th><th>成就点</th><th>等级</th><th title="当前有效的成就数">生效</th><th title="含已失效的历史成就">累计</th><th>操作</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

/** 每枚成就的全班解锁率（易→难），可看出「人人都拿」与「无人拿到」。 */
export function tallyHtml(box) {
  const sorted = box.tally.slice().sort((a, b) => b.unlocked - a.unlocked || a.name.localeCompare(b.name, 'zh-CN'));
  const rows = sorted.map((t) => {
    const cls = t.rate >= 80 ? 'easy' : (t.rate === 0 ? 'none' : (t.rate <= 20 ? 'hard' : 'mid'));
    return `<div class="tl-row">
      <span class="tl-name">${esc(t.name)}</span>
      <span class="tl-bar"><i class="${cls}" style="width:${Math.max(1.5, t.rate)}%"></i></span>
      <span class="tl-num">${t.unlocked}<span class="dim">/${t.total}</span></span>
      <span class="tl-rate ${cls}">${t.rate}%</span>
    </div>`;
  }).join('');
  return `<div class="tlist">${rows}</div>`;
}

/** 等级分布条（班级）。 */
export function levelBarsHtml(box) {
  const all = box.meta.levels;
  const max = Math.max(1, ...all.map((l) => box.byLevel[l.key] || 0));
  return `<div class="lvbars">${all.map((l) => {
    const n = box.byLevel[l.key] || 0;
    const c = LEVEL_COLOR[l.key] || LEVEL_COLOR.bronze;
    return `<div class="lb-row"><span class="lb-l">${esc(l.label)}</span>
      <span class="lb-bar"><i style="width:${(n / max) * 100}%;background:${c[1]}"></i></span>
      <span class="lb-n">${n} 人</span></div>`;
  }).join('')}</div>`;
}

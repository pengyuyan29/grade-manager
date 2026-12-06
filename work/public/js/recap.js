/** 我的回顾：滚动故事式复盘（暖色调 + 诗词寄语）。 */
import { esc, valid, fmt, rate, avg, std, delta, hashStr, pick } from './util.js';
import {
  getState, studentExams, examById, fullOf, subjectStat, takers, subjName,
} from './analysis.js';
import { sortPills, pillHtml, pillTag } from './achievement.js';

const POEM = {
  open: ['读书不觉已春深，一寸光阴一寸金', '少年易老学难成，一寸光阴不可轻', '青春须早为，岂能长少年', '一年之计在于春，一日之计在于晨'],
  prog: ['长风破浪会有时，直挂云帆济沧海', '山重水复疑无路，柳暗花明又一村', '时人不识凌云木，直待凌云始道高'],
  decl: ['江东子弟多才俊，卷土重来未可知', '不经一番寒彻骨，怎得梅花扑鼻香', '胜败兵家事不期，包羞忍耻是男儿'],
  steady: ['问渠那得清如许，为有源头活水来', '博观而约取，厚积而薄发', '千淘万漉虽辛苦，吹尽狂沙始到金'],
  ace: ['会当凌绝顶，一览众山小', '居高声自远，非是藉秋风'],
};
const MEME = {
  crash: ['这波属实破防了，主打一个措手不及', '属于出力没到账，回头得找补回来', '这科主打一个手滑，下次稳稳拿捏'],
  comeback: ['逆袭剧本已上线，就该这样', '藏不住了，是时候站前排了', '这波属于厚积薄发，终于兑现'],
  stable: ['主打一个稳如老狗，让人放心', '属于慢慢长大的小羊，一步一个脚印', '基本盘焊得死死的，从不掉链子'],
  yend: ['一半慢慢长大的小羊，一半苦尽甘来', '做完你的，做你的——不被别人带节奏', '这年主打一个：把努力熬成了底气'],
};
const FIXED = {
  classRank1: '手握日月摘星辰，世间无我这等人',
  gradeTop10: '会当凌绝顶，一览众山小',
  classTop3: '鲜衣怒马少年时，不负韶华行且知',
  perfect: '完美无瑕，无可挑剔',
  bigJump: '不鸣则已，一鸣惊人',
  firstTop5: '初露锋芒，未来可期',
  gradeTop100: '少年自有少年狂，藐昆仑，笑吕梁',
  debut: '大鹏一日同风起，扶摇直上九万里',
};
const GRADS = [
  'linear-gradient(145deg,#ffe8d0,#ffd6b0)',
  'linear-gradient(145deg,#ffdec5,#ffcb9e)',
  'linear-gradient(145deg,#ffdbbd,#ffc494)',
  'linear-gradient(145deg,#ffe0c8,#ffcaa0)',
  'linear-gradient(145deg,#ffe4ce,#ffcfaa)',
];

function nextWarm() { let gi = 0; return () => GRADS[(gi += 1) % GRADS.length]; }

function scr(g, kick, medal, big, title, sub, tags) {
  let h = `<section class="screen" style="background:${g}"><div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div>`;
  if (kick) h += `<div class="kick">${kick}</div>`;
  if (medal) h += `<div class="medal">${medal}</div>`;
  if (big) {
    const init = (big.pre || '') + Number(big.v).toFixed(big.d || 0) + (big.suf || '');
    h += `<div class="bignum countup" data-v="${big.v}" data-d="${big.d || 0}" data-pre="${big.pre || ''}" data-suf="${big.suf || ''}">${init}</div>`;
  }
  if (title) h += `<div class="stitle">${title}</div>`;
  if (sub) h += `<div class="ssub">${sub}</div>`;
  if (tags) h += `<div class="stags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>`;
  return `${h}</section>`;
}

/** 成就页的胶囊云（限 cap 枚，其余折成「等 N 枚」）。 */
function achPillBlock(list, cap) {
  const arr = list || [];
  if (!arr.length) return '';
  const shown = sortPills(arr).slice(0, cap || 8);
  const rest = arr.length - shown.length;
  return `<div class="ach-pills">${shown.map((x) => pillHtml(x, { interactive: false, tag: pillTag(x) })).join('')}`
    + (rest > 0 ? `<span class="ach-pill more">等 ${rest} 枚</span>` : '') + '</div>';
}

/** 某场考试「达成」的成就：获得史里有一段从本场开始（含限时称号首次达标/重新达成）。 */
function reachedIn(achs, eid) {
  return achs.filter((x) => (x.hist || []).some((h) => String(h.start_exam_id) === String(eid)));
}

/** 考试回顾里的那页「本场成就」：本场无新称号时回退展示仍在生效的限时称号。 */
function examAchScreens(g, eid, achItems) {
  const achs = (achItems || []).filter((x) => x.unlocked);
  const reached = reachedIn(achs, eid);
  if (reached.length) {
    return [scr(g(), '🏅 本场成就', null, { v: reached.length, suf: '枚' }, '收入档案的称号',
      `这一场，你把 <b>${reached.length}</b> 枚称号收进了档案。${achPillBlock(reached)}`, null)];
  }
  const holding = sortPills(achs.filter((x) => x.mode === 'timed' && x.status === 'active')).slice(0, 4);
  return [scr(g(), '🏅 本场成就', null, null, '本场没有新称号',
    (holding.length ? '本场没有新的称号解锁，但这几枚还挂在你的名下。' : '本场没有新的称号解锁，慢慢攒，攒得住的才算数。')
    + achPillBlock(holding), null)];
}

function stableSubj(s, list) {
  const xs = studentExams(s, list);
  if (xs.length < 2) return null;
  const keys = Array.from(new Set(xs.flatMap((e) => Object.keys(e.subjects || {}))));
  const c = keys.map((k) => {
    const vs = xs.map((e) => rate(((s.exams[String(e.id)].subs || {})[k] || {}).s, fullOf(e.id, k))).filter(valid);
    return { k, v: vs.length >= 2 ? std(vs) : null };
  }).filter((x) => valid(x.v)).sort((a, b) => a.v - b.v)[0];
  return c ? { k: c.k, n: xs.length } : null;
}

export function examStory(s, eid, list, achItems) {
  const e = examById(eid);
  const r = s.exams[String(eid)];
  const g = nextWarm();
  if (!r || !e) {
    // 缺考也要给出成就页（该场无新称号 → 回退展示生效中的限时称号），避免整段回顾空着
    return [scr(GRADS[0], '考试回顾', '🎬', null, null, '本次缺考，没有回顾。', null)].concat(examAchScreens(g, eid, achItems));
  }
  const xs = studentExams(s, list);
  const ei = xs.map((x) => String(x.id)).indexOf(String(eid));
  const pe = ei > 0 ? xs[ei - 1] : null;
  const pr = pe ? s.exams[String(pe.id)] : null;
  const keys = Object.keys(e.subjects || {});
  const seed = s.name + eid;
  const out = [];
  const escName = esc(s.name);
  out.push(scr(g(), '✨ 考试回顾', '🎬', null, esc(e.name),
    `<div style="font-size:20px;font-weight:500;margin-top:4px;color:#6b4226;">${escName}</div><div class="poem">${pick(POEM.open, seed + 'open')}</div><div class="guide">— 滑动开始回顾 —</div>`, null));
  const tr = r.total || {};
  const trRate = rate(tr.s, e.total_full);
  const totUp = pr ? delta((pr.total || {}).gr, tr.gr) : null;
  const totDn = pr ? delta(tr.gr, (pr.total || {}).gr) : null;
  let totalLine = `总分 <b>${fmt(tr.s, 0)}</b> 分，得分率 ${fmt(trRate)}%<div class="score-bar"><i style="width:${Math.min(100, trRate || 0)}%"></i></div>`;
  if (valid(tr.cr) && tr.cr <= 10) totalLine += '<span class="dim">已经站上班级第一梯队。</span>';
  else if (valid(tr.gr) && tr.gr <= 200) totalLine += '<span class="dim">在年级里同样靠前。</span>';
  if (valid(totUp) && totUp > 0) totalLine += `<div class="delta up">级名次 ↑${fmt(totUp, 0)}</div>`;
  else if (valid(totDn) && totDn > 0) totalLine += `<div class="delta down">级名次 ↓${fmt(totDn, 0)}</div>`;
  out.push(scr(g(), '📊 总分时刻', null, { v: tr.s, suf: '分' }, `班第 ${tr.cr == null ? '—' : tr.cr} · 级第 ${tr.gr == null ? '—' : tr.gr}`, totalLine, null));

  const ranked = keys.filter((k) => valid(((r.subs || {})[k] || {}).cr)).sort((a, b) => r.subs[a].cr - r.subs[b].cr);
  const ace = ranked[0];
  if (ace) {
    const sub = r.subs[ace]; const full = fullOf(eid, ace); const rt = rate(sub.s, full); const av = subjectStat(eid, ace).avg;
    let aceTitle = '🏆 王牌时刻'; let aceMedal = '👑'; let aceLine;
    if (sub.cr === 1) {
      aceTitle = '👑 王者之巅'; aceMedal = '🥇';
      aceLine = `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.classRank1}</span><br><span class="dim">总分 ${fmt(tr.s, 0)} 分 · 班第 1</span>`;
    } else if (valid(tr.cr) && tr.cr <= 3) {
      aceTitle = '🏅 高光王牌'; aceMedal = '🎖️';
      aceLine = `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${subjName(ace)}：得分率 ${fmt(rt)}%，班第 ${fmt(sub.cr, 0)}</span><br><span class="dim">${FIXED.classTop3}</span>`;
    } else {
      aceLine = `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${subjName(ace)}拿下班第 <b>${fmt(sub.cr, 0)}</b></span><br><span class="dim">这是你最硬的王牌。${fmt(sub.s, 0)}分 · 得分率 ${fmt(rt)}%${valid(sub.gr) ? ` · 年级第 ${fmt(sub.gr, 0)}` : ''}${valid(av) ? ` · 班均 ${fmt(av)}分` : ''}</span>`;
    }
    out.push(scr(g(), aceTitle, aceMedal, null, `${subjName(ace)} · ${fmt(sub.s, 0)}分`, aceLine, null));
  }
  const hot = keys.map((k) => ({ k, v: rate(((r.subs || {})[k] || {}).s, fullOf(eid, k)) })).filter((x) => valid(x.v)).sort((a, b) => b.v - a.v)[0];
  if (hot && (!ace || hot.k !== ace)) {
    const hs = r.subs[hot.k]; const hav = subjectStat(eid, hot.k).avg;
    const hd = valid(hav) && valid(hs.s) ? hs.s - hav : null;
    const hotLine = hs.s === fullOf(eid, hot.k)
      ? `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.perfect}</span><br><span class="dim">${fmt(hs.s, 0)}分 · 满分</span>`
      : hot.v >= 95
        ? `<span style="color:#c75b2c;font-size:18px;font-weight:600;">手感热得发烫，得分率 <b>${fmt(hot.v)}%</b></span><br><span class="dim">${pick(POEM.ace, seed + 'hot')}</span>`
        : `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${subjName(hot.k)} 得分率 <b>${fmt(hot.v)}%</b>，全场最亮眼</span><br><span class="dim">${fmt(hs.s, 0)}分${valid(hd) && hd > 0 ? ` · 高出班均 ${fmt(hd)}分` : ''}${valid(hs.gr) ? ` · 年级第 ${fmt(hs.gr, 0)}` : ''}</span>`;
    out.push(scr(g(), '🔥 手感最热', null, { v: hot.v, d: 1, suf: '%' }, subjName(hot.k), hotLine, null));
  }
  let imp = null;
  if (pr) imp = keys.map((k) => ({ k, v: delta(rate(((r.subs || {})[k] || {}).s, fullOf(eid, k)), rate(((pr.subs || {})[k] || {}).s, fullOf(pe.id, k))) })).filter((x) => valid(x.v) && x.v > 0).sort((a, b) => b.v - a.v)[0];
  if (imp) {
    const prvR = rate(((pr.subs || {})[imp.k] || {}).s, fullOf(pe.id, imp.k));
    const curR = rate(((r.subs || {})[imp.k] || {}).s, fullOf(eid, imp.k));
    out.push(scr(g(), '🚀 进步之星', null, { v: imp.v, d: 1, pre: '+', suf: '%' }, subjName(imp.k),
      (valid(totUp) && totUp >= 100 ? `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.bigJump}</span><br><span class="dim">` : `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${pick(MEME.comeback, seed + 'imp')}</span><br><span class="dim">`)
      + `${subjName(imp.k)}得分率 ${fmt(prvR)}% → ${fmt(curR)}%（+${fmt(imp.v)}%）</span>`, null));
  }
  if (imp) { /* 有进步则不再展示退步 */ } else if (pr) {
    const decl = keys.map((k) => ({ k, v: delta(rate(((pr.subs || {})[k] || {}).s, fullOf(pe.id, k)), rate(((r.subs || {})[k] || {}).s, fullOf(eid, k))) })).filter((x) => valid(x.v) && x.v > 2).sort((a, b) => b.v - a.v)[0];
    if (decl) {
      const prvR = rate(((pr.subs || {})[decl.k] || {}).s, fullOf(pe.id, decl.k));
      const curR = rate(((r.subs || {})[decl.k] || {}).s, fullOf(eid, decl.k));
      out.push(scr(g(), '💤 需要留意', null, { v: decl.v, d: 1, suf: '%' }, subjName(decl.k),
        `<span style="color:#c75b2c;">${pick(MEME.crash, seed + 'crash')}</span><br><span class="dim">得分率掉了 ${fmt(decl.v)} 个百分点（${fmt(prvR)}% → ${fmt(curR)}%），别急，找回来就是你的。</span>`, null));
    }
  }
  if (valid(tr.cr) && tr.cr === 1) out.push(scr(g(), '🏆 巅峰时刻', null, { v: tr.cr, pre: '第', suf: '名' }, '总分', `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.classRank1}</span><br><span class="dim">班第 1 · 总分还可以更高</span>`, null));
  else if (valid(tr.gr) && tr.gr <= 10) out.push(scr(g(), '🥇 顶尖之列', null, { v: tr.gr, pre: '第', suf: '名' }, '年级排名', `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.gradeTop10}</span><br><span class="dim">站在高处，风景不一样</span>`, null));
  else if (valid(tr.gr) && tr.gr <= 100) out.push(scr(g(), '💯 高光里程碑', null, { v: tr.gr, pre: '第', suf: '名' }, '年级排名', `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.gradeTop100}</span><br><span class="dim">榜上有名，继续向上走</span>`, null));
  else if (!pr) out.push(scr(g(), '🌱 高中首秀', null, null, '第一次大考', `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.debut}</span><br><span class="dim">开局留下高光，后面还有更多可能</span>`, null));
  else if (valid(tr.cr) && tr.cr <= 5 && (!pr || !valid((pr.total || {}).cr) || pr.total.cr > 5)) out.push(scr(g(), '🌟 初露锋芒', null, { v: tr.cr, pre: '第', suf: '名' }, '班级排名', `<span style="color:#c75b2c;font-size:18px;font-weight:600;">${FIXED.firstTop5}</span><br><span class="dim">第一次站上班级第一梯队</span>`, null));
  if (valid(totUp) && totUp > 0 && totUp < 100) out.push(scr(g(), '📈 稳步攀升', null, { v: totUp, pre: '+', suf: '名' }, '级名次', `<span style="color:#c75b2c;">${pick(POEM.prog, seed + 'up')}</span><br><span class="dim">从 ${fmt((pr.total || {}).gr, 0)} 到 ${fmt(tr.gr, 0)}，前进 ${fmt(totUp, 0)} 名</span>`, null));
  const tags = [];
  if (ace) tags.push(subjName(ace) + (r.subs[ace].cr === 1 ? '霸主' : '王牌'));
  if (imp) tags.push('进步之星');
  if (valid(totUp) && totUp > 0) tags.push('稳步攀升');
  if (hot && hot.v >= 90) tags.push('火力全开');
  const st = stableSubj(s, list);
  if (st) tags.push('稳如磐石');
  if (!tags.length) tags.push('未来可期');
  out.push(scr(g(), '🎖️ 专属标签', null, null, null,
    st ? `${subjName(st.k)}是你 ${st.n} 次考试里最稳的那张牌（${pick(MEME.stable, seed + 'stable')}）` : '这些标签，是这场考试颁给你的勋章。',
    Array.from(new Set(tags)).slice(0, 3)));
  const isUp = (valid(totUp) && totUp > 0) || imp;
  // 🏅 成就页
  out.push(...examAchScreens(g, eid, achItems));
  out.push(scr(g(), '💌 寄语', null, null,
    `<span style="color:#c75b2c;font-size:17px;font-weight:600;">${isUp ? pick(POEM.prog, seed + 'cp') : (pr && totDn > 0 ? pick(POEM.decl, seed + 'cd') : pick(POEM.open, seed + 'cc'))}</span>`,
    `<div class="guide">${isUp ? '把高光变成常态，你可以的' : '每一场考试，都是重新出发'}</div><div class="guide">下一份回顾，敬请期待</div>`, null));
  return out;
}

export function termStory(s, list, scopeLabel, achItems) {
  const xs = studentExams(s, list);
  const g = nextWarm();
  if (!xs.length) return [scr(GRADS[0], null, null, null, null, '暂无考试记录。', null)];
  const seed = s.name + 'term';
  const out = [];
  out.push(scr(g(), `📚 ${scopeLabel || '学期'}回顾`, '🗂️', null, esc(s.name),
    `<div style="font-size:18px;font-weight:500;color:#6b4226;">该范围共参加 <b>${xs.length}</b> 次考试</div><div class="poem">${pick(POEM.open, seed + 'top')}</div><div class="guide">${xs.map((e) => esc(e.short || e.name)).join(' · ')}</div>`, null));
  const keys = Array.from(new Set(xs.flatMap((e) => Object.keys(e.subjects || {}))));
  const ace = keys.map((k) => {
    const rs = xs.map((e) => (((s.exams[String(e.id)] || {}).subs || {})[k] || {}).cr).filter(valid);
    return { k, v: rs.length ? avg(rs) : null };
  }).filter((x) => valid(x.v)).sort((a, b) => a.v - b.v)[0];
  if (ace) {
    const arts = xs.map((e) => rate(((s.exams[String(e.id)].subs || {})[ace.k] || {}).s, fullOf(e.id, ace.k))).filter(valid);
    out.push(scr(g(), '🏆 学期王牌', null, { v: Math.round(ace.v), pre: '第', suf: '名' }, `${subjName(ace.k)} · 平均班名次`,
      `<span style="color:#c75b2c;font-size:17px;font-weight:600;">${subjName(ace.k)}是整个学期最稳的王牌</span><br><span class="dim">平均班第 <b>${fmt(ace.v, 0)}</b>${arts.length ? ` · 平均得分率 ${fmt(avg(arts))}%` : ''}</span>`, null));
  }
  const best = xs.map((e) => ({ e, v: rate((s.exams[String(e.id)].total || {}).s, e.total_full) })).filter((x) => valid(x.v)).sort((a, b) => b.v - a.v)[0];
  if (best) out.push(scr(g(), '🌟 最高光时刻', null, { v: best.v, d: 1, suf: '%' }, esc(best.e.name), `<span style="color:#c75b2c;">总分 <b>${fmt(s.exams[String(best.e.id)].total.s, 0)}</b> 分</span><br><span class="dim">这是本学期的巅峰</span>`, null));
  if (xs.length > 1) {
    const f0 = xs[0]; const l0 = xs[xs.length - 1];
    const up = delta((s.exams[String(f0.id)].total || {}).gr, (s.exams[String(l0.id)].total || {}).gr);
    if (valid(up) && up > 0) out.push(scr(g(), '🚀 学期攀升', null, { v: up, pre: '+', suf: '名' }, '级名次', `<span style="color:#c75b2c;">${pick(POEM.prog, seed + 'tp')}</span><br><span class="dim">从 ${fmt(s.exams[String(f0.id)].total.gr, 0)} 到 ${fmt(s.exams[String(l0.id)].total.gr, 0)}，一学期前进 <b>${fmt(up, 0)}</b> 名</span>`, null));
  }
  const st = stableSubj(s, list);
  if (st) out.push(scr(g(), '🛡️ 定海神针', null, { v: st.n, suf: '次' }, subjName(st.k), `<span style="color:#c75b2c;">${pick(MEME.stable, seed + 'ts')}</span><br><span class="dim">${st.n} 次考试波动最小，是真正的定海神针</span>`, null));
  // 🏅 成就页：本范围收下的称号
  const rIds = new Set(xs.map((e) => String(e.id)));
  const achs = (achItems || []).filter((x) => x.unlocked);
  const inRange = achs.filter((x) => (x.hist || []).some((h) => rIds.has(String(h.start_exam_id))));
  if (inRange.length) {
    out.push(scr(g(), '🏅 范围成就', null, { v: inRange.length, suf: '枚' }, '这段路上收下的称号',
      `${xs.length} 场考试里，你一共拿下 <b>${inRange.length}</b> 枚称号。${achPillBlock(inRange)}`, null));
  } else {
    out.push(scr(g(), '🏅 范围成就', null, achs.length ? { v: achs.length, suf: '枚' } : null, '这一段没有新称号',
      (achs.length ? `档案里目前共 <b>${achs.length}</b> 枚称号。` : '档案里还没有称号，下一场再战。')
      + achPillBlock(sortPills(achs).slice(0, 4)), null));
  }
  out.push(scr(g(), `💌 ${scopeLabel || '学期'}寄语`, null, null, `<span style="color:#c75b2c;font-size:17px;font-weight:600;">${pick(POEM.open, seed + 'tc')}</span>`, `<div class="guide">${pick(MEME.yend, seed + 'ty')}</div><div class="guide">带着这份小结，自信走下一段路</div>`, null));
  return out;
}

export function countUp(el) {
  const target = parseFloat(el.dataset.v);
  const dec = parseInt(el.dataset.d || '0', 10); const pre = el.dataset.pre || ''; const suf = el.dataset.suf || '';
  const t0 = performance.now(); const dur = 900;
  (function f(t) {
    const p = Math.min(1, (t - t0) / dur); const ez = 1 - (1 - p) ** 3; const v = target * ez;
    el.textContent = pre + v.toFixed(dec) + suf;
    if (p < 1) requestAnimationFrame(f);
  }(t0));
}

export function watchStory(st) {
  const dots = st.parentElement.querySelector('.sdots');
  if (typeof IntersectionObserver === 'undefined') return;
  const io = new IntersectionObserver((es) => {
    es.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.querySelectorAll('.countup:not(.done)').forEach((c) => { c.classList.add('done'); countUp(c); });
      if (dots) {
        const idx = Array.from(st.children).indexOf(en.target);
        Array.from(dots.children).forEach((d, i) => d.classList.toggle('on', i === idx));
      }
    });
  }, { root: st, threshold: 0.55 });
  st.querySelectorAll('.screen').forEach((x) => io.observe(x));
}

export function buildStory(storyEl, dotsEl, html) {
  storyEl.innerHTML = html;
  storyEl.scrollTop = 0;
  const n = (html.match(/<section/g) || []).length;
  dotsEl.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('');
  watchStory(storyEl);
}

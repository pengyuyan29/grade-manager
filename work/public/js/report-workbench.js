/** 浅色报告首屏。只消费当前已授权的数据集；不拉取试卷或扩大学生可见范围。 */
import {avg, esc, fmt, signed, valid} from './util.js';
import {CHANGE_THRESHOLD, pairedRates, subjectRateFor} from './analysis-metrics.js';
import {icon} from './icons.js';

const percent = value => valid(value) ? `${fmt(value)}%` : '—';
const difference = value => !valid(value) ? '—' : Number(value.toFixed(1)) === 0 ? '0' : signed(value);
const label = exam => exam?.name || exam?.short || '未命名考试';
const uniqueKeys = exams => [...new Set(exams.flatMap(e => Object.keys(e.subjects || {})))];

export function reportHeading(title, context, controls = '') {
  return `<header class="rw-heading" data-report-heading><div class="rw-heading-copy"><h1>${esc(title)}</h1>${context ? `<span class="rw-context">${esc(context)}</span>` : ''}</div>${controls ? `<div class="rw-tools">${controls}</div>` : ''}</header>`;
}

/** 单场只列本场科目；区间中每科用它实际开考的首、末两场。两根对照条必须来自同一批学生。 */
export function classObservations(students, exams, previous = null) {
  const single = exams.length === 1;
  const scope = single && previous && String(previous.id) !== String(exams[0].id) ? [previous, exams[0]] : exams;
  return uniqueKeys(exams).map(key => {
    const included = scope.filter(e => Object.hasOwn(e.subjects || {}, key));
    const first = included[0], last = included.at(-1), name = last.subjects[key].name || key;
    const values = students.map(s => ({a:subjectRateFor(first,s.exams?.[first.id],key), b:subjectRateFor(last,s.exams?.[last.id],key)}));
    const all = values.map(p => p.b).filter(valid);
    const pairs = included.length > 1 ? values.filter(p => valid(p.a) && valid(p.b)) : [];
    const stats = pairedRates(pairs), paired = stats.n > 0;
    const before = avg(pairs.map(p=>p.a)), after = paired ? avg(pairs.map(p=>p.b)) : avg(all);
    const title = paired ? `${name}平均得分率变化` : `${name}平均得分率`;
    const bars = paired ? [[label(first), before], [label(last), after]] : [[label(last), after]];
    const facts = paired ? [['共同参考', `${stats.n} 人`], ['上升 / 变化较小 / 下降', `${stats.up} / ${stats.flat} / ${stats.down} 人`]] : [['本场考试', label(last)], ['有效成绩', `${all.length} 人`]];
    const caption = paired ? `${stats.n} 人两场均有${name}成绩，比较的是同一批学生。` : `${label(last)} · ${all.length} 人有该科成绩。${included.length < 2 ? '仅有一场，不比较变化。' : '两场没有共同样本，不比较变化。'}`;
    return {name, key, title, bars, facts, caption, value:paired?difference(stats.change):fmt(after), unit:paired?'个百分点':valid(after)?'%':'',
      eyebrow:paired?'班级观察 / 同科对照':'班级观察 / 单场记录', graph:paired?'共同样本 · 平均得分率':'本场有效成绩 · 平均得分率',
      rowValues:paired?`${percent(before)} → ${percent(after)}`:percent(after), rowDetail:paired?`${difference(stats.change)} 个百分点`:`${all.length} 人`,
      change:stats.change, n:stats.n, sample:all.length, evidence:'查看讲评依据',
      note:paired?`上升或下降须达到 ±${CHANGE_THRESHOLD} 个百分点。${stats.n < 3 ? '共同样本较少。' : ''}这些数据描述表现，不直接说明试卷难度。`:'无成绩不按零分计入；缺少可比样本时只展示已有数据。'};
  });
}

export function personalObservations(observation, exam) {
  const {basis, watch} = observation;
  const period = basis === 'period-rate', compare = basis === 'class-gap';
  return observation.rows.map(row => {
    const {name, key, own} = row;
    const relation = compare ? row.gap > 0 ? `高于班均 ${fmt(row.gap)} 个百分点` : row.gap < 0 ? `低于班均 ${fmt(-row.gap)} 个百分点` : '与班均持平' : '';
    const bars = compare ? [['本场班均',row.mean],['本人',own]] : [[period?'本人区间平均':'本人',own]];
    const facts = period ? [['有效场次',`${row.count} 场`],['平均得分率',percent(own)]] : [['本场考试',label(exam)],['得分 / 满分',`${fmt(row.score)} / ${fmt(row.full)} 分`]];
    if(compare) facts.push(['班均样本',`${row.sample} 人`],['与班均差',`${difference(row.gap)} 个百分点`]);
    const caption = period ? `${row.count} 场有本人该科成绩，只对有效场次取平均。` : compare ? `${relation}，班均来自 ${row.sample} 份有效成绩。` : '本场班均基准不齐，只展示本人得分率。';
    return {key, name, title:`${name}${period?'区间平均':'本场'}得分率`, eyebrow:period?'个人观察 / 所选范围':'个人观察 / 本场考试',
      value:fmt(own),unit:'%',caption,bars,graph:compare?'同场得分率对照':'本人得分率',facts,evidence:'查看复盘依据',
      rowValues:compare?`${percent(own)} / ${percent(row.mean)}`:percent(own),rowDetail:compare?`${difference(row.gap)} 个百分点`:period?`${row.count} 场`:`${fmt(row.score)} 分`,
      change:compare?row.gap:null, note:watch?.key===key?`可以先回看${name}的失分题，再结合原卷判断原因。`:'得分率只描述本次表现，不据此推断能力或失分原因。'};
  });
}

function barsHtml(row) {
  return `<figure class="rw-graph"><figcaption>${esc(row.graph)}</figcaption>${row.bars.map(([name,v],i)=>`<div class="rw-bar${i===0 && row.bars.length>1?' rw-reference':''}"><div class="rw-bar-label"><span>${esc(name)}</span><b>${percent(v)}</b></div><div class="rw-track" aria-hidden="true">${valid(v)?`<i style="width:${Math.min(100,Math.max(0,v))}%"></i>`:''}</div></div>`).join('')}<p class="rw-axis" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></p></figure>`;
}
const statsHtml = items => `<dl class="rw-stats">${items.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
function panel(row,id,active) {
  return `<article class="rw-panel" data-rw-panel id="${id}" aria-label="${esc(row.name)}观察" tabindex="-1"${active?'':' hidden'}><div class="rw-lead"><div class="rw-story"><p class="rw-eyebrow">${esc(row.eyebrow)}</p><h2>${esc(row.title)}</h2><p class="rw-metric"><b>${esc(row.value)}</b><small>${esc(row.unit)}</small></p></div>${barsHtml(row)}</div><details class="rw-evidence"><summary>${esc(row.evidence)}</summary><div class="rw-evidence-body"><p>${esc(row.caption)}</p>${statsHtml(row.facts)}<p class="rw-note">${esc(row.note)}</p></div></details></article>`;
}
function summaryHtml(summary) {
  const p = summary.progress;
  const ring = !valid(p) ? '' : `<svg class="rw-ring" viewBox="0 0 56 56" width="52" height="52" aria-hidden="true"><g fill="none" stroke-width="5.5" transform="rotate(-90 28 28)"><circle cx="28" cy="28" r="23" stroke="var(--line)"/><circle cx="28" cy="28" r="23" pathLength="100" stroke="var(--primary)" stroke-dasharray="${Math.min(100,Math.max(0,p))} 100"/></g></svg>`;
  const examId=Number(summary.paperExam);
  const paper=Number.isSafeInteger(examId)&&examId>0?`<button type="button" class="btn small" data-paper-exam="${examId}" aria-label="查看本场试卷" title="查看本场试卷">${icon('papers')}</button>`:'';
  const review=summary.canReview?'<button type="button" class="btn small ghost" data-report-jump="person-review">去考后复盘</button>':'';
  const actions=paper||review?`<div class="rw-actions">${paper}${review}</div>`:'';
  return `<aside class="rw-summary"><p class="rw-eyebrow">考试概况</p><h3>${esc(summary.title)}</h3><div class="rw-summary-line"><p class="rw-summary-value">${esc(summary.value)}</p>${ring}</div>${statsHtml(summary.facts)}${actions}</aside>`;
}

/** 行和面板只用内部数字下标关联，不把可编辑的科目名拼入 DOM 选择器。 */
export function workbench({kind,rows,preferred,listTitle,summary}) {
  const selected = rows.findIndex(row=>row.key===preferred);
  const order = selected>0 ? [rows[selected],...rows.slice(0,selected),...rows.slice(selected+1)] : rows;
  const prefix = kind==='class'?'rw-class-':'rw-person-';
  const buttons=order.map((r,i)=>`<button type="button" class="rw-row" data-rw-select="${i}" aria-pressed="${i===0}" aria-controls="${prefix+i}"><span class="rw-course">${esc(r.name)}</span><span class="rw-row-values">${esc(r.rowValues)}</span><span class="rw-row-change ${valid(r.change)?r.change>0?'rw-pos':r.change<0?'rw-neg':'':''}">${esc(r.rowDetail)}</span></button>`);
  const remaining=buttons.length>4?`<details class="rw-more"><summary>其余 ${buttons.length-4} 科</summary>${buttons.slice(4).join('')}</details>`:'';
  const empty='<div class="rw-empty">当前范围暂无有效学科成绩，不生成表现判断。</div>';
  return `<section class="rw" data-report-workbench aria-label="学科观察"><div class="rw-stage">${order.length?order.map((r,i)=>panel(r,prefix+i,i===0)).join(''):empty}</div><div class="rw-lower">${order.length?`<section class="rw-subjects"><div class="rw-section-head"><h3>${esc(listTitle)}</h3><small>${esc(kind==='class'?'首末得分率或单场均值 · 点选学科':order[0]?.bars?.length===2?'本人 / 班均 · 点选学科':'本人得分率 · 点选学科')}</small></div><div class="rw-list" role="group" aria-label="选择观察学科">${buttons.slice(0,4).join('')}${remaining}</div></section>`:''}${summaryHtml(summary)}</div><p class="rw-live" role="status"></p></section>`;
}

const bound = new WeakSet();
export function bindWorkbench(root) {
  if (bound.has(root)) return;
  bound.add(root);
  const buttons=[...root.querySelectorAll('[data-rw-select]')], panels=[...root.querySelectorAll('[data-rw-panel]')];
  root.addEventListener('click', event=>{
    const button=event.target.closest('[data-rw-select]');
    const index=buttons.indexOf(button);
    if(index<0 || !panels[index] || button.getAttribute('aria-pressed')==='true') return;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
    panels.forEach((p,i)=>{p.hidden=i!==index;});
    root.querySelector('.rw-live').textContent=`已切换：${panels[index].getAttribute('aria-label')}`;
    // 窄屏点列表时让观察回到视野；键盘操作保持原位，方便连续选科。
    if(event.detail>0 && root.clientWidth<=600 && panels[index].getBoundingClientRect().top<0) {
      panels[index].focus({preventScroll:true}); panels[index].scrollIntoView({block:'start',behavior:'auto'});
    }
  });
}

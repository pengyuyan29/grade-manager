/** 卡片式报告仪表盘。只渲染调用方已授权的数据；不请求接口，不重算名次。 */
import {avg, esc, fmt, signed, valid} from './util.js';
import * as A from './analysis.js';
import {scoreRate, subjectRateFor, totalRateFor, sameSubjectSet, pairedTotalChange} from './analysis-metrics.js';
import {icon} from './icons.js';
import {mountFluidChart, textWidth} from './charts.js';

const percent = value => valid(value) ? `${fmt(value)}%` : '—';
const examLabel = exam => exam?.short || exam?.name || '未命名考试';
const record = (student, exam) => student.exams?.[exam?.id];
const keysOf = exams => [...new Set(exams.flatMap(e => Object.keys(e.subjects || {})))];
const participants = (students,exam) => Array.isArray(exam?.class_ids) ? students.filter(s=>exam.class_ids.map(String).includes(String(s.class_id))) : students;
const completeRates = (students, exam) => participants(students,exam).map(s => totalRateFor(exam,record(s,exam))).filter(valid);
const rankValue = value => Number.isInteger(value) && value > 0 ? value : null;
const empty = text => `<p class="rd-empty">${esc(text)}</p>`;
const fact = (name,value,unit,note) => ({name,value,unit,note});

/** 固定百分比分箱：60/70/80/90 归入右侧箱；缺失值绝不补零。 */
export function dashboardBins(values) {
  const counts = [0,0,0,0,0];
  values.filter(v=>valid(v)&&v>=0&&v<=100).forEach(v=>counts[v<60?0:v<70?1:v<80?2:v<90?3:4]++);
  return counts;
}

function subjectReference(exam,key) {
  const stats = A.subjectStat(exam.id,key);
  return stats.n >= 2 ? scoreRate(stats.avg,exam.subjects?.[key]?.full) : null;
}

function personalSeries(student,scope) {
  const make = key => ({key,name:key==='total'?'总分':scope.find(e=>e.subjects?.[key])?.subjects[key].name||key,
    points:scope.map(e=>({label:examLabel(e),name:e.name||examLabel(e),
      own:key==='total'?totalRateFor(e,record(student,e)):subjectRateFor(e,record(student,e),key),
      // 学生侧旧版匿名总分榜可能包含部分录入，不能将其冒充完整总分班均。
      reference:key==='total'?null:subjectReference(e,key)}))});
  return ['total',...keysOf(scope)].map(make);
}

export function personalDashboardModel(student,exam,exams,single,historyExams=exams) {
  const scope = single ? (exam?[exam]:[]) : exams;
  const observation = A.personalSubjects(student,scope);
  const current = record(student,exam), rate = single ? totalRateFor(exam,current) : avg(scope.map(e=>totalRateFor(e,record(student,e))).filter(valid));
  const complete = scope.filter(e=>valid(totalRateFor(e,record(student,e))));
  const previous = single && exam ? A.previousExamFor(student,exam,A.getState().exams) : null;
  const before = previous ? record(student,previous) : null;
  const comparable = previous && sameSubjectSet(previous,exam) && valid(totalRateFor(previous,before)) && valid(rate);
  const rateDelta = comparable ? rate-totalRateFor(previous,before) : null;
  const rank = valid(rate) ? rankValue(current?.total?.gr) : null;
  const classRank = valid(rate) ? rankValue(current?.total?.cr) : null;
  const scoreChange = comparable && previous.total_full===exam.total_full ? current.total.s-before.total.s : null;
  const deltaNote = valid(scoreChange) ? `较${examLabel(previous)} ${signed(scoreChange)} 分` : '仅完整总分参与统计';
  const rankNote = (field,value) => comparable && valid(value) && rankValue(before?.total?.[field])!==null
    ? `较${examLabel(previous)} ${signed(before.total[field]-value)} 名（正值为上升）` : '沿用成绩记录中的名次';
  const subjects = observation.rows.map(r=>({key:r.key,name:r.name,own:r.own,reference:single?r.mean:null,
    detail:single?`${fmt(r.score)} / ${fmt(r.full)} 分 · ${percent(r.own)}`:`${r.count} 场 · 平均 ${percent(r.own)}`}));
  const rates = scope.flatMap(e=>Object.keys(e.subjects||{}).map(k=>subjectRateFor(e,record(student,e),k))).filter(valid);
  const ordered = subjects.slice().sort((a,b)=>b.own-a.own);
  const high = ordered[0],low=ordered.at(-1);
  const insight = !high ? '当前范围暂无有效学科成绩，录入或发布后再查看图表。'
    : ordered.length>1 && Math.abs(high.own-low.own)>=.1 ? `${high.name}${single?'本场':'区间平均'}得分率 ${percent(high.own)}，为所选范围内最高；${low.name}为 ${percent(low.own)}，可优先回看该科失分题，再结合原卷判断原因。`
    : '当前有效学科得分率相近；先结合原卷检查失分题，不仅凭图形推断能力。';
  const kpis = single ? [
    fact('本次总分',valid(rate)?fmt(current.total.s):'—',exam?`/ ${fmt(exam.total_full)} 分`:'',valid(rate)?deltaNote:'暂无完整总分 · 缺失不按零分'),
    fact('记录年级名次',valid(rank)?fmt(rank,0):'—','名',rankNote('gr',rank)),
    fact('记录班级名次',valid(classRank)?fmt(classRank,0):'—','名',rankNote('cr',classRank)),
    fact('总分得分率',valid(rate)?fmt(rate):'—','%',valid(rateDelta)?`较${examLabel(previous)} ${signed(rateDelta)} 个百分点`:'按本场满分折算'),
  ] : [
    fact('区间平均得分率',valid(rate)?fmt(rate):'—','%','各场完整总分先折算，再取平均'),
    fact('完整总分记录',String(complete.length),`/ ${scope.length} 场`,'部分录入与缺考不计入均值'),
    fact('有效学科',String(subjects.length),'科','只统计所选范围内的有效成绩'),
    fact('有效学科记录',String(rates.length),'科次','每场各科分别计数，不补零'),
  ];
  return {kind:'person',single,kpis,rate,subjects,series:personalSeries(student,historyExams),
    gaugeTitle:single?'总分仪表盘':'区间得分率仪表盘',gaugeLabel:single?'本次总分得分率':'完整总分得分率的平均',
    gaugeFacts:single?[[valid(rate)?fmt(current.total.s):'—','本场总分'],[fmt(exam?.total_full),'本场满分']]:[[String(complete.length),'完整总分场次'],[String(scope.length),'所选考试场次']],
    subjectCaption:single?'得分率与已授权班均对照':'各科仅对本人的有效场次取平均',
    distributionTitle:single?'本人学科分布':'区间学科分布',distributionCaption:'横轴：得分率区间 · 纵轴：科次',
    bins:dashboardBins(rates),distributionUnit:'科次',distributionNote:`${rates.length} 个有效科次；不代表班级或年级人数分布。`,
    insight,scopeNote:'',
    note:'图表描述成绩表现，不直接诊断能力或试卷难度。名次沿用原始记录，不推算人数或排名。'};
}

export function classDashboardModel(state,exams,previous=null) {
  const students=state.students||[],single=exams.length===1,last=exams.at(-1);
  const rows=exams.map(e=>({exam:e,rates:completeRates(students,e)}));
  const rate=avg(rows.map(r=>avg(r.rates)).filter(valid));
  const eligible=last?students.filter(s=>(last.class_ids||[]).map(String).includes(String(s.class_id))):[];
  const latestRates=last?completeRates(eligible,last):[];
  const coverage=eligible.length?100*latestRates.length/eligible.length:null;
  const first=single?previous:exams[0];
  const pairedStudents=students.filter(s=>participants([s],first).length&&participants([s],last).length);
  const change=pairedTotalChange(pairedStudents,first,last);
  const subjects=keysOf(exams).map(key=>{
    const entries=exams.flatMap(e=>participants(students,e).map(s=>subjectRateFor(e,record(s,e),key))).filter(valid);
    const name=exams.find(e=>e.subjects?.[key])?.subjects[key].name||key;
    return {key,name,own:avg(entries),reference:null,detail:`${entries.length} 个有效科次 · ${percent(avg(entries))}`};
  }).filter(r=>valid(r.own));
  const makeSeries=key=>({key,name:key==='total'?'总分':subjects.find(r=>r.key===key)?.name||key,
    points:exams.map(e=>({label:examLabel(e),name:e.name||examLabel(e),own:avg(key==='total'?completeRates(students,e):participants(students,e).map(s=>subjectRateFor(e,record(s,e),key)).filter(valid)),reference:null}))});
  const personRates=students.map(s=>avg(exams.filter(e=>participants([s],e).length).map(e=>totalRateFor(e,record(s,e))).filter(valid))).filter(valid);
  const low=subjects.slice().sort((a,b)=>a.own-b.own)[0];
  return {kind:'class',single,rate,subjects,series:['total',...subjects.map(r=>r.key)].map(makeSeries),
    kpis:[fact(single?'本场班均得分率':'逐场班均得分率的平均',valid(rate)?fmt(rate):'—','%','只纳入完整总分，不混入已录小计'),
      fact('最近一场完整总分',String(latestRates.length),`/ ${eligible.length} 人`,valid(coverage)?`完整总分覆盖 ${percent(coverage)}`:'当前范围暂无适用学生'),
      fact('有效学科',String(subjects.length),'科',`${exams.length} 场所选考试 · ${rows.filter(r=>r.rates.length).length} 场有完整总分`),
      fact('配对总分变化',change.n? signed(change.change):'—','个百分点',change.n?`${change.n} 人${single?`在${examLabel(previous)}与本场`:'在首末场'}总分完整且科目相同`:'暂无同科目组成的共同完整样本')],
    gaugeTitle:'班均得分率仪表盘',gaugeLabel:single?'本场完整总分得分率均值':'逐场班均得分率的平均',
    gaugeFacts:[[String(latestRates.length),'最近一场完整总分人数'],[valid(coverage)?percent(coverage):'—','最近一场完整总分覆盖']],
    subjectCaption:single?'各科有效成绩的平均得分率':'各科按范围内有效科次取平均',
    distributionTitle:single?'班级总分分布':'人均区间得分率分布',distributionCaption:'横轴：得分率区间 · 纵轴：人数',
    bins:dashboardBins(personRates),distributionUnit:'人',distributionNote:single?`${personRates.length} 人总分完整；部分录入不计入。`:`${personRates.length} 人有完整总分；每人先取区间均值再分档。`,
    insight:low?`${low.name}${single?'本场':'区间'}平均得分率为 ${percent(low.own)}，可以先查看该科讲评依据，再结合题目和样本范围安排复习。`:'暂无有效学科成绩，录入后再查看学科表现。',
    scopeNote:single?'仅显示所选考试；单场保留快照，不补造跨场趋势。':'趋势为逐场班均；分布按每人的区间均值计数，两者统计口径不同。',
    note:'得分率变化仅描述表现；不同场次样本与难度可能不同，不直接归因于教学效果。'};
}

function svgStart(viewBox,title,extra='',minWidth=null) {
  return `<svg class="rd-chart ${extra}" viewBox="${viewBox}"${minWidth?` style="min-width:${minWidth}px"`:''} role="${extra?'group':'img'}" aria-label="${esc(title)}"><title>${esc(title)}</title>`;
}
const mark = title => `tabindex="0" class="rd-point" data-dashboard-point role="button" aria-label="${esc(title)}"`;

export function dashboardGauge(value) {
  const safe=valid(value)&&value>=0&&value<=100?value:null;
  return `<div class="rd-gauge-wrap">${svgStart('0 0 300 185',`得分率仪表：${percent(safe)}`)}<path d="M34 145 A116 116 0 0 1 266 145" fill="none" stroke="var(--line)" stroke-width="17" stroke-linecap="round"/>${valid(safe)&&safe>0?`<path d="M34 145 A116 116 0 0 1 266 145" fill="none" stroke="var(--primary)" stroke-width="17" stroke-linecap="round" pathLength="100" stroke-dasharray="${safe} 100"/>`:''}</svg><div class="rd-gauge-value"><b>${fmt(safe)}</b><small>${valid(safe)?'得分率 %':'暂无有效数据'}</small></div><div class="rd-gauge-limits"><span>0%</span><span>100%</span></div></div>`;
}

/** 固定 0–100% 轴；按调用方传入的历史场次绘图，无效记录断线。 */
export function dashboardTrend(series, kind = 'person', viewportWidth = 650) {
  if(!series?.points?.some(p=>valid(p.own))) return empty('当前科目的历史记录暂无有效成绩。');
  const points = series.points;
  const w = Math.max(viewportWidth, 200, points.length * 70);
  const left = 40, right = w - 8, top = 26, bottom = 178;
  const labels = points.map(p => {
    const chars = Array.from(p.label || p.name);
    return chars.length > 5 ? chars.slice(0, 4).join('') + '…' : chars.join('');
  });
  const endLabel = Math.max(textWidth(labels[0]), textWidth(labels.at(-1)));
  const inset = Math.min(Math.max(20, endLabel / 2), (right - left) / 4);
  const x = i => points.length === 1 ? (left + right) / 2 : left + inset + i * (right - left - 2 * inset) / (points.length - 1);
  const y=value=>bottom-value/100*(bottom-top);
  let svg=svgStart(`0 0 ${w} 226`,`${series.name}得分率走势，纵轴 0 至 100%`,'rd-trend-chart',w);
  [0,25,50,75,100].forEach(v=>{svg+=`<line class="rd-gridline" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left-10}" y="${y(v)+4}" text-anchor="end">${v}</text>`});
  for(const field of ['reference','own']) {
    let previous=null;
    points.forEach((p,i)=>{
      const value=p[field];
      if(!valid(value)){previous=null;return;}
      if(previous!==null) svg+=`<path d="M${x(previous)},${y(points[previous][field])} L${x(i)},${y(value)}" fill="none" stroke="${field==='own'?'var(--primary)':'var(--line-strong)'}" stroke-width="${field==='own'?3:2}"${field==='reference'?' stroke-dasharray="5 5"':''}/>`;
      if(field==='own') {
        const title=`${p.name} · ${series.name}：${percent(value)}${valid(p.reference)?`，班级平均 ${percent(p.reference)}`:''}`;
        svg+=`<circle cx="${x(i)}" cy="${y(value)}" r="4.5" fill="var(--surface)" stroke="var(--primary)" stroke-width="2.5" ${mark(title)}><title>${esc(title)}</title></circle><text class="rd-chart-label" x="${x(i)}" y="${y(value)-11}" text-anchor="middle">${fmt(value)}</text>`;
      }
      previous=i;
    });
  }
  labels.forEach((label, i) => {
    svg += `<text x="${x(i)}" y="207" text-anchor="middle">${esc(label)}<title>${esc(points[i].name)}</title></text>`;
  });
  const hasRef=points.some(p=>valid(p.reference));
  const singlePoint=points.filter(p=>valid(p.own)).length<2;
  return `<div class="rd-legend"><span><i></i>${kind==='class'?'班均得分率':'本人得分率'}</span>${hasRef?'<span><i class="rd-reference"></i>班级平均</span>':''}<span>单位：%</span>${singlePoint?'<span>不足两场有效成绩</span>':''}</div><div class="rd-chart-scroll" tabindex="0" role="region" aria-label="可横向滚动的成绩趋势图">${svg}</svg></div>`;
}

export function dashboardRadar(subjects) {
  const rows=subjects.filter(r=>valid(r.own));
  if(rows.length<3) return empty('有效学科不足 3 科，暂不生成雷达轮廓。请查看右侧学科条形图。');
  if(rows.length>12) return empty('学科较多，请通过学科条形图逐项比较，避免雷达标签拥挤。');
  const cx=160,cy=126,r=79;
  const point=(i,value,radius=r)=>{const angle=-Math.PI/2+i*2*Math.PI/rows.length;return [cx+Math.cos(angle)*radius*value/100,cy+Math.sin(angle)*radius*value/100]};
  const polygon=fn=>rows.map((row,i)=>point(i,fn(row)).join(',')).join(' ');
  let svg=svgStart('0 0 320 260','学科得分率雷达，外圈 100%','rd-radar-chart');
  [25,50,75,100].forEach(v=>{svg+=`<polygon points="${polygon(()=>v)}" fill="none" stroke="var(--line)"/>`});
  rows.forEach((row,i)=>{
    const p=point(i,100),label=point(i,100,105),name=Array.from(row.name).slice(0,6).join('');
    svg+=`<line x1="${cx}" y1="${cy}" x2="${p[0]}" y2="${p[1]}" stroke="var(--line)"/><text x="${label[0]}" y="${label[1]+4}" text-anchor="middle">${esc(name)}<title>${esc(row.name)}</title></text>`;
  });
  const ref=rows.every(row=>valid(row.reference));
  if(ref) svg+=`<polygon points="${polygon(row=>row.reference)}" fill="var(--line-strong)" fill-opacity=".10" stroke="var(--line-strong)" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  svg+=`<polygon points="${polygon(row=>row.own)}" fill="var(--primary)" fill-opacity=".13" stroke="var(--primary)" stroke-width="2"/>`;
  rows.forEach((row,i)=>{const p=point(i,row.own),title=`${row.name}：${percent(row.own)}${ref?`，班级平均 ${percent(row.reference)}`:''}`;svg+=`<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--primary)" ${mark(title)}><title>${esc(title)}</title></circle>`});
  return `${svg}</svg><div class="rd-legend"><span><i></i>当前范围得分率</span>${ref?'<span><i class="rd-reference"></i>班级平均</span>':''}<span>外圈 100%</span></div>`;
}

function distributionHtml(model) {
  const labels=['<60','60–70','70–80','80–90','≥90'],total=model.bins.reduce((n,v)=>n+v,0);
  if(!total) return empty('暂无完整有效样本，不生成分布。');
  const max=Math.max(...model.bins),step=Math.max(1,Math.ceil(max/3)),ceiling=step*3;
  let svg=svgStart('0 0 280 225',`${model.distributionTitle}，共 ${total} ${model.distributionUnit}`,'rd-distribution-chart');
  [0,step,step*2,ceiling].forEach(v=>{const y=177-v/ceiling*142;svg+=`<line class="rd-gridline" x1="31" x2="273" y1="${y}" y2="${y}"/><text x="24" y="${y+4}" text-anchor="end">${v}</text>`});
  model.bins.forEach((n,i)=>{const x=42+i*47,h=n/ceiling*142,title=`得分率 ${labels[i]}%：${n} ${model.distributionUnit}`;svg+=`<rect x="${x}" y="${177-h}" width="27" height="${h}" rx="4" fill="var(--primary)" fill-opacity="${n===max?1:.4}" ${mark(title)}><title>${esc(title)}</title></rect><text class="rd-chart-label" x="${x+13.5}" y="${167-h}" text-anchor="middle">${n}</text><text x="${x+13.5}" y="201" text-anchor="middle">${esc(labels[i])}</text>`});
  return `${svg}</svg>`;
}

function subjectBars(subjects) {
  return subjects.length?subjects.map(row=>`<div class="rd-subject-row"><div class="rd-subject-label"><b>${esc(row.name)}</b><span>${esc(row.detail)}</span></div><div class="rd-track" role="img" aria-label="${esc(`${row.name}：${percent(row.own)}${valid(row.reference)?`，班级平均 ${percent(row.reference)}`:''}`)}"><i style="width:${Math.min(100,Math.max(0,row.own))}%"></i>${valid(row.reference)?`<em style="left:${Math.min(100,Math.max(0,row.reference))}%"></em>`:''}</div></div>`).join(''):empty('当前范围暂无有效学科成绩。');
}
const heading=(title,caption,tools='')=>`<header class="rd-head"><h2${caption?` title="${esc(caption)}"`:''}>${esc(title)}</h2>${tools}</header>`;
function actionButtons(actions=[]) {
  return actions.map(action=>action.type==='paper'&&Number.isSafeInteger(action.examId)&&action.examId>0
    ? `<button type="button" class="btn small icon-only" data-paper-exam="${action.examId}" aria-label="查看本场试卷" title="查看本场试卷">${icon('papers')}</button>`
    : action.type==='review'?'<button type="button" class="btn small" data-report-jump="person-review">去考后复盘</button>':'').join('');
}

export function renderDashboard(model) {
  const initial=model.series.find(s=>s.key==='total')||model.series[0];
  const refs=model.subjects.some(r=>valid(r.reference));
  const control=`<label><span class="rd-sr-only">趋势图科目</span><select class="rd-select" data-dashboard-trend>${model.series.map((s,i)=>`<option value="${i}">${esc(s.name)}</option>`).join('')}</select></label>`;
  const kpis=model.kpis.map((k,i)=>`<article class="rd-card rd-kpi" title="${esc(k.note)}"><div class="rd-kpi-label"><span>${esc(k.name)}</span><span class="rd-kpi-icon" aria-hidden="true">${icon(['scores','trend','students','analysis'][i])}</span></div><p class="rd-kpi-value"><b>${esc(k.value)}</b><small>${esc(k.unit)}</small></p></article>`).join('');
  return `<section class="rd" data-report-dashboard data-dashboard-series="${esc(JSON.stringify({kind:model.kind,series:model.series}))}" aria-label="${model.kind==='class'?'班级':'个人'}成绩仪表盘"><div class="rd-kpis">${kpis}</div><div class="rd-grid">
  <article class="rd-card rd-gauge">${heading(model.gaugeTitle,model.gaugeLabel,'<span class="rd-tag">整体表现</span>')}<div class="rd-body">${dashboardGauge(model.rate)}<div class="rd-mini-stats">${model.gaugeFacts.map(([value,label])=>`<div><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('')}</div></div></article>
  <article class="rd-card rd-trend">${heading('历史成绩趋势','',control)}<div class="rd-body"><div data-dashboard-trend-body>${dashboardTrend(initial,model.kind)}</div></div></article>
  <article class="rd-card rd-radar">${heading('学科表现画像',model.single?'各科按本场满分统一折算':'各科在所选范围内的平均得分率')}<div class="rd-body">${dashboardRadar(model.subjects)}</div></article>
  <article class="rd-card rd-subjects">${heading('各科学习表现',model.subjectCaption,`<span class="rd-tag">${model.subjects.length} 科</span>`)}<div class="rd-body"><div class="rd-legend"><span><i></i>当前范围得分率</span>${refs?'<span><i class="rd-reference"></i>班级平均</span>':''}</div>${subjectBars(model.subjects)}</div></article>
  <article class="rd-card rd-distribution">${heading(model.distributionTitle,model.distributionNote)}<div class="rd-body">${distributionHtml(model)}</div></article>
  <article class="rd-card rd-insight"><details class="rd-observation"><summary>学科观察</summary><p>${esc(model.insight)}</p></details><div class="rd-actions">${actionButtons(model.actions)}</div></article>
  </div><p class="rd-inspector" data-dashboard-inspector role="status" hidden></p><p class="rd-live" role="status"></p></section>`;
}

const bound=new WeakSet();
export function bindDashboard(root) {
  if(bound.has(root))return;
  const data=JSON.parse(root.dataset.dashboardSeries);
  bound.add(root);
  const selector=root.querySelector('[data-dashboard-trend]');
  const host = root.querySelector('[data-dashboard-trend-body]');
  const draw = width => dashboardTrend(data.series[Number(selector.value)], data.kind, width || undefined);
  mountFluidChart(host, draw);
  selector.addEventListener('change',()=>{
    const next=data.series[Number(selector.value)];
    if(!next)return;
    host.innerHTML = draw(host.clientWidth);
    const inspector=root.querySelector('[data-dashboard-inspector]');inspector.hidden=true;inspector.textContent='';
    root.querySelector('.rd-live').textContent=`已切换为${next.name}得分率走势。`;
  });
  const reveal=event=>{
    const point=event.target.closest('[data-dashboard-point]');
    if(!point||!root.contains(point))return;
    if(event.type==='keydown'&&event.key!=='Enter'&&event.key!==' ')return;
    if(event.type==='keydown')event.preventDefault();
    const inspector=root.querySelector('[data-dashboard-inspector]');
    inspector.hidden=false;inspector.textContent=point.getAttribute('aria-label');
  };
  root.addEventListener('click',reveal);root.addEventListener('keydown',reveal);
}

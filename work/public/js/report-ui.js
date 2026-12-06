import {esc,fmt,valid,rate,signed} from './util.js';
import * as A from './analysis.js';
import {icon} from './design.js';
import {pairedTotalChange, sameSubjectSet, subjectRateFor, totalRateFor} from './analysis-metrics.js';
import {bindWorkbench, classObservations, personalObservations, workbench} from './report-workbench.js';
import {bindDashboard, personalDashboardModel, renderDashboard} from './report-dashboard.js';
import {renderClassConsole, bindClassConsole} from './class-console.js';
import {analysisDetail} from './analysis-dialog.js';
import {bindPersonalReport} from './personal-report.js';
export {reportHeading} from './report-workbench.js';

export function subjectFocus(student, exam) {
  return exam ? A.personalSubjects(student, [exam]).rows : [];
}
export {pairedTotalChange as pairedChange};
export function rankChanges(students,first,last) {
  return students.map(s=>({id:s.id,label:s.name,a:(((s.exams||{})[first.id]||{}).total||{}).gr,b:(((s.exams||{})[last.id]||{}).total||{}).gr}))
    .filter(x=>valid(x.a)&&valid(x.b)).map(x=>({id:x.id,label:x.label,v:x.a-x.b})).sort((a,b)=>b.v-a.v);
}
export function rankedForExam(students,exam) {
  const score=s=>(((s.exams||{})[exam.id]||{}).total||{}).s;
  return students.slice().sort((a,b)=>{
    const av=score(a),bv=score(b);
    if(valid(av)!==valid(bv))return valid(av)?-1:1;
    return valid(av)&&av!==bv?bv-av:String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
  });
}
export function examCoverage(exam,students) {
  const eligible=students.filter(s=>(exam.class_ids||[]).map(Number).includes(Number(s.class_id)));
  const keys=Object.keys(exam.subjects||{});
  let complete=0,partial=0,total=0;
  eligible.forEach(s=>{const rec=(s.exams||{})[exam.id];if(!rec)return;
    const hasTotal=valid((rec.total||{}).s);if(hasTotal)total++;
    if(valid(totalRateFor(exam,rec)))complete++;
    else if(hasTotal||keys.some(k=>valid(subjectRateFor(exam,rec,k))))partial++;
  });
  return {eligible:eligible.length,complete,partial,total,missing:eligible.length-complete-partial};
}
export function disclosure(key,title,description,content,{open=false}={}) {
  return `<details class="report-disclosure" data-report-key="${esc(key)}"${open?' open':''}><summary><span><b>${esc(title)}</b></span><span class="disclosure-toggle" aria-hidden="true">${icon('plus')}</span></summary><div class="disclosure-body">${content}</div></details>`;
}
export function reportNav(items) {
  return `<nav class="report-nav" aria-label="本页内容">${items.map(([id,label],i)=>`<button type="button" data-report-jump="${esc(id)}"><small>0${i+1}</small>${esc(label)}</button>`).join('')}</nav>`;
}
export function personalObservation(student,exam,exams,single,{canReview=false}={}) {
  const scope=single?(exam?[exam]:[]):exams;
  const observation=A.personalSubjects(student,scope);
  const rows=personalObservations(observation,exam);
  const current=student.exams?.[exam?.id];
  const range=single?null:A.rangeStudent(student,scope);
  const progress=single?totalRateFor(exam,current):range?.avgRate;
  const facts=single?[
    ['得分率',valid(progress)?`${fmt(progress)}%`:'—'],
    ['已录科目',`${observation.rows.length} / ${Object.keys(exam?.subjects||{}).length} 科`],
    ['记录班名次',valid(current?.total?.cr)?`第 ${current.total.cr} 名`:'—'],
  ]:[['有成绩记录',`${range?.n||0} / ${scope.length} 场`],['纳入总分均值',`${range?.rated||0} 场`]];
  const value=valid(progress)?(single?`${fmt(current.total.s)} / ${fmt(exam.total_full)} 分`:`${fmt(progress)}%`):'暂无完整总分';
  const detail=workbench({kind:'person',rows,preferred:observation.watch?.key??observation.best?.key,
    listTitle:single?'本场学科表现':'区间学科表现',summary:{title:single?'本场总分':'区间平均得分率',
      value,progress,facts,canReview,note:single?'总分完整时才计算得分率。无记录不等于零分。':'各场按本场满分折算，只对本人的完整总分取平均。',paperExam:single?exam?.id:null}});
  return disclosure('person-observation','学科观察与考试入口','',detail);
}
export function personalHighlights(student,exam,exams,single,{canReview=false,historyExams=exams}={}) {
  const model=personalDashboardModel(student,exam,exams,single,historyExams);
  model.actions=[...(single?[{type:'paper',examId:Number(exam?.id)}]:[]),...(canReview?[{type:'review'}]:[])];
  return renderDashboard(model)+personalObservation(student,exam,exams,single,{canReview});
}

export function classHighlights(st,exams,previous=null) {
  const single=exams.length===1, first=single?previous:exams[0], last=exams.at(-1);
  const change=pairedTotalChange(st.students,first,last);
  const rows=classObservations(st.students,exams,previous).filter(r=>r.sample>0);
  // 默认观察优先使用至少三份配对成绩；不把小样本波动称为普遍变化。
  const priorities=rows.filter(r=>r.n>=3).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  const preferred=priorities[0]?.key??rows.find(r=>r.n)?.key??rows[0]?.key;
  const coverage=last?examCoverage(last,st.students):{eligible:0,complete:0,partial:0,missing:0};
  const average=single?A.examAvgRate(last).avg:A.rangeOverview(exams).avg;
  const note=change.n?`${first.name} → ${last.name}：${change.n} 人两场总分均完整，平均变化 ${signed(change.change)} 个百分点。`
    : first&&last&&!sameSubjectSet(first,last)?'两场科目组成不同，不比较总分。':'尚无两场总分均完整的共同样本。';
  const detail=workbench({kind:'class',rows,preferred,listTitle:single?'本场学科观察':'区间学科观察',
    summary:{title:single?'完整总分覆盖':'最近一场完整总分覆盖',value:`${coverage.complete} / ${coverage.eligible} 人`,
      progress:coverage.eligible?100*coverage.complete/coverage.eligible:null,
      facts:[['考试',last?.name||'暂无'],['部分录入 / 无记录',`${coverage.partial} / ${coverage.missing} 人`],
        [single?'本场班均得分率':'逐场班均得分率的平均',valid(average)?`${fmt(average)}%`:'—']],note,paperExam:last?.id}});
  return renderClassConsole(st,exams,previous,st.exams ?? exams) + analysisDetail('学科观察与讲评依据','按学科核对共同样本、均值变化和关联试卷。',detail,'打开讲评依据');
}
export function subjectCards(student,exam) {
  if(!exam)return '';
  const rec=(student.exams||{})[exam.id];
  return `<div class="subject-card-grid">${Object.keys(exam.subjects||{}).map(k=>{
    const sub=((rec||{}).subs||{})[k]||{},full=exam.subjects[k].full,own=rate(sub.s,full),mean=A.subjectStat(exam.id,k).avg;
    const gap=valid(sub.s)&&valid(mean)?sub.s-mean:null;
    return `<article class="subject-score-card"><header><b>${esc(exam.subjects[k].name)}</b><span>${valid(own)?fmt(own)+'%':'暂无成绩'}</span></header><div class="subject-score">${valid(sub.s)?fmt(sub.s):'—'}<small> / ${esc(full)}</small></div><div class="subject-meter" aria-hidden="true"><i style="width:${valid(own)?Math.min(100,Math.max(0,own)):0}%;background:var(--primary-2)"></i></div><footer><span class="${valid(gap)?gap>=0?'above':'below':''}">${valid(gap)?`与班均 ${signed(gap)} 分`:'暂无可比班均'}</span><details><summary>排名与班均</summary><dl><div><dt>班均分</dt><dd>${fmt(mean)}</dd></div><div><dt>班级名次</dt><dd>${valid(sub.cr)?sub.cr:'—'}</dd></div><div><dt>年级名次</dt><dd>${valid(sub.gr)?sub.gr:'—'}</dd></div></dl></details></footer></article>`;
  }).join('')}</div>`;
}
export function examTimeline(exams,students) {
  const groups=new Map();exams.slice().reverse().forEach(e=>{const term=e.term||'未标注学期';if(!groups.has(term))groups.set(term,[]);groups.get(term).push(e);});
  return `<div class="exam-timeline">${[...groups].map(([term,rows])=>`<section class="exam-term"><h3>${esc(term)}<small>${rows.length} 场考试</small></h3><div class="exam-term-list">${rows.map(e=>{const c=examCoverage(e,students);return `<article class="exam-record"><div class="exam-date"><b>${e.date?esc(e.date.slice(5)):'待填写'}</b><span>${e.date?esc(e.date.slice(0,4)):'考试日期'}</span></div><div class="exam-record-main"><span class="section-eyebrow">${Object.keys(e.subjects||{}).length} 科 · 满分 ${esc(e.total_full)}</span><h4>${esc(e.name)}</h4><p>${Object.values(e.subjects||{}).map(s=>esc(s.name)).join(' · ')}</p><div class="coverage-row"><span>${c.complete} / ${c.eligible} 人成绩完整</span><small>部分录入 ${c.partial} · 无记录 ${c.missing}</small></div><div class="coverage-track" aria-hidden="true"><i style="width:${c.eligible?c.complete/c.eligible*100:0}%"></i></div></div><div class="exam-record-actions"><a href="#/scores" class="btn small primary" data-open-exam="${e.id}">查看 / 录入</a><button class="btn small icon-only" data-edit="${e.id}" aria-label="编辑考试" title="编辑考试">${icon('edit')}</button></div></article>`;}).join('')}</div></section>`).join('')}</div>`;
}
function progressKey(userId,studentId,examId,version,theme) {return `gm.reading.${userId}.${studentId}.${examId}.${version||'live'}.${theme}`;}
export function readingProgress(userId,studentId,examId,version,theme) {
  const key=progressKey(userId,studentId,examId,version,theme);
  let saved=null;try{saved=JSON.parse(localStorage.getItem(key)||'null');}catch{}
  const good=saved&&Number.isInteger(saved.page)&&Number.isInteger(saved.total)&&saved.page>=0&&saved.page<saved.total&&saved.total<=100;
  return {page:good?saved.page:0,label:good?`读到 ${saved.page+1} / ${saved.total}`:'开始阅读',save:(page,total)=>{try{localStorage.setItem(key,JSON.stringify({page,total}));}catch{}}};
}
export function recapShelf(exams,{userId,studentId,publications,themes,themeFor,choice,currentId,isStudent}) {
  return `<section class="recap-bookshelf" aria-label="可阅读的考试回顾">${exams.slice().reverse().map(e=>{
    const pub=publications[String(e.id)],theme=themeFor(choice==='follow'?(pub&&pub.theme)||'rotate':choice,e);
    const progress=readingProgress(userId,studentId,e.id,pub&&pub.id,theme);
    return `<button type="button" class="recap-book ${e.id===currentId?'selected':''}" data-rexam="${e.id}" aria-pressed="${e.id===currentId}"><span class="book-cover book-${theme}"><span>${esc(themes[theme])}</span><b>${esc(e.short||e.name)}</b><small>${esc(e.term||'成长记录')}</small>${icon(theme==='cosmos'?'achievements':'leaf')}</span><span class="book-caption"><b>${esc(e.name)}</b><small>${isStudent&&pub?`开放至 ${new Date(pub.ends_at).toLocaleDateString('zh-CN',{timeZone:'Asia/Hong_Kong'})}`:'教师预览'} · <span class="book-progress">${progress.label}</span></small></span></button>`;
  }).join('')}</section>`;
}
const expanded=new Map();
export function bindReportUi() {
  document.querySelectorAll('[data-personal-report]').forEach(bindPersonalReport);
  document.querySelectorAll('[data-report-dashboard]').forEach(bindDashboard);
  document.querySelectorAll('[data-class-console]').forEach(bindClassConsole);
  document.querySelectorAll('[data-report-workbench]').forEach(bindWorkbench);
  const scope=document.querySelector('.shell')?.dataset.view+':'+(document.querySelector('#personSel')?.value||'self')+':'+(document.querySelector('#scopeSel')?.value||'');
  document.querySelectorAll('details[data-report-key]').forEach(d=>{const key=scope+':'+d.dataset.reportKey;if(expanded.has(key))d.open=expanded.get(key);d.addEventListener('toggle',()=>expanded.set(key,d.open));});
  document.querySelectorAll('[data-report-jump]').forEach(b=>b.addEventListener('click',event=>{event.preventDefault();const target=document.getElementById(b.dataset.reportJump);if(target){const details=target.matches('details')?target:target.querySelector(':scope > details');if(details)details.open=true;target.scrollIntoView({block:'start',behavior:'auto'});target.focus({preventScroll:true});}}));
  document.querySelectorAll('.pills [data-trend]').forEach(b=>b.setAttribute('aria-pressed',b.classList.contains('primary')?'true':'false'));
  document.querySelectorAll('svg.chart').forEach(svg=>{
    const marks=[...svg.querySelectorAll('title')].map(t=>({node:t.parentElement,text:t.textContent})).filter(x=>x.node.matches('rect,circle,path,line'));
    if(!marks.length)return;
    svg.setAttribute('role','group');
    const output=document.createElement('p');output.className='chart-inspector';output.setAttribute('role','status');output.hidden=true;
    const wrapper=svg.closest('.chart-scroll')||svg;wrapper.after(output);
    const reveal=x=>{output.hidden=false;output.textContent=x.text;};
    marks.forEach(x=>{x.node.setAttribute('tabindex','0');x.node.setAttribute('role','button');x.node.setAttribute('aria-label',x.text);x.node.classList.add('chart-mark');x.node.addEventListener('click',()=>reveal(x));x.node.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();reveal(x);}});});
  });
}

import { esc, valid, fmt, delta, pick } from './util.js';
import { examById, fullOf, personalSubjects, subjName } from './analysis.js';
import { CHANGE_THRESHOLD, previousExamFor, sameSubjectSet, subjectChanges, totalRateFor } from './analysis-metrics.js';
import { sortPills, pillHtml, pillTag } from './achievement.js';

export const THEMES={magazine:'成长杂志',cosmos:'星空旅程',journal:'校园手账'};
const POEMS={
  open:['读书不觉已春深，一寸光阴一寸金','青春须早为，岂能长少年','博观而约取，厚积而薄发'],
  progress:['长风破浪会有时，直挂云帆济沧海','时人不识凌云木，直待凌云始道高'],
  recover:['山重水复疑无路，柳暗花明又一村','千淘万漉虽辛苦，吹尽狂沙始到金'],
  steady:['问渠那得清如许，为有源头活水来','不积跬步，无以至千里']
};
const PHRASES={progress:['这波进步，是一点点攒出来的。','努力开始有回响，继续稳稳接住。'],steady:['主打一个稳稳向前。','这份稳定，是你的底气。'],recover:['先别急着给自己下结论，下一题还有新解法。','这一科先按下复盘键，慢慢把节奏找回来。']};
export function themeFor(choice, exam) {
  if(THEMES[choice])return choice;
  return ['magazine','cosmos','journal'][Math.abs((Number(exam.order_index)||Number(exam.id)||1)-1)%3];
}
function numeral(value,{suffix='',prefix='',digits=1}={}) {
  if(!valid(value))return '<span class="recap-number">—</span>';
  const d=Number.isInteger(value)?0:digits;
  return `<span class="recap-number countup" data-v="${value}" data-d="${d}" data-pre="${esc(prefix)}" data-suf="${esc(suffix)}">${esc(prefix)}${fmt(value,d)}${esc(suffix)}</span>`;
}
function page(label,kind,content){return `<section class="recap-slide recap-${kind}" data-chapter="${esc(label)}" aria-label="${esc(label)}"><div class="recap-page-label">${esc(label)}</div>${content}</section>`;}
function note(text){return `<p class="recap-caption">${text}</p>`;}
function chips(items){return `<div class="recap-tags">${items.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`;}
function progressBars(previous,current) {
  return `<div class="recap-comparison" role="img" aria-label="上次得分率 ${fmt(previous)}%，本次 ${fmt(current)}%"><div><span>上次</span><i><b style="width:${Math.min(100,Math.max(0,previous||0))}%"></b></i><strong>${fmt(previous)}%</strong></div><div><span>本次</span><i><b class="is-current" style="width:${Math.min(100,Math.max(0,current||0))}%"></b></i><strong>${fmt(current)}%</strong></div></div>`;
}
export function examStory(student,eid,list,achItems=[]) {
  const exam=examById(eid), rec=student.exams[String(eid)];
  if(!exam || (Array.isArray(list) && !list.some(e=>String(e.id)===String(eid))))return [];
  const seed=student.id+':'+eid;
  const poem=pick(POEMS.open,seed+'open');
  const result=[];
  result.push(page('封面','cover',`<div class="recap-cover-art" aria-hidden="true"><span></span><i></i><b></b></div><div class="recap-cover-content"><div class="recap-kicker">${esc(exam.term||'阶段记录')} · ${esc(student.name)}</div><h2>这一场，<br>写下新的自己。</h2><p class="recap-exam-title">${esc(exam.name)}</p><div class="recap-cover-rule"></div><p class="recap-poem">${esc(poem)}</p><span class="recap-issue">成长记录 / ${String(exam.order_index||exam.id).padStart(2,'0')}</span></div>`));
  if(!rec){
    result.push(page('本场记录','absence','<div class="recap-kicker">这一次，先留一页空白</div><h2>没有成绩记录，<br>先留一页空白。</h2>'+note('本场没有成绩数据，可能是缺考或尚未录入，因此不生成分数、排名与趋势。下一次，我们再继续这份记录。')));
    return result;
  }
  const total=rec.total||{};
  const totalRate=totalRateFor(exam,rec);
  // 回顾只能在已交付的开放范围内查找基准，不回退到成绩历史。
  const previous=previousExamFor(student,exam,Array.isArray(list)?list:[]);
  const prev=previous?student.exams[String(previous.id)]:null;
  const rankChange=sameSubjectSet(previous,exam)&&valid(totalRate)&&valid(totalRateFor(previous,prev))?delta(prev.total?.gr,total.gr):null;
  result.push(page('本场表现','score',`<div class="recap-score-layout"><div class="recap-score-main"><div class="recap-kicker">这一场的答卷</div>${valid(totalRate)?`${numeral(total.s,{suffix:'分'})}<span class="recap-full">满分 ${exam.total_full}</span><div class="recap-meter"><i style="width:${totalRate}%"></i></div><p>完整总分得分率 ${fmt(totalRate)}%</p>`:'<p>暂无完整总分，本场只解读已有单科成绩。</p>'}</div><div class="recap-score-side"><div><span>班级名次</span><strong>${valid(total.cr)?'第 '+total.cr+' 名':'暂无记录'}</strong></div><div><span>年级名次</span><strong>${valid(total.gr)?'第 '+total.gr+' 名':'暂无记录'}</strong></div>${valid(rankChange)?`<div><span>与开放范围内上场相比</span><strong>${rankChange>0?'前进 '+fmt(rankChange,0)+' 名':rankChange<0?'回落 '+fmt(-rankChange,0)+' 名':'持平'}</strong></div>`:''}</div></div>${note(prev?'变化只描述成绩，不直接说明试卷难度或学习原因。':list?.length<=1?'当前范围内只有本场记录，先把这一页读清楚。':'开放范围内没有可比较的较早记录。')}`));
  const observation=personalSubjects(student,[exam]);
  const high=observation.best||(observation.rows.length===1?observation.rows[0]:null);
  const ace=high?.key;
  if(ace){
    const sub=rec.subs[ace], rt=high.own;
    result.push(page('学科高光','highlight',`<div class="recap-kicker">${esc(subjName(ace))} · ${sub.cr===1?'单科班级第一':'这一科，值得被看见'}</div><div class="recap-highlight-layout"><div><h2>${sub.cr===1?'这一次，<br>你的王牌亮相了。':'你有自己的节奏，<br>也有拿得出手的坚持。'}</h2><p class="recap-phrase">${esc(pick(PHRASES.steady,seed+'ace'))}</p></div><div class="recap-subject-ticket"><span>${esc(subjName(ace))}</span>${numeral(sub.s)}<small>满分 ${fullOf(eid,ace)}</small><b>得分率 ${fmt(rt)}%</b>${valid(sub.cr)?`<small>单科班级第 ${sub.cr} 名</small>`:''}</div></div>${note(`本页记录的是${esc(high.name)}单科表现${observation.basis==='class-gap'?`（与班均差 ${fmt(high.gap)} 个百分点，班均 ${high.sample} 人）`:''}；总分${valid(total.cr)?'班级第 '+total.cr+' 名':'暂无班级名次'}。`)}`));
  }
  const changes=subjectChanges(student,previous,exam).sort((a,b)=>b.change-a.change);
  const progress=changes.find(x=>x.change>=CHANGE_THRESHOLD);
  const decline=changes.at(-1)?.change<=-CHANGE_THRESHOLD?changes.at(-1):null;
  if(progress){
    const {before,after}=progress;
    result.push(page('向前一点','progress',`<div class="recap-kicker">${esc(progress.name)} · 与 ${esc(previous.short||previous.name)} 相比</div><h2>进步这件小事，<br>值得认真记一笔。</h2><div class="recap-progress-number">${numeral(progress.change,{prefix:'+'})}<span>个百分点</span></div>${progressBars(before,after)}<p class="recap-phrase">${esc(pick(PHRASES.progress,seed+'progress'))}</p>${note('得分率变化描述本次表现，不直接代表试卷难度变化。')}`));
  }
  if(decline){
    result.push(page('留意一点','attention',`<div class="recap-kicker">${esc(decline.name)} · 一次复盘的起点</div><h2>把没想通的地方，<br>留给下一次突破。</h2><div class="recap-attention-card"><span>得分率较上场下降</span>${numeral(-decline.change)}<span>个百分点</span></div><p class="recap-phrase">${esc(pick(PHRASES.recover,seed+'decline'))}</p>${note('试卷难度和科目满分可能不同。先看看失分来自概念、计算，还是解题步骤。')}`));
  }
  const achievements=sortPills(achItems.filter(x=>x.unlocked&&(x.hist||[]).some(h=>String(h.start_exam_id)===String(eid)||String(h.end_exam_id)===String(eid))));
  if(achievements.length){
    const show=achievements.slice(0,9);
    result.push(page('收下高光','achievements',`<div class="recap-kicker">把努力留下来的方式</div><h2>这些印记，<br>也属于这一场的你。</h2><div class="recap-achievement-count">${numeral(achievements.length,{suffix:'枚'})}<span>本场相关成就</span></div><div class="ach-pills">${show.map(a=>pillHtml(a,{interactive:false,tag:pillTag(a)})).join('')}</div>${achievements.length>show.length?note('另有 '+(achievements.length-show.length)+' 枚，可到「我的成就」查看完整记录。'):''}`));
  }
  const weakest=observation.watch;
  result.push(page('下一小步','next',`<div class="recap-kicker">给下一次，留一个具体的方向</div><h2>先把一件事，<br>做得比上次更扎实。</h2><div class="recap-next-notes"><div><span>先看这里</span><h3>${weakest?esc(weakest.name)+'错题，按失分原因分一分。':'把本场不确定的题，先标出来。'}</h3><p>概念、计算、思路，分别整理，找到最值得先补的一处。</p></div><div><span>也记得保留</span><h3>${ace?esc(subjName(ace))+'的优势，稳稳接住。':'把已经做对的事，继续做好。'}</h3><p>保持自己的节奏，给难点留出可以求助和订正的时间。</p></div></div>`));
  const closing=progress?pick(POEMS.progress,seed+'end'):decline?pick(POEMS.recover,seed+'end'):pick(POEMS.steady,seed+'end');
  result.push(page('写给自己','closing',`<div class="recap-cover-art" aria-hidden="true"><span></span><i></i><b></b></div><div class="recap-closing-content"><div class="recap-kicker">这一页，先写到这里</div><h2>${esc(closing.replace('，','，<br>')).replace('&lt;br&gt;','<br>')}</h2><p class="recap-phrase">${progress?'把这一点进步，慢慢变成自己的底气。':'每一场考试，都是重新出发的机会。'}</p>${chips([ace?subjName(ace)+'有亮点':'认真记录',progress?'看得见的进步':'稳稳向前','下一场继续'])}<span class="recap-signature">${esc(student.name)} · ${esc(exam.short||exam.name)}</span></div>`));
  return result;
}
export function countUp(el){
  const value=Number(el.dataset.v),digits=Number(el.dataset.d||0),pre=el.dataset.pre||'',suf=el.dataset.suf||'';
  if(!Number.isFinite(value))return;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){el.textContent=pre+fmt(value,digits)+suf;return;}
  const start=performance.now(),duration=900;
  function tick(t){if(!el.isConnected)return;const p=Math.min(1,(t-start)/duration);el.textContent=pre+fmt(value*(1-(1-p)**3),digits)+suf;if(p<1)requestAnimationFrame(tick);}
  requestAnimationFrame(tick);
}
export function buildStory(story,dots,html,options={}){
  if(story._cleanup)story._cleanup();
  story.innerHTML=html;story.scrollTop=0;
  const slides=Array.from(story.querySelectorAll('.recap-slide'));
  const host=story.closest('.recap-experience');
  let current=0;
  dots.innerHTML=slides.map((s,i)=>`<button type="button" data-page="${i}" aria-label="第 ${i+1} 页：${esc(s.dataset.chapter)}"${i===0?' aria-current="step"':''}><span></span></button>`).join('');
  function sync(i,silent=false){
    slides.forEach((s,j)=>s.classList.toggle('is-current',i===j));
    current=i;dots.querySelectorAll('button').forEach((b,j)=>{if(i===j)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
    const status=host.querySelector('.recap-page-status');if(status)status.textContent=(i+1)+' / '+slides.length+' · '+slides[i].dataset.chapter;
    const prev=host.querySelector('[data-story-prev]'),next=host.querySelector('[data-story-next]');
    if(prev)prev.disabled=i===0;if(next)next.disabled=i===slides.length-1;
    slides[i].querySelectorAll('.countup:not(.done)').forEach(el=>{el.classList.add('done');countUp(el);});
    if(!silent&&typeof options.onProgress==='function')options.onProgress(i,slides.length);
  }
  function go(i){if(i<0||i>=slides.length)return;story.scrollTo({top:slides[i].offsetTop,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  const onDots=e=>{const b=e.target.closest('[data-page]');if(b)go(Number(b.dataset.page));};dots.addEventListener('click',onDots);
  const prev=host.querySelector('[data-story-prev]'),next=host.querySelector('[data-story-next]');
  const back=()=>go(current-1),forward=()=>go(current+1);if(prev)prev.addEventListener('click',back);if(next)next.addEventListener('click',forward);
  const onKey=e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;if(['ArrowDown','ArrowRight','ArrowUp','ArrowLeft'].includes(e.key)){e.preventDefault();go(current+(['ArrowDown','ArrowRight'].includes(e.key)?1:-1));}};story.addEventListener('keydown',onKey);
  const observer=new IntersectionObserver(entries=>{entries.forEach(en=>{if(en.isIntersecting)sync(slides.indexOf(en.target));});},{root:story,threshold:0.55});slides.forEach(s=>observer.observe(s));
  story._cleanup=()=>{observer.disconnect();dots.removeEventListener('click',onDots);story.removeEventListener('keydown',onKey);if(prev)prev.removeEventListener('click',back);if(next)next.removeEventListener('click',forward);};
  const initial=Number.isInteger(options.initialPage)?Math.max(0,Math.min(options.initialPage,slides.length-1)):0;
  sync(0,initial>0);
  if(initial>0)requestAnimationFrame(()=>{if(story.isConnected)story.scrollTo({top:slides[initial].offsetTop,behavior:'auto'});});
}

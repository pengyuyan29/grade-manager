import {esc, fmt, valid} from './util.js';

// Input is already a percentage (not a numerator). Never display a missing rate as 0%.
export const classRateText = value => valid(value) ? `${fmt(value)}%` : '—';

// The route supplies already-rendered sections; only text parameters are interpolated as text.
export function classReportShell(context, inner) {
  return `<div class="ca-page" data-ca-context="${esc(context)}">${inner}</div>`;
}

export function classStatsTable(title, columns, rows, note = '') {
  return `<div class="ca-full-table twrap" role="region" tabindex="0" aria-label="${esc(title)}"><table>
    <thead><tr>${columns.map((name,i)=>`<th scope="col"${i?'':' class="l"'}>${esc(name)}</th>`).join('')}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns.length}" class="empty">此范围暂无可统计的学科。</td></tr>`}</tbody></table></div>
    ${note?`<p class="hint">${esc(note)}</p>`:''}`;
}

export function classDetailIndex({subjects, students, evidence, exportCard}) {
  const section = (key, number, title, body) => `<section class="report-section ca-group ca-${key}" id="class-${key}" tabindex="-1" aria-labelledby="ca-label-${key}">
    <header class="ca-group-head"><span aria-hidden="true">${number}</span><h2 id="ca-label-${key}">${title}</h2></header>
    <div class="ca-group-body">${body}</div></section>`;
  return `<div class="ca-directory">${section('subjects','02','学科表现',subjects)}${section('students','03','学生表现',students)}${section('evidence','04','详细证据',evidence+exportCard)}</div>`;
}

let dispose;
export function clearClassNavigation(){ dispose?.(); dispose=null; }

// Re-measure the sticky offsets if the toolbar wraps (multi-class teacher, large fonts, rotation).
export function bindClassNavigation(page) {
  clearClassNavigation();
  const nav=page?.querySelector('.report-nav');
  if(!nav)return;
  const top=page.closest('.shell')?.querySelector('.app-topbar, .topwrap');
  const items=[...nav.querySelectorAll('[data-report-jump]')].map(b=>({b,section:page.querySelector('#'+b.dataset.reportJump)})).filter(x=>x.section);
  if(!items.length)return;
  items.forEach(({b})=>b.setAttribute('aria-controls',b.dataset.reportJump));
  let frame=0, selected=null, lastTop=-1, lastHeight=-1;
  function mark(item){
    if(selected===item)return;
    items.forEach(x=>{if(x===item)x.b.setAttribute('aria-current','location');else x.b.removeAttribute('aria-current');});
    selected=item;
  }
  function update(){
    frame=0;
    const topH=top?.offsetHeight||0, navH=nav.offsetHeight;
    if(topH!==lastTop){page.style.setProperty('--ca-top',topH+'px');lastTop=topH;}
    if(navH!==lastHeight){page.style.setProperty('--ca-nav-h',navH+'px');lastHeight=navH;}
    const edge=topH+navH+16;
    // A short final section may be visible without being able to reach the sticky toolbar.
    const focus=items.find(x=>x.section===document.activeElement);
    if(focus){const rect=focus.section.getBoundingClientRect();if(rect.top<window.innerHeight*.65 && rect.bottom>edge){mark(focus);return;}}
    const passed=items.map(x=>({x,y:x.section.getBoundingClientRect().top})).filter(x=>x.y<=edge);
    const last=passed.length?Math.max(...passed.map(x=>x.y)):null;
    const same=passed.filter(x=>Math.abs(x.y-last)<2).map(t=>t.x);
    mark(same.includes(selected)?selected:same[0]||items[0]);
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  const onClick=e=>{const item=items.find(x=>x.b===e.target.closest('button'));if(item)mark(item);};
  nav.addEventListener('click',onClick);window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
  if(top)ro?.observe(top);ro?.observe(nav);update();
  dispose=()=>{ro?.disconnect();window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);nav.removeEventListener('click',onClick);if(frame)cancelAnimationFrame(frame);};
}

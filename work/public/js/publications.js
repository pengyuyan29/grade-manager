import {icon} from './icons.js';
import { api } from './api.js';
import { esc, toast } from './util.js';
const THEME_NAMES={rotate:'按场次轮换',magazine:'成长杂志',cosmos:'星空旅程',journal:'校园手账'};
const STATE_NAMES={open:'开放中',scheduled:'待开放',archived:'已归档',revoked:'已撤回',superseded:'已被新版替代'};
const localTime=(ms)=>new Date(ms+8*3600000).toISOString().slice(0,16);
const formatTime=(text)=>new Date(text).toLocaleString('zh-CN',{timeZone:'Asia/Hong_Kong',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
export async function publicationView({classId,exams,className,onChanged,onPreview}) {
  if(!classId)return {html:'<div class="card"><div class="empty">先创建或选择一个班级。</div></div>',bind:()=>{}};
  const result=await api.publications(classId);
  const records=result.publications;
  const available=exams.filter(e=>(e.class_ids||[]).map(Number).includes(Number(classId)));
  const latest=available[available.length-1];
  const options=Object.entries(THEME_NAMES).map(([key,label])=>`<option value="${key}">${label}</option>`).join('');
  const html=`<header class="publication-intro"><h2>回顾发布</h2></header>
    <div class="grid c2 publication-grid"><section class="card"><h3>开放考试回顾 <span class="tag">${esc(className||'本班')}</span></h3>
      <form id="publicationForm"><fieldset class="publication-exams"><legend>选择场次</legend>${available.length?available.map(e=>`<label><input type="checkbox" name="exam_id" value="${e.id}"${latest&&e.id===latest.id?' checked':''}><span>${esc(e.name)}<small>${esc(e.term||'')}${latest&&e.id===latest.id?' · 当前最新':''}</small></span></label>`).join(''):'<div class="empty">当前班级还没有考试。</div>'}</fieldset>
      <div class="row-fields"><div class="field"><label for="publishStart">开始时间（UTC+8）</label><input id="publishStart" type="datetime-local" required value="${localTime(Date.now())}"></div><div class="field"><label for="publishEnd">结束时间（UTC+8）</label><input id="publishEnd" type="datetime-local" required value="${localTime(Date.now()+7*86400000)}"></div></div>
      <div class="field"><label for="publishTheme">默认回顾主题</label><select id="publishTheme">${options}</select></div>
      <div class="publication-actions"><button type="submit" class="btn primary"${available.length?'':' disabled'}>保存快照并发布回顾</button><button type="button" class="btn" id="quickPublish"${latest?'':' disabled'}>最新一场 · 开放 7 天</button></div></form></section>
    <section class="card"><h3>发布档案 <span class="tag">${records.length} 份</span></h3><div class="publication-records">${records.length?records.map(r=>`<article class="publication-record"><div><span class="publication-state ${r.status}">${STATE_NAMES[r.status]}</span><b>${r.exams.map(e=>esc(e.name)).join(' · ')}</b><p>${formatTime(r.starts_at)} — ${formatTime(r.ends_at)} · ${THEME_NAMES[r.theme]} · ${r.students} 名学生</p><small>版本 #${r.id} · ${esc(r.actor)}${r.current_exam_ids.length&&r.current_exam_ids.length<r.exam_ids.length?' · 部分场次已有新版':''}</small></div><div class="publication-record-actions"><button class="btn small icon-only" data-preview="${r.id}" aria-label="预览留档" title="预览留档">${icon('search')}</button><button class="btn small icon-only" data-reopen="${r.id}" aria-label="再次开放" title="再次开放">${icon('clock')}</button>${['open','scheduled'].includes(r.status)?`<button class="btn small ghost icon-only" data-revoke="${r.id}" aria-label="撤回" title="撤回">${icon('undo')}</button>`:''}</div></article>`).join(''):'<div class="empty">暂无发布记录</div>'}</div></section></div>`;
  function bind() {
    const form=document.getElementById('publicationForm');
    async function publish(quick=false) {
      const ids=quick?[latest.id]:Array.from(form.querySelectorAll('[name=exam_id]:checked')).map(el=>Number(el.value));
      if(!ids.length){toast('请至少选择一场考试','err');return;}
      let start,end;
      try {start=quick?new Date().toISOString():new Date(form.querySelector('#publishStart').value+'+08:00').toISOString();end=quick?new Date(Date.now()+7*86400000).toISOString():new Date(form.querySelector('#publishEnd').value+'+08:00').toISOString();}
      catch(e){toast('请填写完整的开始和结束时间','err');return;}
      const buttons=form.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
      try {await api.publish({class_id:classId,exam_ids:ids,starts_at:start,ends_at:end,theme:form.querySelector('#publishTheme').value});toast(Date.parse(start)>Date.now()?'定时发布已安排，成绩快照已留档':'考试回顾已向学生开放，快照已留档','ok');onChanged();}
      catch(e){toast(e.message,'err');buttons.forEach(b=>b.disabled=false);}
    }
    form.addEventListener('submit',e=>{e.preventDefault();publish(false);});
    document.getElementById('quickPublish').addEventListener('click',()=>publish(true));
    document.querySelectorAll('[data-preview]').forEach(b=>b.addEventListener('click',()=>onPreview(Number(b.dataset.preview))));
    document.querySelectorAll('[data-revoke]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;try{await api.revokePublication(b.dataset.revoke);toast('已撤回该回顾，成绩查询不受影响','ok');onChanged();}catch(e){toast(e.message,'err');b.disabled=false;}}));
    document.querySelectorAll('[data-reopen]').forEach(b=>b.addEventListener('click',()=>{
      const row=records.find(r=>r.id===Number(b.dataset.reopen));
      form.querySelectorAll('[name=exam_id]').forEach(el=>el.checked=row.exam_ids.includes(Number(el.value)));
      form.querySelector('#publishStart').value=localTime(Date.now());form.querySelector('#publishEnd').value=localTime(Date.now()+7*86400000);form.querySelector('#publishTheme').value=row.theme;
      form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      toast('已填入场次与时间，确认后点击发布；新版本将使用当前成绩。');
    }));
  }
  return {html,bind};
}

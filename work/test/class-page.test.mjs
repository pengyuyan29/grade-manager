import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classRateText,classReportShell,classStatsTable,classDetailIndex,bindClassNavigation,clearClassNavigation} from '../public/js/class-page.js';

test('弹窗说明保留百分数单位和真实零分，不给缺失值追加百分号',()=>{
  assert.equal(classRateText(0),'0%');assert.equal(classRateText(68.25),'68.3%');assert.equal(classRateText(null),'—');
});

test('范围只作转义后的文本，明细用表头及主动滚动区域，空数据不显示零',()=>{
  const html=classReportShell('甲 & 乙 · <月考> "',classStatsTable('科目 <表>',['学科','<满分>'],'','缺科 ≠ 0'));
  assert.match(html,/data-ca-context="甲 &amp; 乙 · &lt;月考&gt; &quot;"/);
  assert.match(html,/aria-label="科目 &lt;表&gt;"/);assert.match(html,/scope="col">&lt;满分&gt;/);
  assert.match(html,/colspan="2"/);assert.match(html,/暂无可统计的学科/);assert.doesNotMatch(html,/<月考>|NaN|undefined/);
});
test('补充区域有稳定锚点，各自命名且不重复，导出与证据同属所选范围',()=>{
  const html=classDetailIndex({subjects:'SUBS',students:'BOARD',evidence:'PROOF',exportCard:'EXPORT'});
  for(const key of ['subjects','students','evidence']){
    assert.equal(html.split(`id="class-${key}"`).length,2);assert.match(html,new RegExp(`aria-labelledby="ca-label-${key}"`));
  }
  assert.ok(html.indexOf('SUBS')<html.indexOf('BOARD'));assert.ok(html.indexOf('BOARD')<html.indexOf('PROOF'));assert.ok(html.includes('PROOFEXPORT'));
});
test('无报告或无导航不绑定全局事件，可重复清理',()=>{
  bindClassNavigation(null);bindClassNavigation({querySelector:()=>null});clearClassNavigation();clearClassNavigation();
});

test('吸顶导航随顶栏高度调整，短的末段可选中，清理后不再监听上一班级',t=>{
  const saved=new Map(),swap=(k,v)=>{saved.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});};
  t.after(()=>{clearClassNavigation();for(const [k,d] of saved){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}});
  const handlers=new Map(),navEvents=new Map(),frames=new Map(),props=new Map();let seq=0,observer;
  swap('window',{innerHeight:844,addEventListener:(k,v)=>handlers.set(k,v),removeEventListener:k=>handlers.delete(k)});
  swap('document',{activeElement:null});swap('requestAnimationFrame',fn=>{frames.set(++seq,fn);return seq;});swap('cancelAnimationFrame',id=>frames.delete(id));
  swap('ResizeObserver',class{constructor(fn){this.notify=fn;observer=this;}observe(){}disconnect(){this.off=true;}});
  const labels=['overview','subjects','students','evidence'];const sections=labels.map((_,i)=>({y:100+i*300,getBoundingClientRect(){return {top:this.y,bottom:this.y+240};}}));
  const buttons=labels.map(x=>({dataset:{reportJump:'class-'+x},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}}));
  const nav={offsetHeight:49,querySelectorAll:()=>buttons,addEventListener:(k,v)=>navEvents.set(k,v),removeEventListener:k=>navEvents.delete(k)},top={offsetHeight:60};
  const page={querySelector:s=>s==='.report-nav'?nav:sections[labels.indexOf(s.replace('#class-',''))],closest:()=>({querySelector:()=>top}),style:{setProperty:(k,v)=>props.set(k,v)}};
  bindClassNavigation(page);assert.equal(props.get('--ca-top'),'60px');assert.equal(buttons[0]['aria-current'],'location');
  top.offsetHeight=74;document.activeElement=sections[3];sections[3].y=245;observer.notify();const entry=[...frames][0];frames.delete(entry[0]);entry[1]();assert.equal(props.get('--ca-top'),'74px');assert.equal(buttons[3]['aria-current'],'location');assert.equal(buttons[0]['aria-current'],undefined);
  navEvents.get('click')({target:{closest:()=>buttons[1]}});assert.equal(buttons[1]['aria-current'],'location');handlers.get('scroll')();
  clearClassNavigation();assert.equal(observer.off,true);assert.equal(navEvents.size,0);assert.equal(handlers.size,0);assert.equal(frames.size,0);
});

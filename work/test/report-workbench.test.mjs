import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setData} from '../public/js/analysis.js';
import {classHighlights,personalHighlights} from '../public/js/report-ui.js';
import {bindWorkbench,classObservations,reportHeading} from '../public/js/report-workbench.js';

const sx={name:'数学',full:100},yy={name:'英语',full:100};
const exam=(id,subjects)=>({id,name:`考试${id}`,class_ids:[1],subjects,total_full:Object.values(subjects).reduce((n,s)=>n+s.full,0)});
const old=exam(1,{sx}),now=exam(2,{sx:{...sx,full:150},yy});
const rec=(sx,yy=null)=>({subs:{sx:{s:sx},yy:{s:yy}},total:{s:(sx??0)+(yy??0)}});
const people=[{id:1,class_id:1,exams:{1:rec(0),2:rec(30,70)}},{id:2,class_id:1,exams:{1:rec(80),2:rec(90,65)}},{id:3,class_id:1,exams:{2:rec(150,null)}}];

test('教师两根对照条的分母相同；只参加本次的学生不计入配对均值',()=>{
  const [math,english]=classObservations(people,[now],old);
  assert.deepEqual(math.bars,[['考试1',40],['考试2',40]]);assert.equal(math.n,2);assert.equal(math.sample,3);
  assert.equal(math.change,0);assert.match(math.facts[1][1],/1 \/ 0 \/ 1/);
  assert.deepEqual(english.bars,[['考试2',67.5]]);assert.equal(english.change,null);
  assert.equal(classObservations(people,[old],now).length,1);
});
test('教师区间各科按实际开考范围对照；无共同样本不画假趋势',()=>{
  const third=exam(3,{yy}),p=[{class_id:1,exams:{1:rec(95),2:rec(null,0)}},{class_id:1,exams:{2:rec(0,null),3:rec(null,80)}}];
  const [math,english]=classObservations(p,[old,now,third]);
  assert.deepEqual(math.bars,[['考试2',0]]);assert.equal(math.change,null);
  assert.deepEqual(english.bars,[['考试3',80]]);assert.equal(english.n,0);
});
test('个人区间不冒充最近一场；空分不补零，只有学生本人入口才提供个人复盘',()=>{
  setData({exams:[old,now],students:people});const student=people[0];
  const range=personalHighlights(student,now,[old,now],false,{canReview:true});
  assert.match(range,/数学区间平均得分率/);assert.match(range,/2 场有本人该科成绩/);assert.match(range,/去考后复盘/);
  assert.doesNotMatch(range,/本场班均|data-paper-exam/);
  const empty=personalHighlights({id:4,exams:{}},now,[now],true);
  assert.match(empty,/暂无完整总分/);assert.doesNotMatch(empty,/data-rw-select|去考后复盘/);
});
test('真实报告中保留筛选控件、标识与按考试筛选试卷；不混入原型场次或角色切换',()=>{
  const weird=exam(3,{sx:{name:'A & B <科>',full:100}}),student={id:1,class_id:1,exams:{3:rec(0)}};
  setData({exams:[weird],students:[student]});
  const html=classHighlights({students:[student]},[weird]);
  assert.match(html,/A &amp; B &lt;科&gt;/);assert.doesNotMatch(html,/<科>|示例一班|秋季阶段考|NaN|undefined/);
  assert.match(html,/data-paper-exam="3"/);assert.match(html,/aria-pressed="true" aria-controls="rw-class-0"/);
  assert.match(reportHeading('班级讲评','A & B','<select id="scopeSel"></select>'),/A &amp; B/);
});
test('绑定可重复调用；点击另一科只切换本工作台，保留键盘焦点并播报',()=>{
  const button=()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]}});
  const buttons=[button(),button()];buttons[0].attrs['aria-pressed']='true';
  const panels=['数学','英语'].map((name,i)=>({hidden:!!i,getAttribute:()=>name+'观察'}));
  const live={};let handler=null,binds=0;
  const root={querySelectorAll:q=>q==='[data-rw-select]'?buttons:panels,querySelector:()=>live,addEventListener(_,f){binds++;handler=f},clientWidth:390};
  bindWorkbench(root);bindWorkbench(root);assert.equal(binds,1);
  handler({target:{closest:()=>buttons[1]},detail:0});assert.deepEqual(panels.map(p=>p.hidden),[true,false]);assert.equal(buttons[0].attrs['aria-pressed'],'false');assert.match(live.textContent,/英语/);
  handler({target:{closest:()=>null},detail:1});assert.deepEqual(panels.map(p=>p.hidden),[true,false]);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../public/js/analysis.js';
import {pairedTotalChange, previousExamFor, totalRateFor} from '../public/js/analysis-metrics.js';
import {personalHighlights, classHighlights} from '../public/js/report-ui.js';
import {examStory} from '../public/js/recap-stories.js';

const subjects={sx:{name:'数学',full:150},yy:{name:'英语',full:100}};
const exam=(id,date,extra={})=>({id,date,order_index:id,name:'考试'+id,short:'场'+id,class_ids:[1],subjects,total_full:250,...extra});
function rec(math,english,rank=1) {
  return {subs:{sx:{s:math,cr:rank},yy:{s:english,cr:rank}},total:{s:[math,english].filter(Number.isFinite).reduce((a,b)=>a+b,0),cr:rank,gr:rank}};
}
const pupil=(id,exams)=>({id,name:'同学'+id,class_id:1,exams});
const d1=exam(1,'2026-09-01'),d2=exam(2,'2026-10-01'),d3=exam(3,'2026-11-01');

test('区间学科按本人有效场次统计；同一班的两位学生不共用一份诊断',()=>{
  const a=pupil(1,{1:rec(135,20),2:rec(135,20)}), b=pupil(2,{1:rec(15,95),2:rec(15,95)});
  A.setData({exams:[d1,d2],students:[a,b]});
  const report=A.rangeSelfSummary(a,[d1,d2]);
  assert.match(report,/得分率最高 <b>数学<\/b>（90%，2 场有成绩）/);
  assert.match(A.rangeSelfSummary(b,[d1,d2]),/得分率最高 <b>英语<\/b>（95%，2 场有成绩）/);
  A.setData({exams:[d1,d2],students:[a]});
  assert.equal(A.rangeSelfSummary(a,[d1,d2]),report);
});

test('完整的零分进入分布；部分录入只用于单科，不污染班均、个人均值或配对比较',()=>{
  const a=pupil(1,{1:rec(0,0),2:rec(75,50)}), b=pupil(2,{1:rec(120,null),2:rec(150,100)});
  const before=JSON.stringify(b);
  A.setData({exams:[d1,d2],students:[a,b]});
  assert.equal(totalRateFor(d1,b.exams[1]),null);
  assert.deepEqual(A.totalRates(1),[0]); assert.deepEqual(A.completeTotalScores(1),[0]);
  assert.deepEqual(A.examAvgRate(d1),{n:1,avg:0,max:0,min:0});
  assert.equal(A.rangeStudent(b,[d1,d2]).avgRate,100);
  assert.deepEqual(pairedTotalChange([a,b],d1,d2),{n:1,up:1,flat:0,down:0,change:50});
  assert.equal(A.personalSubjects(b,[d1]).rows[0].own,80);
  assert.match(A.diagnose(b,[d2],{baselineExams:[d1,d2]}),/至少一场没有完整总分/);
  assert.equal(JSON.stringify(b),before);
});

test('满分不同但得分率相同，差距是 0 个百分点，不是 40 分',()=>{
  const a=pupil(1,{1:rec(120,80)}); A.setData({exams:[d1],students:[a]});
  const html=A.diagnose(a,[d1]); assert.match(html,/相差 0 个百分点/);
  assert.equal(A.personalSubjects(a,[d1]).watch,null);
});

test('单场可显式使用本人较早的同科记录；补录顺序、同日、未来和空范围不会串场',()=>{
  const earlier=exam(8,'2026-09-22'),other=exam(9,'2026-09-30',{subjects:{wl:{name:'物理',full:100}},total_full:100});
  const same=exam(4,d2.date), undated=exam(5,'');
  const history=[d2,d3,other,same,undated,d1,earlier];
  const a=pupil(1,{1:rec(40,50),2:rec(100,70),3:rec(110,90),4:rec(100,65),5:rec(10,10),8:rec(90,65),9:{subs:{wl:{s:60}},total:{s:60}}});
  A.setData({exams:history,students:[a]});
  assert.equal(previousExamFor(a,d2,history)?.id,8);
  assert.match(A.diagnose(a,[d2],{baselineExams:history}),/与 考试8 对照/);
  assert.match(A.termSummary(a,[d2],{baselineExams:history}),/对照 考试8/);
  assert.doesNotMatch(A.diagnose(a,[d2]),/考试8/);
  assert.deepEqual(A.studentExams(a,[]),[]);
  assert.doesNotMatch(examStory(a,2,[d2]).join(''),/考试8|场8|与开放范围内上场相比/);
  assert.deepEqual(examStory(a,2,[]),[]);
  assert.equal(previousExamFor(a,undated,[d2,undated])?.id,2);
});

test('单场各页使用相同的同场班均差；班均样本不足则全科一起回退',()=>{
  const a=pupil(1,{1:rec(120,70)}), stats={1:{subs:{sx:{n:10,avg:135},yy:{n:10,avg:50}}}};
  A.setData({exams:[d1],students:[a],classStats:stats});
  const observation=A.personalSubjects(a,[d1]); assert.equal(observation.basis,'class-gap');
  assert.equal(observation.best.key,'yy');assert.equal(observation.watch.key,'sx');
  assert.match(A.diagnose(a,[d1]),/高于班均最多 <b>英语/);
  assert.match(personalHighlights(a,d1,[d1],true),/先回看数学/);
  assert.match(examStory(a,1,[d1]).join(''),/数学错题/);
  A.setData({exams:[d1],students:[a],classStats:{1:{subs:{...stats[1].subs,yy:{avg:50,n:1}}}}});
  assert.equal(A.personalSubjects(a,[d1]).basis,'own-rate');assert.equal(A.personalSubjects(a,[d1]).best.key,'sx');
});

test('总分不可比时仍显示共同单科，按有效人数和百分点描述，不推断难度',()=>{
  const later=exam(2,d2.date,{subjects:{sx:subjects.sx},total_full:150});
  const a=pupil(1,{1:rec(30,null),2:rec(33,null)});
  A.setData({exams:[d1,later],students:[a]});
  const block=A.subjectSweep([d1,later]);assert.match(block,/科目组成不同，不比较总分/);
  assert.match(block,/共同样本 1 人，平均变化 \+2 个百分点；上升 1 人/);
  assert.match(block,/英语<\/b>：范围内只考一场/); assert.doesNotMatch(block,/内卷加剧|试卷偏难/);
  assert.match(classHighlights(A.getState(),[d1,later]),/两场科目组成不同/);
});

test('名次离散度用各科自己的有效人数；不足三科不下结论',()=>{
  const e=exam(1,d1.date,{subjects:{a:{full:100},b:{full:100},c:{full:100},d:{full:100}}});
  const s=pupil(1,{1:{subs:{a:{s:50,cr:6},b:{s:50,cr:11},c:{s:50,cr:16},d:{s:null,cr:null}}}});
  const subs={a:{n:11},b:{n:21},c:{n:31},d:{n:1}};
  A.setData({exams:[e],students:[s],classStats:{1:{subs}}}); assert.equal(A.rankDispersion(1,s),0);
  assert.equal(A.rankDispersion(1,pupil(2,{1:{subs:{a:{s:0,cr:11},b:{s:50,cr:11}}}})),null);
});

test('整场无记录时，个人得分率图和名次图都不跨过断点',()=>{
  const a=pupil(1,{1:rec(120,60,3),3:rec(100,80,2)});
  A.setData({exams:[d1,d2,d3],students:[a]});
  for(const html of [A.trendLines(a,'sx',[d1,d2,d3]),A.rankTrend(a,[d1,d2,d3]),A.rangeClassTrend([d1,d2,d3])]) {
    assert.match(html,/场2/); assert.doesNotMatch(html,/class="ck-line"/); assert.doesNotMatch(html,/NaN|undefined/);
  }
});

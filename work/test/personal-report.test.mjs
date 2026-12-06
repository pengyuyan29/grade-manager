import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setData} from '../public/js/analysis.js';
import {personalClassReference, personalReportModel, renderPersonalReport, personalReportTrend} from '../public/js/personal-report.js';

const exam=(id,full=100)=>({id,name:'考试'+id,short:'场'+id,order_index:id,class_ids:[1],subjects:{math:{name:'数学',full}},total_full:full});
const rec=(score,total=score)=>({subs:{math:{s:score}},total:{s:total,cr:2,gr:12}});
const first=exam(1),gap=exam(2),last=exam(3);
const student={id:1,name:'本人',class_id:1,exams:{1:rec(0),3:rec(80)}};

test('个人报告保留零分、缺失断点和全部历史，区间只聚合有效成绩',()=>{
  setData({exams:[first,gap,last],students:[student]});
  const single=personalReportModel(student,last,[last],true,[first,gap,last]);
  const range=personalReportModel(student,last,[first,last],false,[first,gap,last]);
  assert.deepEqual(single.series[0].points.map(point=>point.own),[0,null,80]);
  assert.deepEqual(single.series,range.series);
  assert.equal(single.summary[0].value,'80');
  assert.equal(range.summary[0].value,'40');
  assert.equal(single.history[0].rate,0);
  assert.equal(single.history[1].rate,null);
  const svg=personalReportTrend(single.series[0]);
  assert.doesNotMatch(svg,/class="pa-line"/);
  assert.match(svg,/0 至 100%/);
});

test('学生班均只引用已授权的完整总分汇总，不将本人或旧小计均值作为班均',()=>{
  setData({exams:[last],students:[student],classStats:{3:{takers:44,total:{avg:99,n:44}}}});
  assert.equal(personalClassReference(last),null);
  setData({exams:[last],students:[student],classStats:{3:{score_groups:{total:{n:40,avg:65}}}}});
  assert.equal(personalClassReference(last),65);
  assert.equal(personalReportModel(student,last,[last],true).series[0].points[0].reference,65);
  setData({exams:[last],students:[student],classStats:{3:{score_groups:{total:{n:1,avg:80}}}}});
  assert.equal(personalClassReference(last),null);
});

test('科目或满分变化时不展示虚构的升分和名次对照',()=>{
  const different=exam(3,200),learner={...student,exams:{1:rec(50),3:rec(100)}};
  setData({exams:[first,different],students:[learner]});
  const model=personalReportModel(learner,different,[different],true,[first,different]);
  assert.equal(model.summary[0].note.change,undefined);
  assert.equal(model.summary[3].note.change,0);
  const changedSubjects={...different,subjects:{eng:{name:'英语',full:200}}};
  const changed={...learner,exams:{1:rec(50),3:{subs:{eng:{s:100}},total:{s:100,cr:1,gr:1}}}};
  setData({exams:[first,changedSubjects],students:[changed]});
  const next=personalReportModel(changed,changedSubjects,[changedSubjects],true,[first,changedSubjects]);
  assert.equal(next.summary[1].note.change,undefined);
});

test('部分录入显示原始科目和考试记录，摘要不生成完整总分或名次',()=>{
  const partialExam={...last,subjects:{math:{name:'数学',full:100},eng:{name:'英语',full:100}},total_full:200};
  const learner={...student,exams:{3:{subs:{math:{s:0}},total:{s:0,cr:1,gr:1}}}};
  setData({exams:[partialExam],students:[learner]});
  const model=personalReportModel(learner,partialExam,[partialExam],true);
  assert.deepEqual(model.summary.map(item=>item.value),['—','—','—','—']);
  assert.deepEqual(model.subjects.map(item=>item.own),[0,null]);
  assert.equal(model.history[0].score,0);
  assert.match(renderPersonalReport(model),/部分录入/);
});

test('个人报告转义考试及学科名称，空数据没有无效数值',()=>{
  const hostile={...last,name:'<img src=x onerror=alert(1)>',subjects:{math:{name:'<script>数学</script>',full:100}}};
  setData({exams:[hostile],students:[student]});
  const model=personalReportModel(student,hostile,[hostile],true);
  const html=renderPersonalReport(model);
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/<img|<script>|NaN|undefined/);
  const empty={...student,exams:{}};
  const absent=renderPersonalReport(personalReportModel(empty,hostile,[hostile],true));
  assert.match(absent,/暂无成绩|暂无完整总分/);
  assert.doesNotMatch(absent,/NaN|undefined/);
});

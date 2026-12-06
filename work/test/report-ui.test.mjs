import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setData} from '../public/js/analysis.js';
import {subjectFocus,pairedChange,rankChanges,rankedForExam,examCoverage,personalHighlights,classHighlights} from '../public/js/report-ui.js';
const first={id:1,name:'前场',class_ids:[1],subjects:{a:{name:'甲科',full:100}},total_full:100};
const last={id:2,name:'本场',class_ids:[1],subjects:{a:{name:'甲科',full:200},b:{name:'乙科',full:100}},total_full:300};
test('单场总分榜按选中考试排序，零分在缺考前，不沿用最新考试顺序',()=>{
  const students=[{id:1,name:'甲',exams:{1:{total:{s:40}},2:{total:{s:250}}}},{id:2,name:'乙',exams:{1:{total:{s:90}},2:{total:{s:150}}}},{id:3,name:'丙',exams:{1:{total:{s:0}}}},{id:4,name:'丁',exams:{}}];
  assert.deepEqual(rankedForExam(students,first).map(s=>s.id),[2,1,3,4]);
  assert.deepEqual(rankedForExam(students,last).map(s=>s.id),[1,2,3,4]);
});
test('名次变化只取两场有效名次，同名学生保留各自记录',()=>{
  const students=[{id:1,name:'同名',exams:{1:{total:{gr:10}},2:{total:{gr:8}}}},{id:2,name:'同名',exams:{1:{total:{gr:15}},2:{total:{gr:9}}}},{id:3,name:'缺名次',exams:{1:{total:{gr:20}},2:{total:{gr:null}}}}];
  assert.deepEqual(rankChanges(students,first,last).map(x=>[x.id,x.v]),[[2,6],[1,2]]);
});
test('共同参考变化按满分折算，零分有效，缺考不补零',()=>{
  const comparable={...last,subjects:{a:{name:'甲科',full:300}}};
  const record=s=>({total:{s},subs:{a:{s}}});
  const students=[{exams:{1:record(0),2:record(30)}},{exams:{1:record(80),2:record(180)}},{exams:{2:record(300)}}];
  assert.deepEqual(pairedChange(students,first,comparable),{n:2,change:-5,up:1,down:1,flat:0});
  assert.deepEqual(pairedChange(students,first,last),{n:0,change:null,up:0,down:0,flat:0}); // 科目组成变化，不比较总分。
  assert.equal(pairedChange(students,last,last).change,null);
});
test('录入覆盖区分完整、部分、无记录，包含零分并排除他班',()=>{
  const students=[{class_id:1,exams:{2:{total:{s:0},subs:{a:{s:0},b:{s:0}}}}},{class_id:1,exams:{2:{subs:{a:{s:40}}}}},{class_id:1,exams:{}},{class_id:2,exams:{2:{total:{s:300},subs:{a:{s:200},b:{s:100}}}}}];
  assert.deepEqual(examCoverage(last,students),{eligible:3,complete:1,partial:1,total:1,missing:1});
});
test('学科观察使用百分点而非原始分差，选中场次缺考时不回退旧成绩',()=>{
  const student={name:'本人',exams:{1:{total:{s:80},subs:{a:{s:80}}},2:{total:{s:180},subs:{a:{s:120},b:{s:60}}}}};
  setData({exams:[first,last],students:[student],classStats:{2:{subs:{a:{avg:100,n:20},b:{avg:70,n:20}}}}});
  const rows=subjectFocus(student,last);assert.equal(rows[0].gap,10);assert.equal(rows[1].gap,-10);
  const html=personalHighlights(student,last,[last],true);assert.match(html,/10 个百分点/);assert.match(html,/甲科/);assert.match(html,/乙科/);
  const absent={name:'缺考',exams:{1:student.exams[1]}};assert.equal(subjectFocus(absent,last).length,0);assert.match(personalHighlights(absent,last,[last],true),/暂无完整总分/);
});


test('report entry points pass historical exams separately from selected statistics',()=>{
  const student={class_id:1,name:'本人',exams:{1:{total:{s:80},subs:{a:{s:80}}},2:{total:{s:180},subs:{a:{s:120},b:{s:60}}}}};
  const history=[first,last], st={exams:history,students:[student]};
  setData(st);
  const decode=text=>text.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&#39;',"'").replaceAll('&amp;','&');
  const klass=classHighlights(st,[last],first);
  const model=JSON.parse(decode(klass.match(/data-cc-model="([^"]+)"/)[1]));
  assert.equal(model.columns.length,1);
  assert.equal(model.history.columns.length,2);
  const person=personalHighlights(student,last,[last],true,{historyExams:history});
  const series=JSON.parse(decode(person.match(/data-dashboard-series="([^"]+)"/)[1])).series;
  assert.equal(series[0].points.length,2);
  assert.match(person,/本次总分/);
  assert.doesNotMatch(person,/跟随上方范围|跨场走势可切换/);
});

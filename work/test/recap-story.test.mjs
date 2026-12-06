import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setData} from '../public/js/analysis.js';
import {examStory,themeFor} from '../public/js/recap-stories.js';
const exams=[{id:1,name:'上次考试',short:'上次',order_index:1,class_ids:[1],subjects:{sx:{name:'数学',full:100},yy:{name:'英语',full:100}},total_full:200},{id:2,name:'本场考试',short:'本场',order_index:2,class_ids:[1],subjects:{sx:{name:'数学',full:100},yy:{name:'英语',full:100}},total_full:200}];
const student={id:1,name:'测试同学',class_id:1,exams:{1:{subs:{sx:{s:50,cr:4},yy:{s:80,cr:2}},total:{s:130,cr:3,gr:30}},2:{subs:{sx:{s:70,cr:1},yy:{s:60,cr:4}},total:{s:130,cr:2,gr:20}}}};
test('单科第一不会写成总分第一，变化单位为百分点',()=>{
  setData({exams,students:[student]});const html=examStory(student,2,exams).join('');
  assert.match(html,/单科班级第一/);assert.match(html,/总分班级第 2 名/);assert.doesNotMatch(html,/总分班级第 1 名/);
  assert.match(html,/个百分点/);assert.doesNotMatch(html,/NaN|undefined/);
});
test('仅开放本场时回顾不会引用其他考试作为比较基准',()=>{
  setData({exams,students:[student]});const html=examStory(student,2,[exams[1]]).join('');
  assert.doesNotMatch(html,/上次考试|与 上次 相比/);assert.match(html,/当前范围内只有本场记录/);
});
test('三种主题可指定或按场次轮换；缺考仅返回真实缺考说明',()=>{
  assert.deepEqual([1,2,3].map(id=>themeFor('rotate',{id})),['magazine','cosmos','journal']);
  assert.equal(themeFor('journal',{id:2}),'journal');
  setData({exams,students:[{...student,exams:{}}]});const result=examStory({...student,exams:{}},2,exams);
  assert.equal(result.length,2);assert.match(result.join(''),/本场没有成绩数据/);assert.doesNotMatch(result.join(''),/单科班级第一/);
});

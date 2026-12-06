'use strict';
const {test, after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gm-ach-trend-'));
process.env.DATA_DIR=dir;
const {evaluateClass}=require('../lib/achievement');
after(()=>fs.rmSync(dir,{recursive:true,force:true}));

function trend(matrix) {
  const students=matrix.map((_,i)=>({id:i+1,class_id:1,name:'测试'+(i+1)}));
  const exams=matrix[0].map((_,i)=>({id:i+1,order_index:i+1,class_ids:[1],subjects:{a:{full:100}},total_full:100}));
  const scores=matrix.flatMap((values,i)=>values.flatMap((s,j)=>s===null?[]:[{exam_id:j+1,student_id:i+1,subs:{a:{s}},total:{s}}]));
  return evaluateClass(1,{students,exams,scores}).students[0].items.find(x=>x.id==='cls_up');
}
test('班级上扬须连续两次上升；一次上升只记录一半进度',()=>{
  for (const [sequence,expected] of [[[0,2],1],[[50,52,50,52],1],[[50,52,52,55],1],[[50,null,55],0],[[0,1,2],2]]) {
    const a=trend([sequence,sequence,sequence]);assert.equal(a.value,expected);assert.equal(a.unlocked,expected===2);assert.equal(a.progress,expected*50);
  }
});
test('两对考试各自上升，但不是同一批人，不授予三场连续上升',()=>{
  const first=[50,55,null],second=[null,60,65];
  const a=trend([first,first,first,second,second,second]);assert.equal(a.unlocked,false);assert.equal(a.value,1);
  assert.equal(trend([[50,60,70],[50,60,70]]).unlocked,false);
});

'use strict';
const {test,beforeEach,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const {spawn}=require('child_process');
process.env.DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'grade-publications-'));
const store=require('../lib/store'),api=require('../lib/api'),pub=require('../lib/publications'),auth=require('../lib/auth');
const admin={id:1,role:'admin',username:'admin'},teacher={id:2,role:'teacher',username:'teacher'},student={id:3,role:'student',username:'student',student_id:1};
function fixture(){return {settings:{secret_key:'fixture-signing-key'},counters:{users:4,students:3,classes:2,exams:2,scores:5},users:[admin,teacher,student,{id:4,role:'teacher',username:'other'}],
  classes:[{id:1,name:'本班',teacher_ids:[2]},{id:2,name:'其他班',teacher_ids:[4]}],
  students:[{id:1,name:'自己',sno:'001',class_id:1},{id:2,name:'同班他人',sno:'002',class_id:1},{id:3,name:'其他班学生',sno:'003',class_id:2}],
  exams:[{id:1,name:'历史测验',short:'历史',order_index:1,class_ids:[1,2],subjects:{sx:{name:'数学',full:100}},total_full:100},{id:2,name:'本次测验',short:'本次',order_index:2,class_ids:[1],subjects:{sx:{name:'数学',full:100}},total_full:100}],
  scores:[{id:1,exam_id:1,student_id:1,subs:{sx:{s:50,cr:2,gr:10}},total:{s:50,cr:2,gr:10},extra:{hidden_exam:'隐藏历史'}},{id:2,exam_id:2,student_id:1,subs:{sx:{s:80,cr:1,gr:4}},total:{s:80,cr:1,gr:4},extra:{hidden_exam:'隐藏历史'}},{id:3,exam_id:1,student_id:2,subs:{sx:{s:70}},total:{s:70}},{id:4,exam_id:2,student_id:2,subs:{sx:{s:60}},total:{s:60}},{id:5,exam_id:1,student_id:3,subs:{sx:{s:90}},total:{s:90}}]};}
function call(method,url,body={},user=student){const parsed=new URL(url,'http://test');const r=api.routes.find(r=>r.method===method&&r.re.test(parsed.pathname));assert.ok(r,url);return r.handler({user,body,query:Object.fromEntries(parsed.searchParams),params:r.re.exec(parsed.pathname).slice(1),req:{headers:{}},token:null});}
function publish(ids=[2],user=teacher,extra={}){return call('POST','/api/publications',{class_id:1,exam_ids:ids,ends_at:new Date(Date.now()+3600000).toISOString(),...extra},user).publication;}
beforeEach(()=>store.replaceAll(fixture()));after(()=>store.saveSync());
const grades=()=>call('GET','/api/dataset');
const recap=()=>call('GET','/api/recap/dataset');
test('无需发布即可查看本人全部成绩、考试列表、导出和成就；回顾默认关闭',()=>{
  assert.deepEqual(grades().exams.map(e=>e.id),[1,2]);
  assert.deepEqual(Object.keys(grades().students[0].exams),['1','2']);
  assert.equal(call('GET','/api/bootstrap').exams.length,2);
  assert.equal(call('GET','/api/classes').classes[0].exams,2);
  assert.equal(call('GET','/api/exams').exams.length,2);
  assert.equal(call('GET','/api/exams/1/scores').rows[0].total.s,50);
  assert.match(call('GET','/api/export?class_id=1').csv,/历史测验/);
  assert.equal(call('GET','/api/achievements/me').exams.length,2);
  assert.equal(recap().dataset.exams.length,0);assert.equal(recap().archive,null);
});
test('仅发布最新回顾，成绩仍展示所有场次且不受回顾范围筛选影响',()=>{
  publish();assert.deepEqual(recap().dataset.exams.map(e=>e.id),[2]);
  assert.deepEqual(Object.keys(recap().dataset.students[0].exams),['2']);
  assert.equal(grades().exams.length,2);
  assert.equal(call('GET','/api/exams/1/scores').rows[0].total.s,50);
  assert.match(call('GET','/api/export?class_id=1&exam_id=1').csv,/历史测验/);
});
test('完整成绩仅返回本人明细和匿名本班统计，不包含他人姓名、他班或 extra',()=>{
  const ds=grades(),text=JSON.stringify(ds);
  for(const hidden of ['同班他人','其他班学生','其他班','隐藏历史'])assert.ok(!text.includes(hidden),hidden);
  assert.equal(ds.students.length,1);assert.equal(ds.students[0].id,1);
  assert.deepEqual(ds.exams[0].class_ids,[1]);assert.equal(ds.classStats['1'].subs.sx.avg,60);
  assert.deepEqual(call('GET','/api/exams/1/scores?student_id=2').rows.map(r=>r.student_id),[1]);
  const exported=call('GET','/api/export?class_id=1').csv;assert.ok(!exported.includes('同班他人'));
});
test('回顾接口不包含未发布的场次、他人明细和 extra',()=>{
  publish();const text=JSON.stringify(recap());
  for(const hidden of ['同班他人','其他班学生','历史测验','隐藏历史'])assert.ok(!text.includes(hidden),hidden);
});
test('我的成就按完整成绩展示，回顾成就仅按开放快照；均不写持久成就',()=>{
  publish();const before=JSON.stringify(store.all('achievements'));
  const box=call('GET','/api/achievements/me');assert.ok(box.archive);assert.deepEqual(box.exams.map(e=>e.id),[1,2]);
  assert.ok(recap().archive);assert.ok(!JSON.stringify(recap().archive).includes('历史测验'));
  assert.equal(JSON.stringify(store.all('achievements')),before);
});
test('改分立即反映到成绩，已发布回顾保持原快照，重新发布才更新',()=>{
  const old=publish();store.update('scores',2,{total:{s:99,cr:1,gr:1}});
  assert.equal(call('GET','/api/exams/2/scores').rows[0].total.s,99);
  assert.equal(recap().dataset.students[0].exams['2'].total.s,80);
  publish();assert.equal(recap().dataset.students[0].exams['2'].total.s,99);
  assert.equal(call('GET','/api/publications/'+old.id+'/preview',{},teacher).dataset.students[0].exams['2'].total.s,80);
});
test('撤回新版不回退旧回顾，也不关闭任何成绩',()=>{
  publish([1,2]);const newer=publish([2]);pub.revoke(teacher,newer.id);
  assert.deepEqual(recap().dataset.exams.map(e=>e.id),[1]);assert.equal(grades().exams.length,2);
  assert.equal(call('GET','/api/exams/2/scores').rows[0].total.s,80);
});
test('回顾到期边界与定时开放严格执行，成绩保持开放',()=>{
  const row=publish(),saved=store.get('publications',row.id),end=Date.parse(saved.ends_at);
  assert.equal(pub.studentRecapDataset(student,{},end-1).exams.length,1);
  assert.equal(pub.studentRecapDataset(student,{},end).exams.length,0);
  store.update('publications',row.id,{starts_at:new Date(Date.now()+60000).toISOString()});
  assert.equal(recap().dataset.exams.length,0);assert.equal(grades().exams.length,2);
  store.update('publications',row.id,{starts_at:new Date(Date.now()-2000).toISOString(),ends_at:new Date(Date.now()-1000).toISOString()});
  assert.equal(recap().dataset.exams.length,0);assert.equal(call('GET','/api/export?class_id=1&exam_id=2').csv.includes('本次测验'),true);
});
test('新增考试成绩默认可查，回顾仍需发布；删除考试停止提供该场回顾',()=>{
  publish();store.insert('exams',{id:3,name:'新考试',class_ids:[1],subjects:{},order_index:3});
  assert.deepEqual(call('GET','/api/exams').exams.map(e=>e.id),[1,2,3]);
  assert.deepEqual(recap().dataset.exams.map(e=>e.id),[2]);
  store.remove('exams',2);assert.equal(recap().dataset.exams.length,0);
});
test('成绩默认开放不扩大到他班、他人、教师管理或回顾留档预览',()=>{
  store.insert('exams',{id:3,name:'他班专属',class_ids:[2],subjects:{}});
  for(const url of ['/api/dataset?class_id=2','/api/export?class_id=2','/api/exams?class_id=2','/api/exams/3/scores','/api/recap/dataset?class_id=2'])assert.throws(()=>call('GET',url),{status:403});
  assert.throws(()=>publish([2],{id:4,role:'teacher'}),{status:403});assert.throws(()=>publish([2],student),{status:403});
  const row=publish();assert.throws(()=>pub.getManaged({id:4,role:'teacher'},row.id),{status:403});
  assert.throws(()=>call('GET','/api/achievements/student/2'),{status:403});
  assert.throws(()=>call('GET','/api/recap/dataset',{},teacher),{status:403});
});
test('不合法场次、时间、主题和备份失败均阻止回顾发布',()=>{
  assert.throws(()=>publish([999]),{status:400});assert.throws(()=>publish([2],teacher,{ends_at:new Date(Date.now()-1000).toISOString()}),{status:400});
  assert.throws(()=>publish([2],teacher,{theme:'invalid'}),{status:400});
  const orig=store.snapshot;store.snapshot=()=>null;try{assert.throws(()=>publish(),{status:503});}finally{store.snapshot=orig;}
  assert.equal(store.all('publications').length,0);assert.equal(grades().exams.length,2);
});
test('旧备份无发布记录时成绩仍全量可查，回顾默认关闭',()=>{
  publish();store.replaceAll(fixture());assert.equal(grades().exams.length,2);assert.equal(recap().dataset.exams.length,0);
  assert.equal(call('GET','/api/dataset',{},teacher).exams.length,2);
  assert.equal(call('GET','/api/exams/1/scores',{},teacher).rows.length,2);
});
test('HTTP 验证学生不能访问发布管理和他人档案，回顾发布与撤回不影响完整成绩',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'grade-publication-http-'));
  const db=fixture();db.users=db.users.map(u=>({...u,...auth.hashPassword('test-password')}));fs.writeFileSync(path.join(dir,'db.json'),JSON.stringify(db));
  const probe=http.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,DATA_DIR:dir,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','ignore']});
  await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(new Error('startup timeout')),10000);child.stdout.on('data',chunk=>{output+=chunk.toString();if(output.includes('http://')){clearTimeout(timer);resolve();}});child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);reject(new Error('server exited before ready: '+code));});});
  const request=async(route,cookie,body)=>{const res=await fetch('http://127.0.0.1:'+port+route,{method:body?'POST':'GET',headers:{...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};};
  try{
    const stu=await request('/api/auth/login',null,{username:'student',password:'test-password'});
    const teach=await request('/api/auth/login',null,{username:'teacher',password:'test-password'});
    assert.equal((await request('/api/publications',stu.cookie)).status,403);
    assert.equal((await request('/api/achievements/student/2',stu.cookie)).status,403);
    assert.equal((await request('/api/dataset',stu.cookie)).data.exams.length,2);assert.equal((await request('/api/recap/dataset',stu.cookie)).data.dataset.exams.length,0);
    const created=await request('/api/publications',teach.cookie,{class_id:1,exam_ids:[2],theme:'journal',ends_at:new Date(Date.now()+3600000).toISOString()});assert.equal(created.status,200);
    assert.equal((await request('/api/dataset',stu.cookie)).data.exams.length,2);assert.equal((await request('/api/recap/dataset',stu.cookie)).data.dataset.exams.length,1);
    assert.equal((await request('/api/publications/'+created.data.publication.id+'/preview',stu.cookie)).status,403);
    await request('/api/publications/'+created.data.publication.id+'/revoke',teach.cookie,{});
    assert.equal((await request('/api/dataset',stu.cookie)).data.exams.length,2);assert.equal((await request('/api/recap/dataset',stu.cookie)).data.dataset.exams.length,0);
    assert.equal((await request('/api/exams/2/scores',stu.cookie)).status,200);
  }finally{child.kill();await new Promise(r=>child.once('exit',r));}
});

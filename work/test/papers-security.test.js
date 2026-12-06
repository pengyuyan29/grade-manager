'use strict';
const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-papers-'));
const store = require('../lib/store');
const auth = require('../lib/auth');
const api = require('../lib/api');
const access = require('../lib/paper-access');
const papers = require('../lib/papers');
const admin = { id: 1, role: 'admin' }, teacher = { id: 2, role: 'teacher' }, otherTeacher = { id: 3, role: 'teacher' };
const student = { id: 4, role: 'student', student_id: 1 }, otherStudent = { id: 5, role: 'student', student_id: 2 };
const raw = { examId: 'src-1', examName: '测试', student: '同名', sno: '001', subjects: [{ subject: '数学', questions: [{ no: '1', total: 10, score: 0, classAvg: null }] }] };
function call(method, url, body = {}, user = teacher) {
  const route = api.routes.find(r => r.method === method && r.re.test(url));
  assert.ok(route, url);
  return route.handler({ body, user, params: route.re.exec(url).slice(1), query: {}, req: { headers: {} } });
}
beforeEach(() => store.replaceAll({
  settings: { secret_key: 'paper-test-secret' },
  users: [admin, teacher, otherTeacher, student, otherStudent],
  classes: [{ id: 1, name: 'A', teacher_ids: [2] }, { id: 2, name: 'B', teacher_ids: [3] }],
  students: [{ id: 1, class_id: 1, name: '同名', sno: '001' }, { id: 2, class_id: 2, name: '同名', sno: '002' }, { id: 3, class_id: 1, name: '同名', sno: '003' }],
  exams: [{ id: 1, name: 'A考试', class_ids: [1], subjects: { sx: { name: '数学', full: 100 } } }, { id: 2, name: 'B考试', class_ids: [2], subjects: { sx: { name: '数学', full: 100 } } }],
  papers: [{ id: 1, exam_id: 1, class_id: 1, source: 'xinjiaoyu:src-1', subject_meta: {sx: {name: '数学', full: 100}}, questions: [], images: { blank: { sx: ['sx_blank_1.png'] }, answer: { sx: ['sx_answer_1.png','sx_answer_2.png'] } }, image_owners: { 'sx_answer_1.png': 1 } }, { id: 2, exam_id: 2, class_id: 2, questions: [], images: {} }],
  paper_answers: [{ id: 1, paper_id: 1, student_id: 1, total: 5 }, { id: 2, paper_id: 1, student_id: 3, total: 8 }],
  counters: { users: 5, papers: 2, paper_answers: 2 },
}));
after(() => store.saveSync());

test('试卷列表与所有读写接口拒绝跨班访问', () => {
  assert.deepEqual(call('GET','/api/papers').papers.map(p => p.id), [1]);
  assert.deepEqual(call('GET','/api/papers',{},otherStudent).papers.map(p => p.id), [2]);
  for (const [method,url,body] of [['GET','/api/papers/1'],['GET','/api/papers/1/answers'],['GET','/api/papers/1/answers/1'],['POST','/api/papers/1/advice',{summary:'bad'}],['POST','/api/papers/1/images'],['DELETE','/api/papers/1']]) {
    assert.throws(() => call(method,url,body,otherTeacher), { status: 403 });
  }
  assert.equal(store.all('papers').length,2);
  assert.throws(() => call('GET','/api/papers/1/answers/3',{},student),{status:403});
});
test('学生只能取得本人已标记归属的作答图；旧未归属图片不开放', () => {
  const result=call('GET','/api/papers/1',{},student).paper;
  assert.deepEqual(result.images.answer.sx,['sx_answer_1.png']);
  assert.equal('image_owners' in result,false);
  assert.equal(access.canImage(student,store.get('papers',1),'sx_answer_2.png'),false);
  assert.equal(access.canImage(otherStudent,store.get('papers',1),'sx_blank_1.png'),false);
});
test('教师核对旧答题卡归属时必须选择本班学生与有效作答图', () => {
  assert.throws(()=>call('POST','/api/papers/1/image-ownership',{student_id:2,files:['sx_answer_2.png']}),{status:400});
  assert.throws(()=>call('POST','/api/papers/1/image-ownership',{student_id:1,files:['sx_blank_1.png']}),{status:400});
  assert.throws(()=>call('POST','/api/papers/1/image-ownership',{student_id:1,files:['sx_answer_2.png']},otherTeacher),{status:403});
  call('POST','/api/papers/1/image-ownership',{student_id:1,files:['sx_answer_2.png']});
  assert.equal(access.canImage(student,store.get('papers',1),'sx_answer_2.png'),true);
});
test('新上传的图片归属持久化保存，空白卷共享且跨班归属被拒绝', () => {
  assert.throws(()=>papers.importImages(1,'001_数学_答题卡作答_第1页.png',Buffer.from('image'),2),{status:400});
  const result=papers.importImages(1,'001_数学_答题卡作答_第1页.png',Buffer.from('image'),1);
  const file=result.images.answer.sx.at(-1);
  assert.equal(access.canImage(student,store.get('papers',1),file),true);
  store.saveSync();
  const db=JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR,'db.json'),'utf8'));
  assert.equal(db.papers.find(p=>p.id===1).image_owners[file],1);
});
test('启用 HTTPS Cookie 时登录和退出均保留 Secure 属性', () => {
  const previous=process.env.COOKIE_SECURE;
  try {process.env.COOKIE_SECURE='1';assert.match(auth.setCookieHeader('test',60),/; Secure/);assert.match(auth.clearCookieHeader(),/; Secure/);}
  finally {if(previous===undefined)delete process.env.COOKIE_SECURE;else process.env.COOKIE_SECURE=previous;}
});
test('预览不落库，要求明确考试/班级，学号优先且拒绝重名或姓名冲突', () => {
  const before=JSON.stringify(store.all('paper_answers'));
  for(const body of [{paper:raw,class_id:1},{paper:raw,exam_id:2,class_id:1},{paper:{...raw,sno:''},exam_id:1,class_id:1},{paper:{...raw,sno:'002'},exam_id:1,class_id:1}]) assert.throws(()=>call('POST','/api/papers/preview',body),{status:400});
  assert.throws(()=>call('POST','/api/papers/preview',{paper:raw,exam_id:1,class_id:1},otherTeacher),{status:403});
  const preview=call('POST','/api/papers/preview',{paper:raw,exam_id:1,class_id:1});
  assert.equal(preview.overwritten_answers,1);assert.equal(preview.preserved_answers,1);
  assert.equal(JSON.stringify(store.all('paper_answers')),before);
});
test('确认导入仅覆盖当前学生；零分保留，班均缺失不生成零分结论', () => {
  const body={paper:raw,exam_id:1,class_id:1};
  const preview=call('POST','/api/papers/preview',body);
  call('POST','/api/papers/import',{...body,confirmation:preview.confirmation});
  assert.equal(papers.answersOf(1,1).total,0);
  assert.equal(papers.answersOf(1,3).total,8);
  assert.equal(store.get('papers',1).analysis.weakest.length,0);
  assert.equal(store.get('papers',1).analysis.subjects.sx.classRatio,null);
});
test('过期预览、越界得分不写入；同一外部试卷在不同班级分开保存', () => {
  const body={paper:raw,exam_id:1,class_id:1};
  const p=call('POST','/api/papers/preview',body);
  store.update('paper_answers',1,{total:9});
  assert.throws(()=>call('POST','/api/papers/import',{...body,confirmation:p.confirmation}),{status:409});
  const bad=structuredClone(raw);bad.subjects[0].questions[0].score=11;
  assert.throws(()=>call('POST','/api/papers/preview',{...body,paper:bad}),{status:400});
  const b={paper:{...raw,sno:'002'},exam_id:2,class_id:2};
  const preview=call('POST','/api/papers/preview',b,otherTeacher);
  const inserted=call('POST','/api/papers/import',{...b,confirmation:preview.confirmation},otherTeacher);
  assert.notEqual(inserted.paper.id,1);assert.equal(papers.answersOf(1,1).total,9);
});
test('HTTP 拦截初始密码访问、跨班图片及无归属扫描件，私有图片不缓存', async () => {
  store.update('users',5,{must_change_password:true,...auth.hashPassword('initial123')});
  const tokens={student:auth.createSession(4),other:auth.createSession(3),gate:auth.createSession(5)};
  const dir=path.join(process.env.DATA_DIR,'papers','1');fs.mkdirSync(dir,{recursive:true});
  for(const filename of ['sx_blank_1.png','sx_answer_1.png','sx_answer_2.png'])fs.writeFileSync(path.join(dir,filename),'test-image');
  store.saveSync();
  const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:'34819',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
  try {
    await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('服务启动超时')),8000);child.once('exit',()=>{clearTimeout(timeout);reject(new Error('服务退出'));});child.stdout.on('data',chunk=>{if(chunk.toString().includes('http://')){clearTimeout(timeout);resolve();}});});
    const get=(url,token)=>fetch('http://127.0.0.1:34819'+url,{headers:token?{Cookie:'gmsid='+token}:{}});
    assert.equal((await get('/paper-files/1/sx_answer_1.png')).status,401);
    assert.equal((await get('/paper-files/1/sx_answer_1.png',tokens.other)).status,403);
    assert.equal((await get('/paper-files/1/sx_answer_2.png',tokens.student)).status,403);
    const own=await get('/paper-files/1/sx_answer_1.png',tokens.student);assert.equal(own.status,200,await own.text());assert.match(own.headers.get('cache-control'),/private, no-store/);
    const gated=await get('/api/bootstrap',tokens.gate);assert.equal(gated.status,403);assert.equal((await gated.json()).code,'PASSWORD_CHANGE_REQUIRED');
    assert.equal((await get('/api/auth/me',tokens.gate)).status,200);
    const changed=await fetch('http://127.0.0.1:34819/api/auth/change-password',{method:'POST',headers:{Cookie:'gmsid='+tokens.gate,'Content-Type':'application/json'},body:JSON.stringify({oldPassword:'initial123',newPassword:'changed123'})});
    assert.equal(changed.status,200);assert.equal((await get('/api/bootstrap',tokens.gate)).status,200);
  } finally {child.kill();await new Promise(resolve=>child.once('exit',resolve));}
});

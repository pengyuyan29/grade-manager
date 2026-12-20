const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '..');
const fixtures = path.join(root, '.tools', 'test-data');
fs.mkdirSync(fixtures, { recursive: true });
process.env.DATA_DIR = fs.mkdtempSync(path.join(fixtures, 'android-'));
process.env.PORT = '34831';
process.env.HOST = '127.0.0.1';
process.env.AUTO_SYNC_APK = 'false';
process.env.CF_TURNSTILE_SITEKEY = '';
process.env.CF_TURNSTILE_SECRETKEY = '';
const store = require(path.join(root, 'work/lib/store'));
const auth = require(path.join(root, 'work/lib/auth'));
store.load();
const teacher = store.insert('users', { username: 'teacher', name: '陈老师', role: 'admin', status: 'active', ...auth.hashPassword('teacher123') });
const classroom = store.insert('classes', { name: '高一（19）班', school: '示例中学', grade: '2026级', term: '高一上学期', teacher_ids: [teacher.id] });
const students = ['林同学','周同学','许同学','陈同学'].map((name,i) => store.insert('students', { name, sno: `202600${i+1}`, class_id: classroom.id }));
store.insert('users', { username: 'student', name: '林同学', role: 'student', student_id: students[0].id, status: 'active', ...auth.hashPassword('student123') });
store.insert('users', { username: 'first', name: '周同学', role: 'student', student_id: students[1].id, must_change_password: true, status: 'active', ...auth.hashPassword('initial123') });
const subjects = { yw: { name:'语文', full:150 }, sx: { name:'数学', full:150 }, yy: { name:'英语', full:150 }, wl: { name:'物理', full:100 }, hx: { name:'化学', full:100 }, sw: { name:'生物', full:100 } };
['入学摸底','九月月考','期中考试'].forEach((name, i) => {
  const exam = store.insert('exams', { name, short:name, term:'高一上学期', date:`2026-${String(9+i).padStart(2,'0')}-06`, subjects, total_full:750, class_ids:[classroom.id], combos:{}, order_index:i+1 });
  students.forEach((student,j) => {
    const subs = Object.fromEntries(Object.entries(subjects).map(([key,sub],k) => [key,{s:Math.round(sub.full * (.68 + i * .03 + ((j+k)%4)*.04))}]));
    if (j === 3 && i === 2) subs.sx.s = null;
    if (j === 2 && i === 2) subs.wl.s = 0;
    store.insert('scores', { exam_id:exam.id, student_id:student.id, subs, total:{}, combos:{} });
  });
  require(path.join(root,'work/lib/rank')).recomputeExamSync(exam.id);
});
// 保留最新一场仅供成绩查询，用来验证回顾和普通成绩的可见范围。
const {buildDataset} = require(path.join(root, 'work/lib/api'));
const publications = require(path.join(root, 'work/lib/publications'));
const snapshot = buildDataset(teacher, {class_id: classroom.id, exam_ids: store.all('exams').slice(0, 2).map(e => e.id)});
delete snapshot.me;
store.saveSync();
publications.create(teacher, {
  class_id: classroom.id, theme: 'cosmos', ends_at: new Date(Date.now() + 86400000).toISOString(),
}, snapshot);
store.saveSync();
require(path.join(root,'work/server'));
console.log('Android isolated fixture ready on port 34831');

'use strict';
const store = require('./store');
const auth = require('./auth');
const achievements = require('./achievement');
const THEMES = ['rotate', 'magazine', 'cosmos', 'journal'];
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function fault(status, message) { return Object.assign(new Error(message), { status }); }
function state(row, now = Date.now()) {
  if(!Number.isFinite(Date.parse(row.starts_at))||!Number.isFinite(Date.parse(row.ends_at))||Date.parse(row.ends_at)<=Date.parse(row.starts_at))return 'archived';
  if (row.revoked_at) return 'revoked';
  if (now < Date.parse(row.starts_at)) return 'scheduled';
  if (now >= Date.parse(row.ends_at)) return 'archived';
  return 'open';
}
function latestFor(classId) {
  const map = new Map();
  store.all('publications').filter(r => Number(r.class_id) === Number(classId)).sort((a,b) => b.id-a.id).forEach(row => {
    row.exam_ids.forEach(id => { if (!map.has(Number(id))) map.set(Number(id), row); });
  });
  return map;
}
function activeFor(classId, now = Date.now()) {
  return new Map([...latestFor(classId)].filter(([id,row]) => {
    const exam = store.get('exams', id);
    return exam && (exam.class_ids || []).map(Number).includes(Number(classId)) && state(row, now) === 'open';
  }));
}
function summary(row, latest = latestFor(row.class_id)) {
  const current = row.exam_ids.filter(id => latest.get(Number(id)) === row);
  return { id: row.id, class_id: row.class_id, class_name: row.snapshot.classes[0].name,
    exam_ids: row.exam_ids, exams: row.snapshot.exams.map(e => ({id:e.id,name:e.name})),
    current_exam_ids: current, theme: row.theme, starts_at: row.starts_at, ends_at: row.ends_at,
    created_at: row.created_at, actor: row.actor, revoked_at: row.revoked_at || null,
    status: current.length ? state(row) : 'superseded', students: row.snapshot.students.length };
}
function getManaged(user, id) {
  const row = store.get('publications', id);
  if (!row) throw fault(404, '发布记录不存在');
  if (!auth.canManageClass(user, row.class_id)) throw fault(403, '你无权管理该班级的发布');
  return row;
}
function create(user, input, snapshot) {
  const classId = Number(input.class_id);
  if (!auth.canManageClass(user, classId)) throw fault(403, '你无权管理该班级的发布');
  const theme = input.theme || 'rotate';
  if (!THEMES.includes(theme)) throw fault(400, '请选择有效的回顾主题');
  const start = input.starts_at ? Date.parse(input.starts_at) : Date.now();
  const end = Date.parse(input.ends_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end <= Date.now()) throw fault(400, '结束时间必须晚于开始时间和当前时间');
  if (end - start > 366 * 86400000) throw fault(400, '单次开放时间不能超过一年');
  if (!snapshot.exams.length) throw fault(400, '请选择至少一场考试');
  if (store.all('publications').length >= 200) throw fault(400, '发布档案已达 200 份，请先导出全库备份后由管理员整理');
  const guard = store.snapshot('pre-publication');
  if (!guard) throw fault(503, '备份失败，已取消发布');
  const row = store.insert('publications', {class_id:classId, exam_ids:snapshot.exams.map(e=>Number(e.id)),
    theme, starts_at:new Date(start).toISOString(), ends_at:new Date(end).toISOString(),
    created_at:new Date().toISOString(), actor_id:user.id, actor:user.name || user.username,
    snapshot:clone(snapshot), revoked_at:null});
  store.log('publication.create', '班级'+classId+' 发布#'+row.id+' 场次'+row.exam_ids.join(','));
  store.saveSync();
  return summary(row);
}
function revoke(user, id) {
  const row = getManaged(user, id);
  store.update('publications', row.id, {revoked_at:new Date().toISOString()});
  store.log('publication.revoke', '撤回发布#'+row.id);
  store.saveSync();
  return summary(store.get('publications', row.id));
}

// 仅考试回顾从开放快照组装；成绩查询使用独立的完整历史数据集。
function studentRecapDataset(user, opts = {}, now = Date.now()) {
  const student = store.get('students', user.student_id);
  if (!student || !auth.isStudent(user)) throw fault(403, '学生档案不存在');
  if (opts.class_id && Number(opts.class_id) !== Number(student.class_id)) throw fault(403, '你无权查看该班级');
  const active = activeFor(student.class_id, now);
  const requested = opts.exam_ids ? new Set(opts.exam_ids.map(Number)) : null;
  const exams = [], classStats = {}, studentExams = {}, publicationByExam = {};
  let classInfo = null;
  for (const [id, row] of active) {
    if (requested && !requested.has(id)) continue;
    const e = row.snapshot.exams.find(e => Number(e.id) === id);
    const own = row.snapshot.students.find(s => Number(s.id) === Number(student.id));
    if (!e || !own) continue;
    classInfo = row.snapshot.classes[0];
    exams.push({...clone(e), class_ids:[Number(student.class_id)]});
    const rec = own.exams[String(id)];
    if (rec) studentExams[String(id)] = {...clone(rec), extra:{}};
    const box = clone(row.snapshot.classStats[String(id)] || {});
    delete box.students;
    Object.values(box.subs || {}).forEach(sub => { sub.maxNames = []; });
    classStats[String(id)] = box;
    publicationByExam[String(id)] = {id:row.id,theme:row.theme,ends_at:row.ends_at,created_at:row.created_at};
  }
  exams.sort((a,b)=>(a.order_index||0)-(b.order_index||0)||a.id-b.id);
  const ids = [...active].map(([id,r]) => id+':'+r.id+':'+r.ends_at).sort();
  const ends = [...active.values()].map(r=>Date.parse(r.ends_at));
  const cls = store.get('classes', student.class_id);
  return {me:{...auth.publicUser(user),student:{id:student.id,name:student.name,sno:student.sno||'',class_id:student.class_id}},
    classes:classInfo ? [clone(classInfo)] : (cls ? [{id:cls.id,name:cls.name,school:cls.school||'',grade:cls.grade||'',term:cls.term||''}] : []),
    exams, classStats, students:[{id:student.id,name:student.name,sno:student.sno||'',class_id:student.class_id,exams:studentExams}],
    publication_by_exam:publicationByExam, access_key:ids.join('|'),
    access_expires_at:ends.length ? new Date(Math.min(...ends)).toISOString() : null,
    access:{restricted:true,scope:'recap',open_exams:exams.length,message:exams.length ? '仅展示老师当前开放的考试回顾，成绩查询不受影响。' : '老师暂未开放考试回顾；你仍可在「我的成绩」查看全部成绩。'}};
}
function studentAchievements(user) {
  const own = store.get('students', user.student_id);
  const active = own ? activeFor(own.class_id) : new Map();
  const students = new Map(), exams = [], scores = [];
  for (const [id,row] of active) {
    const exam = row.snapshot.exams.find(e=>Number(e.id)===id);
    if (!exam) continue;
    exams.push(exam);
    row.snapshot.students.forEach(s => {
      students.set(s.id, {id:s.id,name:s.name,class_id:s.class_id});
      const rec = s.exams[String(id)];
      if (rec) scores.push({...rec,extra:{},student_id:s.id,exam_id:id});
    });
  }
  if (!exams.length || !students.has(own.id)) return {archive:null,exams:[],class:own ? {id:own.class_id} : null};
  const box = achievements.evaluateClass(own.class_id,{students:[...students.values()],exams,scores});
  return {archive:box.students.find(s=>Number(s.student_id)===Number(own.id)),exams:box.exams,class:{id:box.class.id,name:box.class.name},restricted:true};
}
module.exports = {THEMES,state,latestFor,activeFor,summary,getManaged,create,revoke,studentRecapDataset,studentAchievements};

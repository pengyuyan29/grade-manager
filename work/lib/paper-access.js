'use strict';
const store = require('./store');
const auth = require('./auth');
function denied(status, message) { const e = new Error(message); e.status = status; throw e; }
function classIds(paper) {
  const exam = store.get('exams', Number(paper.exam_id));
  if (!exam) return [];
  const ids = paper.class_id ? [paper.class_id] : (exam && exam.class_ids || []);
  return [...new Set(ids.map(Number))].filter(id => store.get('classes', id) && (exam.class_ids || []).map(Number).includes(id));
}
function canRead(user, paper) {
  if (!user || !paper || user.must_change_password) return false;
  if (auth.isAdmin(user)) return true;
  const ids = classIds(paper);
  if (!ids.length) return false;
  if (auth.isTeacher(user)) return ids.every(id => auth.canManageClass(user, id));
  const student = auth.isStudent(user) && store.get('students', Number(user.student_id));
  return !!student && ids.includes(Number(student.class_id));
}
function requirePaper(user, id, write = false) {
  const paper = store.get('papers', Number(id));
  if (!paper) denied(404, '试卷不存在');
  if (!canRead(user, paper) || (write && !auth.isTeacher(user))) denied(403, '你无权访问该试卷');
  return paper;
}
function canImage(user, paper, filename) {
  if (!canRead(user, paper)) return false;
  const blank = Object.values(paper.images && paper.images.blank || {}).flat();
  const answer = Object.values(paper.images && paper.images.answer || {}).flat();
  if (blank.includes(filename)) return true;
  if (!answer.includes(filename)) return false;
  if (auth.isTeacher(user)) return true;
  return Number((paper.image_owners || {})[filename]) === Number(user.student_id);
}
function forUser(user, paper) {
  const images = {};
  for (const kind of ['blank', 'answer']) {
    images[kind] = {};
    for (const [code, files] of Object.entries(paper.images && paper.images[kind] || {})) {
      const allowed = files.filter(file => canImage(user, paper, file));
      if (allowed.length) images[kind][code] = allowed;
    }
  }
  const result = { ...paper, images };
  delete result.image_owners;
  return result;
}
module.exports = { classIds, canRead, requirePaper, canImage, forUser };

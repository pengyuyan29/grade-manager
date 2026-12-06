/** 前端 API 客户端 */
async function request(method, path, body) {
  const opts = { method, headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(path, opts);
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = { error: text }; }
  if (!res.ok) {
    const err = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b === undefined ? {} : b),

  me: () => request('GET', '/api/auth/me'),
  login: (username, password, captcha = {}) => request('POST', '/api/auth/login', { username, password, captchaToken: captcha.token }),
  logout: () => request('POST', '/api/auth/logout', {}),
  changePassword: (oldPassword, newPassword) => request('POST', '/api/auth/change-password', { oldPassword, newPassword }),

  bootstrap: () => request('GET', '/api/bootstrap'),
  dataset: (classId) => request('GET', '/api/dataset' + (classId ? '?class_id=' + encodeURIComponent(classId) : '')),
  recapDataset: () => request('GET', '/api/recap/dataset'),
  publications: (classId) => request('GET', '/api/publications?class_id=' + encodeURIComponent(classId)),
  publish: (payload) => request('POST', '/api/publications', payload),
  revokePublication: (id) => request('POST', '/api/publications/' + id + '/revoke', {}),
  publicationPreview: (id) => request('GET', '/api/publications/' + id + '/preview'),

  classes: () => request('GET', '/api/classes'),
  openClasses: () => request('GET', '/api/open-classes'),
  claimClass: (id) => request('POST', '/api/classes/' + id + '/claim', {}),
  createClass: (payload) => request('POST', '/api/classes', payload),
  updateClass: (id, payload) => request('POST', '/api/classes/' + id + '/update', payload),
  deleteClass: (id) => request('POST', '/api/classes/' + id + '/delete', {}),

  students: (classId) => request('GET', '/api/students' + (classId ? '?class_id=' + encodeURIComponent(classId) : '')),
  createStudent: (payload) => request('POST', '/api/students', payload),
  importStudents: (payload) => request('POST', '/api/students/import', payload),
  createStudentAccounts: (payload) => request('POST', '/api/students/accounts', payload),
  updateStudent: (id, payload) => request('POST', '/api/students/' + id + '/update', payload),
  deleteStudent: (id) => request('POST', '/api/students/' + id + '/delete', {}),

  exams: (classId) => request('GET', '/api/exams' + (classId ? '?class_id=' + encodeURIComponent(classId) : '')),
  createExam: (payload) => request('POST', '/api/exams', payload),
  updateExam: (id, payload) => request('POST', '/api/exams/' + id + '/update', payload),
  deleteExam: (id) => request('POST', '/api/exams/' + id + '/delete', {}),

  examScores: (id) => request('GET', '/api/exams/' + id + '/scores'),
  saveScores: (id, rows) => request('POST', '/api/exams/' + id + '/scores', { rows }),
  importScores: (id, payload) => request('POST', '/api/exams/' + id + '/scores/import', payload),

  exportCsv: (classId, examId) => request('GET', '/api/export?class_id=' + encodeURIComponent(classId) + (examId ? '&exam_id=' + encodeURIComponent(examId) : '')),

  achievementsMeta: () => request('GET', '/api/achievements/meta'),
  myAchievements: () => request('GET', '/api/achievements/me'),
  classAchievements: (classId) => request('GET', '/api/achievements?class_id=' + encodeURIComponent(classId)),
  studentAchievements: (id) => request('GET', '/api/achievements/student/' + id),

  users: () => request('GET', '/api/users'),
  createUser: (payload) => request('POST', '/api/users', payload),
  updateUser: (id, payload) => request('POST', '/api/users/' + id + '/update', payload),
  deleteUser: (id) => request('POST', '/api/users/' + id + '/delete', {}),
  rotateTeacherCode: () => request('POST', '/api/admin/teacher-code/rotate', {}),
  backup: () => request('GET', '/api/backup'),
  restore: (db) => request('POST', '/api/restore', { db }),

  backups: () => request('GET', '/api/backups'),
  backupFile: (name) => request('GET', '/api/backups/file?name=' + encodeURIComponent(name)),
  createBackup: () => request('POST', '/api/backups/create', {}),
  restoreBackup: (name) => request('POST', '/api/backups/restore', { name }),
  deleteBackup: (name) => request('POST', '/api/backups/delete', { name }),
  undoList: () => request('GET', '/api/undo'),
  undoApply: (id) => request('POST', '/api/undo/' + id, {}),
  systemUpdate: (force = false) => request('GET', '/api/system/update' + (force ? '?force=1' : '')),
  syncApkFromGitHub: (force = false) => request('POST', '/api/system/sync-apk', { force }),
  applySystemUpdate: () => request('POST', '/api/system/update/apply', {}),
};

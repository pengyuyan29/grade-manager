'use strict';
/**
 * 首次启动初始化：
 *  - 创建管理员账号（默认 admin / admin123456，首次登录强制改密）
 *  - 导入示例参考数据（示范中学 2026级 示例1班，仅在全新空库首次启动时生效）
 *  - 生成教师邀请码
 */
const crypto = require('crypto');
const store = require('./store');
const auth = require('./auth');

const SEED = require('./seed-data.json');

function ensureAdmin() {
  const users = store.all('users');
  if (users.some((u) => u.role === 'admin')) return;
  const { salt, hash } = auth.hashPassword(process.env.ADMIN_PASSWORD || 'admin123456');
  store.insert('users', {
    username: 'admin',
    name: '系统管理员',
    role: 'admin',
    salt,
    hash,
    status: 'active',
    must_change_password: true,
    created_at: new Date().toISOString(),
  });
  store.saveSync();
  console.log('[seed] 已创建管理员账号，首次登录须修改初始密码');
}

function ensureTeacherCode() {
  if (!store.getSetting('teacher_code', null)) {
    const code = 'T-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    store.setSetting('teacher_code', code);
    store.saveSync();
  }
}

function ensureSeedData() {
  if (store.all('classes').length) return;

  const cls = store.insert('classes', {
    name: SEED.className,
    school: SEED.school,
    grade: SEED.grade,
    term: (SEED.exams[0] && SEED.exams[0].term) || '',
    teacher_ids: [],
    created_at: new Date().toISOString(),
    seeded: true,
  });

  // 考试
  const examIdMap = {};
  SEED.exams.forEach((e, i) => {
    const row = store.insert('exams', {
      class_ids: [cls.id],
      name: e.name,
      short: e.short,
      term: e.term || '',
      date: e.date || '',
      subjects: e.subjects || {},
      total_full: e.total_full,
      has_subject_ranks: !!e.has_subject_ranks,
      combos: e.combos || {},
      order_index: i + 1,
      created_at: new Date().toISOString(),
      seeded: true,
    });
    examIdMap[e.id] = row.id;
  });

  // 学生 + 成绩
  const students = [];
  const scoreRows = [];
  SEED.students.forEach((s) => {
    const st = store.insert('students', {
      class_id: cls.id,
      name: s.name,
      sno: s.sno || '',
      sex: '',
      created_at: new Date().toISOString(),
      seeded: true,
    });
    students.push(st);
    Object.keys(s.scores || {}).forEach((seedEid) => {
      const eid = examIdMap[seedEid];
      if (!eid) return;
      const rec = s.scores[seedEid];
      scoreRows.push({
        exam_id: eid,
        student_id: st.id,
        subs: rec.subs || {},
        total: rec.total || {},
        combos: rec.combos || {},
        extra: rec.extra || {},
        imported: true,
        updated_at: new Date().toISOString(),
      });
    });
  });
  store.insertMany('scores', scoreRows);
  store.saveSync();
  console.log('[seed] 已导入示例班级：' + cls.name + '，' + students.length + ' 名学生，' + SEED.exams.length + ' 次考试');
}

function combineSeedData() { return SEED; }

function bootstrap() {
  store.load();
  ensureAdmin();
  ensureTeacherCode();
  ensureSeedData();
}

module.exports = { bootstrap, combineSeedData };

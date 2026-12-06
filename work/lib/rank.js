'use strict';
/**
 * 排名与统计计算（服务端权威口径）。
 * 名次采用「同分同名次」并列法（1,2,2,4）。
 * 班名次在班级内计算；级名次在同一场考试覆盖的全部班级间计算。
 */
const store = require('./store');

function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : null; }
function round2(v) { return Math.round(v * 100) / 100; }

/** 给一组 {key, value} 赋名次，返回 Map<key, rank>。并列同分同名次。 */
function assignRanks(entries) {
  const valid = entries.filter((e) => num(e.value) !== null).sort((a, b) => b.value - a.value);
  const map = new Map();
  let prev = null;
  let rank = 0;
  valid.forEach((e, i) => {
    if (prev === null || e.value !== prev) { rank = i + 1; prev = e.value; }
    map.set(e.key, rank);
  });
  return map;
}

function sumSubjects(subs, keys) {
  let sum = 0, any = false;
  keys.forEach((k) => {
    const v = num(subs && subs[k] ? subs[k].s : null);
    if (v !== null) { sum += v; any = true; }
  });
  return any ? round2(sum) : null;
}

/** 重算一场考试的全部名次，返回被更新的成绩行数。 */
function recomputeExam(examId) {
  const exam = store.get('exams', examId);
  if (!exam) return 0;
  const classIds = (exam.class_ids || []).map(Number);
  const studentById = new Map(store.all('students').map((s) => [s.id, s]));
  const rows = store.find('scores', (r) => String(r.exam_id) === String(examId));
  if (!rows.length) return 0;

  const subKeys = Object.keys(exam.subjects || {});
  const comboDefs = exam.combos || {};
  const classOf = (sid) => Number((studentById.get(sid) || {}).class_id);
  const groups = new Map(); // classId -> rows[]
  rows.forEach((r) => {
    const c = classOf(r.student_id);
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(r);
  });

  const perRow = new Map();
  rows.forEach((r) => perRow.set(r.student_id, {
    subs: {}, total: null, combos: {},
  }));

  // 各科
  subKeys.forEach((k) => {
    const all = rows.map((r) => ({ key: r.student_id, value: num((r.subs || {})[k] && (r.subs || {})[k].s) }));
    const gradeRank = assignRanks(all);
    let classRank = new Map();
    groups.forEach((grs) => {
      const m = assignRanks(grs.map((r) => ({ key: r.student_id, value: num((r.subs || {})[k] && (r.subs || {})[k].s) })));
      m.forEach((v, key) => classRank.set(key, v));
    });
    all.forEach((e) => {
      const p = perRow.get(e.key);
      p.subs[k] = {
        s: e.value,
        cr: classRank.has(e.key) ? classRank.get(e.key) : null,
        gr: gradeRank.has(e.key) ? gradeRank.get(e.key) : null,
      };
    });
  });

  // 总分
  const totalAll = rows.map((r) => ({ key: r.student_id, value: sumSubjects(r.subs, subKeys) }));
  const totalGrade = assignRanks(totalAll);
  const totalClass = new Map();
  groups.forEach((grs) => {
    assignRanks(grs.map((r) => ({ key: r.student_id, value: sumSubjects(r.subs, subKeys) })))
      .forEach((v, key) => totalClass.set(key, v));
  });
  totalAll.forEach((e) => {
    perRow.get(e.key).total = {
      s: e.value,
      cr: totalClass.has(e.key) ? totalClass.get(e.key) : null,
      gr: totalGrade.has(e.key) ? totalGrade.get(e.key) : null,
    };
  });

  // 选科组合
  Object.keys(comboDefs).forEach((ck) => {
    const subs = (comboDefs[ck] && comboDefs[ck].subjects) || [];
    const all = rows.map((r) => ({ key: r.student_id, value: sumSubjects(r.subs, subs) }));
    const gradeRank = assignRanks(all);
    all.forEach((e) => {
      perRow.get(e.key).combos[ck] = { s: e.value, gr: gradeRank.has(e.key) ? gradeRank.get(e.key) : null };
    });
  });

  let touched = 0;
  rows.forEach((r) => {
    const p = perRow.get(r.student_id);
    r.subs = p.subs;
    r.total = p.total;
    r.combos = p.combos;
    r.updated_at = new Date().toISOString();
    touched += 1;
  });
  return touched;
}

function recomputeExamSync(examId) {
  const n = recomputeExam(examId);
  store.saveSync();
  return n;
}

module.exports = { recomputeExam, recomputeExamSync, assignRanks, round2, sumSubjects };

/* Shared by the browser and CommonJS server; no stored scores are modified. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GradeScoreGroups = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const round = v => Math.round(v * 100) / 100;
  const GROUPS = [
    { key: 'arts', name: '文科成绩', subjects: ['yw', 'sx', 'yy', 'zz', 'ls', 'dl'] },
    { key: 'science', name: '理科成绩', subjects: ['yw', 'sx', 'yy', 'wl', 'hx', 'sw'] },
  ];
  function definitions(exam) {
    const subjects = (exam || {}).subjects || {};
    return GROUPS.concat([{ key: 'total', name: '总成绩', subjects: Object.keys(subjects) }]).map(group => {
      const keys = group.subjects.slice();
      const available = keys.length > 0 && keys.every(k => subjects[k] && finite(subjects[k].full) && subjects[k].full > 0);
      return { key: group.key, name: group.name, subjects: keys, available,
        full: available ? round(keys.reduce((sum, k) => sum + subjects[k].full, 0)) : null };
    });
  }
  function calculate(exam, record) {
    const result = {};
    definitions(exam).forEach(group => {
      const complete = group.available && group.subjects.every(k => {
        const score = record && record.subs && record.subs[k] ? record.subs[k].s : null;
        return finite(score) && score >= 0 && score <= exam.subjects[k].full;
      });
      result[group.key] = { s: complete ? round(group.subjects.reduce((sum, k) => sum + record.subs[k].s, 0)) : null,
        full: group.full, available: group.available, complete, cr: null, gr: null };
    });
    return result;
  }
  function assign(entries, key, field) {
    const sorted = entries.filter(entry => finite(entry.groups[key].s)).slice().sort((a, b) => b.groups[key].s - a.groups[key].s);
    let previous = null, position = 0;
    sorted.forEach((entry, index) => {
      const value = entry.groups[key].s;
      if (value !== previous) { previous = value; position = index + 1; }
      entry.groups[key][field] = position;
    });
  }
  function rank(exam, rows, students) {
    const classes = new Map(students.map(student => [Number(student.id), Number(student.class_id)]));
    const allowed = new Set((exam.class_ids || []).map(Number));
    const entries = rows.filter(row => classes.has(Number(row.student_id)) &&
      (!allowed.size || allowed.has(classes.get(Number(row.student_id))))).map(row => ({
      id: Number(row.student_id), classId: classes.get(Number(row.student_id)), groups: calculate(exam, row),
    }));
    const byClass = new Map();
    entries.forEach(entry => {
      if (!byClass.has(entry.classId)) byClass.set(entry.classId, []);
      byClass.get(entry.classId).push(entry);
    });
    definitions(exam).forEach(group => {
      assign(entries, group.key, 'gr');
      byClass.forEach(list => assign(list, group.key, 'cr'));
    });
    return new Map(entries.map(entry => [entry.id, entry.groups]));
  }
  function stats(groups) {
    const result = {};
    ['arts', 'science', 'total'].forEach(key => {
      const values = groups.map(group => group && group[key] ? group[key].s : null).filter(finite);
      result[key] = { n: values.length, avg: values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null,
        max: values.length ? Math.max(...values) : null, min: values.length ? Math.min(...values) : null };
    });
    return result;
  }
  return { definitions, calculate, rank, stats };
});

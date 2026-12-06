import { rate, valid } from './util.js';

export const MAX_SUBJECTS = 20;
export const MAX_EXAMS = 300;
export const EMPTY_ARCHIVE = { version: 1, exams: [], schoolGoals: [] };

export function dateIsValid(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function readText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return text.length <= max ? text : '';
}

function readNumber(value) {
  const text = String(value ?? '').normalize('NFKC').trim();
  return /^\d+(?:\.\d{1,3})?$/.test(text) ? Number(text) : NaN;
}

function subjectKey(name) { return name.normalize('NFKC').toLowerCase(); }
function subjectIdentity(row) { return row.key || subjectKey(row.name); }

export function validateGoal(input) {
  const subject = readText(input?.subject, 60);
  const target = readNumber(input?.target);
  const action = typeof input?.action === 'string' ? input.action.trim() : '';
  if (!subject || !(target > 0 && target <= 100) || action.length > 120) {
    throw new Error('请选择科目，填写 0 到 100 之间的目标得分率（大于 0），行动最多 120 个字。');
  }
  return { subject, target, action };
}

export function validateExam(input) {
  const id = input?.id;
  const name = readText(input?.name, 50);
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id)) throw new Error('考试编号无效。');
  if (!name) throw new Error('请输入 1–50 个字的考试名称。');
  if (!dateIsValid(input.date)) throw new Error('请选择有效的考试日期。');
  if (!Array.isArray(input.subjects) || !input.subjects.length || input.subjects.length > MAX_SUBJECTS) {
    throw new Error('一场考试可记录 1–20 门科目。');
  }
  const seen = new Set();
  const subjects = input.subjects.map((row, i) => {
    const subject = readText(row?.name, 20);
    if (!subject) throw new Error(`第 ${i + 1} 行需要填写科目名称（最多 20 个字）。`);
    const key = subjectKey(subject);
    if (seen.has(key)) throw new Error(`「${subject}」重复了，请保留一行。`);
    seen.add(key);
    const full = readNumber(row.full);
    const score = String(row.score ?? '').trim() === '' ? null : readNumber(row.score);
    if (!(full > 0 && full <= 10000)) throw new Error(`「${subject}」的满分须大于 0，且最多 10000，支持最多 3 位小数。`);
    if (score !== null && !(score >= 0 && score <= full)) throw new Error(`「${subject}」的得分须在 0 到满分之间，支持最多 3 位小数。`);
    return { name: subject, score, full };
  });
  if (!subjects.some(row => row.score !== null)) throw new Error('请至少填一门科目的得分。');
  const goal = input.goal == null ? null : validateGoal(input.goal);
  if (goal && !subjects.some(row => row.name === goal.subject && row.score !== null)) {
    throw new Error('请先保留目标科目的得分，或删除该目标后再修改科目。');
  }
  return { id, name, date: input.date, subjects, goal };
}

export function parseArchive(raw) {
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.exams) || data.exams.length > MAX_EXAMS) {
    throw new Error('请选择本工具导出的个人成绩备份（最多 300 场）。');
  }
  const exams = data.exams.map(validateExam);
  if (new Set(exams.map(exam => exam.id)).size !== exams.length) throw new Error('备份中有重复的考试编号。');
  const savedGoals = data.schoolGoals ?? [];
  if (!Array.isArray(savedGoals)) throw new Error('校内考试目标备份格式无效。');
  const goalIds = new Set();
  const schoolGoals = savedGoals.map(item => {
    const id = item?.id;
    if (typeof id !== 'string' || !/^school-[1-9]\d*$/.test(id) || goalIds.has(id)) throw new Error('校内考试目标编号无效。');
    goalIds.add(id);
    return { id, goal: validateGoal(item.goal) };
  });
  return { version: 1, exams, schoolGoals };
}

// Normalize the same dataset already used by the student's personal analysis.
export function schoolExams(student, exams, schoolGoals) {
  const goals = new Map(schoolGoals.map(item => [item.id, item.goal]));
  return exams.map(exam => {
    const id = `school-${exam.id}`;
    const saved = student.exams?.[exam.id]?.subs || {};
    const subjects = Object.entries(exam.subjects || {}).flatMap(([key, subject]) => {
      const full = subject.full;
      const score = saved[key]?.s;
      if (!valid(full) || full <= 0 || !valid(score) || score < 0 || score > full) return [];
      return [{ key, name: subject.name || key, score, full }];
    });
    return { id, name: exam.name, date: dateIsValid(exam.date) ? exam.date : '', subjects, goal: goals.get(id) || null };
  });
}

export function pasteSubjects(value) {
  const lines = value.trim().split(/\r?\n/).filter(line => line.trim());
  const rows = lines.map(line => line.split(line.includes('\t') ? '\t' : /[,，]/).map(cell => cell.trim()));
  if (rows[0]?.join('/') === '科目/得分/满分') rows.shift();
  if (!rows.length || rows.length > MAX_SUBJECTS || rows.some(row => row.length !== 3)) {
    throw new Error('请粘贴 1–20 行，每行按「科目、得分、满分」排列，使用制表符或逗号分隔。');
  }
  return rows.map(([name, score, full]) => ({ name, score, full }));
}

export function byDate(exams) { return [...exams].sort((a, b) => a.date.localeCompare(b.date)); }

export function scoredSubjects(exam) {
  return exam.subjects.filter(row => row.score !== null).map(row => ({ ...row, rate: rate(row.score, row.full) }));
}

export function compareSubjects(exam, exams) {
  const earlier = byDate(exams).reverse().filter(item => item.date && item.date < exam.date);
  const previousBySubject = new Map();
  for (const item of earlier) {
    for (const row of scoredSubjects(item)) {
      const key = subjectIdentity(row);
      if (!previousBySubject.has(key)) previousBySubject.set(key, { rate: row.rate, exam: item });
    }
  }
  return scoredSubjects(exam).map(row => {
    const previous = previousBySubject.get(subjectIdentity(row));
    const change = previous ? Number((row.rate - previous.rate).toFixed(1)) : null;
    return { ...row, previous, change };
  });
}

export function focusSubject(rows) {
  const declined = rows.filter(row => row.change < 0).sort((a, b) => a.change - b.change);
  return declined[0] || [...rows].sort((a, b) => a.rate - b.rate)[0];
}

export function evaluateGoals(exams) {
  const ordered = byDate(exams);
  return ordered.filter(exam => exam.goal).map(exam => {
    const { goal } = exam;
    for (const next of ordered) {
      if (!exam.date || next.date <= exam.date) continue;
      const row = scoredSubjects(next).find(subject => subjectIdentity(subject) === (subject.key ? goal.subject : subjectKey(goal.subject)));
      if (row) return { exam, goal, next, rate: row.rate, achieved: Number(row.rate.toFixed(8)) >= goal.target };
    }
    return { exam, goal, next: null };
  });
}

export function subjectTrends(exams) {
  const series = new Map();
  for (const exam of byDate(exams)) {
    for (const row of scoredSubjects(exam)) {
      const key = subjectIdentity(row);
      if (!series.has(key)) series.set(key, []);
      series.get(key).push({ ...row, exam });
    }
  }
  return [...series.values()].map(points => {
    const dated = points.filter(point => point.exam.date);
    const first = dated[0] || points[0];
    const last = dated.at(-1) || points.at(-1);
    const change = first.exam.date === last.exam.date ? null : Number((last.rate - first.rate).toFixed(1));
    return { name: last.name, count: points.length, first, last, change };
  });
}


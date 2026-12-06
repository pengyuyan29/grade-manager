import { avg, rate, valid } from './util.js';
import { dateIsValid } from './personal-model.js';

export const CHANGE_THRESHOLD = 2; // 百分点，不是原始分

export function scoreRate(score, full) {
  return valid(score) && score >= 0 && score <= full ? rate(score, full) : null;
}

export function subjectRateFor(exam, record, key) {
  return scoreRate(record?.subs?.[key]?.s, exam?.subjects?.[key]?.full);
}

/** 小计保留在原成绩中，但部分录入不能当成完整总分参与分析。 */
export function totalRateFor(exam, record) {
  const keys = Object.keys(exam?.subjects || {});
  if (!keys.length || !keys.every(key => valid(subjectRateFor(exam, record, key)))) return null;
  return scoreRate(record?.total?.s, exam.total_full);
}

export function sameSubjectSet(first, last) {
  if (!first || !last || String(first.id) === String(last.id)) return false;
  const keys = Object.keys(first.subjects || {});
  const other = new Set(Object.keys(last.subjects || {}));
  return keys.length > 0 && keys.length === other.size && keys.every(key => other.has(key));
}

export function rateChange(before, after) {
  return valid(before) && valid(after) ? Number((after - before).toFixed(8)) : null;
}

export function pairedRates(pairs) {
  const changes = pairs.map(({a, b}) => rateChange(a, b)).filter(valid);
  const up = changes.filter(d => d >= CHANGE_THRESHOLD).length;
  const down = changes.filter(d => d <= -CHANGE_THRESHOLD).length;
  return { n: changes.length, change: avg(changes), up, down, flat: changes.length - up - down };
}

export function pairedTotalChange(students, first, last) {
  return pairedRates(sameSubjectSet(first, last) ? students.map(s => ({
    a: totalRateFor(first, s.exams?.[first.id]), b: totalRateFor(last, s.exams?.[last.id]),
  })) : []);
}

/** 有日期时只比较更早的场次；未标日期的旧记录沿用已维护的顺序。 */
export function previousExamFor(student, current, exams = []) {
  if (!current || !student.exams?.[current.id]) return null;
  const distinct = exam => String(exam.id) !== String(current.id);
  const index = exams.findIndex(exam => !distinct(exam));
  const earlier = dateIsValid(current.date)
    ? exams.filter(e => distinct(e) && dateIsValid(e.date) && e.date < current.date)
      .slice().sort((a, b) => b.date.localeCompare(a.date))
    : exams.slice(0, Math.max(index, 0)).reverse();
  return earlier.find(exam => subjectChanges(student, exam, current).some(row => valid(row.change))) || null;
}

export function subjectChanges(student, first, last) {
  if (!first || !last) return [];
  return Object.keys(last.subjects || {}).map(key => {
    const before = subjectRateFor(first, student.exams?.[first.id], key);
    const after = subjectRateFor(last, student.exams?.[last.id], key);
    return { key, name: last.subjects[key].name || key, before, after, change: rateChange(before, after) };
  }).filter(row => valid(row.change));
}

/** 同一份单场观察不混用两种指标。区间始终使用本人的各科有效均值。 */
export function subjectMetrics(student, exams, statistics) {
  const bySubject = new Map();
  const single = exams.length === 1;
  for (const exam of exams) {
    const record = student.exams?.[exam.id];
    for (const [key, subject] of Object.entries(exam.subjects || {})) {
      const own = subjectRateFor(exam, record, key);
      if (!valid(own)) continue;
      const sub = record.subs[key];
      const stat = single ? statistics(exam.id, key) : null;
      const mean = stat?.n >= 2 ? scoreRate(stat.avg, subject.full) : null;
      const row = bySubject.get(key) || { rates: [] };
      row.rates.push(own);
      Object.assign(row, { key, name: subject.name || key, score: sub.s, full: subject.full,
        mean, gap: rateChange(mean, own), sample: valid(mean) ? stat.n : null, rank: sub.cr, gradeRank: sub.gr });
      bySubject.set(key, row);
    }
  }
  const rows = [...bySubject.values()].map(({rates, ...row}) => ({ ...row, count: rates.length, own: avg(rates) }));
  const basis = !single ? 'period-rate' : rows.length && rows.every(row => valid(row.gap)) ? 'class-gap' : 'own-rate';
  const value = row => Number((basis === 'class-gap' ? row.gap : row.own).toFixed(1));
  const ordered = rows.slice().sort((a, b) => value(b) - value(a));
  const first = ordered[0], last = ordered.at(-1);
  const distinct = ordered.length > 1 && value(first) !== value(last);
  return { rows, basis,
    best: distinct && (basis !== 'class-gap' || value(first) > 0) ? first : null,
    watch: distinct && (basis !== 'class-gap' || value(last) < 0) ? last : null };
}

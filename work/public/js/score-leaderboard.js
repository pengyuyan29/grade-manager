import { icon } from './icons.js';
import { openAnalysisDialog } from './analysis-dialog.js';
import { definitions, groupsFor } from './score-groups.js';
import { esc, fmt, valid } from './util.js';

const KINDS = ['arts', 'science', 'total'];
const rankValue = value => Number.isInteger(value) && value > 0;
const eligible = (student, exam) => !exam.class_ids?.length || exam.class_ids.map(Number).includes(Number(student.class_id));
const sameKeys = (a, b) => a.length === b.length && a.every(key => b.includes(key));
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function changeBetween(first, last) {
  if (!first || !last || first.exam.id === last.exam.id || !sameKeys(first.definition.subjects, last.definition.subjects)) return null;
  if (!rankValue(first.value.gr) || !rankValue(last.value.gr) || first.value.gr_source !== last.value.gr_source) return null;
  return first.value.gr - last.value.gr;
}

export function scoreLeaderboardModel(students, exams, kind = 'total', { previousExam } = {}) {
  kind = KINDS.includes(kind) ? kind : 'total';
  const list = exams || [];
  const single = list.length === 1;
  const definition = definitions(list[0])[KINDS.indexOf(kind)];
  const availableExams = list.filter(exam => definitions(exam).find(group => group.key === kind).available);
  const point = (student, exam) => {
    if (!exam || !eligible(student, exam)) return null;
    const record = student.exams?.[exam.id];
    const value = groupsFor(exam, record)[kind];
    if (!value.complete) return null;
    return { exam, definition: definitions(exam).find(group => group.key === kind), value };
  };
  const rows = (students || []).filter(student => list.some(exam => eligible(student, exam))).map(student => {
    const points = list.map(exam => point(student, exam)).filter(Boolean);
    const current = points[0];
    const latest = points[points.length - 1];
    const value = current?.value;
    const score = single ? value?.s ?? null : null;
    const rate = single ? (value ? value.s / value.full * 100 : null)
      : mean(points.map(p => p.value.s / p.value.full * 100));
    const record = student.exams?.[list[0]?.id];
    return { student, score, full: single ? definition.full : null, rate,
      cr: single ? value?.cr ?? null : mean(points.map(p => p.value.cr).filter(rankValue)),
      gr: single ? value?.gr ?? null : mean(points.map(p => p.value.gr).filter(rankValue)),
      crSource: value?.cr_source, grSource: value?.gr_source,
      change: single ? changeBetween(point(student, previousExam), current) : changeBetween(current, latest),
      n: points.length, status: points.length ? 'complete' : record ? 'partial' : 'missing', position: null,
    };
  }).filter(row => single || row.n > 0);
  const metric = row => single ? row.score : valid(row.rate) ? Number(row.rate.toFixed(8)) : null;
  rows.sort((a, b) => {
    const av = metric(a), bv = metric(b);
    if (valid(av) !== valid(bv)) return valid(av) ? -1 : 1;
    return (valid(av) && av !== bv ? bv - av : 0)
      || String(a.student.name || '').localeCompare(String(b.student.name || ''), 'zh-CN')
      || Number(a.student.id) - Number(b.student.id);
  });
  let previous = null, position = 0;
  rows.forEach((row, index) => {
    const value = metric(row);
    if (!valid(value)) return;
    if (value !== previous) { previous = value; position = index + 1; }
    row.position = position;
  });
  return { kind, label: definition.name, single, exams: list, availableExams: availableExams.length,
    validCount: rows.filter(row => row.n > 0).length, rows };
}

const PREVIEW_LIMIT = 5;
const KIND_LABELS = { total: '总成绩', arts: '文科', science: '理科' };
const heading = model => `${model.label}${model.single ? '榜' : '区间榜'}`;
const coverage = model => `${model.validCount} 人有完整成绩 · ${model.availableExams} 场可用考试`;
const boardRows = model => model.availableExams ? model.rows : [];
const rateText = row => valid(row.rate) ? `${fmt(row.rate)}%` : '—';
const scoreText = row => valid(row.score) ? `${fmt(row.score)} / ${fmt(row.full)}`
  : row.status === 'partial' ? '缺科 / 部分录入' : '无记录';

function scopeText({ exams, single }) {
  const name = exam => exam.name || exam.short || '未命名考试';
  if (!exams.length) return '未选择考试';
  if (single) return `单场 · ${name(exams[0])}`;
  return `区间 · ${name(exams[0])} 至 ${name(exams[exams.length - 1])}（${exams.length} 场考试）`;
}

function emptyText(model) {
  if (!model.exams.length) return '当前范围没有考试，暂无榜单。';
  if (!model.availableExams) return `当前${model.single ? '考试' : '范围'}未开齐${model.label}所需科目，暂无该类榜单。`;
  return '当前范围没有该类别的完整成绩。';
}

function changeHtml(value) {
  if (!valid(value)) return '—';
  if (value === 0) return '持平';
  return `<span class="${value > 0 ? 'above' : 'below'}">${value > 0 ? '↑' : '↓'}${fmt(Math.abs(value), 0)}</span>`;
}

function contents(model) {
  const rows = boardRows(model);
  const preview = model.validCount ? rows.slice(0, PREVIEW_LIMIT) : [];
  const controls = Object.entries(KIND_LABELS).map(([key, label]) =>
    `<button type="button" data-score-kind="${key}" aria-pressed="${key === model.kind}">${label}</button>`).join('');
  const title = esc(heading(model));
  const metric = model.single ? `${esc(model.label)} / 满分` : '平均得分率';
  const table = preview.length ? `<table class="sb-preview" aria-label="${title}预览">
    <thead><tr><th scope="col">本榜名次</th><th scope="col">姓名</th><th scope="col">${metric}</th></tr></thead>
    <tbody>${preview.map(row => `<tr data-board-student="${esc(row.student.id)}"><td><span class="sb-position">${fmt(row.position, 0)}</span></td><td>${esc(row.student.name)}</td><td>${model.single ? scoreText(row) : rateText(row)}</td></tr>`).join('')}</tbody></table>`
    : `<p class="sb-empty">${esc(emptyText(model))}</p>`;
  return `<div class="sb-head"><h3 title="${esc(scopeText(model))} · ${coverage(model)}">${title}</h3>
      <div class="sb-tools"><span class="sb-status" data-score-board-status role="status" aria-live="polite" aria-label="预览 ${preview.length}/${rows.length} 条" title="${coverage(model)}">${preview.length} / ${rows.length}</span>
      <div class="sb-kinds" role="group" aria-label="榜单成绩类别">${controls}</div>
      ${rows.length ? `<button type="button" class="sb-open" data-score-board-open="${model.kind}" aria-haspopup="dialog" aria-label="查看完整榜单" title="查看完整榜单">${icon('arrow')}</button>` : ''}</div></div>
    ${table}`;
}

function detailRows(model, rows, empty) {
  if (!rows.length) return `<tr><td colspan="6" class="sb-empty">${esc(empty)}</td></tr>`;
  const digits = model.single ? 0 : 1;
  return rows.map(row => {
    const rankTitle = model.single && (row.crSource === 'recorded' || row.grSource === 'recorded') ? '含原始导入的有效名次' : '系统内同场同类别的名次；区间为有效名次均值';
    return `<tr data-board-student="${esc(row.student.id)}"><td>${fmt(row.position, 0)}</td><td class="sb-name">${esc(row.student.name)}</td><td>${model.single ? scoreText(row) : `${row.n} / ${model.availableExams}`}</td><td>${rateText(row)}</td><td title="${rankTitle}">${fmt(row.cr, digits)} / ${fmt(row.gr, digits)}</td><td>${changeHtml(row.change)}</td></tr>`;
  }).join('');
}

const searchKey = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();
const resultCount = (shown, total) => `显示 ${shown}/${total} 条`;

// The dialog owns its shell and focus restoration. Search only projects rows of this ranked model.
export function scoreBoardDetail(model) {
  const rows = boardRows(model);
  const title = `${heading(model)} · 完整榜单`;
  const headers = model.single ? ['本榜名次', '姓名', `${model.label} / 满分`, '得分率', '班 / 级名次', '级名次变化']
    : ['本榜名次', '姓名', '完整 / 可用场次', '平均得分率', '平均班 / 级名次', '级名次变化'];
  const content = `<div data-score-board-detail>
    <div class="sb-filter" role="search" aria-label="筛选当前榜单">
      <label><span>姓名或学号</span><input type="search" data-score-board-search autocomplete="off" spellcheck="false" placeholder="输入姓名或学号"></label>
      <button type="button" data-score-board-clear disabled>清除筛选</button>
      <span class="sb-count" data-score-board-count role="status" aria-live="polite" aria-atomic="true">${resultCount(rows.length, rows.length)}</span>
    </div>
    <div class="sb-scroll" role="region" aria-label="完整榜单表格，可滚动查看" tabindex="0"><table aria-label="${esc(title)}">
      <thead><tr>${headers.map(text => `<th scope="col">${esc(text)}</th>`).join('')}</tr></thead>
      <tbody data-score-board-rows>${detailRows(model, rows, emptyText(model))}</tbody></table></div>
</div>`;
  return { title, context: `${scopeText(model)} · ${coverage(model)}`, content,
    onMount(body) {
      const input = body.querySelector('[data-score-board-search]');
      const clear = body.querySelector('[data-score-board-clear]');
      const count = body.querySelector('[data-score-board-count]');
      const tbody = body.querySelector('[data-score-board-rows]');
      const update = () => {
        const query = searchKey(input.value);
        const matches = query ? rows.filter(({ student }) => searchKey(student.name).includes(query) || searchKey(student.sno).includes(query)) : rows;
        tbody.innerHTML = detailRows(model, matches, query ? '未找到匹配的学生。请更换姓名、学号或清除筛选。' : emptyText(model));
        count.textContent = resultCount(matches.length, rows.length);
        clear.disabled = !input.value;
      };
      input.addEventListener('input', update);
      clear.addEventListener('click', () => { input.value = ''; update(); input.focus(); });
    },
  };
}

// The public renderer returns HTML, not a node. Hand its ranked snapshot to the binder
// without serializing students or keeping a roster alive after the report is discarded.
const pendingBoards = new WeakMap();

export function scoreLeaderboard(students, exams, options = {}) {
  const model = scoreLeaderboardModel(students, [...(exams || [])], options.kind, options);
  if (Array.isArray(students)) pendingBoards.set(students, { model, previousExam: options.previousExam ?? null });
  return `<div class="card" data-score-leaderboard>${contents(model)}</div>`;
}

export function bindScoreLeaderboards(root, { students, exams, previousExam, onChange } = {}) {
  const ranked = new Map(); // Local to this binding; at most one model per category.
  const modelFor = kind => {
    if (!ranked.has(kind)) ranked.set(kind, scoreLeaderboardModel(students, exams, kind, { previousExam }));
    return ranked.get(kind);
  };
  root.querySelectorAll('[data-score-leaderboard]').forEach(node => {
    if (node.dataset.scoreBoardBound) return;
    node.dataset.scoreBoardBound = 'true';
    const pending = pendingBoards.get(students);
    if (pending) {
      pendingBoards.delete(students);
      const scope = pending.model.exams;
      if (pending.previousExam === (previousExam ?? null) && scope.length === (exams?.length ?? 0)
        && scope.every((exam, index) => exam === exams[index])) ranked.set(pending.model.kind, pending.model);
    }
    node.addEventListener('click', event => {
      const button = event.target.closest?.('[data-score-kind], [data-score-board-open]');
      if (!button || !node.contains(button)) return;
      const { scoreKind, scoreBoardOpen } = button.dataset;
      if (KINDS.includes(scoreBoardOpen)) {
        openAnalysisDialog({ opener: button, ...scoreBoardDetail(modelFor(scoreBoardOpen)) });
      } else if (KINDS.includes(scoreKind)) {
        node.innerHTML = contents(modelFor(scoreKind));
        onChange?.(scoreKind);
        node.querySelector(`[data-score-kind="${scoreKind}"]`)?.focus();
      }
    });
  });
}

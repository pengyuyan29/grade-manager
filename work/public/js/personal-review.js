import { icon } from './icons.js';
import { confirmDialog, download, esc, fmt, signed } from './util.js';
import {
  byDate, compareSubjects, EMPTY_ARCHIVE, evaluateGoals, focusSubject, MAX_EXAMS, MAX_SUBJECTS,
  parseArchive, pasteSubjects, schoolExams, scoredSubjects, subjectTrends, validateExam, validateGoal,
} from './personal-model.js';

export const personalReviewSection = '<section class="report-section personal-review" id="person-review" tabindex="-1" aria-label="考后复盘"></section>';

const dateLabel = exam => exam.date || '日期未标注';
const subjectId = row => row.key || row.name;
const changeLabel = change => change == null ? '暂无可比记录' : `${signed(change)} 个百分点`;

function goalRows(results) {
  if (!results.length) return '';
  return `<ul class="review-list">${results.map(({ exam, goal, next, rate, achieved }) => {
    const subject = exam.subjects.find(row => subjectId(row) === goal.subject);
    const nextSubject = next?.subjects.find(row => subjectId(row) === goal.subject);
    const label = next ? (achieved ? '已达成' : '未达成') : '待验证';
    return `<li><div><strong>${esc(subject?.name || nextSubject?.name || '原科目')} · 目标 ${fmt(goal.target, 3)}%</strong>
      <small>${esc(exam.name)}${goal.action ? ' · ' + esc(goal.action) : ''}</small></div>
      <div><span class="tag">${label}</span>${next ? `<small>${esc(next.name)} · ${fmt(rate, 3)}%</small>` : ''}</div></li>`;
  }).join('')}</ul>`;
}

function focusNote(exam, exams) {
  if (!exam) return '';
  const focus = focusSubject(compareSubjects(exam, exams));
  if (!focus) return '<p class="hint">这场考试暂无可用的单科成绩。</p>';
  const evidence = focus.change < 0
    ? `比「${esc(focus.previous.exam.name)}」低 ${fmt(-focus.change)} 个百分点。`
    : '可先回看这科的失分题，记下一类反复出现的问题。';
  return `<p class="review-focus"><strong>${esc(exam.name)} · 优先复盘 ${esc(focus.name)}</strong><br>
    本场得分率 ${fmt(focus.rate)}%。${evidence}</p>`;
}

function goalForm(exam, source, exams) {
  const rows = scoredSubjects(exam);
  if (!rows.length) return '';
  const active = exam.goal?.subject || subjectId(focusSubject(compareSubjects(exam, exams)));
  return `<details class="review-control review-disclosure"><summary>${exam.goal ? '修改本场目标' : '给下次考试设个目标'}</summary>
    <form data-form="goal" data-source="${source}" data-id="${exam.id}">
      <div class="review-fields"><label>科目<select aria-label="目标科目" name="subject">${rows.map(row => {
        const key = subjectId(row);
        return `<option value="${esc(key)}"${key === active ? ' selected' : ''}>${esc(row.name)}</option>`;
      }).join('')}</select></label><label>目标得分率（%）<input name="target" inputmode="decimal" maxlength="10" value="${esc(exam.goal?.target)}" required></label></div>
      <label>复盘行动（选填）<input name="action" maxlength="120" value="${esc(exam.goal?.action)}" placeholder="例如：回看限时练习中做错的阅读题"></label>
      <p class="hint">用日期更晚的下一场同来源、同科成绩核对目标。</p>
      <div class="review-actions"><button class="btn small primary" type="submit">保存目标</button>
      ${exam.goal ? `<button class="btn small" type="button" data-review="delete-goal">删除目标</button>` : ''}</div>
      <p class="review-error" role="alert" hidden></p>
    </form></details>`;
}

function scoreHistory(exam, exams) {
  const comparisons = new Map(compareSubjects(exam, exams).map(row => [row.name, row]));
  return `<ul class="review-list">${exam.subjects.map(row => {
    const scored = comparisons.get(row.name);
    return `<li><div><strong>${esc(row.name)}</strong><small>${row.score === null ? '未录入' : fmt(row.score, 3)} / ${fmt(row.full, 3)}</small></div>
      <div>${scored ? `${fmt(scored.rate)}%<small>${changeLabel(scored.change)}</small>` : '—'}</div></li>`;
  }).join('')}</ul>`;
}

function subjectInput(row = {}) {
  return `<div class="review-score-input"><input name="subject" maxlength="20" value="${esc(row.name)}" placeholder="科目" required>
    <input name="score" inputmode="decimal" maxlength="18" value="${esc(row.score)}" placeholder="得分">
    <input name="full" inputmode="decimal" maxlength="18" value="${esc(row.full)}" placeholder="满分" required>
    <button class="btn small icon-only" type="button" data-review="remove-row" aria-label="移除" title="移除">${icon('close')}</button></div>`;
}

function practiceForm(exam, template) {
  const today = new Date();
  const date = new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return `<form class="review-control review-editor" data-form="practice" data-id="${exam?.id || ''}">
    <div class="review-fields"><label>自记考试名称<input name="name" value="${esc(exam?.name)}" maxlength="50" required></label>
    <label>考试日期<input type="date" name="date" value="${esc(exam?.date || date)}" required></label></div>
    <details class="review-disclosure"><summary>从 Excel 粘贴成绩</summary>
      <label>按科目、得分、满分粘贴三列<textarea name="paste" rows="3" maxlength="12000" placeholder="数学,112,150"></textarea></label>
      <button type="button" class="btn small" data-review="paste">替换下方科目</button></details>
    <div data-review-rows>${(exam?.subjects || template).map(subjectInput).join('')}</div>
    <p class="hint">得分可以留空，0 分会计入个人统计。</p>
    <div class="review-actions"><button class="btn small icon-only" type="button" data-review="add-row" aria-label="添加科目" title="添加科目">${icon('plus')}</button>
      <button class="btn small primary" type="submit">保存自记考试</button><button class="btn small" type="button" data-review="cancel">取消</button></div>
    <p class="review-error" role="alert" hidden></p></form>`;
}

function labelScoreInputs(form) {
  const rows = Array.from(form.querySelectorAll('.review-score-input'));
  rows.forEach((row, index) => {
    for (const [field, label] of [['subject', '科目'], ['score', '得分'], ['full', '满分']]) {
      row.querySelector(`[name="${field}"]`).setAttribute('aria-label', `第 ${index + 1} 行${label}`);
    }
    const remove = row.querySelector('button');
    remove.setAttribute('aria-label', `移除第 ${index + 1} 行科目`);
    remove.disabled = rows.length === 1;
  });
  form.querySelector('[data-review="add-row"]').disabled = rows.length >= MAX_SUBJECTS;
}

export function bindPersonalReview(root, { user, student, exams, scopeExams, scopeLabel, current }) {
  if (!root || user.role !== 'student' || Number(user.student_id) !== Number(student.id)) return;
  const key = `gm.personal-review.${user.id}.${student.id}`;
  const scopeIds = new Set(scopeExams.map(exam => `school-${exam.id}`));
  let raw = null;
  let archive = EMPTY_ARCHIVE;
  let storageError = '';
  let activePractice = null;
  let edit = null;

  try {
    raw = localStorage.getItem(key);
    if (raw !== null) archive = parseArchive(raw);
  } catch {
    storageError = '当前浏览器的个人记录无法读取。可以先导出原文件留存，或从有效备份恢复。';
  }

  function notify(text, form) {
    const message = (form?.isConnected && form.querySelector('.review-error')) || root.querySelector('[data-review-status]');
    if (!message) return;
    message.hidden = !text;
    message.textContent = text;
  }

  async function save(next, { replace = false, clear = false } = {}) {
    if (storageError && !replace && !clear) throw new Error(storageError);
    const expected = raw;
    const serialized = clear ? null : JSON.stringify(next);
    const write = () => {
      if (!root.isConnected) throw new Error('页面已经切换，请重新打开「我的成绩」。');
      let found;
      try { found = localStorage.getItem(key); }
      catch { throw new Error('无法读取浏览器存储，请检查站点数据权限。'); }
      if (found !== expected) throw new Error('其他标签页已更新个人记录，请刷新后重试。');
      try {
        if (clear) localStorage.removeItem(key);
        else localStorage.setItem(key, serialized);
      } catch { throw new Error('无法保存个人记录，请检查浏览器存储权限或可用空间。'); }
      raw = serialized;
      archive = next;
      storageError = '';
    };
    if (navigator.locks) await navigator.locks.request(key, write);
    else write();
  }

  function render() {
    const practiceOpen = root.querySelector('[data-practice]')?.open;
    const backupOpen = root.querySelector('[data-review-backup]')?.open;
    const school = schoolExams(student, exams, archive.schoolGoals);
    const scope = school.filter(exam => scopeIds.has(exam.id));
    const now = school.find(exam => exam.id === `school-${current?.id}`);
    const schoolResults = evaluateGoals(school).filter(result => scopeIds.has(result.exam.id) || scopeIds.has(result.next?.id));
    const trends = scope.length > 1 ? subjectTrends(scope) : [];
    const practices = byDate(archive.exams).reverse();
    const selected = practices.find(exam => exam.id === activePractice) || practices[0];
    const editing = edit ? practices.find(exam => exam.id === edit) : null;
    const template = (practices[0]?.subjects || [{ name: '语文', full: 150 }, { name: '数学', full: 150 }, { name: '英语', full: 150 }])
      .map(({ name, full }) => ({ name, full }));
    root.innerHTML = `<div class="report-section-title"><div><h3>考后复盘</h3><p>沿用上方考试范围，回看成绩并核对自己的目标。</p></div></div>
      <p class="review-status hint" data-review-status role="status"${storageError ? '' : ' hidden'}>${esc(storageError)}</p>
      <div class="card review-print"><h3>${scope.length > 1 ? '阶段复盘' : '校内考试复盘'} <span class="tag">${esc(scopeLabel || '暂无考试')}</span></h3>
        <p class="review-print-name">${esc(student.name)} · 校内考试</p>
        ${now ? focusNote(now, school) : '<p class="hint">当前范围暂无可用于复盘的校内成绩。</p>'}
        ${trends.length ? `<ul class="review-list" aria-label="范围内学科变化">${trends.map(row => `<li><div><strong>${esc(row.name)}</strong><small>${row.count} 场有成绩</small></div>
          <div>${row.change == null ? fmt(row.last.rate) + '%' : `${fmt(row.first.rate)}% → ${fmt(row.last.rate)}%`}<small>${changeLabel(row.change)}</small></div></li>`).join('')}</ul>` : ''}
        <p class="hint">跨场只比较日期明确的同科得分率，试卷难度可能不同。</p>
        ${schoolResults.length ? '<h4>个人目标</h4><p class="hint">目标结果可能引用当前范围之外的下一场同科成绩。</p>' + goalRows(schoolResults) : ''}
        ${now ? goalForm(now, 'school', school) : ''}
        ${scope.length ? `<button class="btn small review-control" type="button" data-review="print">打印本范围复盘</button>` : ''}
      </div>
      <details class="report-disclosure review-control" data-practice${practiceOpen ? ' open' : ''}><summary><span><b>自记考试</b><small>${practices.length} 场 · 自测或校外练习，保存在当前浏览器</small></span><span class="disclosure-toggle">${icon('plus')}</span></summary>
        <div class="disclosure-body"><p class="hint">自记考试单独复盘，不参与班级统计、排名或成就。</p>
          ${edit ? practiceForm(editing, template) : `<div class="review-actions"><button class="btn small primary icon-only" type="button" data-review="new" aria-label="录入自记考试" title="录入自记考试">${icon('plus')}</button></div>
            ${selected ? `<label class="review-practice-picker">历史自记考试<select data-practice-picker aria-label="历史自记考试">${practices.map(exam => `<option value="${exam.id}"${exam.id === selected.id ? ' selected' : ''}>${esc(exam.name)} · ${dateLabel(exam)}</option>`).join('')}</select></label>
              ${focusNote(selected, practices)}${scoreHistory(selected, practices)}
              ${goalRows(evaluateGoals(practices).filter(result => result.exam.id === selected.id || result.next?.id === selected.id))}${goalForm(selected, 'practice', practices)}
              <div class="review-actions"><button class="btn small icon-only" data-review="edit" data-id="${selected.id}" type="button" aria-label="修改自记考试" title="修改自记考试">${icon('edit')}</button><button class="btn small icon-only" data-review="delete" data-id="${selected.id}" type="button" aria-label="删除自记考试" title="删除自记考试">${icon('trash')}</button></div>` : '<p class="hint">还没有自记考试。</p>'}`}
        </div></details>
      <details class="report-disclosure review-control" data-review-backup${backupOpen ? ' open' : ''}><summary><span><b>个人记录备份</b><small>适用于此账号在当前浏览器保存的目标与自记考试</small></span><span class="disclosure-toggle">${icon('plus')}</span></summary>
        <div class="disclosure-body"><p class="hint">正式成绩仍通过原系统查询。换设备前请导出备份，共用设备可在备份后清除本机个人记录。</p>
          <div class="review-actions"><button class="btn small icon-only" type="button" data-review="export"${raw === null ? ' disabled' : ''} aria-label="导出备份" title="导出备份">${icon('download')}</button>
            <button class="btn small icon-only" type="button" data-review="restore" aria-label="从备份恢复" title="从备份恢复">${icon('undo')}</button><button class="btn small" type="button" data-review="clear"${raw === null ? ' disabled' : ''}>清除本机个人记录</button></div>
          <input type="file" accept=".json,application/json" data-review-file hidden></div></details>`;
    const form = root.querySelector('[data-form="practice"]');
    if (form) labelScoreInputs(form);
  }

  function goalChange(form, input) {
    const { id, source } = form.dataset;
    const goal = input ? validateGoal(input) : null;
    if (source === 'school') {
      const exam = schoolExams(student, exams, archive.schoolGoals).find(item => item.id === id);
      if (goal && !exam?.subjects.some(row => row.key === goal.subject)) throw new Error('请选择本场有成绩的科目。');
      const schoolGoals = archive.schoolGoals.filter(item => item.id !== id);
      if (goal) schoolGoals.push({ id, goal });
      return { ...archive, schoolGoals };
    }
    return { ...archive, exams: archive.exams.map(exam => exam.id === id ? validateExam({ ...exam, goal }) : exam) };
  }

  root.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.dataset.form) return;
    event.preventDefault();
    notify('', form);
    if (event.submitter) event.submitter.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      if (form.dataset.form === 'goal') {
        await save(goalChange(form, data));
        render();
        notify('目标已保存。');
      } else {
        const old = archive.exams.find(exam => exam.id === form.dataset.id);
        if (!old && archive.exams.length >= MAX_EXAMS) throw new Error('自记考试已达 300 场，请先备份并整理旧记录。');
        const id = old?.id || Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
        const subjects = Array.from(form.querySelectorAll('.review-score-input'), row => ({
          name: row.querySelector('[name="subject"]').value,
          score: row.querySelector('[name="score"]').value,
          full: row.querySelector('[name="full"]').value,
        }));
        const exam = validateExam({ id, name: data.name, date: data.date, subjects, goal: old?.goal });
        await save({ ...archive, exams: old ? archive.exams.map(item => item.id === id ? exam : item) : [...archive.exams, exam] });
        activePractice = id;
        edit = null;
        render();
        notify('自记考试已保存。');
      }
    } catch (error) { notify(error.message, form); }
    finally { if (event.submitter) event.submitter.disabled = false; }
  });

  root.addEventListener('change', async event => {
    if (event.target.matches('[data-practice-picker]')) {
      activePractice = event.target.value;
      render();
      root.querySelector('[data-practice-picker]').focus();
      return;
    }
    if (!event.target.matches('[data-review-file]')) return;
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('备份文件不能超过 4 MB。');
      let next;
      try { next = parseArchive(await file.text()); }
      catch { throw new Error('这份文件不是有效的个人记录备份。'); }
      if (!root.isConnected || !await confirmDialog('从备份恢复', `将用备份中的 ${next.exams.length} 场自记考试及目标替换本机个人记录。`)) return;
      await save(next, { replace: true });
      edit = null;
      render();
      notify('个人记录已恢复。');
    } catch (error) { notify(error.message); }
  });

  root.addEventListener('click', async event => {
    const button = event.target.closest('button[data-review]');
    if (!button) return;
    const action = button.dataset.review;
    const form = button.closest('form');
    try {
      if (['add-row', 'remove-row', 'paste'].includes(action)) {
        const rows = form.querySelector('[data-review-rows]');
        if (action === 'add-row') rows.insertAdjacentHTML('beforeend', subjectInput());
        else if (action === 'remove-row') button.closest('.review-score-input').remove();
        else rows.innerHTML = pasteSubjects(form.elements.paste.value).map(subjectInput).join('');
        labelScoreInputs(form);
        notify('', form);
        rows.querySelector(action === 'add-row' ? '.review-score-input:last-child input' : 'input').focus();
      } else if (['new', 'edit', 'cancel'].includes(action)) {
        edit = action === 'new' ? 'new' : action === 'edit' ? button.dataset.id : null;
        render();
        root.querySelector(edit ? '[data-form="practice"] input' : '[data-review="new"]').focus();
      } else if (action === 'delete') {
        if (!await confirmDialog('删除自记考试', '此场自记考试及关联目标将从本机移除。')) return;
        await save({ ...archive, exams: archive.exams.filter(exam => exam.id !== button.dataset.id) });
        render();
        notify('自记考试已删除。');
      } else if (action === 'delete-goal') {
        if (!await confirmDialog('删除个人目标', '此目标及核对结果将从本机移除。')) return;
        await save(goalChange(form, null));
        render();
        notify('目标已删除。');
      } else if (action === 'export') {
        download('个人记录备份.json', storageError ? raw : JSON.stringify(archive, null, 2), 'application/json');
      } else if (action === 'restore') root.querySelector('[data-review-file]').click();
      else if (action === 'clear') {
        if (!await confirmDialog('清除本机个人记录', '将删除当前浏览器里此账号的自记考试和个人目标。')) return;
        await save(EMPTY_ARCHIVE, { clear: true });
        edit = null;
        render();
        notify('本机个人记录已清除。');
      } else if (action === 'print') {
        document.body.classList.add('print-person-review');
        window.addEventListener('afterprint', () => document.body.classList.remove('print-person-review'), { once: true });
        window.print();
      }
    } catch (error) { notify(error.message, form); }
  });

  render();
}

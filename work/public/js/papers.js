import { icon } from './icons.js';
/**
 * 试卷讲评 · 逐题卷面与答题卡查看
 * 数据源：教师导入的新教育平台「答题情况」采集 JSON 与答题卡扫描图。
 */
import { api } from './api.js';
import { esc, fmt, valid, toast, modal, confirmDialog } from './util.js';


const SUBJ_ORDER = ['yw', 'sx', 'yy', 'wl', 'hx', 'sw', 'zz', 'ls', 'dl'];
const state = { mode: 'list', paperId: null, paper: null, my: null, subject: null, studentId: null, studentName: '' };
export function resetPaperView(examId = null, userId) { state.mode = 'list'; state.paperId = null; state.filterExamId = examId; if (userId !== undefined) state.userId = userId; }

function isTeacherRole(user) { return !!user && (user.role === 'teacher' || user.role === 'admin'); }

/** 轻量清洗题干 HTML（数据来自平台采集，去掉危险节点与内联事件）。 */
function cleanHtml(s) {
  const template = document.createElement('template');
  template.innerHTML = String(s || '');
  const allowed = new Set('P DIV SPAN B STRONG I EM U SUB SUP BR UL OL LI TABLE THEAD TBODY TR TH TD IMG'.split(' '));
  const blocked = new Set('SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH FORM INPUT BUTTON LINK META TEMPLATE'.split(' '));
  function walk(parent) {
    [...parent.childNodes].forEach(node => {
      if (node.nodeType === 8) { node.remove(); return; }
      if (node.nodeType !== 1) return;
      if (blocked.has(node.tagName)) { node.remove(); return; }
      walk(node);
      if (!allowed.has(node.tagName)) { node.replaceWith(...node.childNodes); return; }
      [...node.attributes].forEach(attr => {
        const name = attr.name.toLowerCase();
        const safeText = ['alt', 'title'].includes(name);
        const safeSpan = ['colspan', 'rowspan'].includes(name) && /^[1-9]\d?$/.test(attr.value);
        const safeImage = node.tagName === 'IMG' && name === 'src' && (/^\/paper-files\/\d+\/[a-z0-9_]+\.(png|jpe?g)$/i.test(attr.value) || /^data:image\/(png|jpeg|gif);base64,[a-z0-9+/=]+$/i.test(attr.value));
        if (!safeText && !safeSpan && !safeImage) node.removeAttribute(attr.name);
      });
      if (node.tagName === 'IMG') { node.setAttribute('loading','lazy'); if (!node.hasAttribute('src')) node.remove(); }
    });
  }
  walk(template.content);
  return template.innerHTML;
}

function textOrScan(s, subjective) {
  const v = String(s || '').trim();
  if (v) return esc(v.length > 60 ? v.slice(0, 60) + '…' : v);
  return subjective ? '<span class="muted">（扫描作答，见答题卡）</span>' : '<span class="muted">—</span>';
}

function imgStrip(paperId, files) {
  if (!files || !files.length) return '<div class="empty">未上传图片，教师可在列表页上传答题卡压缩包。</div>';
  return `<div class="paper-imgs">${files.map((f) =>
    `<a href="/paper-files/${paperId}/${encodeURIComponent(f)}" target="_blank" rel="noopener" title="点击查看大图"><img loading="lazy" src="/paper-files/${paperId}/${encodeURIComponent(f)}" alt="${esc(f)}"></a>`).join('')}</div>`;
}

function questionIndex(paper) {
  const map = {};
  for (const q of paper.questions || []) {
    const key = q.code + '|' + q.no;
    if (!map[key]) map[key] = q;
  }
  return map;
}

function paperSubjects(paper) {
  return SUBJ_ORDER.filter((c) => paper.subject_meta && paper.subject_meta[c]);
}

/* ------------------------------ 列表页 ------------------------------ */

function listHtml(papers, teacher) {
  const rows = papers.map((p) => `<tr>
    <td class="l" data-label="试卷"><a href="#/papers" data-paper="${p.id}" class="strong">${esc(p.name)}</a><br><span class="muted small">${p.question_count} 题 · 更新于 ${(p.updated_at || '').slice(0, 10)}</span></td>
    <td data-label="关联考试">${esc(examNameOf(p))}</td>
    <td data-label="试卷图片">${Object.keys(p.images && p.images.blank || {}).length}/${Object.keys(p.subject_meta || {}).length} 科</td>
    <td class="l" data-label="操作">
      <button class="btn small icon-only" data-paper="${p.id}" aria-label="查看" title="查看">${icon('search')}</button>
      ${teacher ? `<button class="btn ghost small" data-upload="${p.id}">传图</button>
      <button class="btn ghost small danger icon-only" data-del="${p.id}" aria-label="删除" title="删除">${icon('trash')}</button>` : ''}
    </td>
  </tr>`).join('');
  return `<div class="card papers-head">
    <h3>试卷列表</h3>
    <label class="paper-filter">考试 <select id="paperFilter" aria-label="筛选试卷考试"><option value="">全部考试</option>${(state.exams || []).map(exam=>`<option value="${exam.id}" ${Number(state.filterExamId)===Number(exam.id)?'selected':''}>${esc(exam.name)}</option>`).join('')}</select></label>
    ${teacher ? `<button class="btn primary" id="btnImport">导入答题数据</button>` : ''}
  </div>
  ${papers.length ? `<div class="card paper-list"><div class="twrap"><table>
    <thead><tr><th class="l">试卷</th><th>关联考试</th><th>答题卡</th><th class="l">操作</th></tr></thead>
    <tbody>${rows}</tbody></table></div></div>`
    : `<div class="card"><div class="empty">${teacher ? '还没有可查看的试卷。导入答题数据后即可开始讲评。' : '老师暂未提供你的试卷资料。可以先查看「我的成绩」，试卷准备好后会显示在这里。'}</div></div>`}`;
}

function examNameOf(p) {
  const e = (state.exams || []).find((x) => Number(x.id) === Number(p.exam_id));
  return e ? e.name : (p.exam_id ? '考试 #' + p.exam_id : '未关联');
}

/* ------------------------------ 详情页 ------------------------------ */

export function overviewHtml(paper) {
  const an = paper.analysis || {};
  const subs = paperSubjects(paper);
  const cards = subs.map((c) => {
    const meta = paper.subject_meta[c] || {};
    const a = (an.subjects || {})[c];
    const questions = (paper.questions || []).filter((q) => q.code === c);
    const importedFull = questions.reduce((sum, q) => sum + (Number(q.total) || 0), 0);
    const ratio = a && valid(a.classRatio) ? a.classRatio : null;
    const cls = ratio === null ? '' : ratio >= 80 ? 'good' : ratio >= 60 ? '' : 'bad';
    const avg = a && valid(a.classAvgTotal) ? fmt(a.classAvgTotal, 1) : '—';
    return `<div class="paper-sub-card ${cls}">
      <b>${esc(meta.name || c)}</b>
      <span class="ratio">${ratio === null ? '—' : ratio + '%'}</span>
      <small>已导入题目均分 ${avg} / ${fmt(importedFull, 1)}</small>
      <small>考试科目满分 ${meta.full || '—'} · 已导入 ${questions.length} 题</small>
      <small>客观题 ${a && valid(a.objective.ratio) ? a.objective.ratio + '%' : '—'} · 主观题 ${a && valid(a.subjective.ratio) ? a.subjective.ratio + '%' : '—'}（已导入题目）</small>
    </div>`;
  }).join('');
  return `<section class="card"><h3>已导入题目概览 <span class="tag">按已导入题目的班级均分计算得分率</span></h3>
    <div class="paper-sub-grid">${cards || '<div class="empty">暂无题目数据</div>'}</div></section>`;
}

function fmtAdvice(t) {
  return esc(t).split(/\n+/).map((line) => {
    const l = line.trim();
    if (!l) return '';
    const m = l.match(/^【([^】]+)】\s*(.*)$/);
    if (m) {
      if (m[1] === '结论') return '<div class="advice-verdict">' + m[2] + '</div>';
      return '<p class="advice-sec"><strong>【' + m[1] + '】</strong>' + (m[2] || '') + '</p>';
    }
    if (l.startsWith('- ') || /^[-·•]\s/.test(l)) return '<div class="advice-li">' + l.replace(/^[-·•]\s*/, '') + '</div>';
    return '<p>' + l + '</p>';
  }).join('');
}

function adviceHtml(paper, teacher) {
  const advice = paper.advice || {};
  const summary = paper.summary || '';
  if (!summary && !Object.keys(advice).length && !teacher) return '';
  const codes = SUBJ_ORDER.filter((c) => advice[c]);
  const items = codes.map((c, i) => {
    const name = esc((paper.subject_meta[c] || {}).name || c);
    return `<details class="advice-item" ${i === 0 ? 'open' : ''}>
      <summary>${icon('next')}<span class="advice-sub">${name}</span></summary>
      <div class="advice-body">${fmtAdvice(advice[c])}</div>
    </details>`;
  }).join('');
  const editBtn = teacher ? ` <button class="btn ghost small icon-only" data-edit-advice="${paper.id}" aria-label="编辑总结与建议" title="编辑总结与建议">${icon('edit')}</button>` : '';
  return `<section class="card"><h3>考试总结与分科建议${editBtn}</h3>
    ${summary ? `<div class="paper-summary">${fmtAdvice(summary)}</div>` : ''}
    ${items ? `<h4 style="margin-top:14px">分科学习建议 <span class="tag">点击科目展开</span></h4><div class="advice-list">${items}</div>` : ''}
  </section>`;
}

function weakHtml(paper) {
  const w = (paper.analysis || {}).weakest || [];
  if (!w.length) return '';
  const rows = w.map((x) => `<tr>
    <td class="l">${esc(x.subjectName)} · ${esc(x.no)}</td><td>${esc(x.type || '—')}</td>
    <td>${x.total}</td><td>${fmt(x.classAvg, 1)}</td>
    <td><span class="ratio-chip ${x.ratio < 40 ? 'bad' : x.ratio < 60 ? 'warn' : ''}">${x.ratio}%</span></td>
  </tr>`).join('');
  return `<section class="card"><h3>薄弱题 Top ${Math.min(12, w.length)} <span class="tag">班级得分率最低</span></h3>
    <div class="twrap"><table><thead><tr><th class="l">题目</th><th>题型</th><th>满分</th><th>班级均分</th><th>得分率</th></tr></thead>
    <tbody>${rows}</tbody></table></div></section>`;
}

function subjectSectionHtml(paper) {
  const subs = paperSubjects(paper);
  const cur = subs.includes(state.subject) ? state.subject : subs[0];
  state.subject = cur;
  const tabs = subs.map((c) => `<button class="chip ${c === cur ? 'on' : ''}" data-sub="${c}">${esc((paper.subject_meta[c] || {}).name || c)}</button>`).join('');
  const qs = (paper.questions || []).filter((q) => q.code === cur);
  const rows = qs.map((q) => {
    const r = valid(q.stats.classRatio) ? q.stats.classRatio : null;
    const rCls = r === null ? '' : r < 40 ? 'bad' : r < 60 ? 'warn' : '';
    return `<tr>
      <td class="l"><b>${esc(q.no)}</b></td><td>${esc(q.type || '—')}</td><td>${q.total}</td>
      <td class="l q-answer">${esc(q.answer || '—')}</td>
      <td>${valid(q.stats.classAvg) ? fmt(q.stats.classAvg, 1) : '—'}</td>
      <td>${r === null ? '—' : r + '%'}</td>
      <td>${valid(q.stats.gradeRatio) ? q.stats.gradeRatio + '%' : '—'}</td>
    </tr>`;
  }).join('');
  const blanks = (paper.images && paper.images.blank && paper.images.blank[cur]) || [];
  return `<section class="card"><h3>逐题统计 ${tabs}</h3>
    <div class="twrap"><table><thead><tr><th class="l">题号</th><th>题型</th><th>满分</th><th class="l">答案</th><th>班级均分</th><th>班级得分率</th><th>年级得分率</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <details class="question-evidence"><summary>展开本学科题干与解析（${qs.length} 题）</summary>${qs.map(q => `<article class="question-card"><h4>第 ${esc(q.no)} 题 · 满分 ${esc(q.total)}</h4><div class="question-stem">${cleanHtml(q.parentStem || '')}${cleanHtml(q.stem || '') || '<p class="muted">暂无文字题干，请参考空白卷。</p>'}</div><p><b>参考答案：</b>${esc(q.answer || '未提供')}</p>${q.explanation ? `<div class="question-explanation"><b>解析</b>${cleanHtml(q.explanation)}</div>` : ''}</article>`).join('')}</details>
    <h4 style="margin-top:14px">答题卡（空白卷）</h4>${imgStrip(paper.id, blanks)}</section>`;
}

function detailHtml(paper, teacher) {
  const my = state.my;
  const answersList = teacher ? `<section class="card"><h3>已导入的个人作答</h3><div id="answersBox" class="muted small">加载中…</div></section>` : '';
  const mySection = (!teacher && my) ? personalPaperHtml(paper, my, true) : '';
  return `<div class="card papers-head">
    <div><button class="btn ghost small icon-only" data-back="1" aria-label="返回列表" title="返回列表">${icon('back')}</button></div>
    <h3>${esc(paper.name)}</h3>
    <div>${teacher ? `<button class="btn small icon-only" data-upload="${paper.id}" aria-label="上传答题卡图片" title="上传答题卡图片">${icon('upload')}</button> <button class="btn small ghost icon-only" data-ownership aria-label="核对图片归属" title="核对图片归属">${icon('users')}</button>` : ''}</div>
  </div>
  ${overviewHtml(paper)}${adviceHtml(paper, teacher)}${weakHtml(paper)}${subjectSectionHtml(paper)}${mySection}${answersList}
  <div id="studentView"></div>`;
}

/* --------------------------- 个人作答视图 --------------------------- */

function personalPaperHtml(paper, ans, compact) {
  const subs = paperSubjects(paper).filter((c) => ans.subjects && ans.subjects[c]);
  if (!subs.length) return '';
  const cur = subs.includes(state.subject) ? state.subject : subs[0];
  state.subject = cur;
  const meta = paper.subject_meta[cur] || {};
  const qmap = questionIndex(paper);
  const mine = ans.subjects[cur] || { answers: [], total: null };
  const tabs = subs.map((c) => `<button class="chip ${c === cur ? 'on' : ''}" data-sub="${c}">${esc((paper.subject_meta[c] || {}).name || c)}</button>`).join('');
  const rows = mine.answers.map((a) => {
    const q = qmap[cur + '|' + a.no] || {};
    const sc = valid(a.score) ? a.score : null;
    const r = sc !== null && q.total > 0 ? Math.round((sc / q.total) * 100) : null;
    const cls = r === null ? '' : r >= 80 ? 'good' : r >= 60 ? '' : 'bad';
    return `<tr class="${cls}">
      <td class="l"><b>${esc(a.no)}</b></td><td>${q.total != null ? q.total : '—'}</td>
      <td class="l">${textOrScan(a.my, q.subjective)}</td>
      <td class="l q-answer">${esc(q.answer || '—')}</td>
      <td>${sc === null ? '—' : sc}${r === null ? '' : ` <span class="muted small">(${r}%)</span>`}</td>
      <td>${valid(q.stats.classAvg) ? fmt(q.stats.classAvg, 1) : '—'}</td>
    </tr>`;
  }).join('');
  const scans = (paper.images && paper.images.answer && paper.images.answer[cur]) || [];
  return `<section class="card ${compact ? '' : 'paper-student-card'}">
    ${compact ? '' : `<h3>${esc(ans.student_name || ans.name || '')} · 作答详情 <span class="tag">总分 ${valid(ans.total) ? ans.total : '—'}</span></h3>`}
    ${compact ? `<h4 style="margin-top:6px">我的作答 <span class="tag">${esc(meta.name || cur)} ${valid(mine.total) ? mine.total + ' 分' : ''}</span> ${tabs}</h4>` : `<div style="margin-bottom:8px">${tabs}</div>`}
    <div class="twrap"><table><thead><tr><th class="l">题号</th><th>满分</th><th class="l">我的作答</th><th class="l">正确答案</th><th>得分</th><th>班级均分</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <h4 style="margin-top:14px">我的答题卡</h4>${imgStrip(paper.id, scans)}
  </section>`;
}

/* ------------------------------ 主视图 ------------------------------ */

export async function paperView({ user, exams, classId, onChanged }) {
  if (state.userId !== user.id) { resetPaperView(); state.userId = user.id; }
  state.exams = exams || [];
  const teacher = isTeacherRole(user);

  /* 学生详情：直接拿自己的试卷数据 */
  if (state.mode === 'detail' && state.paperId) {
    try {
      const r = await api.get('/api/papers/' + state.paperId);
      state.paper = r.paper;
      state.my = r.my_answers || null;
      const html = `<div class="papers-wrap">${detailHtml(state.paper, teacher)}</div>`;
      return { html, bind: (root) => bindDetail(root || document, teacher, onChanged, user) };
    } catch (e) {
      state.mode = 'list';
    }
  }

  /* 学生个人作答视图（教师入口） */
  if (state.mode === 'student' && state.paperId && state.studentId) {
    const [pr, ar] = await Promise.all([
      api.get('/api/papers/' + state.paperId),
      api.get('/api/papers/' + state.paperId + '/answers/' + state.studentId),
    ]);
    state.paper = pr.paper;
    state.paper.images = { ...(state.paper.images || {}), answer: ar.images || {} };
    const html = `<div class="papers-wrap">
      <div class="card papers-head"><div><button class="btn ghost small icon-only" data-back="2" aria-label="返回试卷" title="返回试卷">${icon('back')}</button></div>
      <h3>${esc(ar.student || '')} · 逐题作答</h3><div></div></div>
      ${personalPaperHtml(state.paper, ar.answers, false)}
    </div>`;
    return { html, bind: (root) => bindStudent(root || document, teacher, user) };
  }

  /* 列表 */
  const r = await api.get('/api/papers');
  const rows = (r.papers || []).filter(p => !state.filterExamId || Number(p.exam_id) === Number(state.filterExamId)).filter(p=>!classId || (p.class_id ? Number(p.class_id)===Number(classId) : ((state.exams.find(exam=>Number(exam.id)===Number(p.exam_id)) || {}).class_ids || []).map(Number).includes(Number(classId))));
  const html = `<div class="papers-wrap">${listHtml(rows, teacher)}</div>`;
  return { html, bind: (root) => bindList(root || document, teacher, user, exams, onChanged) };
}

/* ------------------------------ 事件绑定 ------------------------------ */

async function gotoDetail(id) {
  state.mode = 'detail'; state.paperId = Number(id); state.subject = null;
  location.hash = '#/papers';
  window.dispatchEvent(new Event('hashchange'));
}

function bindList(root, teacher, user, exams, onChanged) {
  root.querySelector('#paperFilter')?.addEventListener('change', event => { state.filterExamId = Number(event.target.value) || null; window.dispatchEvent(new Event('hashchange')); });
  root.querySelectorAll('[data-paper]').forEach((b) => b.addEventListener('click', () => gotoDetail(b.dataset.paper)));
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('删除试卷', '将同时删除逐题作答与图片索引，确定删除？'))) return;
    try { const response = await fetch('/api/papers/' + b.dataset.del, { method: 'DELETE', credentials: 'same-origin' }); const result = await response.json(); if (!response.ok) throw new Error(result.error || '删除失败'); toast('已删除', 'ok'); window.dispatchEvent(new Event('hashchange')); }
    catch (e) { toast(e.message || '删除失败', 'err'); }
  }));
  root.querySelectorAll('[data-upload]').forEach((b) => b.addEventListener('click', () => openUploadModal(Number(b.dataset.upload))));
  const btn = root.querySelector('#btnImport');
  if (btn) btn.addEventListener('click', () => openImportModal(exams || []));
}

function bindDetail(root, teacher, onChanged, user) {
  bindImages(root);
  root.querySelector('[data-ownership]')?.addEventListener('click', () => openOwnership(state.paper));
  root.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => { state.mode = 'list'; state.paperId = null; window.dispatchEvent(new Event('hashchange')); }));
  root.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => { state.subject = b.dataset.sub; window.dispatchEvent(new Event('hashchange')); }));
  root.querySelectorAll('[data-upload]').forEach((b) => b.addEventListener('click', () => openUploadModal(Number(b.dataset.upload))));
  root.querySelectorAll('[data-edit-advice]').forEach((b) => b.addEventListener('click', () => openAdviceModal(state.paper)));
  if (teacher) loadAnswersList(root);
}

function openAdviceModal(paper) {
  if (!paper) return;
  const advice = paper.advice || {};
  const codes = SUBJ_ORDER.filter((c) => (paper.subject_meta || {})[c] || advice[c]);
  const body = `<div class="advice-edit">
    <label>考试总结</label>
    <textarea id="advSummary" rows="6">${esc(paper.summary || '')}</textarea>
    ${codes.map((c) => `<label>${esc((paper.subject_meta[c] || {}).name || c)}</label>
    <textarea data-adv="${c}" rows="4">${esc(advice[c] || '')}</textarea>`).join('')}
  </div>`;
  const m = modal('编辑考试总结与分科建议', body, { width: 720, footer: `<button class="btn primary" id="advSave">保存</button> <button class="btn ghost" data-close>取消</button>` });
  document.body.appendChild(m);
  m.querySelector('#advSave').addEventListener('click', async () => {
    const adviceObj = {};
    m.querySelectorAll('[data-adv]').forEach((t) => { if (t.value.trim()) adviceObj[t.dataset.adv] = t.value; });
    const btn = m.querySelector('#advSave');
    btn.disabled = true;
    try {
      await api.post('/api/papers/' + paper.id + '/advice', { summary: m.querySelector('#advSummary').value, advice: adviceObj });
      toast('总结与建议已保存', 'ok');
      m.remove();
      window.dispatchEvent(new Event('hashchange'));
    } catch (e) { toast(e.message || '保存失败', 'err'); btn.disabled = false; }
  });
}

function bindStudent(root, teacher, user) {
  bindImages(root);
  root.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => { state.mode = 'detail'; state.studentId = null; window.dispatchEvent(new Event('hashchange')); }));
  root.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => { state.subject = b.dataset.sub; window.dispatchEvent(new Event('hashchange')); }));
}

function bindImages(root) {
  root.querySelectorAll('.paper-imgs a').forEach(opener => opener.addEventListener('click', event => {
    event.preventDefault();
    const links = [...opener.closest('.paper-imgs').querySelectorAll('a')];
    let index = links.indexOf(opener);
    const dialog = document.createElement('dialog'); dialog.className = 'paper-viewer';
    dialog.setAttribute('aria-label','试卷图片查看器');
    dialog.innerHTML = `<header><button class="btn icon-only" data-prev aria-label="上一页" title="上一页">${icon('previous')}</button><span role="status"></span><button class="btn icon-only" data-next aria-label="下一页" title="下一页">${icon('next')}</button><label>缩放 <input type="range" min="50" max="200" value="100" aria-label="图片缩放比例"></label><button class="btn icon-only" data-close-viewer aria-label="关闭" title="关闭">${icon('close')}</button></header><div class="paper-viewer-canvas"><img alt=""></div>`;
    function show() { const image = dialog.querySelector('img'); image.src = links[index].href; image.alt = links[index].querySelector('img').alt; dialog.querySelector('[role=status]').textContent = (index+1) + ' / ' + links.length; dialog.querySelector('[data-prev]').disabled = index===0; dialog.querySelector('[data-next]').disabled = index===links.length-1; }
    dialog.querySelector('[data-prev]').onclick = () => { if (index>0) {index--;show();} };
    dialog.querySelector('[data-next]').onclick = () => { if (index<links.length-1) {index++;show();} };
    dialog.querySelector('input').oninput = event => { dialog.querySelector('img').style.width = event.target.value + '%'; };
    dialog.querySelector('[data-close-viewer]').onclick = () => dialog.close();
    dialog.addEventListener('close',()=>{dialog.remove();opener.focus();});
    dialog.addEventListener('keydown',event=>{if(event.target.matches('input'))return;if(event.key==='ArrowLeft'&&index>0){index--;show();}if(event.key==='ArrowRight'&&index<links.length-1){index++;show();}});
    document.body.appendChild(dialog);show();dialog.showModal();
  }));
}

async function openOwnership(paper) {
  let students;
  try { students = (await api.get('/api/papers/' + paper.id + '/answers')).answers || []; } catch (e) { toast(e.message,'err'); return; }
  const files = Object.values(paper.images && paper.images.answer || {}).flat();
  const m = modal('核对作答图归属', `<p>先核对图中的姓名与学号，只勾选属于所选学生的作答图。确认后该学生可查看这些图片。</p><label>所属学生<select id="ownerStudent"><option value="">请选择学生</option>${students.map(s=>`<option value="${s.student_id}">${esc(s.student_name)} · ${esc(s.sno)}</option>`).join('')}</select></label><div class="ownership-grid">${files.map(file=>`<label><input type="checkbox" value="${esc(file)}"><img loading="lazy" src="/paper-files/${paper.id}/${encodeURIComponent(file)}" alt="${esc(file)}"><span>${esc(file)}</span></label>`).join('') || '<p>暂无作答图，请先上传。</p>'}</div><p id="ownerMessage" role="status"></p>`, {width:720,footer:`<button class="btn ghost" data-close>取消</button><button class="btn primary" id="ownerSave">确认归属</button>`});
  document.body.appendChild(m);
  m.querySelector('#ownerSave').onclick = async event => {
    const button=event.target;button.disabled=true;
    try { await api.post('/api/papers/'+paper.id+'/image-ownership',{student_id:Number(m.querySelector('#ownerStudent').value),files:[...m.querySelectorAll('input:checked')].map(input=>input.value)});m.remove();toast('图片归属已保存','ok');window.dispatchEvent(new Event('hashchange')); }
    catch(e){m.querySelector('#ownerMessage').textContent=e.message;button.disabled=false;}
  };
}

async function loadAnswersList(root) {
  const box = root.querySelector('#answersBox');
  if (!box) return;
  try {
    const r = await api.get('/api/papers/' + state.paperId + '/answers');
    const list = r.answers || [];
    if (!list.length) { box.innerHTML = '<div class="empty">暂无个人作答。导入时选择班级，并使用唯一学号匹配学生。</div>'; return; }
    box.innerHTML = `<div class="twrap"><table><thead><tr><th class="l">学生</th><th>学号</th><th>小题总分</th><th class="l">操作</th></tr></thead><tbody>
      ${list.map((a) => `<tr><td class="l"><b>${esc(a.student_name)}</b></td><td>${esc(a.sno || '—')}</td><td>${valid(a.total) ? a.total : '—'}</td>
      <td class="l"><button class="btn small" data-stu="${a.student_id}">查看逐题作答</button></td></tr>`).join('')}
    </tbody></table></div>`;
    box.querySelectorAll('[data-stu]').forEach((b) => b.addEventListener('click', () => {
      state.mode = 'student'; state.studentId = Number(b.dataset.stu); state.subject = null;
      window.dispatchEvent(new Event('hashchange'));
    }));
  } catch (e) {
    box.innerHTML = '<div class="empty">作答列表加载失败。</div>';
  }
}

/* ------------------------------ 导入弹窗 ------------------------------ */

async function openImportModal(exams) {
  let classes;
  try { classes = (await api.classes()).classes || []; } catch (e) { toast(e.message, 'err'); return; }
  const opts = '<option value="">请选择考试</option>' + exams.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
  const m = modal('导入答题数据', `
    <p class="muted small">先选择考试和班级，再预览匹配结果。提交只覆盖当前学生的作答，保留其他学生记录。</p>
    <div class="form-row"><label>关联考试</label><select id="impExam">${opts}</select></div>
    <div class="form-row"><label>所属班级</label><select id="impClass"><option value="">请先选择考试</option></select></div>
    <div class="form-row"><label>学生学号（可选）</label><input id="impSno" placeholder="JSON 缺少学号或存在重名时填写"></div>
    <div class="form-row"><label>答题情况 JSON</label><input type="file" id="impFile" accept=".json,application/json"></div>
    <div id="impMsg" role="status"></div>
  `, { width: 580, footer: `<button class="btn ghost" data-close>取消</button><button class="btn" id="impPreview">预览匹配结果</button><button class="btn primary" id="impGo" disabled>确认导入</button>` });
  document.body.appendChild(m);
  let payload = null, confirmation = null, generation = 0;
  const message = m.querySelector('#impMsg'), go = m.querySelector('#impGo'), preview = m.querySelector('#impPreview');
  function reset() { generation++; payload = null; confirmation = null; go.disabled = true; message.textContent = ''; }
  m.querySelector('#impExam').addEventListener('change', () => {
    const exam = exams.find(e => Number(e.id) === Number(m.querySelector('#impExam').value));
    m.querySelector('#impClass').innerHTML = '<option value="">请选择班级</option>' + classes.filter(c => (exam && exam.class_ids || []).map(Number).includes(Number(c.id))).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    reset();
  });
  ['#impClass', '#impSno', '#impFile'].forEach(selector => m.querySelector(selector).addEventListener('input', reset));
  preview.addEventListener('click', async () => {
    reset(); const version = generation;
    const file = m.querySelector('#impFile').files[0];
    if (!file) { message.textContent = '请选择 JSON 文件'; return; }
    preview.disabled = true;
    try {
      const data = JSON.parse(await file.text());
      const sno = m.querySelector('#impSno').value.trim(); if (sno) data.sno = sno;
      const next = { paper: data, exam_id: Number(m.querySelector('#impExam').value), class_id: Number(m.querySelector('#impClass').value) };
      const result = await api.post('/api/papers/preview', next);
      if (version !== generation || !m.isConnected) return;
      payload = next; confirmation = result.confirmation; go.disabled = false;
      message.innerHTML = `<div class="import-preview"><b>${esc(result.action)} · ${result.questions} 题</b><dl><dt>考试 / 班级</dt><dd>${esc(result.exam)} / ${esc(result.class_name)}</dd><dt>学生匹配</dt><dd>${esc(result.student)}</dd><dt>作答变化</dt><dd>覆盖 ${result.overwritten_answers} 人；保留其他 ${result.preserved_answers} 人</dd></dl><p>请核对后确认；预览不会写入记录。</p></div>`;
    } catch (e) { if (version === generation) message.textContent = e.message || '文件格式不正确'; }
    finally { preview.disabled = false; }
  });
  m.querySelector('#impGo').addEventListener('click', async () => {
    if (!payload || !confirmation) return;
    go.disabled = true; preview.disabled = true;
    try {
      const r = await api.post('/api/papers/import', { ...payload, confirmation });
      toast('试卷导入成功，可继续上传答题卡图片', 'ok');
      m.remove();
      state.mode = 'detail'; state.paperId = r.paper.id; state.subject = null;
      window.dispatchEvent(new Event('hashchange'));
    } catch (e) {
      reset(); message.textContent = '导入失败：' + e.message;
    } finally { preview.disabled = false; }
  });
}

async function openUploadModal(paperId) {
  let answers;
  try { answers = (await api.get('/api/papers/' + paperId + '/answers')).answers || []; } catch (e) { toast(e.message,'err'); return; }
  const m = modal('上传答题卡图片', `
    <p class="muted small">空白卷对本班开放；作答图必须指定学生才能供本人查看。未指定归属的作答图仅供教师核对。</p>
    <div class="form-row"><label>作答图所属学生</label><select id="upStudent"><option value="">暂不指定（仅教师可见）</option>${answers.map(a => `<option value="${a.student_id}">${esc(a.student_name)} · ${esc(a.sno)}</option>`).join('')}</select></div>
    <div class="form-row"><label>图片压缩包</label><input type="file" id="upFile" accept=".zip"></div>
    <div id="upMsg" class="muted small"></div>
  `, { width: 520, footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="upGo">开始上传</button>` });
  document.body.appendChild(m);
  m.querySelector('#upGo').addEventListener('click', async () => {
    const f = m.querySelector('#upFile').files[0];
    const msg = m.querySelector('#upMsg');
    if (!f) { msg.textContent = '请选择 ZIP 文件'; return; }
    msg.textContent = '上传中（' + Math.round(f.size / 1048576 * 10) / 10 + ' MB）…';
    try {
      const res = await fetch('/api/papers/' + paperId + '/images?name=' + encodeURIComponent(f.name) + '&student_id=' + encodeURIComponent(m.querySelector('#upStudent').value), {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: await f.arrayBuffer(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '上传失败');
      msg.textContent = '导入成功：' + data.saved + ' 张' + (data.skipped ? '，跳过 ' + data.skipped + ' 张' : '');
      toast('答题卡上传成功', 'ok');
      setTimeout(() => { m.remove(); window.dispatchEvent(new Event('hashchange')); }, 800);
    } catch (e) {
      msg.textContent = '失败：' + e.message;
      toast(msg.textContent, 'err');
    }
  });
}

'use strict';
/**
 * 试卷模块：答题情况导入、试卷分析、答题卡图片存储。
 * 数据来源：新教育智能平台「答题情况」采集 JSON（油猴脚本导出）。
 * 图片压缩包：浏览器端生成的 store（不压缩）模式 ZIP，服务端零依赖解析。
 */
const fs = require('fs');
const path = require('path');
const store = require('./store');
const auth = require('./auth');
const access = require('./paper-access');
const crypto = require('crypto');

const IMAGES_DIR = path.join(store.DATA_DIR, 'papers');
const IMG_EXT = /\.(jpg|jpeg|png)$/i;

/* 中文名 -> 系统科目代码 */
const SUBJECT_MAP = {
  语文: 'yw', 数学: 'sx', 英语: 'yy', 物理: 'wl', 化学: 'hx',
  生物: 'sw', 政治: 'zz', 历史: 'ls', 地理: 'dl',
};

function bad(msg) { const e = new Error(msg); e.status = 400; return e; }
function notFound(msg) { const e = new Error(msg || '资源不存在'); e.status = 404; return e; }

function num(v) { if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null; const n = Number(v); return Number.isFinite(n) ? n : null; }
function cleanText(v) { return String(v === null || v === undefined ? '' : v).trim(); }

/* --------------------------- 试卷分析 --------------------------- */

function ratioOf(avg, total) {
  const a = num(avg), t = num(total);
  if (a === null || t === null) return null;
  if (!Number.isFinite(a) || !Number.isFinite(t) || t <= 0) return null;
  return Math.round((a / t) * 1000) / 10; // 百分数，1 位小数
}

/** 依据题目班级/年级统计数据生成全卷分析。 */
function buildAnalysis(paper) {
  const subjects = {};
  const allWeak = [];
  for (const q of paper.questions) {
    const s = subjects[q.code] || (subjects[q.code] = {
      name: q.subjectName, count: 0, known: 0, totalFull: 0, classAvgTotal: 0,
      objective: { count: 0, known: 0, totalFull: 0, classAvgTotal: 0 },
      subjective: { count: 0, known: 0, totalFull: 0, classAvgTotal: 0 },
    });
    s.count += 1;
    s.totalFull += q.total;
    s.classAvgTotal += Number(q.stats.classAvg) || 0;
    const bucket = q.subjective ? s.subjective : s.objective;
    if (num(q.stats.classAvg) !== null) { s.known++; bucket.known++; }
    bucket.count += 1;
    bucket.totalFull += q.total;
    bucket.classAvgTotal += Number(q.stats.classAvg) || 0;
    const r = ratioOf(q.stats.classAvg, q.total);
    if (r !== null) {
      const item = { code: q.code, subjectName: q.subjectName, no: q.no, type: q.type, total: q.total, classAvg: q.stats.classAvg, ratio: r };
      allWeak.push(item);
      if (s.weakTop === undefined) s.weakTop = [];
      s.weakTop.push(item);
    }
  }
  for (const code of Object.keys(subjects)) {
    const s = subjects[code];
    if (s.known !== s.count) s.classAvgTotal = null;
    s.classRatio = ratioOf(s.classAvgTotal, s.totalFull);
    for (const key of ['objective', 'subjective']) {
      const b = s[key];
      if (b.known !== b.count) b.classAvgTotal = null;
      b.ratio = b.count ? ratioOf(b.classAvgTotal, b.totalFull) : null;
    }
    s.weakTop = (s.weakTop || []).sort((a, b2) => a.ratio - b2.ratio).slice(0, 8);
  }
  const weakest = allWeak.sort((a, b2) => a.ratio - b2.ratio).slice(0, 12);
  return { generated_at: new Date().toISOString(), subjects, weakest };
}

/* --------------------------- 导入 --------------------------- */

/** 导入必须显式选择考试，不推断或猜测。 */
function matchExam(data, preferredId) {
  if (preferredId) {
    const e = store.get('exams', preferredId);
    if (!e) throw bad('指定的考试不存在');
    return e;
  }
  throw bad('请明确选择关联考试，不会根据名称或科目猜测');
}

function prepareReport(data, examId, classId, user) {
  if (!auth.isTeacher(user) || user.must_change_password) { const e = new Error('只有已修改初始密码的教师可以导入'); e.status = 403; throw e; }
  if (!data || !Array.isArray(data.subjects) || !data.subjects.length) throw bad('数据格式不正确：缺少 subjects');
  const exam = matchExam(data, Number(examId));
  const cls = store.get('classes', Number(classId));
  if (!cls || !(exam.class_ids || []).map(Number).includes(cls.id)) throw bad('请选择该考试关联的班级');
  if (!auth.canManageClass(user, cls.id)) { const e = new Error('你无权导入该班级'); e.status = 403; throw e; }
  const name = cleanText(data.student), sno = cleanText(data.sno || data.studentNo || data.student_no);
  let student = null;
  if (name || sno) {
    const matches = store.all('students').filter(st => Number(st.class_id) === cls.id && (sno ? String(st.sno) === sno : st.name === name));
    if (matches.length !== 1 || (name && matches[0].name !== name)) throw bad('学生姓名/学号不匹配或存在重名，请提供唯一学号');
    student = matches[0];
  }
  const source = data.examId ? 'xinjiaoyu:' + cleanText(data.examId) : 'exam:' + exam.id;
  const existing = store.all('papers').filter(p => p.source === source && Number(p.exam_id) === exam.id && (Number(p.class_id) === cls.id || (!p.class_id && (exam.class_ids || []).length === 1)));
  if (existing.length > 1) throw bad('存在多份同源试卷，请先核对历史记录');
  const paper = existing[0] || null;
  let questionCount = 0;
  const subjects = new Set();
  for (const sub of data.subjects) {
    const code = SUBJECT_MAP[cleanText(sub.subject)];
    if (!code || !exam.subjects[code] || subjects.has(code)) throw bad('包含未知、重复或与考试不符的科目');
    subjects.add(code);
    if (!Array.isArray(sub.questions) || !sub.questions.length) throw bad('科目缺少题目');
    const numbers = new Set();
    for (const q of sub.questions) {
      const no = cleanText(q.no), full = num(q.total), score = num(q.score);
      if (!no || numbers.has(no) || full === null || full <= 0) throw bad('题号重复、为空或题目满分无效');
      numbers.add(no);
      if (q.score !== null && q.score !== undefined && q.score !== '' && (score === null || score < 0 || score > full)) throw bad('第 ' + no + ' 题得分不在有效范围内');
      questionCount++;
    }
  }
  const previous = paper && student ? answersOf(paper.id, student.id) : null;
  const confirmation = crypto.createHash('sha256').update(JSON.stringify({data,exam,cls,student,paper,previous})).digest('hex');
  return { exam, cls, student, source, paper, confirmation, questionCount, previous };
}

function previewReport(data, examId, classId, user) {
  const p = prepareReport(data, examId, classId, user);
  return { confirmation: p.confirmation, exam: p.exam.name, class_name: p.cls.name,
    student: p.student ? p.student.name + '（' + (p.student.sno || '未填学号') + '）' : '仅导入试题与班级统计',
    questions: p.questionCount, action: p.paper ? '更新已有试卷' : '新建试卷',
    overwritten_answers: p.previous ? 1 : 0, preserved_answers: p.paper ? store.all('paper_answers').filter(a => a.paper_id === p.paper.id && (!p.student || a.student_id !== p.student.id)).length : 0 };
}

/** 采集 JSON -> paper + paper_answers。重复导入按 source 覆盖更新。 */
function importReport(data, examId, classId, user, confirmation) {
  const plan = prepareReport(data, examId, classId, user);
  if (!confirmation || confirmation !== plan.confirmation) { const e = new Error('请先预览；数据已变更时需重新预览'); e.status = 409; throw e; }
  const { exam, source, paper } = plan;
  const questions = [];
  const subjectMeta = {};
  for (const sub of data.subjects) {
    const cname = cleanText(sub.subject);
    const code = SUBJECT_MAP[cname] || null;
    if (!code) continue;
    const examSub = exam.subjects[code] || {};
    subjectMeta[code] = { name: examSub.name || cname, full: Number(examSub.full) || null };
    for (const q of (sub.questions || [])) {
      questions.push({
        code, subjectName: cname,
        no: cleanText(q.no), type: cleanText(q.type), total: num(q.total) || 0,
        answer: cleanText(q.answer), subjective: !!q.subjective,
        stem: cleanText(q.stem), parentStem: cleanText(q.parentStem),
        options: Array.isArray(q.options) ? q.options.map(cleanText) : [],
        explanation: cleanText(q.explanation),
        stats: {
          classAvg: num(q.classAvg), classMax: num(q.classMax), classRatio: num(q.classRatio),
          gradeAvg: num(q.gradeAvg), gradeRatio: num(q.gradeRatio),
        },
      });
    }
  }
  if (!questions.length) throw bad('数据里没有可识别的科目题目');

  const fields = {
    exam_id: exam.id, class_id: plan.cls.id, name: cleanText(data.examName) || exam.name, source,
    subject_meta: subjectMeta, questions, updated_at: new Date().toISOString(),
  };
  let paperRow;
  if (paper) {
    paperRow = store.update('papers', paper.id, fields);
  } else {
    paperRow = store.insert('papers', Object.assign({
      name: exam.name, created_at: new Date().toISOString(), images: {},
    }, fields));
  }
  paperRow.images = paperRow.images || {};

  /* 学生个人作答：按姓名匹配档案，仅导入采集账号对应的学生 */
  const studentName = cleanText(data.student);
  if (plan.student) {
    {
      const st = plan.student;
      const subjects = {};
      let totalScore = 0;
      for (const sub of data.subjects) {
        const cname = cleanText(sub.subject);
        const code = SUBJECT_MAP[cname];
        if (!code) continue;
        let subTotal = 0;
        const answers = (sub.questions || []).map((q) => {
          const sc = num(q.score);
          if (sc !== null) subTotal += sc;
          return {
            no: cleanText(q.no), my: cleanText(q.my), score: sc,
            scan: cleanText(q.scan), excellentScan: cleanText(q.excellentScan),
          };
        });
        totalScore += subTotal;
        subjects[code] = { total: Math.round(subTotal * 100) / 100, answers };
      }
      store.removeWhere('paper_answers', a => Number(a.paper_id) === paperRow.id && Number(a.student_id) === st.id);
      store.insert('paper_answers', {
        paper_id: paperRow.id, student_id: st.id, student_name: st.name, sno: st.sno || '',
        subjects, total: Math.round(totalScore * 100) / 100, imported_at: new Date().toISOString(),
      });
    }
  }

  paperRow = store.update('papers', paperRow.id, { analysis: buildAnalysis(paperRow) });
  store.log('paper.import', '导入试卷《' + paperRow.name + '》（' + questions.length + ' 题' + (studentName ? '，含 ' + studentName + ' 作答' : '') + '）');
  return paperRow;
}

/* --------------------------- 图片存储 --------------------------- */

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

function saveImage(paperId, code, kind, ext, buf) {
  const dir = path.join(IMAGES_DIR, String(paperId));
  ensureDir(dir);
  const list = listImageFiles(paperId, code, kind);
  let next = Math.max(0, ...list.map(file => Number((file.match(/_(\d+)\./) || [])[1]) || 0)) + 1;
  let name;
  do { name = code + '_' + kind + '_' + next++ + '.' + ext; } while (fs.existsSync(path.join(dir, name)));
  fs.writeFileSync(path.join(dir, name), buf, {flag:'wx'});
  return name;
}

function listImageFiles(paperId, code, kind) {
  const dir = path.join(IMAGES_DIR, String(paperId));
  try {
    return fs.readdirSync(dir).filter((f) => f.startsWith(code + '_' + kind + '_') && IMG_EXT.test(f)).sort();
  } catch (e) { return []; }
}

/** 记录/刷新 paper.images 索引。 */
function refreshImageIndex(paperId) {
  const paper = store.get('papers', paperId);
  if (!paper) throw notFound('试卷不存在');
  const codes = new Set(Object.keys(paper.subject_meta || {}));
  for (const q of paper.questions || []) codes.add(q.code);
  const images = { blank: {}, answer: {} };
  for (const code of codes) {
    const b = listImageFiles(paperId, code, 'blank');
    const a = listImageFiles(paperId, code, 'answer');
    if (b.length) images.blank[code] = b;
    if (a.length) images.answer[code] = a;
  }
  return store.update('papers', paperId, { images });
}

/** 从文件名解析科目/类型：137116_语文_空白卷_第1页.jpg / 137116_语文_答题卡作答_第1页.jpg */
function parseImageName(name) {
  const base = path.basename(name);
  const m = base.match(/^(?:\d+)?_?(语文|数学|英语|物理|化学|生物|政治|历史|地理)_(空白卷|答题卡作答)_/);
  if (!m) return null;
  const code = SUBJECT_MAP[m[1]];
  const kind = m[2] === '空白卷' ? 'blank' : 'answer';
  const ext = IMG_EXT.test(base) ? base.split('.').pop().toLowerCase() : null;
  if (!ext) return null;
  return { code, kind, ext };
}

/** 导入图片：支持 zip（store 模式）或单图二进制。 */
function importImages(paperId, filename, buf, studentId) {
  const paper = store.get('papers', paperId);
  if (!paper) throw notFound('试卷不存在');
  const student = studentId ? store.get('students', Number(studentId)) : null;
  if (studentId && (!student || !access.classIds(paper).includes(Number(student.class_id)))) throw bad('图片所属学生不在该试卷班级');
  const isZip = /\.zip$/i.test(String(filename || '')) ||
    (buf.length > 3 && buf[0] === 0x50 && buf[1] === 0x4b);
  let items = [];
  if (isZip) items = parseStoreZip(buf);
  else items = [{ name: String(filename || 'image.jpg'), data: buf }];
  let saved = 0, skipped = 0;
  for (const it of items) {
    const meta = parseImageName(it.name);
    if (!meta) { skipped += 1; continue; }
    const name = saveImage(paperId, meta.code, meta.kind, meta.ext, it.data);
    if (meta.kind === 'answer' && student) {
      paper.image_owners = { ...(paper.image_owners || {}), [name]: student.id };
    }
    saved += 1;
  }
  if (!saved) throw bad('压缩包里没有可识别的答题卡图片（文件名需含科目与「空白卷/答题卡作答」）');
  refreshImageIndex(paperId);
  store.log('paper.images', '试卷《' + paper.name + '》导入图片 ' + saved + ' 张');
  return { saved, skipped, images: store.get('papers', paperId).images };
}

/* --------------------------- store 模式 ZIP 解析 --------------------------- */

/** 解析不压缩（store）模式的 ZIP；遇到压缩条目跳过。 */
function parseStoreZip(buf) {
  let eocd = -1;
  const min = Math.max(0, buf.length - 22 - 65536);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw bad('压缩包格式不正确（仅支持存储型 ZIP，请使用油猴脚本导出的压缩包）');
  const count = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const files = [];
  for (let i = 0; i < count && ptr + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const cmtLen = buf.readUInt16LE(ptr + 32);
    const lho = buf.readUInt32LE(ptr + 42);
    const name = buf.slice(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    if (method === 0 && compSize >= 0 && lho + 30 <= buf.length) {
      const lnLen = buf.readUInt16LE(lho + 26);
      const leLen = buf.readUInt16LE(lho + 28);
      const start = lho + 30 + lnLen + leLen;
      if (start + compSize <= buf.length) files.push({ name, data: buf.slice(start, start + compSize) });
    }
    ptr += 46 + nameLen + extraLen + cmtLen;
  }
  return files.filter((f) => IMG_EXT.test(f.name) && f.data && f.data.length > 0);
}

/* --------------------------- 查询 --------------------------- */

function paperPublic(p) {
  return {
    id: p.id, exam_id: p.exam_id, name: p.name, source: p.source,
    class_id: p.class_id || null,
    subject_meta: p.subject_meta, question_count: (p.questions || []).length,
    has_analysis: !!p.analysis, images: p.images || {},
    summary: p.summary || '', advice: p.advice || {},
    created_at: p.created_at, updated_at: p.updated_at,
  };
}

/** 更新考试总结与分科建议（教师）。 */
function updateAdvice(paperId, summary, advice) {
  const paper = store.get('papers', paperId);
  if (!paper) throw notFound('试卷不存在');
  const fields = {};
  if (summary !== undefined) fields.summary = cleanText(summary).slice(0, 6000);
  if (advice !== undefined) {
    if (typeof advice !== 'object' || advice === null || Array.isArray(advice)) throw bad('advice 格式不正确');
    const clean = {};
    for (const [code, text] of Object.entries(advice)) {
      if (SUBJECT_MAPValues().includes(code) && typeof text === 'string' && text.trim()) {
        clean[code] = text.trim().slice(0, 4000);
      }
    }
    fields.advice = clean;
  }
  if (!Object.keys(fields).length) throw bad('没有需要更新的内容');
  fields.advice_updated_at = new Date().toISOString();
  const row = store.update('papers', paperId, fields);
  store.log('paper.advice', '更新试卷《' + paper.name + '》的考试总结与分科建议');
  return row;
}

function SUBJECT_MAPValues() { return Object.values(SUBJECT_MAP); }

function answersOf(paperId, studentId) {
  return store.all('paper_answers').find((a) => Number(a.paper_id) === Number(paperId) && Number(a.student_id) === Number(studentId)) || null;
}

function answersList(paperId) {
  return store.all('paper_answers')
    .filter((a) => Number(a.paper_id) === Number(paperId))
    .map((a) => ({ student_id: a.student_id, student_name: a.student_name, sno: a.sno, total: a.total }))
    .sort((x, y) => Number(y.total || 0) - Number(x.total || 0));
}

function removePaper(paperId) {
  const paper = store.get('papers', paperId);
  if (!paper) throw notFound('试卷不存在');
  store.removeWhere('paper_answers', (a) => Number(a.paper_id) === Number(paperId));
  store.remove('papers', paperId);
  try { fs.rmSync(path.join(IMAGES_DIR, String(paperId)), { recursive: true, force: true }); } catch (e) { /* ignore */ }
  store.log('paper.remove', '删除试卷《' + paper.name + '》');
  return { ok: true };
}

module.exports = {
  IMAGES_DIR, SUBJECT_MAP,
  importReport, previewReport, importImages, parseStoreZip, refreshImageIndex,
  paperPublic, answersOf, answersList, removePaper, buildAnalysis, updateAdvice,
};

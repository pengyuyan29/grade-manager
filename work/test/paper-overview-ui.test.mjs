import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overviewHtml } from '../public/js/papers.js';

test('试卷概览清楚区分已导入题目分母与考试科目满分', () => {
  const html = overviewHtml({
    subject_meta: { sx: { name: '数学', full: 150 } },
    questions: [{ code: 'sx', total: 10 }],
    analysis: { subjects: { sx: {
      classRatio: 70, classAvgTotal: 7,
      objective: { ratio: 70 }, subjective: { ratio: null },
    } } },
  });
  assert.match(html, /已导入题目概览/);
  assert.match(html, /70%/);
  assert.match(html, /已导入题目均分 7 \/ 10/);
  assert.match(html, /考试科目满分 150 · 已导入 1 题/);
  assert.match(html, /（已导入题目）/);
  assert.doesNotMatch(html, /全卷概览/);
});

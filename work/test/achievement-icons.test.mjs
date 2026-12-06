import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { crestSvg, badgeHtml, pillHtml } from '../public/js/achievement.js';

const require = createRequire(import.meta.url);
const { ACHIEVEMENTS, RARITY } = require('../lib/achievement');

test('全部 76 枚成就均具备定制星辉纹章 SVG、稀有度特效类与胶囊微图标', () => {
  assert.equal(ACHIEVEMENTS.length, 76);
  const glyphSet = new Set();
  for (const def of ACHIEVEMENTS) {
    const rar = RARITY[def.rarity];
    const item = {
      ...def,
      rarityLabel: rar.label,
      points: rar.points,
      color: rar.color,
      bg: rar.bg,
      ink: rar.ink,
      shape: rar.shape,
      unlocked: true,
      status: 'active',
      value: def.goal || 1,
      goal: def.goal || 1,
      progress: 100,
    };
    const svg = crestSvg(item, 'active');
    assert.ok(svg.includes('<svg viewBox="0 0 96 96"'), `${def.id} 应输出 96×96 星辉纹章 SVG`);
    const gMatch = svg.match(/<g transform="translate\([^)]+\) scale\([^)]+\)"[^>]*>([\s\S]*?)<\/g>/);
    assert.ok(gMatch && gMatch[1].trim().length > 20, `${def.id} 应包含定制矢量图腾`);
    glyphSet.add(gMatch[1]);

    const card = badgeHtml(item, 0);
    assert.ok(card.includes(`class="ach active rar-${def.rarity}"`), `${def.id} 卡片应带稀有度特效类`);
    const pill = pillHtml(item);
    assert.ok(pill.includes(`class="ach-pill active rar-${def.rarity}`), `${def.id} 胶囊应带稀有度类`);
    assert.ok(pill.includes('class="ap-ico"'), `${def.id} 胶囊应包含微型矢量图腾`);
  }
  // 11 学业 + 9 学科 + 1 五科全能 + 7 进步 + 5 稳定 + 6 挑战 + 4 坚持 + 3 集体 + 3 趣味 = 49 种独立主图腾
  assert.ok(glyphSet.size >= 48, `独立定制矢量主图腾应 >= 48 种，实际 ${glyphSet.size}`);
});

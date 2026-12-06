import {icon} from './icons.js';
/**
 * 成就展示层：「素光微雕」极简双端统一矢量徽章、柔和丝光特效、徽章墙、等级卡、获得时间线。
 * 定义与求值在服务端（lib/achievement.js），前端只负责渲染。
 */
import { esc } from './util.js';

/* ------------------------------ 素光微雕极简纹章系统 ------------------------------ */

const CREST_PALETTE = {
  common: {
    grad: ['#F6F7F9', '#E7EBF0'],
    border: '#CFD6E0', inner: 'rgba(255,255,255,0.72)', icon: '#475569', subBg: '#FFFFFF',
  },
  rare: {
    grad: ['#F0F6FE', '#DAEAFB'],
    border: '#9EC2EA', inner: 'rgba(255,255,255,0.74)', icon: '#2D5B94', subBg: '#FFFFFF',
  },
  epic: {
    grad: ['#F5F2FF', '#E4DDFD'],
    border: '#B5A7EE', inner: 'rgba(255,255,255,0.74)', icon: '#5442AE', subBg: '#FFFFFF',
  },
  legend: {
    grad: ['#FFF9EA', '#F6E3B4'],
    border: '#DBB259', inner: 'rgba(255,255,255,0.72)', icon: '#825409', subBg: '#FFFDF7',
  },
  mythic: {
    grad: ['#282530', '#191720'],
    border: '#E2BC6B', inner: 'rgba(229,191,110,0.34)', icon: '#F6D98E', subBg: '#2B2735',
  },
};

// SF Symbols 风格 24×24 统一 1.75px 极简均宽单线图腾
const GLYPHS = {
  // A. 学业里程碑
  first_exam: '<path d="M6.5 19.5V4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M6.5 5.5L18 9L6.5 13Z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>',
  full_attend: '<rect x="4.5" y="4.5" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  rank3: '<path d="M4 19H20" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><rect x="4.8" y="14" width="4.2" height="5" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52"/><rect x="9.9" y="10" width="4.2" height="9" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52"/><rect x="15" y="12.2" width="4.2" height="6.8" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.75"/><circle cx="17.1" cy="8.8" r="1.2" fill="currentColor"/>',
  rank2: '<path d="M7.5 5.5H16.5V10.2C16.5 13.2 14.5 15 12 15C9.5 15 7.5 13.2 7.5 10.2V5.5Z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/><path d="M12 15V18.8M8.8 18.8H15.2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',
  rank1: '<path d="M4.2 16.5L5.6 8.2L9.6 11.6L12 5.8L14.4 11.6L18.4 8.2L19.8 16.5Z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/><path d="M5.2 19.2H18.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  g300: '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52"/><path d="M12 7.8L13.1 10.6L16 10.8L13.8 12.6L14.5 15.4L12 13.9L9.5 15.4L10.2 12.6L8 10.8L10.9 10.6Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>',
  g100: '<path d="M6.6 14.8V9.2L5.3 10.4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/><rect x="9.4" y="9.2" width="3.6" height="5.6" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.65"/><rect x="14.8" y="9.2" width="3.6" height="5.6" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.65"/>',
  g50: '<path d="M12 4L19.5 12L12 20L4.5 12Z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/><path d="M12 8.2L15.6 12L12 15.8L8.4 12Z" fill="none" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52" stroke-linejoin="round"/>',
  g10: '<path d="M10.4 12.6H13.6L12.9 19.2H11.1Z" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/><path d="M8.6 12.5H15.4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M12 4.2C15 6.8 15.2 9.8 12 11.4C8.8 9.8 9 6.8 12 4.2Z" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>',
  g1: '<path d="M12 3.2V5.2M5.8 5.8L7.2 7.2M18.2 5.8L16.8 7.2" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52" stroke-linecap="round"/><path d="M5.5 17.2L6.8 9.8L10 12.6L12 7.6L14 12.6L17.2 9.8L18.5 17.2Z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/><path d="M6.4 19.6H17.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  perfect: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.75"/><path d="M8.4 12.2L10.9 14.7L15.8 9.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

  // B. 九大学科专精（极简符号）
  subj_yw: '<rect x="5.5" y="4.8" width="11" height="14.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.65"/><path d="M8.3 8.8H13.2M8.3 12H12" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52" stroke-linecap="round"/><path d="M19.2 7.2L13.8 16.5" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>',
  subj_sx: '<path d="M5.4 8Q12 6.4 18.8 7.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M9.5 7.6L8.4 17.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M15 7.6V15.4Q15.3 17.8 18.5 16.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  subj_yy: '<circle cx="12" cy="12" r="7.6" fill="none" stroke="currentColor" stroke-width="1.7"/><ellipse cx="12" cy="12" rx="3.6" ry="7.6" fill="none" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52"/><path d="M4.6 12H19.4" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52"/>',
  subj_wl: '<ellipse cx="12" cy="12" rx="8.2" ry="3.4" transform="rotate(30 12 12)" fill="none" stroke="currentColor" stroke-width="1.55"/><ellipse cx="12" cy="12" rx="8.2" ry="3.4" transform="rotate(-30 12 12)" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/>',
  subj_hx: '<path d="M9.4 4.5H14.6M10.5 4.5V9.4L5.8 17.6L6.6 19H17.4L18.2 17.6L13.5 9.4V4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 14.6H16" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52" stroke-linecap="round"/>',
  subj_sw: '<path d="M7.8 4.6C7.8 8.6 16.2 9.4 16.2 12C16.2 14.6 7.8 15.4 7.8 19.4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M16.2 4.6C16.2 8.6 7.8 9.4 7.8 12C7.8 14.6 16.2 15.4 16.2 19.4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M9.2 7H14.8M9.2 17H14.8" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.52" stroke-linecap="round"/>',
  subj_zz: '<path d="M12 4.8V19M7.8 19H16.2M5.6 8.2H18.4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M6.8 8.2L4.8 13H8.8Z" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/><path d="M17.2 8.2L15.2 13H19.2Z" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/>',
  subj_ls: '<path d="M7 4.8H17M7 19.2H17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M8.2 5H15.8V7.8L12.4 12L15.8 16.2V19H8.2V16.2L11.6 12L8.2 7.8Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  subj_dl: '<circle cx="12" cy="12" r="7.8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.4 8.6L13.1 13.1L8.6 15.4L10.9 10.9Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>',
  five_strong: '<polygon points="12,4.2 19.4,9.6 16.6,18.3 7.4,18.3 4.6,9.6" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',

  // C. 进步成长
  up10: '<path d="M5.5 18.2L17.5 6.2M11.4 6.2H17.5V12.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  up30: '<path d="M13.4 4L6.2 13H11.6L10.4 20L17.8 10.8H12.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  up2: '<path d="M4.8 18.2H9.4V13.8H14V9.4H18.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.6 6.2H18.8V9.4" fill="none" stroke="currentColor" stroke-width="1.55" stroke-opacity="0.52" stroke-linecap="round" stroke-linejoin="round"/>',
  up3: '<path d="M4.5 16.5L9.2 12.2L12.6 14.4L18.8 7.2M14.8 7.2H18.8V11.2" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',
  beat_zhongkao: '<path d="M5.8 18.8V11.2C5.8 5.8 18.2 5.8 18.2 11.2V18.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.52" stroke-linecap="round"/><path d="M4.6 16.2L18.6 7.2M15.2 6.8L18.6 7.2L17.5 10.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  half_up: '<path d="M4.5 12.5H19.5" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52" stroke-linecap="round"/><path d="M12 18.2V5.8M7.8 10L12 5.8L16.2 10" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',
  comeback: '<path d="M4.5 10.2L8.5 15.8L12 12.6L15.5 15.8L19.5 10.2" fill="none" stroke="currentColor" stroke-width="1.55" stroke-opacity="0.52" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 18.5V5.6M8.6 9L12 5.6L15.4 9" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',

  // D. 稳定专注
  attend_all: '<rect x="4.8" y="6.2" width="14.4" height="13" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.4 4.4V7.4M15.6 4.4V7.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M8.8 13.6L11.1 15.8L15.2 11.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  iron: '<path d="M12 4.4L18.4 7.6V13.4L12 19.6L5.6 13.4V7.6Z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/><circle cx="12" cy="11.8" r="1.8" fill="currentColor"/>',
  steady3: '<path d="M4.5 7.8H19.5M4.5 16.2H19.5" stroke="currentColor" stroke-width="1.35" stroke-opacity="0.52" stroke-linecap="round"/><path d="M4.5 12H8L9.8 9.5L12 14.5L14.2 9.8L16 12H19.5" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',
  excel3: '<ellipse cx="12" cy="12" rx="8" ry="4" transform="rotate(-16 12 12)" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="6.5" cy="13.8" r="1.35" fill="currentColor"/><circle cx="17.5" cy="10.2" r="1.35" fill="currentColor"/>',
  never_drop: '<circle cx="12" cy="6.4" r="1.9" fill="none" stroke="currentColor" stroke-width="1.65"/><path d="M12 8.4V18.8M8.6 11.4H15.4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M6.6 14.4C6.6 18.2 17.4 18.2 17.4 14.4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',

  // E. 挑战突破
  all80: '<path d="M12 4.8L14 9.5L19 9.9L15.1 13.1L16.3 18.2L12 15.4L7.7 18.2L8.9 13.1L5 9.9L10 9.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  all70: '<path d="M4 18.2L10 7.4L13.8 13.8L16.2 10.6L20 18.2Z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>',
  top3x5: '<path d="M7.8 18.6V13H16.2V18.6M6 18.6H18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 4.6L13 7.1L15.6 7.3L13.6 9L14.2 11.4L12 10.1L9.8 11.4L10.4 9L8.4 7.3L11 7.1Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  double_full: '<path d="M9 5.8L10.1 8.9L13.2 10L10.1 11.1L9 14.2L7.9 11.1L4.8 10L7.9 8.9Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M15.6 10.2L16.6 13L19.4 14L16.6 15L15.6 17.8L14.6 15L11.8 14L14.6 13Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-opacity="0.52" stroke-linejoin="round"/>',
  rate95: '<path d="M4.8 18.6L11.4 8.4L15.6 14.6L19.2 18.6Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M11.4 8.4V4.2L16.4 5.8L11.4 7.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  perfect_all: '<polygon points="7.6,5.6 16.4,5.6 19.8,10.4 12,18.8 4.2,10.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M4.4 10.4H19.6" stroke="currentColor" stroke-width="1.35" stroke-opacity="0.52"/>',

  // F. 坚持积累
  n5: '<path d="M6 9.6L12 15.2L18 9.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  n10: '<path d="M6 8.4L12 13.4L18 8.4M6 13.4L12 18.4L18 13.4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',
  n20: '<path d="M6 6L17.2 17.2M18 6L6.8 17.2" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/><path d="M5.4 14.6L9.4 18.6M18.6 14.6L14.6 18.6" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.52" stroke-linecap="round"/>',
  term_full: '<circle cx="12" cy="12" r="7.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.8V12L15 14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>',

  // G. 班级集体
  cls_up: '<circle cx="8" cy="10.2" r="1.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52"/><circle cx="16" cy="10.2" r="1.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.52"/><circle cx="12" cy="7.4" r="2.2" fill="none" stroke="currentColor" stroke-width="1.65"/><path d="M5 18C5 14.4 19 14.4 19 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',
  cls_all_pass: '<circle cx="12" cy="7.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52"/><circle cx="16.3" cy="10.6" r="2.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52"/><circle cx="14.6" cy="15.6" r="2.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52"/><circle cx="9.4" cy="15.6" r="2.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52"/><circle cx="7.7" cy="10.6" r="2.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-opacity="0.52"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
  cls_top3: '<path d="M12 4.8L12.9 7.1L15.4 7.3L13.5 8.9L14.1 11.2L12 9.9L9.9 11.2L10.5 8.9L8.6 7.3L11.1 7.1Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M6.8 12.7L7.5 14.4L9.3 14.6L7.9 15.8L8.3 17.5L6.8 16.5L5.3 17.5L5.7 15.8L4.3 14.6L6.1 14.4Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.52" stroke-linejoin="round"/><path d="M17.2 12.7L17.9 14.4L19.7 14.6L18.3 15.8L18.7 17.5L17.2 16.5L15.7 17.5L16.1 15.8L14.7 14.6L16.5 14.4Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.52" stroke-linejoin="round"/>',

  // H. 特殊趣味
  tie_score: '<path d="M6 18.6L10.5 5.8M18 18.6L13.5 5.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M9.4 14.6H14.6M9.4 17.2H14.6" stroke="currentColor" stroke-width="1.7" stroke-opacity="0.52" stroke-linecap="round"/>',
  nine_all: '<circle cx="6.6" cy="6.6" r="1.35" fill="currentColor" fill-opacity="0.52"/><circle cx="12" cy="6.6" r="1.35" fill="currentColor" fill-opacity="0.52"/><circle cx="17.4" cy="6.6" r="1.35" fill="currentColor" fill-opacity="0.52"/><circle cx="6.6" cy="12" r="1.35" fill="currentColor" fill-opacity="0.52"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="17.4" cy="12" r="1.35" fill="currentColor" fill-opacity="0.52"/><circle cx="6.6" cy="17.4" r="1.35" fill="currentColor" fill-opacity="0.52"/><circle cx="12" cy="17.4" r="1.35" fill="currentColor" fill-opacity="0.52"/><circle cx="17.4" cy="17.4" r="1.35" fill="currentColor" fill-opacity="0.52"/>',
  bottom_up: '<path d="M5 9.8L10 17.4L18.4 6.4M13.8 6.4H18.4V11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
};

function glyphKeyOf(id) {
  const s = String(id || '');
  if (s.startsWith('subj_')) {
    const parts = s.split('_');
    if (parts.length >= 2) return 'subj_' + parts[1];
  }
  return s;
}

function subMarkOf(id) {
  const s = String(id || '');
  if (!s.startsWith('subj_')) return '';
  if (s.endsWith('_r1')) return '1';
  if (s.endsWith('_r2')) return '2';
  if (s.endsWith('_r3')) return '3';
  if (s.endsWith('_star')) return '★';
  return '';
}

function smoothHexPath(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (-Math.PI / 2) + (Math.PI * 2 * i) / 6;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  const f = 0.22;
  let d = '';
  for (let i = 0; i < 6; i += 1) {
    const prev = pts[(i + 5) % 6];
    const curr = pts[i];
    const next = pts[(i + 1) % 6];
    const p1x = curr[0] + (prev[0] - curr[0]) * f;
    const p1y = curr[1] + (prev[1] - curr[1]) * f;
    const p2x = curr[0] + (next[0] - curr[0]) * f;
    const p2y = curr[1] + (next[1] - curr[1]) * f;
    d += (i === 0 ? `M${p1x.toFixed(1)} ${p1y.toFixed(1)}` : ` L${p1x.toFixed(1)} ${p1y.toFixed(1)}`);
    d += ` Q${curr[0].toFixed(1)} ${curr[1].toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }
  return d + ' Z';
}

let crestUidSeq = 0;

/** 渲染单枚「素光微雕」极简 SVG 徽章（Apple 精工圆章 / Squircle / 柔角六边 + 极简单线图腾）。 */
export function crestSvg(item, state) {
  const uid = `ac${++crestUidSeq}`;
  const rar = CREST_PALETTE[item.rarity] ? item.rarity : 'common';
  const pal = CREST_PALETTE[rar];
  const locked = state === 'locked';
  const fillUrl = locked ? `url(#${uid}_lk)` : `url(#${uid}_g)`;
  const strokeCol = locked ? 'var(--line-2, #cbd5e1)' : pal.border;
  const glyphCol = locked ? 'var(--muted, #94a3b8)' : pal.icon;
  const sw = (rar === 'mythic' || rar === 'legend') ? '1.7' : '1.4';

  let frameLayer = '';
  if (rar === 'mythic' || rar === 'rare') {
    frameLayer = `<rect x="11" y="11" width="74" height="74" rx="22" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="${sw}"/>`
      + (locked ? '' : `<rect x="15.5" y="15.5" width="65" height="65" rx="18" fill="none" stroke="${pal.inner}" stroke-width="1"/>`);
  } else if (rar === 'epic') {
    frameLayer = `<path d="${smoothHexPath(48, 48, 39.5)}" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="${sw}" stroke-linejoin="round"/>`
      + (locked ? '' : `<path d="${smoothHexPath(48, 48, 34.5)}" fill="none" stroke="${pal.inner}" stroke-width="1" stroke-linejoin="round"/>`);
  } else {
    frameLayer = `<circle cx="48" cy="48" r="37.5" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="${sw}"/>`
      + (locked ? '' : `<circle cx="48" cy="48" r="33" fill="none" stroke="${pal.inner}" stroke-width="1"/>`);
  }

  const gKey = glyphKeyOf(item.id);
  const glyphMarkup = GLYPHS[gKey] || GLYPHS.first_exam;
  const glyphLayer = `<g transform="translate(27.6, 27.6) scale(1.7)" color="${glyphCol}">${glyphMarkup}</g>`;

  const mark = subMarkOf(item.id);
  const markLayer = mark
    ? `<g><circle cx="75" cy="75" r="10" fill="${locked ? 'var(--surface-2, #eef1f5)' : pal.subBg}" stroke="${strokeCol}" stroke-width="1.2"/>`
      + `<text x="75" y="78.6" text-anchor="middle" font-size="10.5" font-weight="700" fill="${glyphCol}">${esc(mark)}</text></g>`
    : '';

  return `<svg viewBox="0 0 96 96" aria-hidden="true">
    <defs>
      <linearGradient id="${uid}_g" x1="16%" y1="10%" x2="84%" y2="90%">
        <stop offset="0%" stop-color="${pal.grad[0]}"/><stop offset="100%" stop-color="${pal.grad[1]}"/>
      </linearGradient>
      <linearGradient id="${uid}_lk" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="rgba(148,163,184,0.12)"/><stop offset="100%" stop-color="rgba(100,116,139,0.06)"/>
      </linearGradient>
    </defs>
    ${frameLayer}${glyphLayer}${markLayer}
  </svg>`;
}

/** 成就名 → 徽章内的「上方小字 + 主体文案」（保留导出供兼容调用）。 */
export function badgeLabel(name) {
  const s = String(name || '');
  const m = s.match(/^([\u4e00-\u9fa5]{2})(班级|年级)/);
  if (m) return { sub: m[1], main: s.slice(m[1].length) };
  return { sub: '', main: s };
}

/** 成就卡（素光微雕徽章 + 柔和丝光 + 名称 + 状态脚注）。 */
export function badgeHtml(item, idx) {
  const state = !item.unlocked ? 'locked' : (item.status === 'expired' ? 'expired' : 'active');
  const rar = CREST_PALETTE[item.rarity] ? item.rarity : 'common';

  let meta = '';
  if (state === 'locked') {
    meta = item.goal > 1 ? `${item.value}/${item.goal}${esc(item.unit)}` : '未解锁';
  } else if (state === 'expired') {
    meta = `已失效 · 持有 ${item.best}${esc(item.unit)}`;
  } else if (item.mode === 'timed') {
    meta = `有效至${esc(item.expiresAfter || '下一次考试')}`;
  } else {
    meta = `${item.points} 点`;
  }

  const prog = state === 'locked' && item.goal > 1
    ? `<div class="ach-p"><i style="width:${Math.max(2, item.progress)}%"></i></div>` : '';

  const delay = Number.isFinite(idx) ? ` style="animation-delay:${Math.min(idx, 30) * 26}ms"` : '';
  return `<button type="button" class="ach ${state} rar-${rar}" data-ach="${esc(item.id)}" title="${esc(item.name)} · ${esc(item.desc)}"${delay}>
    <span class="ach-b">
      ${crestSvg(item, state)}
    </span>
    <span class="ach-n">${esc(item.name)}</span>
    <span class="ach-m">${meta}</span>
    ${prog}
  </button>`;
}

/* ------------------------------ 成就胶囊 ------------------------------ */

const RAR_WEIGHT = { mythic: 4, legend: 3, epic: 2, rare: 1, common: 0 };

/** 排序：生效在前 → 稀有度高的在前 → 点数高的在前 → 名称。 */
export function sortPills(items) {
  return (items || []).slice().sort((a, b) => {
    const ea = a.status === 'expired' ? 1 : 0;
    const eb = b.status === 'expired' ? 1 : 0;
    if (ea !== eb) return ea - eb;
    const ra = RAR_WEIGHT[a.rarity] || 0;
    const rb = RAR_WEIGHT[b.rarity] || 0;
    if (ra !== rb) return rb - ra;
    if ((b.points || 0) !== (a.points || 0)) return (b.points || 0) - (a.points || 0);
    return String(a.name).localeCompare(String(b.name), 'zh-CN');
  });
}

/**
 * 单枚成就胶囊：极简微型单线图腾 + 名称 + 可选小标。
 */
export function pillHtml(item, opts) {
  opts = opts || {};
  const state = !item.unlocked ? 'locked' : (item.status === 'expired' ? 'expired' : 'active');
  const rar = CREST_PALETTE[item.rarity] ? item.rarity : 'common';
  const cls = `ach-pill ${state} rar-${rar}${item.mode === 'timed' ? ' timed' : ''}`;
  const style = `--pc:${item.color};--pb:${item.bg};--pi:${item.ink}`;
  const title = `${item.name} · ${item.rarityLabel || item.rarity} · ${item.desc}`;
  const glyphMarkup = GLYPHS[glyphKeyOf(item.id)] || GLYPHS.first_exam;
  const miniSvg = `<svg class="ap-ico" viewBox="0 0 24 24" aria-hidden="true">${glyphMarkup}</svg>`;
  const inner = `${miniSvg}<span class="ap-n">${esc(item.name)}</span>`
    + (opts.tag ? `<em>${esc(opts.tag)}</em>` : '');
  if (opts.interactive === false) {
    return `<span class="${cls}" style="${style}" title="${esc(title)}">${inner}</span>`;
  }
  return `<button type="button" class="${cls}" style="${style}" data-ach="${esc(item.id)}" title="${esc(title)}">${inner}</button>`;
}

/** 胶囊云。opts: { interactive, limit, sorted=false 表示不再排序, tagFor(item), tailLabel } */
export function pillCloudHtml(items, opts) {
  opts = opts || {};
  const list = opts.sorted === false ? (items || []).slice() : sortPills(items);
  const cap = opts.limit || list.length;
  const shown = list.slice(0, cap);
  const html = shown.map((x) => pillHtml(x, {
    interactive: opts.interactive,
    tag: opts.tagFor ? opts.tagFor(x) : '',
  })).join('');
  const rest = list.length - shown.length;
  return html + (rest > 0 && opts.tailLabel !== false ? `<span class="ach-pill more">等 ${rest} 枚</span>` : '');
}

/** 胶囊小标：限时称号与已失效称号各给一个标记。 */
export function pillTag(item) {
  if (!item.unlocked) return '';
  if (item.status === 'expired') return '已失效';
  return item.mode === 'timed' ? '限时' : '';
}

/* ------------------------------ 等级 ------------------------------ */

const LEVEL_COLOR = {
  bronze: ['#F5C4B3', '#993C1D'],
  silver: ['#D3D1C7', '#444441'],
  gold: ['#FAC775', '#854F0B'],
  platinum: ['#9FE1CB', '#0F6E56'],
  diamond: ['#B5D4F4', '#185FA5'],
  king: ['#E9D7AC', '#23212B'],
};

export function levelCardHtml(archive) {
  const lv = archive.level || { label: '青铜', pct: 0, gap: 0, next: null, nextMin: null };
  const c = LEVEL_COLOR[lv.key] || LEVEL_COLOR.bronze;
  return `<div class="lvcard">
    <div class="lv-mark" style="background:${c[0]};border-color:${c[1]};color:${c[1]}">
      <span>等级</span><b>${esc(lv.label)}</b>
    </div>
    <div class="lv-body">
      <div class="lv-top"><b>${esc(archive.name || '')} · 成就档案</b><span>${archive.points} 点</span></div>
      <div class="lv-bar"><i style="width:${lv.pct}%;background:${c[1]}"></i></div>
      <div class="lv-foot">
        已解锁 <b>${archive.active}</b> / ${archive.total} 枚生效
        <span class="dot">·</span> 累计解锁 ${archive.unlocked} 枚
        ${lv.next ? `<span class="dot">·</span> 距${esc(lv.next)}还需 <b>${lv.gap}</b> 点` : '<span class="dot">·</span> 已达顶级'}
      </div>
    </div>
    <div class="lv-ring">
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="18" fill="none" stroke="var(--line)" stroke-width="4"/>
        <circle cx="22" cy="22" r="18" fill="none" stroke="${c[1]}" stroke-width="4" stroke-linecap="round"
          stroke-dasharray="${(2 * Math.PI * 18).toFixed(1)}" stroke-dashoffset="${(2 * Math.PI * 18 * (1 - lv.pct / 100)).toFixed(1)}"
          transform="rotate(-90 22 22)"/>
      </svg>
      <span>${lv.pct}%</span>
    </div>
  </div>`;
}

const RAR_ORDER = ['common', 'rare', 'epic', 'legend', 'mythic'];
const RAR_LABEL = { common: '普通', rare: '稀有', epic: '史诗', legend: '传说', mythic: '神话' };
const RAR_COLOR = { common: '#888780', rare: '#2D5B94', epic: '#6B5CB5', legend: '#B58224', mythic: '#282530' };

function donutViz(segs, unitText) {
  const total = segs.reduce((a, b) => a + b.value, 0);
  if (!total) return '<div class="empty">暂无数据。</div>';
  const R = 54; const SW = 16; const C = 2 * Math.PI * R;
  let acc = 0;
  const arcs = segs.filter((s) => s.value > 0).map((s) => {
    const frac = s.value / total;
    const seg = `<circle class="ck-ring-segment" cx="64" cy="64" r="${R}" fill="none" stroke="${s.color}" stroke-width="${SW}"
      stroke-dasharray="${(C * frac).toFixed(2)} ${(C * (1 - frac)).toFixed(2)}"
      stroke-dashoffset="${(-C * acc).toFixed(2)}" transform="rotate(-90 64 64)" stroke-linecap="butt"/>`;
    acc += frac;
    return seg;
  }).join('');
  const legend = segs.map((s) => `<div class="dl"><i style="background:${s.color}"></i>
    <span class="t">${esc(s.label)}</span><span class="n">${s.value} ${esc(unitText)}</span>
    <span class="p">${total ? Math.round((s.value / total) * 100) : 0}%</span></div>`).join('');
  return `<div class="viz"><div class="chart donut">
      <svg viewBox="0 0 128 128" role="img" aria-label="稀有度分布">${arcs}
        <text class="ck-lbl" x="64" y="60" text-anchor="middle" font-size="26" font-weight="800" fill="var(--ink)">${total}</text>
        <text class="ck-lbl" x="64" y="78" text-anchor="middle" font-size="11" fill="var(--muted)">合计</text>
      </svg>
    </div><div class="dlegend">${legend}</div></div>`;
}

/** 个人：已解锁成就的稀有度分布。 */
export function rarityDonut(items) {
  const segs = RAR_ORDER.map((k) => ({
    label: RAR_LABEL[k], color: RAR_COLOR[k],
    value: items.filter((x) => x.rarity === k && x.unlocked).length,
  }));
  return donutViz(segs, '枚');
}

/** 班级：全班累计解锁的成就按稀有度分布（人次）。 */
export function classRarityHtml(box) {
  const segs = RAR_ORDER.map((k) => ({
    label: RAR_LABEL[k], color: RAR_COLOR[k],
    value: (box.tally || []).filter((t) => t.rarity === k).reduce((a, t) => a + t.unlocked, 0),
  }));
  return donutViz(segs, '人次');
}

/* ------------------------------ 详情弹层 ------------------------------ */

/** 获得历史时间线（限时称号按「连续段」展示）。 */
export function historyHtml(item) {
  if (!item.hist || !item.hist.length) {
    return item.unlocked
      ? '<p class="hint">该成就为一次性达成，无分段记录。</p>'
      : '<p class="hint">尚未达成。</p>';
  }
  const rows = item.hist.map((h) => {
    const same = String(h.start_exam_name) === String(h.end_exam_name);
    const range = same ? esc(h.start_exam_name) : `${esc(h.start_exam_name)} → ${esc(h.end_exam_name)}`;
    const tag = h.active
      ? '<em class="on">进行中</em>'
      : (item.mode === 'timed' ? '<em class="off">已失效</em>' : '<em>已达成</em>');
    return `<div class="ah-row"><span class="ah-dot${h.active ? ' on' : ''}"></span>
      <span class="ah-t">${range}</span><span class="ah-c">${h.count} ${esc(item.unit || '场')}</span>${tag}</div>`;
  }).join('');
  const bestNote = item.mode === 'timed'
    ? `<p class="hint">最长连续持有 <b>${item.best}</b> ${esc(item.unit || '场')}${item.status === 'active' ? `，当前已连续 <b>${item.hold}</b> ${esc(item.unit || '场')}` : ''}。</p>`
    : '';
  return `<div class="ach-hist">${rows}</div>${bestNote}`;
}

export function detailHtml(item) {
  const stateText = item.unlocked
    ? (item.status === 'expired' ? '已失效' : '生效中')
    : '未解锁';
  const stateClass = item.unlocked ? (item.status === 'expired' ? 'expired' : 'active') : 'locked';
  const rar = CREST_PALETTE[item.rarity] ? item.rarity : 'common';
  return `<div class="ach-detail">
    <div class="ad-head">
      <span class="ach-b big ${stateClass} rar-${rar}">
        ${crestSvg(item, stateClass)}
      </span>
      <div class="ad-info">
        <h4>${esc(item.name)} <span class="pill ${stateClass}">${stateText}</span></h4>
        <p class="hint">${esc(item.desc)}${item.hint ? ' · ' + esc(item.hint) : ''}</p>
        <div class="ad-tags">
          <span class="pill rar" style="background:${item.bg};color:${item.ink}">${esc(item.rarityLabel || item.rarity)}</span>
          <span class="pill">${item.points} 点</span>
          <span class="pill">${item.mode === 'timed' ? '限时称号' : '永久成就'}</span>
          ${item.mode === 'timed' && item.status === 'active' ? `<span class="pill">有效至${esc(item.expiresAfter || '下一次考试')}</span>` : ''}
        </div>
      </div>
    </div>
    ${!item.unlocked && item.goal > 1 ? `<div class="ad-prog"><div class="lv-bar"><i style="width:${item.progress}%;background:${item.color}"></i></div>
      <span>进度 ${item.value} / ${item.goal} ${esc(item.unit)}</span></div>` : ''}
    <h5 class="ad-sub">获得历史</h5>
    ${historyHtml(item)}
  </div>`;
}

/* ------------------------------ 班级端 ------------------------------ */

/** 班级成就榜（每人一行）。 */
export function classBoardHtml(box) {
  const rows = box.students.map((s, i) => {
    const medals = ['①', '②', '③'];
    const rank = i < 3 ? `<b class="rkmedal m${i + 1}">${medals[i]}</b>` : `<span class="dim">${i + 1}</span>`;
    return `<tr>
      <td class="l">${rank}${esc(s.name)}</td>
      <td><b>${s.points}</b></td>
      <td><span class="pill lv">${esc(s.level.label)}</span></td>
      <td>${s.active}<span class="dim">/${s.total}</span></td>
      <td class="dim">${s.unlocked}</td>
      <td><button class="btn ghost small icon-only" data-ach-stu="${s.student_id}" aria-label="查看${esc(s.name)}成就明细" title="查看成就明细">${icon('search')}</button></td>
    </tr>`;
  }).join('');
  return `<div class="twrap" tabindex="0" role="region" aria-label="班级成就榜"><table>
    <thead><tr><th>学生</th><th>成就点</th><th>等级</th><th title="当前有效的成就数">生效</th><th title="含已失效的历史成就">累计</th><th>操作</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

/** 每枚成就的全班解锁率（易→难），可看出「人人都拿」与「无人拿到」。 */
export function tallyHtml(box) {
  const sorted = box.tally.slice().sort((a, b) => b.unlocked - a.unlocked || a.name.localeCompare(b.name, 'zh-CN'));
  const rows = sorted.map((t) => {
    const cls = t.rate >= 80 ? 'easy' : (t.rate === 0 ? 'none' : (t.rate <= 20 ? 'hard' : 'mid'));
    return `<div class="tl-row">
      <span class="tl-name">${esc(t.name)}</span>
      <span class="tl-bar"><i class="${cls}" style="width:${Math.max(1.5, t.rate)}%"></i></span>
      <span class="tl-num">${t.unlocked}<span class="dim">/${t.total}</span></span>
      <span class="tl-rate ${cls}">${t.rate}%</span>
    </div>`;
  }).join('');
  return `<div class="tlist">${rows}</div>`;
}

/** 等级分布条（班级）。 */
export function levelBarsHtml(box) {
  const all = box.meta.levels;
  const max = Math.max(1, ...all.map((l) => box.byLevel[l.key] || 0));
  return `<div class="lvbars">${all.map((l) => {
    const n = box.byLevel[l.key] || 0;
    const c = LEVEL_COLOR[l.key] || LEVEL_COLOR.bronze;
    return `<div class="lb-row"><span class="lb-l">${esc(l.label)}</span>
      <span class="lb-bar"><i style="width:${(n / max) * 100}%;background:${c[1]}"></i></span>
      <span class="lb-n">${n} 人</span></div>`;
  }).join('')}</div>`;
}

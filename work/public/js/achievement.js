import {icon} from './icons.js';
/**
 * 成就展示层：「星辉纹章」双端统一矢量徽章、动态特效、徽章墙、等级卡、获得时间线。
 * 定义与求值在服务端（lib/achievement.js），前端只负责渲染。
 */
import { esc } from './util.js';

/* ------------------------------ 星辉纹章矢量系统 ------------------------------ */

const CREST_PALETTE = {
  common: {
    grad: ['#8E9BAE', '#6D7B8F', '#4E5B6E'],
    rim: '#E2E8F0', glow: '#64748B', icon: '#FFFFFF', subBg: '#334155', subFg: '#F8FAFC',
  },
  rare: {
    grad: ['#38BDF8', '#0EA5E9', '#1D4ED8'],
    rim: '#BAE6FD', glow: '#0EA5E9', icon: '#FFFFFF', subBg: '#0C4A6E', subFg: '#E0F2FE',
  },
  epic: {
    grad: ['#C084FC', '#8B5CF6', '#4F46E5'],
    rim: '#E9D5FF', glow: '#8B5CF6', icon: '#FFFFFF', subBg: '#3B0764', subFg: '#F3E8FF',
  },
  legend: {
    grad: ['#FFE066', '#F59E0B', '#B45309'],
    rim: '#FEF3C7', glow: '#F59E0B', icon: '#FFFBEB', subBg: '#78350F', subFg: '#FEF3C7',
  },
  mythic: {
    grad: ['#FF2E5B', '#FF6B2B', '#FFB700'],
    rim: '#FEF08A', glow: '#FF2E5B', icon: '#FFFFFF', subBg: '#881337', subFg: '#FEF9C3',
  },
};

const GLYPHS = {
  // A. 学业里程碑
  first_exam: '<path d="M6 20V4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6 5.2L18.5 8.8L6 13.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="6" cy="4" r="1.4" fill="currentColor"/><path d="M12.1 8.8L13.1 9.8L14.9 7.9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  full_attend: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7"/><path d="M6 7.3L7.2 8.5L9.2 6.2M15.5 7.3L16.7 8.5L18.7 6.2M6 16.8L7.2 18L9.2 15.7M15.5 16.8L16.7 18L18.7 15.7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  rank3: '<path d="M4 19.5H20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="4.5" y="14" width="4.5" height="5.5" rx="1" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.6"/><rect x="9.75" y="10.5" width="4.5" height="9" rx="1" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.6"/><rect x="15" y="12.5" width="4.5" height="7" rx="1" fill="currentColor" fill-opacity="0.7" stroke="currentColor" stroke-width="1.6"/><path d="M17.25 6.2L17.9 7.8L19.5 8.1L18.2 9.2L18.6 10.8L17.25 9.9L15.9 10.8L16.3 9.2L15 8.1L16.6 7.8Z" fill="currentColor"/>',
  rank2: '<path d="M7.5 6H16.5V10.5C16.5 13 14.5 15 12 15C9.5 15 7.5 13 7.5 10.5V6Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7.5 7.5H5C5 10.2 6.1 11.4 7.5 11.6M16.5 7.5H19C19 10.2 17.9 11.4 16.5 11.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12 15V18.5M8.8 18.8H15.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="9.8" r="1.6" fill="currentColor"/>',
  rank1: '<path d="M3.8 16.5L5.2 7.8L9.6 11.4L12 5.2L14.4 11.4L18.8 7.8L20.2 16.5Z" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M4.8 19.2H19.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="4.4" r="1.3" fill="currentColor"/><circle cx="12" cy="13.5" r="1.4" fill="currentColor"/>',
  g300: '<circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2"/><path d="M12 7.2L13.5 10.3L16.9 10.8L14.4 13.2L15 16.6L12 15L9 16.6L9.6 13.2L7.1 10.8L10.5 10.3Z" fill="currentColor" fill-opacity="0.88"/>',
  g100: '<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8"/><path d="M7.2 14.5V9.5L5.8 10.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><rect x="9.6" y="9.5" width="3.2" height="5" rx="1.6" stroke="currentColor" stroke-width="1.6"/><rect x="14.7" y="9.5" width="3.2" height="5" rx="1.6" stroke="currentColor" stroke-width="1.6"/>',
  g50: '<path d="M12 3.5L20 12L12 20.5L4 12Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 7.2L16.5 12L12 16.8L7.5 12Z" fill="currentColor" fill-opacity="0.62"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  g10: '<path d="M10.2 12.2H13.8L13 19.5H11Z" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.5 12H15.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 3.8C14.6 6.2 15.6 8.2 14.6 10.2C14 11.3 13 11.8 12 11.8C10.4 11.8 9.2 10.5 9.2 8.9C9.2 7.2 10.6 5.6 12 3.8Z" fill="currentColor" fill-opacity="0.9"/>',
  g1: '<path d="M12 2.8V5.2M5.2 5.4L6.8 7M18.8 5.4L17.2 7M3.2 11H5.2M18.8 11H20.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M5.5 17.5L6.8 9.6L10 12.5L12 7.4L14 12.5L17.2 9.6L18.5 17.5Z" fill="currentColor" fill-opacity="0.34" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M6.2 20H17.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="14.2" r="1.5" fill="currentColor"/>',
  perfect: '<circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="2"/><path d="M12 5.2L13.7 9.6L18.4 10L14.8 13.1L15.9 17.8L12 15.3L8.1 17.8L9.2 13.1L5.6 10L10.3 9.6Z" fill="currentColor"/>',

  // B. 九大学科专属图腾
  subj_yw: '<path d="M5.5 6.5C5.5 5.4 6.4 4.5 7.5 4.5H15.5C16.6 4.5 17.5 5.4 17.5 6.5V17.5C17.5 18.6 16.6 19.5 15.5 19.5H7.5C6.4 19.5 5.5 18.6 5.5 17.5V6.5Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 8.5H13.5M8.5 12H12.2M8.5 15.5H11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M19.8 6.2L14.2 15.4L13.2 18.2L16 17L21 7.8Z" fill="currentColor" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  subj_sx: '<path d="M5.5 7.8C7.5 6.4 15.5 6.4 18.8 7.4" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M9.4 7.4L8.4 17.6" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M15.2 7.4V15.5C15.2 17 16.1 17.8 17.5 17.6C18.3 17.5 18.8 17 19.2 16.4" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" fill="none"/><circle cx="12.3" cy="12.5" r="1.2" fill="currentColor" fill-opacity="0.6"/>',
  subj_yy: '<circle cx="11.5" cy="12" r="7.2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.75"/><ellipse cx="11.5" cy="12" rx="3.4" ry="7.2" fill="none" stroke="currentColor" stroke-width="1.45"/><path d="M4.6 10H18.4M4.6 14H18.4" stroke="currentColor" stroke-width="1.4"/><path d="M17.2 5.2L20.4 4L19.4 7.2Z" fill="currentColor"/>',
  subj_wl: '<ellipse cx="12" cy="12" rx="8.4" ry="3.4" transform="rotate(30 12 12)" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="12" cy="12" rx="8.4" ry="3.4" transform="rotate(-30 12 12)" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="12" cy="12" rx="8.4" ry="3.4" transform="rotate(90 12 12)" fill="none" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.72"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
  subj_hx: '<path d="M9.5 4.2H14.5M10.4 4.2V9.2L5.6 17.2C5.1 18.1 5.7 19.2 6.8 19.2H17.2C18.3 19.2 18.9 18.1 18.4 17.2L13.6 9.2V4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.6 14.5H16.4L17.9 17.3C18.2 17.9 17.8 18.6 17.1 18.6H6.9C6.2 18.6 5.8 17.9 6.1 17.3Z" fill="currentColor" fill-opacity="0.45"/><circle cx="11" cy="12.2" r="1.1" fill="currentColor"/><circle cx="13.6" cy="10.4" r="0.9" fill="currentColor"/>',
  subj_sw: '<path d="M7.5 4.2C7.5 8.2 16.5 9.2 16.5 12C16.5 14.8 7.5 15.8 7.5 19.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M16.5 4.2C16.5 8.2 7.5 9.2 7.5 12C7.5 14.8 16.5 15.8 16.5 19.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M8.8 6.4H15.2M9.8 9.2H14.2M9.8 14.8H14.2M8.8 17.6H15.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-opacity="0.82"/>',
  subj_zz: '<path d="M12 4.5V19M7.5 19.2H16.5M5.5 8H18.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M6.8 8L4.5 13.2H9.1Z" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M17.2 8L14.9 13.2H19.5Z" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="12" cy="4.5" r="1.4" fill="currentColor"/>',
  subj_ls: '<path d="M6.5 4.5H17.5M6.5 19.5H17.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8 4.8V7.4C8 9.8 12 11.4 12 12C12 12.6 8 14.2 8 16.6V19.2H16V16.6C16 14.2 12 12.6 12 12C12 11.4 16 9.8 16 7.4V4.8Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/><path d="M9.6 17.5H14.4L12 15.2Z" fill="currentColor"/>',
  subj_dl: '<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8"/><path d="M12 4V5.8M12 18.2V20M4 12H5.8M18.2 12H20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M15.8 8.2L13.3 13.3L8.2 15.8L10.7 10.7Z" fill="currentColor" fill-opacity="0.88" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.1" fill="#fff"/>',
  five_strong: '<polygon points="12,3.6 19.8,9.3 16.8,18.5 7.2,18.5 4.2,9.3" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/><path d="M12 3.6L16.8 18.5L4.2 9.3H19.8L7.2 18.5Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="12" cy="3.6" r="1.4" fill="currentColor"/><circle cx="19.8" cy="9.3" r="1.4" fill="currentColor"/><circle cx="16.8" cy="18.5" r="1.4" fill="currentColor"/><circle cx="7.2" cy="18.5" r="1.4" fill="currentColor"/><circle cx="4.2" cy="9.3" r="1.4" fill="currentColor"/>',

  // C. 进步成长
  up10: '<path d="M5 18.5L17.5 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M11 6H17.5V12.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="11.2" r="1.4" fill="currentColor"/><circle cx="15.5" cy="16.8" r="1.2" fill="currentColor" fill-opacity="0.75"/>',
  up30: '<path d="M13.5 3.5L5.8 13.2H11.5L10.2 20.5L18.5 10.4H12.7Z" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  up2: '<path d="M4.5 18.5H9.2V14H14V9.5H19.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.8 6L19.4 6V9.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.5 12.8L19.2 6.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-opacity="0.7"/>',
  up3: '<path d="M12 3.8C15.2 6.5 16.2 10.2 15.2 14.5H8.8C7.8 10.2 8.8 6.5 12 3.8Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.8 12.5L5.8 15.2L8.8 15.5M15.2 12.5L18.2 15.2L15.2 15.5" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="9.6" r="1.6" fill="currentColor"/><path d="M10.4 17.2L12 20.4L13.6 17.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  beat_zhongkao: '<path d="M5.5 19V11C5.5 7.4 8.4 4.5 12 4.5C15.6 4.5 18.5 7.4 18.5 11V19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M3.8 16.2C7.8 12.2 12.2 9.4 19.2 6.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M15.6 5.6L19.4 6.3L17.6 9.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  half_up: '<path d="M4 12H20" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2.5" stroke-linecap="round"/><path d="M12 18.5V5.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M7.5 9.8L12 5.3L16.5 9.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.8 15.2L12 12L15.2 15.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.72"/>',
  comeback: '<path d="M12 16.5C10.5 12.8 7.5 10.5 3.6 9.6C5 13 6.8 15.2 9.4 16.4M12 16.5C13.5 12.8 16.5 10.5 20.4 9.6C19 13 17.2 15.2 14.6 16.4" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 18.8V7.2M12 4.2C13.8 6 14 7.6 12 9.2C10 7.6 10.2 6 12 4.2Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',

  // D. 稳定专注
  attend_all: '<rect x="4.5" y="6" width="15" height="13.5" rx="2.2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8"/><path d="M8.2 4V7.2M15.8 4V7.2M4.5 10H19.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M8.8 14.6L11.1 16.8L15.4 12.4" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  iron: '<path d="M12 4L18.8 7.4V13.2C18.8 16.6 15.8 18.8 12 20.2C8.2 18.8 5.2 16.6 5.2 13.2V7.4Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/><path d="M12 8.2L15.2 11.4L12 15.4L8.8 11.4Z" fill="currentColor"/>',
  steady3: '<path d="M4 7.5H20M4 16.5H20" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.5 2.5" stroke-linecap="round" stroke-opacity="0.72"/><path d="M4 12H7.6L9.4 9.2L12 14.8L14.4 9.8L16.2 12H20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  excel3: '<ellipse cx="12" cy="12" rx="8.2" ry="4.5" transform="rotate(-18 12 12)" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="6.2" cy="14" r="1.6" fill="currentColor"/><circle cx="17.8" cy="10" r="1.6" fill="currentColor"/>',
  never_drop: '<circle cx="12" cy="6.2" r="2.1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 8.3V19.2M8.2 11.4H15.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M6.2 14.2C6.2 17.4 8.8 19.2 12 19.2C15.2 19.2 17.8 17.4 17.8 14.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.8 15.2L6.2 13.8L7.6 15.2M16.4 15.2L17.8 13.8L19.2 15.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',

  // E. 挑战突破
  all80: '<path d="M12 4.5L13.7 9.3L18.8 9.6L14.8 12.8L16.2 17.8L12 14.9L7.8 17.8L9.2 12.8L5.2 9.6L10.3 9.3Z" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/><circle cx="5.2" cy="5.5" r="1.2" fill="currentColor"/><circle cx="19" cy="5.5" r="1.2" fill="currentColor"/><circle cx="19" cy="18.2" r="1.1" fill="currentColor"/>',
  all70: '<path d="M3.5 18.5L9.8 7.2L14 13.8L16.4 10.4L20.5 18.5Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/><path d="M7.8 10.8L9.8 11.8L11.6 10.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  top3x5: '<path d="M6 18.8H18M7.8 18.8V12.5H16.2V18.8" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 4.5L13.2 7.5L16.4 7.7L13.9 9.7L14.7 12.5H9.3L10.1 9.7L7.6 7.7L10.8 7.5Z" fill="currentColor"/>',
  double_full: '<path d="M8.8 5.4L10.1 8.8L13.5 10.1L10.1 11.4L8.8 14.8L7.5 11.4L4.1 10.1L7.5 8.8Z" fill="currentColor"/><path d="M15.8 9.2L17 12.4L20.2 13.6L17 14.8L15.8 18L14.6 14.8L11.4 13.6L14.6 12.4Z" fill="currentColor" fill-opacity="0.82"/>',
  rate95: '<path d="M4.2 19L11.2 8.2L15.5 14.5L19.8 19Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M11.2 8.2V3.8L16.6 5.5L11.2 7.4" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  perfect_all: '<polygon points="7.5,5.2 16.5,5.2 20.2,10.2 12,19.4 3.8,10.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M3.8 10.2H20.2M7.5 5.2L9.4 10.2L12 19.4L14.6 10.2L16.5 5.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',

  // F. 坚持积累
  n5: '<path d="M5.5 8.5L12 14.5L18.5 8.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 13.5L12 19.2L18.5 13.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.55"/><circle cx="12" cy="6.2" r="1.6" fill="currentColor"/>',
  n10: '<path d="M5.5 7.5L12 13L18.5 7.5M5.5 12.2L12 17.8L18.5 12.2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3.8L13.1 6.2L15.6 6.5L13.8 8.2L14.2 10.6L12 9.4L9.8 10.6L10.2 8.2L8.4 6.5L10.9 6.2Z" fill="currentColor"/>',
  n20: '<path d="M5.5 5.5L17.5 17.5M18.5 5.5L6.5 17.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M5 14.5L9.5 19M19 14.5L14.5 19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="11.5" r="2.6" fill="currentColor" fill-opacity="0.4" stroke="currentColor" stroke-width="1.6"/>',
  term_full: '<circle cx="12" cy="12" r="7.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.9"/><path d="M12 7.5V12L15.2 14.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.6 5.2L18.6 7.2L20.8 4.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',

  // G. 班级集体
  cls_up: '<circle cx="8" cy="10" r="2.2" fill="currentColor" fill-opacity="0.85"/><circle cx="16" cy="10" r="2.2" fill="currentColor" fill-opacity="0.85"/><circle cx="12" cy="7.2" r="2.5" fill="currentColor"/><path d="M4.5 18.2C4.5 15.6 6.8 14.2 12 14.2C17.2 14.2 19.5 15.6 19.5 18.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  cls_all_pass: '<circle cx="12" cy="7.2" r="2.8" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5"/><circle cx="16.6" cy="10.5" r="2.8" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5"/><circle cx="14.8" cy="15.8" r="2.8" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5"/><circle cx="9.2" cy="15.8" r="2.8" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5"/><circle cx="7.4" cy="10.5" r="2.8" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
  cls_top3: '<path d="M12 4.2L13.1 6.8L15.9 7L13.7 8.8L14.4 11.5L12 10L9.6 11.5L10.3 8.8L8.1 7L10.9 6.8Z" fill="currentColor"/><path d="M6.4 12.2L7.2 14.1L9.2 14.3L7.7 15.6L8.2 17.6L6.4 16.5L4.6 17.6L5.1 15.6L3.6 14.3L5.6 14.1Z" fill="currentColor" fill-opacity="0.82"/><path d="M17.6 12.2L18.4 14.1L20.4 14.3L18.9 15.6L19.4 17.6L17.6 16.5L15.8 17.6L16.3 15.6L14.8 14.3L16.8 14.1Z" fill="currentColor" fill-opacity="0.82"/>',

  // H. 特殊趣味
  tie_score: '<path d="M5.5 19L10.5 5.5M18.5 19L13.5 5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M10.2 6.2L4.8 8.2L8.4 11.5Z" fill="currentColor" fill-opacity="0.36" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M13.8 6.2L19.2 8.2L15.6 11.5Z" fill="currentColor" fill-opacity="0.36" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.5 14.5H14.5M9.5 17H14.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  nine_all: '<circle cx="6.2" cy="6.2" r="1.6" fill="currentColor"/><circle cx="12" cy="6.2" r="1.6" fill="currentColor"/><circle cx="17.8" cy="6.2" r="1.6" fill="currentColor"/><circle cx="6.2" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><circle cx="17.8" cy="12" r="1.6" fill="currentColor"/><circle cx="6.2" cy="17.8" r="1.6" fill="currentColor"/><circle cx="12" cy="17.8" r="1.6" fill="currentColor"/><circle cx="17.8" cy="17.8" r="1.6" fill="currentColor"/>',
  bottom_up: '<path d="M4.5 9.5L9.8 17.8L18.8 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.5 6H18.8V11.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.8" cy="17.8" r="2.1" fill="currentColor"/>',
};

function glyphKeyOf(id) {
  const s = String(id || '');
  if (s.startsWith('subj_')) {
    const parts = s.split('_');
    if (parts.length >= 2) return 'subj_' + parts[1];
  }
  return s;
}

function cornerTagOf(id) {
  const s = String(id || '');
  if (s.startsWith('subj_')) {
    if (s.endsWith('_r1')) return '1';
    if (s.endsWith('_r2')) return '2';
    if (s.endsWith('_r3')) return '3';
    if (s.endsWith('_star')) return '★';
  }
  const map = {
    rank1: '1', rank2: '2', rank3: '3',
    g50: '50', g10: '10', g1: 'Ⅰ', perfect: '100',
    top3x5: '×5', rate95: '95', n5: '5', n10: '10', n20: '20', nine_all: '9',
  };
  return map[s] || '';
}

function starPolygon(cx, cy, outerR, innerR, points) {
  const coords = [];
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (-Math.PI / 2) + (Math.PI * i) / points;
    coords.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
  }
  return coords.join(' ');
}

let crestUidSeq = 0;

/** 渲染单枚「星辉纹章」完整 SVG（含稀有度精工底座、特效光芒、24×24 专属图腾与角标）。 */
export function crestSvg(item, state) {
  const uid = `ac${++crestUidSeq}`;
  const rar = CREST_PALETTE[item.rarity] ? item.rarity : 'common';
  const pal = CREST_PALETTE[rar];
  const locked = state === 'locked';
  const active = state === 'active';
  const fillUrl = locked ? `url(#${uid}_lk)` : `url(#${uid}_g)`;
  const strokeCol = locked ? 'var(--line-2, #cbd5e1)' : pal.rim;
  const glyphCol = locked ? 'var(--muted, #94a3b8)' : pal.icon;

  // 背景光晕与旋转光芒（仅生效中的高稀有度）
  let fxLayer = '';
  if (active && (rar === 'mythic' || rar === 'legend')) {
    const rays = rar === 'mythic' ? 12 : 8;
    let lines = '';
    for (let i = 0; i < rays; i += 1) {
      const a = (Math.PI * 2 * i) / rays;
      const x1 = (48 + 20 * Math.cos(a)).toFixed(1);
      const y1 = (48 + 20 * Math.sin(a)).toFixed(1);
      const x2 = (48 + 44 * Math.cos(a)).toFixed(1);
      const y2 = (48 + 44 * Math.sin(a)).toFixed(1);
      lines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${pal.rim}" stroke-opacity="${i % 2 === 0 ? '0.72' : '0.36'}" stroke-width="${i % 2 === 0 ? '1.8' : '1'}" stroke-linecap="round"/>`;
    }
    fxLayer = `<circle class="ach-glow" cx="48" cy="48" r="42" fill="url(#${uid}_gl)"/><g class="ach-rays">${lines}</g>`;
  } else if (active && (rar === 'epic' || rar === 'rare')) {
    fxLayer = `<circle class="ach-glow" cx="48" cy="48" r="38" fill="url(#${uid}_gl)"/>`;
  }

  // 五档精工纹章底座（饱满大占比，减少外圈留白）
  let frameLayer = '';
  if (rar === 'mythic') {
    const laurelCol = locked ? 'var(--line-2, #cbd5e1)' : '#FDE047';
    frameLayer = `<path d="M14 67 C6 52 7 31 18 18" fill="none" stroke="${laurelCol}" stroke-width="2.4" stroke-linecap="round"/>`
      + `<path d="M82 67 C90 52 89 31 78 18" fill="none" stroke="${laurelCol}" stroke-width="2.4" stroke-linecap="round"/>`
      + `<circle cx="11" cy="44" r="2.2" fill="${locked ? laurelCol : '#FEF08A'}"/><circle cx="85" cy="44" r="2.2" fill="${locked ? laurelCol : '#FEF08A'}"/>`
      + `<circle cx="13.5" cy="29" r="1.9" fill="${laurelCol}"/><circle cx="82.5" cy="29" r="1.9" fill="${laurelCol}"/>`
      + `<polygon points="${starPolygon(48, 48, 38.5, 31.5, 10)}" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="2.1" stroke-linejoin="round"/>`
      + `<circle cx="48" cy="48" r="28" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.25"/>`
      + `<path d="M48 4.5L50.5 9.6L55.6 11.5L50.5 13.4L48 18.5L45.5 13.4L40.4 11.5L45.5 9.6Z" fill="${locked ? laurelCol : '#FEF08A'}"/>`;
  } else if (rar === 'legend') {
    const ribCol = locked ? 'var(--surface-2, #e2e8f0)' : '#D97706';
    frameLayer = `<path d="M32 74L27 89L38 84L44 90L46 76M64 74L69 89L58 84L52 90L50 76" fill="${ribCol}" stroke="${strokeCol}" stroke-width="1.3" stroke-linejoin="round"/>`
      + `<polygon points="${starPolygon(48, 45.5, 38, 28.5, 8)}" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="2" stroke-linejoin="round"/>`
      + `<circle cx="48" cy="45.5" r="25.5" fill="none" stroke="rgba(255,255,255,0.46)" stroke-width="1.3"/>`;
  } else if (rar === 'epic') {
    frameLayer = `<path d="M48 8 L79 20 V48 C79 66 65 78 48 86 C31 78 17 66 17 48 V20 Z" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="2.1" stroke-linejoin="round"/>`
      + `<path d="M48 14.5 L72.5 24 V47.5 C72.5 62 61.5 72.5 48 79 C34.5 72.5 23.5 62 23.5 47.5 V24 Z" fill="none" stroke="rgba(255,255,255,0.36)" stroke-width="1.25" stroke-linejoin="round"/>`;
  } else if (rar === 'rare') {
    frameLayer = `<polygon points="${starPolygon(48, 48, 38.5, 38.5, 6)}" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="2.1" stroke-linejoin="round"/>`
      + `<polygon points="${starPolygon(48, 48, 31.5, 31.5, 6)}" fill="none" stroke="rgba(255,255,255,0.38)" stroke-width="1.25" stroke-linejoin="round"/>`;
  } else {
    frameLayer = `<circle cx="48" cy="48" r="35.5" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="2.1"${locked ? ' stroke-dasharray="4 3"' : ''}/>`
      + `<circle cx="48" cy="48" r="29.5" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>`;
  }

  const sheenLayer = locked ? '' : `<ellipse cx="48" cy="31" rx="22" ry="12.5" fill="url(#${uid}_sh)"/>`;
  const cyShift = rar === 'legend' ? 25.5 : 27.5;
  const gKey = glyphKeyOf(item.id);
  const glyphMarkup = GLYPHS[gKey] || GLYPHS.first_exam;
  const glyphLayer = `<g transform="translate(27.5, ${cyShift}) scale(1.7)" color="${glyphCol}">${glyphMarkup}</g>`;

  const tag = cornerTagOf(item.id);
  let tagLayer = '';
  if (tag) {
    const pw = tag.length > 2 ? 27 : (tag.length === 2 ? 23 : 19);
    const px = 82 - pw;
    const py = 65;
    tagLayer = `<g><rect x="${px}" y="${py}" width="${pw}" height="19" rx="9.5" fill="${locked ? 'var(--surface-2, #e2e8f0)' : pal.subBg}" stroke="${locked ? 'var(--line-2, #cbd5e1)' : pal.rim}" stroke-width="1.4"/>`
      + `<text x="${(px + pw / 2).toFixed(1)}" y="${(py + 13.2).toFixed(1)}" text-anchor="middle" font-size="${tag.length > 2 ? '8.5' : '10.5'}" font-weight="800" fill="${locked ? 'var(--muted, #64748b)' : pal.subFg}">${esc(tag)}</text></g>`;
  }

  return `<svg viewBox="0 0 96 96" aria-hidden="true">
    <defs>
      <linearGradient id="${uid}_g" x1="15%" y1="10%" x2="88%" y2="92%">
        <stop offset="0%" stop-color="${pal.grad[0]}"/><stop offset="52%" stop-color="${pal.grad[1]}"/><stop offset="100%" stop-color="${pal.grad[2]}"/>
      </linearGradient>
      <linearGradient id="${uid}_lk" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="rgba(148,163,184,0.18)"/><stop offset="100%" stop-color="rgba(100,116,139,0.09)"/>
      </linearGradient>
      <radialGradient id="${uid}_gl" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${pal.glow}" stop-opacity="0.46"/><stop offset="65%" stop-color="${pal.glow}" stop-opacity="0.14"/><stop offset="100%" stop-color="${pal.glow}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${uid}_sh" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.42"/><stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${fxLayer}${frameLayer}${sheenLayer}${glyphLayer}${tagLayer}
  </svg>`;
}

/** 成就名 → 徽章内的「上方小字 + 主体文案」（保留导出供兼容调用）。 */
export function badgeLabel(name) {
  const s = String(name || '');
  const m = s.match(/^([\u4e00-\u9fa5]{2})(班级|年级)/);
  if (m) return { sub: m[1], main: s.slice(m[1].length) };
  return { sub: '', main: s };
}

/** 精致正方形成就方格（高占比星辉纹章 + 角标微状态 + 单行名称，点击弹详情）。 */
export function badgeHtml(item, idx) {
  const state = !item.unlocked ? 'locked' : (item.status === 'expired' ? 'expired' : 'active');
  const rar = CREST_PALETTE[item.rarity] ? item.rarity : 'common';

  const tlCorner = state === 'locked'
    ? '<span class="ach-lock" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M5 7V5.2a3 3 0 0 1 6 0V7m-7.2 0h8.4c.6 0 1 .4 1 1v5.2c0 .6-.4 1-1 1H3.8c-.6 0-1-.4-1-1V8c0-.6.4-1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>'
    : '<span class="ach-dot" aria-hidden="true"></span>';

  let trCorner = '';
  if (state === 'active' && item.hold >= 2) {
    trCorner = `<span class="ach-hold">×${item.hold}</span>`;
  } else if (state === 'expired') {
    trCorner = '<span class="ach-exp">曾达</span>';
  } else if (state === 'locked' && item.progress > 0) {
    trCorner = `<span class="ach-pct">${item.progress}%</span>`;
  }

  const prog = state === 'locked' && item.progress > 0
    ? `<div class="ach-p"><i style="width:${Math.max(6, item.progress)}%"></i></div>` : '';

  const delay = Number.isFinite(idx) ? ` style="animation-delay:${Math.min(idx, 30) * 20}ms"` : '';
  return `<button type="button" class="ach ${state} rar-${rar}" data-ach="${esc(item.id)}" title="${esc(item.name)} · ${esc(item.rarityLabel || item.rarity)} · ${esc(item.desc)}"${delay}>
    ${tlCorner}${trCorner}
    <span class="ach-b">
      ${crestSvg(item, state)}
    </span>
    <span class="ach-n">${esc(item.name)}</span>
    ${prog}
  </button>`;
}

/** 从成就档案挑选代表性闪光徽章（优先当前生效、稀有度最高、分值最高）。 */
export function featuredAchievement(archive) {
  const unlocked = ((archive && archive.items) || []).filter((x) => x.unlocked);
  if (!unlocked.length) return null;
  return sortPills(unlocked)[0] || null;
}

/**
 * 名字后方的纯图标动态「闪光小徽章」（不显示汉字，与移动端 EquippedAchievementBadge 一致）：
 * 按稀有度雕刻微型纹章 + 中央图腾 + 全息斜扫光 + 边角闪光微星芒。
 */
export function miniBadgeHtml(item, opts) {
  if (!item) return '';
  opts = opts || {};
  const uid = `am${++crestUidSeq}`;
  const rar = CREST_PALETTE[item.rarity] ? item.rarity : 'common';
  const pal = CREST_PALETTE[rar];
  const glyphMarkup = GLYPHS[glyphKeyOf(item.id)] || GLYPHS.first_exam;

  let shape = '';
  if (rar === 'mythic') {
    shape = `<polygon points="${starPolygon(16, 16, 12.6, 10.1, 10)}" fill="url(#${uid}_g)" stroke="${pal.rim}" stroke-width="1.2" stroke-linejoin="round"/>`;
  } else if (rar === 'legend') {
    shape = `<polygon points="${starPolygon(16, 16, 12.6, 9.4, 8)}" fill="url(#${uid}_g)" stroke="${pal.rim}" stroke-width="1.2" stroke-linejoin="round"/>`;
  } else if (rar === 'epic') {
    shape = `<path d="M16 3.5 L26 7.5 V16 C26 22 21.5 26 16 28.5 C10.5 26 6 22 6 16 V7.5 Z" fill="url(#${uid}_g)" stroke="${pal.rim}" stroke-width="1.2" stroke-linejoin="round"/>`;
  } else if (rar === 'rare') {
    shape = `<polygon points="${starPolygon(16, 16, 12.4, 12.4, 6)}" fill="url(#${uid}_g)" stroke="${pal.rim}" stroke-width="1.2" stroke-linejoin="round"/>`;
  } else {
    shape = `<circle cx="16" cy="16" r="11.4" fill="url(#${uid}_g)" stroke="${pal.rim}" stroke-width="1.2"/>`;
  }

  const highRar = rar === 'mythic' || rar === 'legend' || rar === 'epic';
  const starA = `<path class="ag-star" d="M26.5 2.5L27.4 5.1L30 6L27.4 6.9L26.5 9.5L25.6 6.9L23 6L25.6 5.1Z" fill="${pal.rim}"/>`;
  const starB = highRar
    ? `<path class="ag-star b" d="M5.5 23.2L6.2 25.1L8.1 25.8L6.2 26.5L5.5 28.4L4.8 26.5L2.9 25.8L4.8 25.1Z" fill="${pal.rim}"/>`
    : '';

  const svg = `<svg viewBox="0 0 32 32" aria-hidden="true">
    <defs>
      <linearGradient id="${uid}_g" x1="12%" y1="8%" x2="88%" y2="92%">
        <stop offset="0%" stop-color="${pal.grad[0]}"/><stop offset="52%" stop-color="${pal.grad[1]}"/><stop offset="100%" stop-color="${pal.grad[2]}"/>
      </linearGradient>
    </defs>
    ${shape}
    <g transform="translate(9.3, 9.3) scale(0.56)" color="${pal.icon}">${glyphMarkup}</g>
    ${starA}${starB}
  </svg>`;

  const compactCls = opts.compact ? ' compact' : '';
  const title = `佩戴徽章：${item.name}（${item.rarityLabel || item.rarity} · +${item.points || 0} 分）`;
  if (opts.interactive) {
    return `<button type="button" class="ach-gleam rar-${rar}${compactCls}" data-ach="${esc(item.id)}" title="${esc(title)}" aria-label="${esc(title)}">${svg}</button>`;
  }
  return `<span class="ach-gleam rar-${rar}${compactCls}" title="${esc(title)}" aria-label="${esc(title)}">${svg}</span>`;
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
 * 单枚成就胶囊：专属微型矢量图腾 + 名称 + 可选小标（传说/神话自带流光特效）。
 * opts.interactive === false 时输出 <span>（用于回顾故事等非交互场景）。
 * opts.tag 为小标文案（如「限时」「已失效」）。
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
  king: ['#F7C1C1', '#A32D2D'],
};

export function levelCardHtml(archive) {
  const lv = archive.level || { label: '青铜', pct: 0, gap: 0, next: null, nextMin: null };
  const c = LEVEL_COLOR[lv.key] || LEVEL_COLOR.bronze;
  const featured = featuredAchievement(archive);
  const gleam = featured ? miniBadgeHtml(featured, { interactive: true }) : '';
  return `<div class="lvcard">
    <div class="lv-mark" style="background:${c[0]};border-color:${c[1]};color:${c[1]}">
      <span>等级</span><b>${esc(lv.label)}</b>
    </div>
    <div class="lv-body">
      <div class="lv-top"><b class="lv-name-row"><span>${esc(archive.name || '')}</span>${gleam}<span class="lv-sub-tag">成就殿堂</span></b><span>${archive.points} 点</span></div>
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
const RAR_COLOR = { common: '#888780', rare: '#378ADD', epic: '#7F77DD', legend: '#BA7517', mythic: '#E24B4A' };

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
        <h4>${esc(item.name)} ${item.unlocked ? miniBadgeHtml(item, { compact: true }) : ''} <span class="pill ${stateClass}">${stateText}</span></h4>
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

import { hashStr } from './util.js';

const frame = 'M15 2h33a8 8 0 0 1 5.7 2.3l14 14A8 8 0 0 1 70 24v33a13 13 0 0 1-13 13H15A13 13 0 0 1 2 57V15A13 13 0 0 1 15 2Z';

const palettes = [
  { paper: '#edf2ff', fold: '#d2dfff', shirt: '#4d70c5', seam: '#2e4d97' },
  { paper: '#eef3fb', fold: '#d7e4f8', shirt: '#566f97', seam: '#3c5174' },
  { paper: '#f0efff', fold: '#dddafe', shirt: '#6a66b1', seam: '#4b487e' },
  { paper: '#eaf1fd', fold: '#ceddf7', shirt: '#46778e', seam: '#31566c' },
];

const complexions = [
  { skin: '#ffd4b4', shade: '#e8a480', lip: '#a95c4e', blush: '#ed9b88' },
  { skin: '#edb68f', shade: '#cc8b66', lip: '#8e4d43', blush: '#d98576' },
  { skin: '#c98963', shade: '#a96a50', lip: '#754136', blush: '#b86659' },
];

const hairstyles = [
  {
    color: '#302a36',
    front: 'M18 33c-2-7 0-15 4-19 4-4 9-6 15-6 10 0 18 6 19 16l-1 9-4-3-2-8c-5 1-11-1-16-6-1 5-5 9-11 11l-1 7-3-1Z',
    highlight: 'M22 21c3-6 8-9 15-9',
  },
  {
    color: '#47313a',
    back: 'M15 28c0-12 8-20 21-20 12 0 21 8 21 21l2 23c-4 3-10 3-16 0H28c-5 3-11 3-15 0l2-24Z',
    front: 'M17 33c-2-9 1-17 7-21 6-4 16-5 23-1 7 4 10 12 8 22l-5-4-1-7c-6 0-11-2-15-6-2 5-7 8-13 9l-1 7-3 1Z',
    highlight: 'M21 22c3-6 7-9 13-10',
  },
  {
    color: '#302637',
    front: 'M18 34c-4-3-4-7-2-10-3-5 0-10 5-10 0-5 6-8 11-5 4-5 11-3 13 1 6-2 10 2 10 6 5 2 6 8 2 11 1 3 0 5-3 7l-4-4-1-7c-3 1-6-1-8-3-4 4-9 3-12 0-1 4-5 6-8 6l-1 7-2 1Z',
    highlight: 'M20 21c1-3 3-4 6-4m4-3c2-3 5-3 8-2',
  },
  {
    color: '#252b3c',
    front: 'M18 33c-2-5-3-11 0-16 1-3 5-5 8-5 2-3 7-5 13-5 8 0 15 4 17 10 2 5 1 11-1 16l-4-3-1-9c-5 3-13 3-18-1-3 3-6 5-10 6l-1 8-3-1Z',
    highlight: 'M29 14c4-3 12-4 18-1',
  },
];

export function avatar(identity) {
  // Mix the stable account key so adjacent student IDs get visibly different portraits.
  const seed = Math.imul(hashStr(identity) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  const { paper, fold, shirt, seam } = palettes[(seed >>> 6) % palettes.length];
  const { skin, shade, lip, blush } = complexions[(seed >>> 14) % complexions.length];
  const hair = hairstyles[(seed >>> 21) % hairstyles.length];
  const glasses = seed % 3 === 0;
  const collar = seed & 8
    ? '<path d="m27 53 9 6-7 5-5-9m21-2-9 6 7 5 5-9" fill="#f4f7ff"/>'
    : '<path d="M27 55c2 6 16 6 18 0" fill="none" stroke="#f4f7ff" stroke-width="1.8" stroke-linecap="round" opacity=".9"/>';

  return `<svg class="avatar-art" viewBox="0 0 72 72" aria-hidden="true" focusable="false">
    <path d="${frame}" fill="${paper}" stroke="var(--primary-border)" stroke-width="1.3"/>
    <path d="M51 3.5v11a5 5 0 0 0 5 5h12.1" fill="${fold}" stroke="var(--primary-border)" stroke-width="1.2" stroke-linejoin="round"/>
    ${hair.back ? `<path d="${hair.back}" fill="${hair.color}"/>` : ''}
    <path d="M9 67c2.4-7.9 9.5-13.2 18.8-15.4h16.4C53.5 53.8 60.6 59.1 63 67a11 11 0 0 1-6 2H15a11 11 0 0 1-6-2Z" fill="${shirt}"/>
    <path d="M18 69v-5m36 5v-5" stroke="${seam}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M29 45h14v9c-2 5-12 5-14 0Z" fill="${shade}"/>
    ${collar}
    <path d="M22 33c-6-3-8 4-3.7 7.6l4.7 2.4m27-10c6-3 8 4 3.7 7.6L49 43" fill="${shade}"/>
    <path d="M20.5 29c0-8.6 5.8-14.1 15.5-14.1s15.5 5.5 15.5 14.1v8.3c0 8.2-7.2 15.7-15.5 15.7s-15.5-7.5-15.5-15.7Z" fill="${skin}"/>
    <path d="${hair.front}" fill="${hair.color}"/>
    <path d="${hair.highlight}" fill="none" stroke="#fff" stroke-opacity=".19" stroke-width="1.5" stroke-linecap="round"/>
    <g fill="${hair.color}"><ellipse cx="29" cy="34.5" rx="1.45" ry="1.85"/><ellipse cx="43" cy="34.5" rx="1.45" ry="1.85"/></g>
    <path d="M26 30.4c1.6-.9 3.5-.9 5 0m10 0c1.5-.9 3.4-.9 5 0" fill="none" stroke="${hair.color}" stroke-width="1.2" stroke-linecap="round"/>
    ${glasses ? '<path d="M24 32h9v5a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2Zm15 0h9v5a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2Zm-6 2h6m-15 0h-3m27 0h3" fill="none" stroke="#3e435f" stroke-width="1.25" stroke-linejoin="round"/>' : ''}
    <path d="M35.6 36.9 34.5 41h2.5" fill="none" stroke="${shade}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>
    <ellipse cx="26.5" cy="42" rx="2.2" ry="1.35" fill="${blush}" opacity=".65"/><ellipse cx="45.5" cy="42" rx="2.2" ry="1.35" fill="${blush}" opacity=".65"/>
    <path d="M32 45q4 3.6 8 0" fill="none" stroke="${lip}" stroke-width="1.65" stroke-linecap="round"/>
  </svg>`;
}

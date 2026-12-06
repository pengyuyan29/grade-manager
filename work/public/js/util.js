import {icon} from './icons.js';
/** 通用工具函数 */

export const $ = (sel, root) => (root || document).querySelector(sel);
export const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

export function esc(x) {
  return String(x === null || x === undefined ? '' : x).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function valid(x) { return typeof x === 'number' && Number.isFinite(x); }

export function fmt(x, d = 1) {
  if (!valid(x)) return '—';
  return String(Number(x.toFixed(d)));
}

export function rate(x, max) { return valid(x) && valid(max) && max > 0 ? (x / max) * 100 : null; }

export function avg(a) { return a.length ? a.reduce((s, v) => s + v, 0) / a.length : null; }

export function std(a) {
  if (!a.length) return null;
  const m = avg(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
}

export function delta(a, b) { return valid(a) && valid(b) ? a - b : null; }

export function signed(v, d = 1) { return !valid(v) ? '—' : `${v > 0 ? '+' : ''}${fmt(v, d)}`; }

export function gpa(r) {
  if (!valid(r)) return null;
  const t = [[90, 4.0], [85, 3.7], [82, 3.3], [78, 3.0], [75, 2.7], [72, 2.3], [68, 2.0], [64, 1.5], [60, 1.0]];
  for (const [c, g] of t) if (r >= c) return g;
  return 0;
}

export function pct(v, total) {
  if (!valid(v) || !valid(total) || total <= 0) return null;
  return Math.ceil((v / total) * 100);
}

export function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function pick(arr, seed) { return arr[hashStr(String(seed)) % arr.length]; }

export function download(filename, text, mime) {
  const blob = new Blob([text], { type: (mime || 'text/csv') + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function debounce(fn, ms) {
  let t = null;
  return function debounced(...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), ms || 250);
  };
}

export function toast(message, type) {
  let box = document.getElementById('toastBox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toastBox';
    box.className = 'toast-box';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = 'toast ' + (type || 'info');
  el.setAttribute('role', type === 'err' ? 'alert' : 'status');
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2600);
}

let dialogSequence = 0;
const openDialogs = [];
let originalOverflow = '';
function mountDialog(wrap, cancel) {
  const dialog = wrap.querySelector('.modal');
  const heading = dialog.querySelector('h3');
  const prior = document.activeElement;
  heading.id = 'dialog-title-' + (++dialogSequence);
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.tabIndex = -1;
  if (!openDialogs.length) { originalOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
  openDialogs.push(wrap);
  document.body.appendChild(wrap);
  const focusable = () => Array.from(dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')).filter((el) => el.getClientRects().length);
  const onKey = (e) => {
    if (openDialogs[openDialogs.length - 1] !== wrap) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
    if (e.key === 'Tab') {
      const elements = focusable();
      const first = elements[0] || dialog; const last = elements[elements.length - 1] || dialog;
      if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  const observer = new MutationObserver(() => {
    if (wrap.isConnected) return;
    const wasTop = openDialogs[openDialogs.length - 1] === wrap;
    const index = openDialogs.indexOf(wrap);
    if (index >= 0) openDialogs.splice(index, 1);
    observer.disconnect(); document.removeEventListener('keydown', onKey, true);
    if (!openDialogs.length) document.body.style.overflow = originalOverflow;
    if (wasTop && prior && prior.isConnected) prior.focus({ preventScroll: true });
  });
  observer.observe(document.body, { childList: true });
  requestAnimationFrame(() => { if (wrap.isConnected) (dialog.querySelector('[data-act="cancel"], input:not([type=hidden]), select, textarea') || focusable()[0] || dialog).focus({ preventScroll: true }); });
}

export function confirmDialog(title, message) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-mask';
    wrap.innerHTML = `<div class="modal" style="max-width:420px">
      <div class="modal-head"><h3>${esc(title)}</h3></div>
      <div class="modal-body"><p class="hint" style="font-size:13px;color:var(--muted);line-height:1.7">${esc(message)}</p></div>
      <div class="modal-actions">
        <button class="btn ghost" data-act="cancel">取消</button>
        <button class="btn danger" data-act="ok">确定</button>
      </div></div>`;
    mountDialog(wrap, () => { wrap.remove(); resolve(false); });
    wrap.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act && e.target !== wrap) return;
      wrap.remove();
      resolve(act && act.dataset.act === 'ok');
    });
  });
}

export function modal(title, bodyHtml, opts) {
  const o = opts || {};
  const wrap = document.createElement('div');
  wrap.className = 'modal-mask';
  wrap.innerHTML = `<div class="modal" style="max-width:${o.width || 560}px">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="btn ghost small icon-only" data-close aria-label="关闭对话框" title="关闭对话框">${icon('close')}</button></div>
    <div class="modal-body">${bodyHtml}</div>
    ${o.footer === false ? '' : `<div class="modal-actions">${o.footer || `<button class="btn ghost" data-close>取消</button>`}</div>`}
  </div>`;
  mountDialog(wrap, () => wrap.remove());
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) wrap.remove();
  });
  return wrap;
}

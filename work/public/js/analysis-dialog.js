import { esc } from './util.js';
import { icon } from './icons.js';

const LOCK = 'ca-dialog-scroll-lock';
let active = null;
let sequence = 0;

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

// The marker belongs to the original tree, even if that tree is later detached.
function lendNode(node, body) {
  const hidden = node.getAttribute('hidden');
  const marker = node.parentNode && body.ownerDocument.createComment('ca-detail');
  if (marker) node.before(marker);
  try {
    body.append(node);
  } catch (error) {
    marker?.remove();
    throw error;
  }
  node.removeAttribute('hidden');
  return () => {
    if (hidden === null) node.removeAttribute('hidden');
    else node.setAttribute('hidden', hidden);
    if (marker?.parentNode) marker.replaceWith(node);
    else node.remove(); // A rerender discarded the slot; never insert into the new route.
  };
}

function isBackdrop(event, dialog) {
  if (event.target !== dialog) return false;
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
}

// showModal provides inertness and the native tab order. Only wrap at its edges;
// don't intercept interior navigation, Escape handling by controls, or browser shortcuts.
function wrapTab(event) {
  if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const dialog = event.currentTarget;
  if (event.target.closest?.('dialog') !== dialog) return;
  const doc = dialog.ownerDocument;
  const stops = [...dialog.querySelectorAll('button, a[href], input, select, textarea, summary, iframe, [contenteditable], [tabindex]')]
    .filter(el => el.tabIndex >= 0 || (el.isContentEditable && !el.hasAttribute('tabindex')))
    .sort((a, b) => (a.tabIndex > 0 ? a.tabIndex : Infinity) - (b.tabIndex > 0 ? b.tabIndex : Infinity));
  const visible = el => !el.matches(':disabled') && !el.closest('[inert], [hidden]') && el.getClientRects().length &&
    doc.defaultView.getComputedStyle(el).visibility === 'visible';
  // Only inspect geometry until the first/last eligible control, not for every table cell.
  if (!event.shiftKey) stops.reverse();
  if (stops.find(visible) !== doc.activeElement) return;
  const destination = stops.reverse().find(visible);
  if (destination) { event.preventDefault(); destination.focus(); }
}

/** Synchronously release the current analysis dialog before a rerender or logout. */
export function closeAnalysisDialog() {
  active?.close();
}

/** `content` is caller-escaped, trusted HTML or an existing HTMLElement (lent, not cloned).
 * onMount(body, dialog) runs in the top layer; onClose() runs once, after restoration.
 * Returns the open HTMLDialogElement, or null when native modality is unavailable.
 */
export function openAnalysisDialog({ opener, title, context, content = '', onMount, onClose } = {}) {
  const doc = opener?.ownerDocument ?? content?.ownerDocument ?? globalThis.document;
  if (!doc?.body || (typeof content !== 'string' && content?.nodeType !== 1)) return null;
  if (content === doc.body || content === doc.documentElement) return null;
  const dialog = element(doc, 'dialog', 'ca-dialog');
  if (typeof dialog.showModal !== 'function') return null; // Never substitute a modeless overlay.

  const trigger = opener ?? doc.activeElement;
  const page = trigger?.closest?.('.ca-page');
  const scope = context ?? page?.dataset.caContext;
  // When a new detail replaces one opened from inside the panel, keep the page return point.
  const returnTo = active?.dialog.contains(trigger) ? active.returnTo : trigger;
  closeAnalysisDialog();
  if (active) return null; // A newer open from the previous onClose takes precedence.
  const host = page?.isConnected && !content?.contains?.(page) ? page : doc.body;
  const owner = trigger?.isConnected ? trigger : (returnTo?.isConnected ? returnTo : null);
  const id = `ca-dialog-${++sequence}`;
  const head = element(doc, 'header', 'ca-dialog__head');
  const labels = element(doc, 'div', 'ca-dialog__labels');
  const heading = element(doc, 'h2', 'ca-dialog__title', title || '分析明细');
  heading.id = `${id}-title`;
  labels.append(heading);
  dialog.setAttribute('aria-labelledby', heading.id);
  if (scope != null && scope !== '') {
    const subtitle = element(doc, 'span', 'ca-dialog__context', scope);
    subtitle.id = `${id}-context`;
    labels.append(subtitle);
    dialog.setAttribute('aria-describedby', subtitle.id);
  }
  const dismiss = element(doc, 'button', 'ca-dialog__close');
  dismiss.innerHTML = icon('close');
  dismiss.setAttribute('aria-label', '关闭');
  dismiss.setAttribute('title', '关闭');
  dismiss.type = 'button';
  dismiss.setAttribute('autofocus', '');
  dismiss.setAttribute('data-ca-dialog-close', '');
  head.append(labels, dismiss);
  const body = element(doc, 'div', 'ca-dialog__body');
  body.tabIndex = 0; // Also makes long read-only lists scrollable by keyboard.
  body.setAttribute('role', 'region');
  body.setAttribute('aria-labelledby', heading.id);
  dialog.append(head, body);

  const view = doc.defaultView;
  const { scrollX: left, scrollY: top } = view ?? {};
  const locks = doc.documentElement.classList;
  const alreadyLocked = locks.contains(LOCK);
  const controller = new (view?.AbortController ?? AbortController)();
  const options = { signal: controller.signal };
  let restoreNode, observer, pressedOutside;
  let closed = false, shown = false;
  function close() {
    if (closed) return;
    closed = true;
    observer?.disconnect();
    controller.abort(); // Includes any queued close event from a superseded dialog.
    try {
      if (dialog.open) dialog.close();
    } finally {
      restoreNode?.();
      dialog.remove();
      dialog.replaceChildren();
      if (!alreadyLocked) locks.remove(LOCK);
      active = null;
      if (shown && returnTo?.isConnected) returnTo.focus?.({ preventScroll: true });
      if (!active && (returnTo ? returnTo.isConnected : host.isConnected) && view &&
          (view.scrollX !== left || view.scrollY !== top)) {
        view.scrollTo({ left, top, behavior: 'instant' });
      }
      if (shown) onClose?.();
    }
  }

  // A lent subtree may have left the root on which its entry actions were delegated.
  body.addEventListener('click', handleDetailClick, options);
  dismiss.addEventListener('click', close, options);
  dialog.addEventListener('cancel', event => {
    if (event.target === dialog) { event.preventDefault(); close(); }
  }, options);
  dialog.addEventListener('close', event => { if (event.target === dialog) close(); }, options);
  dialog.addEventListener('keydown', wrapTab, options);
  dialog.addEventListener('pointerdown', event => {
    pressedOutside = event.button === 0 && event.isPrimary !== false && isBackdrop(event, dialog);
  }, options);
  dialog.addEventListener('pointercancel', () => { pressedOutside = false; }, options);
  dialog.addEventListener('click', event => {
    const dismissBackdrop = pressedOutside && event.button === 0 && isBackdrop(event, dialog);
    pressedOutside = false;
    if (dismissBackdrop) close();
  }, options);

  active = { dialog, returnTo, close };
  locks.add(LOCK); // CSS lock leaves all existing inline overflow declarations intact.
  try {
    host.append(dialog); // Keep .ca-page styles; native top layer escapes ancestor clipping.
    dialog.showModal();
  } catch {
    close();
    return null;
  }
  if (closed) return null;
  shown = true;
  try {
    if (typeof content === 'string') body.innerHTML = content;
    else restoreNode = lendNode(content, body);
    if (view?.MutationObserver) {
      observer = new view.MutationObserver(() => {
        if (!dialog.isConnected || (owner && !owner.isConnected)) close();
      });
      observer.observe(doc.body, { childList: true, subtree: true });
    }
    onMount?.(body, dialog);
  } catch (error) {
    close();
    throw error;
  }
  if (!dialog.open || !dialog.isConnected) close();
  return closed ? null : dialog;
}

/** Render a compact entry. Only `content` is trusted HTML; labels are plain text. */
export function analysisDetail(title, _description, content, action = '查看明细', { context } = {}) {
  const name = esc(title || '分析明细');
  const label = esc(action || '查看明细');
  return `<div class="ca-detail" data-ca-detail${context == null ? '' : ` data-ca-detail-context="${esc(context)}"`}>
    <div class="ca-detail__summary"><strong data-ca-detail-title>${name}</strong></div>
    <button type="button" class="ca-detail__open" data-ca-detail-open aria-haspopup="dialog" aria-label="${label}：${name}" title="${label}：${name}">${icon('arrow')}</button>
    <div data-ca-detail-content hidden>${content ?? ''}</div>
  </div>`;
}

function handleDetailClick(event) {
  const opener = event.target.closest?.('button[data-ca-detail-open]');
  if (!opener || event.defaultPrevented || !event.currentTarget.contains(opener)) return;
  const card = opener.closest('[data-ca-detail]');
  const source = card?.querySelector('[data-ca-detail-content]');
  if (!source?.hidden || source.closest('[data-ca-detail]') !== card) return;
  openAnalysisDialog({ opener, title: card.querySelector('[data-ca-detail-title]')?.textContent, context: card.dataset.caDetailContext, content: source });
}

/** Native EventTarget deduplicates this same listener; new entries under root work too. */
export function bindAnalysisDetails(root) {
  root?.addEventListener('click', handleDetailClick);
}

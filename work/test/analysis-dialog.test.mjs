import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { analysisDetail, bindAnalysisDetails, closeAnalysisDialog, openAnalysisDialog } from '../public/js/analysis-dialog.js';

// A narrow DOM double, not an HTML engine. Real EventTarget supplies listener identity,
// preventDefault and AbortSignal. No layout, browser, user records or network required.
class NodeDouble extends EventTarget {
  constructor(doc, tag) {
    super();
    this.ownerDocument = doc;
    this.tag = tag;
    this.nodeType = tag === '#comment' ? 8 : 1;
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = new Map();
    this.dataset = {};
    this.style = {};
    this.className = '';
    this.classList = {
      contains: cls => this.className.split(/\s+/).includes(cls),
      add: cls => { if (!this.classList.contains(cls)) this.className = (this.className + ' ' + cls).trim(); },
      remove: cls => { this.className = this.className.split(/\s+/).filter(s => s !== cls).join(' '); },
    };
    this.tabIndex = tag === 'button' ? 0 : -1;
    this.textContent = '';
  }
  get isConnected() { return this.ownerDocument.documentElement.contains(this); }
  get hidden() { return this.hasAttribute('hidden'); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  insertBefore(node, before) {
    node.remove();
    const index = before == null ? this.childNodes.length : this.childNodes.indexOf(before);
    assert.notEqual(index, -1);
    this.childNodes.splice(index, 0, node);
    node.parentNode = this;
  }
  append(...nodes) { nodes.forEach(n => this.insertBefore(n, null)); }
  before(node) { this.parentNode.insertBefore(node, this); }
  replaceWith(node) { this.before(node); this.remove(); }
  remove() {
    if (this.parentNode) this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceChildren(...nodes) { [...this.childNodes].forEach(n => n.remove()); this.append(...nodes); }
  matches(selectors) {
    return selectors.split(/,\s*/).some(s => {
      if (s === '[tabindex]') return this.tabIndex >= 0;
      if (s === ':disabled') return this.disabled === true;
      if (s.startsWith('.')) return this.classList.contains(s.slice(1));
      const m = /^(\w+)?(?:\[([\w-]+)\])?$/.exec(s);
      return !!m && (!m[1] || this.tag === m[1]) && (!m[2] || this.hasAttribute(m[2]));
    });
  }
  closest(selector) { for (let n = this; n; n = n.parentNode) if (n.matches(selector)) return n; return null; }
  querySelectorAll(selector) {
    return this.childNodes.flatMap(n => [...(n.matches(selector) ? [n] : []), ...n.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus(options) { this.focusOptions = options; this.ownerDocument.activeElement = this; }
  getBoundingClientRect() { return { left: 100, right: 500, top: 50, bottom: 450 }; }
  getClientRects() { return this.closest('[hidden]') ? [] : [this.getBoundingClientRect()]; }
}

function fire(target, type, init = {}) {
  const e = Object.assign(new Event(type, { cancelable: true }), init);
  Object.defineProperty(e, 'target', { value: target });
  const path = []; // Capture the path before a handler moves/removes its target.
  for (let n = target; n; n = n.parentNode) path.push(n);
  for (const n of path) n.dispatchEvent(e);
  return e;
}

function fixture({ native = true, rejectShow = false } = {}) {
  const observers = new Set();
  const pendingClose = [];
  let showCalls = 0;
  const view = {
    scrollX: 5, scrollY: 720,
    scrollTo({ left, top }) { this.scrollX = left; this.scrollY = top; },
    getComputedStyle: el => ({ visibility: el.style.visibility ?? 'visible' }),
    MutationObserver: class {
      constructor(cb) { this.cb = cb; }
      observe() { observers.add(this); }
      disconnect() { observers.delete(this); }
    },
  };
  const doc = {
    defaultView: view,
    createElement(tag) {
      const n = new NodeDouble(this, tag);
      if (tag === 'dialog' && native) {
        n.showModal = () => {
          showCalls++;
          if (rejectShow) throw new Error('Synthetic showModal rejection');
          assert.ok(n.isConnected);
          n.open = true;
          n.querySelector('[autofocus]')?.focus();
        };
        n.close = () => { n.open = false; pendingClose.push(() => fire(n, 'close')); };
      }
      return n;
    },
    createComment() { return new NodeDouble(this, '#comment'); },
  };
  doc.documentElement = doc.createElement('html');
  doc.body = doc.createElement('body');
  doc.documentElement.append(doc.body);
  const page = doc.createElement('main');
  page.className = 'ca-page';
  page.dataset.caContext = '合成范围甲';
  const opener = doc.createElement('button');
  doc.body.append(page);
  page.append(opener);
  opener.focus();
  return { doc, page, opener, view, observers, get showCalls() { return showCalls; },
    flushClose() { pendingClose.splice(0).forEach(fn => fn()); },
    flushMutations() { [...observers].forEach(observer => observer.cb()); } };
}

function detailRow({ doc, page }) {
  const make = (tag, attr) => { const n = doc.createElement(tag); n.setAttribute(attr, ''); return n; };
  const card = make('div', 'data-ca-detail');
  const heading = make('strong', 'data-ca-detail-title');
  heading.textContent = '合成条目';
  const button = make('button', 'data-ca-detail-open');
  const source = make('div', 'data-ca-detail-content');
  source.setAttribute('hidden', '');
  const inner = doc.createElement('button');
  source.append(inner);
  const tail = doc.createElement('span');
  card.append(heading, button, source, tail);
  page.append(card);
  return { card, button, source, inner, tail };
}

afterEach(closeAnalysisDialog);

test('入口标签及按钮名称转义，真实按钮与初始 hidden 内容可直接渲染', () => {
  const trusted = '<table><tr><td>&lt;合成值&gt;</td></tr></table>';
  const html = analysisDetail('<标题>', 'A&B"', trusted, '展开\'"<>', { context: '全部历史 <&"' });
  assert.match(html, /data-ca-detail-title>&lt;标题&gt;<\/strong>/);
  assert.doesNotMatch(html, /ca-detail__description|A&amp;B/);
  assert.match(html, /<button type="button"[^>]*data-ca-detail-open[^>]*aria-haspopup="dialog"/);
  assert.match(html, /aria-label="展开&#39;&quot;&lt;&gt;：&lt;标题&gt;"/);
  assert.ok(html.includes(`data-ca-detail-content hidden>${trusted}</div>`));
  assert.match(analysisDetail('标题', '', ''), /aria-label="查看明细：标题"/);
  assert.match(html, /<svg[^>]*aria-hidden="true"/);
  assert.match(html, /data-ca-detail-context="全部历史 &lt;&amp;&quot;"/);
  assert.doesNotMatch(analysisDetail('标题', '', ''), /data-ca-detail-context/);
});

test('绑定可重复、可嵌套并支持后来插入的条目；实际节点、监听器和原位置均保留', () => {
  const f = fixture();
  bindAnalysisDetails(f.page);
  bindAnalysisDetails(f.page);
  const { card, button, source, inner, tail } = detailRow(f);
  bindAnalysisDetails(card);
  const before = card.childNodes.slice();
  let hits = 0;
  inner.addEventListener('click', () => hits++);
  const icon = f.doc.createElement('span');
  button.append(icon);
  for (const scope of ['第一次范围', '第二次范围']) {
    f.page.dataset.caContext = scope;
    fire(icon, 'click');
    const d = f.page.querySelector('dialog');
    assert.equal(f.page.querySelectorAll('dialog').length, 1);
    assert.equal(d.querySelector('.ca-dialog__context').textContent, scope);
    assert.equal(d.querySelector('.ca-dialog__body').childNodes[0], source);
    assert.equal(source.hidden, false);
    assert.equal(card.childNodes.at(-1), tail);
    fire(inner, 'click');
    closeAnalysisDialog();
    assert.deepEqual(card.childNodes, before);
    assert.equal(source.getAttribute('hidden'), '');
    assert.equal(f.doc.activeElement, button);
    assert.deepEqual(button.focusOptions, { preventScroll: true });
  }
  assert.equal(hits, 2);
  assert.equal(f.showCalls, 2);
});

test('历史明细的独立范围在切换页面范围后保持，显式空范围隐藏标识', () => {
  const f = fixture();
  const { card, button } = detailRow(f);
  card.dataset.caDetailContext = '全部历史 · 4 场';
  bindAnalysisDetails(f.page);
  for (const scope of ['最新考试', '本学期', '本学年']) {
    f.page.dataset.caContext = scope;
    fire(button, 'click');
    const dialog = f.page.querySelector('dialog');
    assert.equal(dialog.querySelector('.ca-dialog__context').textContent, '全部历史 · 4 场');
    closeAnalysisDialog();
  }
  card.dataset.caDetailContext = '';
  fire(button, 'click');
  assert.equal(f.page.querySelector('dialog').querySelector('.ca-dialog__context'), null);
  closeAnalysisDialog();
  delete card.dataset.caDetailContext;
  fire(button, 'click');
  assert.equal(f.page.querySelector('dialog').querySelector('.ca-dialog__context').textContent, '本学年');
});

test('原生模态、标题和范围均为文本；挂载在展示后、关闭回调在还原后', () => {
  const f = fixture();
  const root = f.doc.documentElement;
  f.doc.body.style.overflow = 'scroll';
  let mounts = 0, closes = 0;
  const d = openAnalysisDialog({ opener: f.opener, title: '<标题>', context: '<范围>', content: '<b>受信片段</b>',
    onMount(body, dialog) {
      mounts++;
      assert.ok(dialog.open && dialog.isConnected);
      assert.equal(body.innerHTML, '<b>受信片段</b>');
    },
    onClose() {
      closes++;
      assert.equal(root.contains(d), false);
      assert.equal(root.classList.contains('ca-dialog-scroll-lock'), false);
      assert.equal(f.doc.activeElement, f.opener);
    },
  });
  const title = d.querySelector('.ca-dialog__title'), context = d.querySelector('.ca-dialog__context');
  assert.equal(d.getAttribute('aria-labelledby'), title.id);
  assert.equal(d.getAttribute('aria-describedby'), context.id);
  assert.equal(title.textContent, '<标题>');
  assert.equal(context.textContent, '<范围>');
  assert.equal(f.doc.activeElement, d.querySelector('[data-ca-dialog-close]'));
  assert.ok(root.classList.contains('ca-dialog-scroll-lock'));
  f.view.scrollX = 0; f.view.scrollY = 0;
  fire(f.doc.activeElement, 'click');
  f.flushClose(); closeAnalysisDialog();
  assert.deepEqual([mounts, closes, f.view.scrollX, f.view.scrollY], [1, 1, 5, 720]);
  assert.equal(f.doc.body.style.overflow, 'scroll');
  assert.equal(f.observers.size, 0);
});

test('原生 Escape/cancel、外部 dialog.close() 及过时 close 事件各自只清理一次', () => {
  const f = fixture();
  let count = 0;
  const options = { opener: f.opener, title: '测试', onClose: () => count++ };
  const one = openAnalysisDialog(options);
  assert.ok(fire(one, 'cancel').defaultPrevented);
  assert.equal(count, 1);
  const two = openAnalysisDialog(options);
  const three = openAnalysisDialog(options);
  assert.equal(two.isConnected, false);
  assert.equal(count, 2);
  f.flushClose();
  assert.ok(three.open && three.isConnected);
  three.close(); f.flushClose(); closeAnalysisDialog();
  assert.equal(count, 3);
  assert.equal(f.observers.size, 0);
});

test('只接受从背景起止的主键点击，面板空白、滚动、跨边缘拖选和取消触摸不关闭', () => {
  const f = fixture();
  const d = openAnalysisDialog({ opener: f.opener });
  const body = d.querySelector('.ca-dialog__body');
  const inside = { clientX: 125, clientY: 75, button: 0 };
  const outside = { clientX: 40, clientY: 30, button: 0 };
  fire(d, 'pointerdown', inside); fire(d, 'click', inside);
  fire(body, 'wheel'); fire(body, 'pointerdown', inside); fire(d, 'click', outside);
  fire(d, 'pointerdown', outside); fire(body, 'click', inside);
  fire(d, 'pointerdown', outside); fire(d, 'pointercancel'); fire(d, 'click', outside);
  fire(d, 'pointerdown', { ...outside, button: 2 }); fire(d, 'click', outside);
  assert.ok(d.open);
  fire(d, 'pointerdown', outside); fire(d, 'click', outside);
  assert.equal(d.isConnected, false);
});

test('Tab 只在首尾环绕，跳过隐藏、禁用项，不抢普通键和中间的 Tab', () => {
  const f = fixture();
  const content = f.doc.createElement('div');
  const last = f.doc.createElement('button'), disabled = f.doc.createElement('button'), hidden = f.doc.createElement('button');
  disabled.disabled = true; hidden.setAttribute('hidden', ''); content.append(last, disabled, hidden);
  const d = openAnalysisDialog({ opener: f.opener, content });
  const first = d.querySelector('[autofocus]');
  assert.equal(fire(first, 'keydown', { key: 'ArrowDown' }).defaultPrevented, false);
  assert.equal(fire(first, 'keydown', { key: 'Tab' }).defaultPrevented, false);
  assert.ok(fire(first, 'keydown', { key: 'Tab', shiftKey: true }).defaultPrevented);
  assert.equal(f.doc.activeElement, last);
  assert.ok(fire(last, 'keydown', { key: 'Tab' }).defaultPrevented);
  assert.equal(f.doc.activeElement, first);
  closeAnalysisDialog();
  assert.equal(content.parentNode, null);
  assert.equal(content.hidden, false);
});

test('页面移除后清理旧树，不复活节点、不聚焦或滚动新页面、保留已有锁', () => {
  const f = fixture();
  const { card, button, source, tail } = detailRow(f);
  f.doc.documentElement.classList.add('ca-dialog-scroll-lock');
  source.setAttribute('hidden', 'until-found');
  const d = openAnalysisDialog({ opener: button, content: source });
  f.page.remove();
  f.doc.activeElement = f.doc.body; f.view.scrollY = 12;
  f.flushMutations();
  closeAnalysisDialog();
  assert.equal(d.open, false);
  assert.equal(f.doc.body.childNodes.length, 0);
  assert.equal(source.parentNode, card);
  assert.equal(card.childNodes.at(-2), source); assert.equal(card.childNodes.at(-1), tail);
  assert.equal(source.getAttribute('hidden'), 'until-found');
  assert.equal(f.view.scrollY, 12);
  assert.equal(f.doc.activeElement, f.doc.body);
  assert.equal(f.observers.size, 0);
  assert.ok(f.doc.documentElement.classList.contains('ca-dialog-scroll-lock'));
});

test('原位置已被替换时释放借用节点，不将其插回新内容', () => {
  const f = fixture();
  const { card, button, source } = detailRow(f);
  openAnalysisDialog({ opener: button, content: source });
  const replacement = f.doc.createElement('p');
  card.replaceChildren(replacement);
  closeAnalysisDialog();
  assert.deepEqual(card.childNodes, [replacement]);
  assert.equal(source.parentNode, null);
  assert.ok(source.hidden);
});

test('无原生支持或 showModal 拒绝时返回 null，不搬运内容、不残留面板或锁', () => {
  assert.equal(openAnalysisDialog({ title: '无 DOM' }), null);
  for (const flags of [{ native: false }, { rejectShow: true }]) {
    const f = fixture(flags);
    const { card, button, source } = detailRow(f);
    let callbacks = 0;
    assert.equal(openAnalysisDialog({ opener: button, content: source, onMount: () => callbacks++, onClose: () => callbacks++ }), null);
    assert.equal(source.parentNode, card); assert.ok(source.hidden);
    assert.equal(f.page.querySelector('dialog'), null);
    assert.equal(f.doc.documentElement.classList.contains('ca-dialog-scroll-lock'), false);
    assert.equal(callbacks, 0);
    assert.equal(f.doc.activeElement, f.opener, '展示失败不能抢走当前焦点');
  }
});

test('挂载回调失败仍归还原节点和监听器，后续弹窗可正常使用', () => {
  const f = fixture();
  const { card, button, source } = detailRow(f);
  let closed = 0;
  assert.throws(() => openAnalysisDialog({ opener: button, content: source, onMount() { throw Error('合成错误'); }, onClose: () => closed++ }), /合成错误/);
  assert.equal(source.parentNode, card);
  assert.ok(source.hidden);
  assert.equal(closed, 1);
  assert.equal(f.observers.size, 0);
  assert.ok(openAnalysisDialog({ opener: button, context: '' }).open);
});

test('只给局部卡片绑定时，搬入面板的嵌套入口仍然可用，最终回到页面按钮', () => {
  const f = fixture();
  const outer = detailRow(f);
  const inner = detailRow({ doc: f.doc, page: outer.source });
  bindAnalysisDetails(outer.card);
  fire(outer.button, 'click');
  const first = f.page.querySelector('dialog');
  assert.ok(first.contains(inner.button));
  fire(inner.button, 'click');
  const next = f.page.querySelector('dialog');
  assert.equal(first.isConnected, false);
  assert.equal(f.page.querySelectorAll('dialog').length, 1);
  assert.equal(next.querySelector('.ca-dialog__body').childNodes[0], inner.source);
  assert.ok(outer.source.hidden);
  closeAnalysisDialog();
  assert.equal(inner.source.parentNode, inner.card);
  assert.ok(inner.source.hidden);
  assert.equal(f.doc.activeElement, outer.button);
});

test('关闭回调中发起更新的弹窗，不被外层换窗或延迟 close 事件覆盖', () => {
  const f = fixture();
  let newer;
  openAnalysisDialog({ opener: f.opener, onClose: () => { newer = openAnalysisDialog({ opener: f.opener, title: '来自回调' }); } });
  assert.equal(openAnalysisDialog({ opener: f.opener, title: '已被取代' }), null);
  f.flushClose();
  assert.deepEqual(f.page.querySelectorAll('dialog'), [newer]);
  assert.ok(newer.open);
  closeAnalysisDialog();
  assert.equal(f.observers.size, 0);
  assert.equal(f.doc.documentElement.classList.contains('ca-dialog-scroll-lock'), false);
});

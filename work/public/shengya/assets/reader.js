/* Public reading preferences stay in this browser; no student data is stored. */
(function () {
  'use strict';
  var article = document.querySelector('article');
  var path = location.pathname.replace(/^.*\/shengya\//, '');
  var prefix = 'gm.career.';
  function read(key, fallback) { try { return JSON.parse(localStorage.getItem(prefix + key)) || fallback; } catch (_) { return fallback; } }
  function save(key, value) { try { localStorage.setItem(prefix + key, JSON.stringify(value)); } catch (_) {} }
  function validPath(value) { return /^(articles\/\d{2}|book\/(ch\d{2}|ax\d))\.html$/.test(value); }
  var favorites = read('favorites', []); if (!Array.isArray(favorites)) favorites = [];
  favorites = favorites.filter(function (x) { return x && validPath(x.path) && typeof x.title === 'string'; });
  if (article && validPath(path)) {
    var heading = article.querySelector('h1') || document.querySelector('h1');
    var title = heading ? heading.textContent.trim() : document.title;
    var headings = Array.from(article.querySelectorAll('h2')).filter(function (h) { return !h.closest('.toc'); });
    var panel = document.createElement('section'); panel.className = 'reader-plan';
    var label = document.createElement('b'); label.textContent = '本篇目录'; panel.appendChild(label);
    var targets = document.createElement('div'); targets.className = 'reader-topics';
    headings.slice(0, 3).forEach(function (h, i) { if (!h.id) h.id = 'reading-' + i; var a = document.createElement('a'); a.href = '#' + h.id; a.textContent = h.textContent; targets.appendChild(a); });
    panel.appendChild(targets);
    if (heading) heading.after(panel); else article.prepend(panel);
    var tools = document.querySelector('.readtools');
    var bookmark = document.createElement('button'); bookmark.type = 'button';
    function update() { var on = favorites.some(function (x) { return x.path === path; }); bookmark.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" fill="' + (on ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4V3Z"/></svg>'; bookmark.title = on ? '取消收藏本篇' : '收藏本篇'; bookmark.setAttribute('aria-pressed', String(on)); bookmark.setAttribute('aria-label', on ? '取消收藏本篇' : '收藏本篇'); }
    update(); bookmark.addEventListener('click', function () {
      if (favorites.some(function (x) { return x.path === path; })) favorites = favorites.filter(function (x) { return x.path !== path; });
      else favorites.push({ path: path, title: title });
      save('favorites', favorites); update();
    });
    if (tools) tools.prepend(bookmark);
    var previous = read('progress.' + path, null);
    if (previous && Number.isFinite(previous.ratio) && previous.ratio > .05 && previous.ratio < .97) {
      var resume = document.createElement('button'); resume.type = 'button'; resume.className = 'reader-resume';
      resume.textContent = '继续上次阅读 · ' + Math.round(Math.min(1, previous.ratio) * 100) + '%';
      resume.addEventListener('click', function () { window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - window.innerHeight) * Math.min(1, previous.ratio)); resume.remove(); });
      panel.appendChild(resume);
    }
    var timer;
    function record() { var height = document.documentElement.scrollHeight - innerHeight; var value = { path: path, title: title, ratio: height > 0 ? Math.max(0, Math.min(1, scrollY / height)) : 1 }; save('progress.' + path, value); save('last', value); }
    addEventListener('scroll', function () { clearTimeout(timer); timer = setTimeout(record, 250); }, { passive: true });
    addEventListener('pagehide', record);
  }
  var home = document.querySelector('#site-search');
  if (home) {
    var section = document.createElement('section'); section.className = 'reading-library';
    var title = document.createElement('h2'); title.textContent = '我的阅读'; section.appendChild(title);
    var last = read('last', null);
    function link(item, label) { if (!validPath(item.path)) return; var a = document.createElement('a'); a.href = item.path; a.textContent = label + item.title; section.appendChild(a); }
    if (last && validPath(last.path) && typeof last.title === 'string') link(last, '继续阅读 · ');
    favorites.forEach(function (item) { link(item, '收藏 · '); });
    if (!favorites.length && !last) { var empty = document.createElement('span'); empty.textContent = '暂无阅读记录'; section.appendChild(empty); }
    document.querySelector('.stage').after(section);
  }
})();

// 《从选科到就业》专栏站：目录、阅读工具、表格筛选、首页交互（无依赖）
(function () {
  "use strict";
  var doc = document;
  var article = doc.querySelector("article");

  // ---------- 嵌入成绩管理系统 ----------
  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }
  if (/[?&]embed=1/.test(location.search)) embedded = true;
  if (embedded) doc.documentElement.classList.add("embedded");

  // ---------- 字号记忆 ----------
  try {
    var fs = localStorage.getItem("shengya-font");
    if (fs === "fs-sm" || fs === "fs-lg") doc.body.classList.add(fs);
  } catch (e) {}

  // ---------- 页内目录 ----------
  if (article) {
    var hs = [].filter.call(article.querySelectorAll("h2"), function (h) {
      return !h.closest(".toc");
    });
    if (hs.length >= 4) {
      hs.forEach(function (h, i) { if (!h.id) h.id = "sec-" + (i + 1); });
      var box = doc.createElement("nav");
      box.className = "toc";
      var label = doc.createElement("p");
      label.className = "toc-title";
      label.textContent = "本页目录";
      box.appendChild(label);
      var ol = doc.createElement("ol");
      hs.forEach(function (h) {
        var li = doc.createElement("li");
        var a = doc.createElement("a");
        a.href = "#" + h.id;
        a.textContent = h.textContent;
        li.appendChild(a);
        ol.appendChild(li);
      });
      box.appendChild(ol);
      article.insertBefore(box, hs[0]);
    }
  }

  // ---------- 阅读进度与工具（文章页） ----------
  if (article) {
    var bar = doc.createElement("div");
    bar.className = "readbar";
    var fill = doc.createElement("i");
    bar.appendChild(fill);
    doc.body.appendChild(bar);

    var onScroll = function () {
      var h = doc.documentElement.scrollHeight - window.innerHeight;
      fill.style.width = (h > 0 ? Math.min(100, (window.scrollY / h) * 100) : 100) + "%";
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    var tools = doc.createElement("div");
    tools.className = "readtools";

    var icons = import("../../js/icons.js");
    function fsBtn(key, text, title, fn) {
      var b = doc.createElement("button");
      b.type = "button";
      b.textContent = text;
      icons.then(function (set) { b.innerHTML = set.icon(key); }, function () {});
      b.title = title;
      b.setAttribute("aria-label", title);
      b.addEventListener("click", fn);
      tools.appendChild(b);
    }
    function setFont(cls) {
      doc.body.classList.remove("fs-sm", "fs-lg");
      if (cls) doc.body.classList.add(cls);
      try { localStorage.setItem("shengya-font", cls || ""); } catch (e) {}
    }
    fsBtn("fontSmall", "A−", "缩小字号", function () {
      if (doc.body.classList.contains("fs-lg")) setFont("");
      else setFont("fs-sm");
    });
    fsBtn("fontLarge", "A+", "放大字号", function () {
      if (doc.body.classList.contains("fs-sm")) setFont("");
      else setFont("fs-lg");
    });
    fsBtn("up", "↑", "回到顶部", function () { window.scrollTo(0, 0); });
    doc.body.appendChild(tools);
  }

  // ---------- 表格筛选与排序 ----------
  var wraps = doc.querySelectorAll(".table-wrap");
  [].forEach.call(wraps, function (wrap) {
    var table = wrap.querySelector("table");
    if (!table || !table.tBodies[0]) return;
    var rows = table.tBodies[0].rows.length;
    if (rows < 6) return;

    var box = doc.createElement("div");
    box.className = "table-tools";
    var input = doc.createElement("input");
    input.type = "search";
    input.placeholder = "筛选本表：" + rows + " 行";
    input.setAttribute("aria-label", "筛选表格内容");
    var count = doc.createElement("span");
    count.className = "count";
    count.textContent = "共 " + rows + " 行";
    box.appendChild(input);
    box.appendChild(count);
    wrap.parentNode.insertBefore(box, wrap);

    function apply() {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      [].forEach.call(table.tBodies[0].rows, function (tr) {
        var hit = !q || tr.textContent.toLowerCase().indexOf(q) > -1;
        tr.style.display = hit ? "" : "none";
        if (hit) shown++;
      });
      count.textContent = q ? shown + " / " + rows + " 行" : "共 " + rows + " 行";
    }
    input.addEventListener("input", apply);

    function cellText(cell) {
      return cell ? cell.textContent.replace(/\s+/g, " ").trim() : "";
    }
    function num(s) {
      var t = s.replace(/[,，%＋+]/g, "");
      return t !== "" && /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
    }
    if (table.tHead && table.tHead.rows.length) {
      var ths = table.tHead.rows[table.tHead.rows.length - 1].cells;
      [].forEach.call(ths, function (th) {
        if (th.colSpan > 1) return;
        th.classList.add("sortable");
        th.title = "点击按此列排序";
        th.addEventListener("click", function () {
          var dir = th.classList.contains("asc") ? -1 : 1;
          [].forEach.call(ths, function (o) { o.classList.remove("asc", "desc"); });
          th.classList.add(dir === 1 ? "asc" : "desc");
          var body = table.tBodies[0];
          var list = [].slice.call(body.rows);
          var idx = th.cellIndex;
          list.sort(function (a, b) {
            var x = cellText(a.cells[idx]);
            var y = cellText(b.cells[idx]);
            var nx = num(x);
            var ny = num(y);
            if (!isNaN(nx) && !isNaN(ny)) return (nx - ny) * dir;
            return x.localeCompare(y, "zh-Hans-CN") * dir;
          });
          list.forEach(function (tr) { body.appendChild(tr); });
          apply();
        });
      });
    }
  });

  // ---------- 图片放大 ----------
  var zoomables = doc.querySelectorAll("figure img, .page-cover");
  [].forEach.call(zoomables, function (img) {
    img.addEventListener("click", function () {
      var layer = doc.createElement("div");
      layer.className = "lightbox";
      var big = doc.createElement("img");
      big.src = img.currentSrc || img.src;
      big.alt = img.alt || "";
      layer.appendChild(big);
      layer.addEventListener("click", function () { layer.remove(); });
      doc.body.appendChild(layer);
    });
  });

  // ---------- 首页：搜索 ----------
  var search = doc.querySelector("#site-search");
  if (search) {
    var lists = [].slice.call(doc.querySelectorAll(".artlist"));
    var empty = doc.querySelector("#search-empty");
    search.addEventListener("input", function () {
      var q = search.value.trim().toLowerCase();
      var total = 0;
      lists.forEach(function (ul) {
        var shown = 0;
        [].forEach.call(ul.querySelectorAll("li"), function (li) {
          var hit = !q || li.textContent.toLowerCase().indexOf(q) > -1;
          li.style.display = hit ? "" : "none";
          if (hit) shown++;
        });
        ul.style.display = shown ? "" : "none";
        var head = ul.previousElementSibling;
        if (head && head.classList.contains("vol-h")) head.style.display = shown ? "" : "none";
        total += shown;
      });
      if (empty) {
        var miss = !!q && total === 0;
        empty.classList.toggle("on", miss);
        empty.textContent = miss ? "没有匹配的篇目。换个词试试，比如「选科」「强基」「保研」「考公」。" : "";
      }
    });
  }

  // ---------- 首页：按学段推荐 ----------
  var panel = doc.querySelector("#stage-panel");
  if (panel) {
    var stages = {
      g1: [
        { no: "03", why: "先定方向，再算组合" },
        { no: "04", why: "知道物理和历史差多少" },
        { no: "06", why: "弄清再选科目各卡什么" }
      ],
      g2: [
        { no: "02", why: "从毕业去向倒推今天的选科" },
        { no: "07", why: "提前看非高考通道和时间窗" },
        { no: "01", why: "把志愿的六个环节想明白" }
      ],
      g3: [
        { no: "01", why: "填之前想清楚六件事" },
        { no: "22", why: "填完照清单核一遍" },
        { no: "10", why: "分数不同，择校择专业顺序不同" }
      ],
      d1: [
        { no: "16", why: "绩点、实习、竞赛各管什么" },
        { no: "18", why: "八个学期逐段安排" },
        { no: "17", why: "四类目标各自的准备动作" }
      ],
      d2: [
        { no: "19", why: "保研考研留学就业算三本账" },
        { no: "20", why: "八类考公考编通道" },
        { no: "21", why: "进企业和自己做的差别" }
      ]
    };

    function findTitle(no) {
      var a = doc.querySelector('.artlist a[href$="articles/' + no + '.html"] .t');
      return a ? a.textContent : "第 " + no + " 篇";
    }

    function renderStage(key) {
      var items = stages[key] || [];
      panel.innerHTML = "";
      items.forEach(function (item) {
        var a = doc.createElement("a");
        a.href = "articles/" + item.no + ".html";
        var go = doc.createElement("span");
        go.className = "go";
        go.textContent = findTitle(item.no);
        var why = doc.createElement("span");
        why.className = "why";
        why.textContent = item.why;
        a.appendChild(go);
        a.title = item.why;
        panel.appendChild(a);
      });
    }

    var tabs = doc.querySelectorAll(".stage-tabs button");
    [].forEach.call(tabs, function (btn) {
      btn.addEventListener("click", function () {
        [].forEach.call(tabs, function (b) { b.setAttribute("aria-pressed", "false"); });
        btn.setAttribute("aria-pressed", "true");
        renderStage(btn.getAttribute("data-stage"));
      });
    });
    renderStage("g1");
  }
})();

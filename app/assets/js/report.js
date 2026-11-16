/* ---------------------------------------------------------------------------
 * report.js - the report is not pre-assembled: you choose what goes in, then download it.
 * ------------------------------------------------------------------------- */

(function () {
  "use strict";

  var KEY = "viz.report.v1";

  var secEl = document.getElementById("sections");
  var docEl = document.getElementById("doc");
  var sumEl = document.getElementById("summary");
  var cntEl = document.getElementById("preview-count");

  var opt = {
    title: document.getElementById("opt-title"),
    subtitle: document.getElementById("opt-subtitle"),
    cover: document.getElementById("opt-cover"),
    facts: document.getElementById("opt-facts"),
    analysis: document.getElementById("opt-analysis"),
    show: document.getElementById("opt-show")
  };

  /** selection: { "v:<id>" | "b:<id>" : true } */
  var picked = {};
  var redrawTimer = null;

  /* ------------------------------------------------------------ persistencia */

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        picked: picked,
        title: opt.title.value, subtitle: opt.subtitle.value,
        cover: opt.cover.checked, facts: opt.facts.checked,
        analysis: opt.analysis.checked, show: opt.show.value
      }));
    } catch (e) { /* private mode: the selection simply does not persist */ }
  }

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!s) return false;
      picked = s.picked || {};
      if (s.title) opt.title.value = s.title;
      if (s.subtitle) opt.subtitle.value = s.subtitle;
      opt.cover.checked = s.cover !== false;
      opt.facts.checked = s.facts !== false;
      opt.analysis.checked = s.analysis !== false;
      if (s.show) opt.show.value = s.show;
      return true;
    } catch (e) { console.warn("Saved report options could not be read; using defaults:", e); return false; }
  }

  /* -------------------------------------------------------------- selector */

  function renderSections() {
    secEl.innerHTML = OBJECTIVES.map(function (o) {
      var items = o.items.map(function (it) {
        var k = Viz.keyOf(it), code = Viz.codeOf(it);
        return '<div class="rb-item">' +
          '<input class="form-check-input mt-0" type="checkbox" data-pick="' + Viz.esc(k) + '" id="c-' + Viz.cssId(k) + '">' +
          '<label for="c-' + Viz.cssId(k) + '">' +
            (code ? '<strong class="text-primary">' + Viz.esc(code) + "</strong> " : "") +
            Viz.esc(Viz.short(Viz.labelOf(it), 90)) +
          "</label></div>";
      }).join("");

      return '<div class="rb-sec" data-sec="' + o.id + '">' +
        '<div class="rb-sec-head">' +
          '<input class="form-check-input mt-0" type="checkbox" data-sec-all="' + o.id + '">' +
          '<span class="rb-sec-title"><strong>' + o.num + ".</strong> " + Viz.esc(o.title) + "</span>" +
          '<span class="rb-sec-count" data-sec-count="' + o.id + '"></span>' +
          '<i data-feather="chevron-down" class="feather-icon" style="width:15px;height:15px"></i>' +
        "</div>" +
        '<div class="rb-items" data-items="' + o.id + '">' + items + "</div>" +
      "</div>";
    }).join("");
  }

  function syncChecks() {
    [].forEach.call(secEl.querySelectorAll("[data-pick]"), function (cb) {
      cb.checked = !!picked[cb.getAttribute("data-pick")];
    });
    OBJECTIVES.forEach(function (o) {
      var n = o.items.filter(function (it) { return picked[Viz.keyOf(it)]; }).length;
      var all = secEl.querySelector('[data-sec-all="' + o.id + '"]');
      var cnt = secEl.querySelector('[data-sec-count="' + o.id + '"]');
      if (all) {
        all.checked = n === o.items.length && n > 0;
        all.indeterminate = n > 0 && n < o.items.length;
      }
      if (cnt) cnt.textContent = n + " / " + o.items.length;
    });
  }

  function selectedObjectives() {
    return OBJECTIVES.map(function (o) {
      return { obj: o, items: o.items.filter(function (it) { return picked[Viz.keyOf(it)]; }) };
    }).filter(function (s) { return s.items.length > 0; });
  }

  function updateSummary() {
    var sel = selectedObjectives();
    var q = sel.reduce(function (a, s) { return a + s.items.length; }, 0);
    sumEl.innerHTML = q
      ? "<strong>" + sel.length + "</strong> " + (sel.length === 1 ? "objective" : "objectives") +
        " · <strong>" + q + "</strong> " + (q === 1 ? "question" : "questions") + " selected"
      : "Nothing selected yet — tick some questions to build the report.";
    cntEl.textContent = q ? q + " questions" : "";
  }

  /* --------------------------------------------------------- documento */

  function coverHtml() {
    var m = STUDY.meta;
    var h = '<div class="report-cover">' +
      "<h1>" + Viz.esc(opt.title.value || m.study) + "</h1>" +
      '<p class="sub">' + Viz.esc(opt.subtitle.value) + "</p>";
    if (opt.facts.checked) {
      h += '<dl class="report-facts">' +
        "<div><dt>Base</dt><dd>n = " + m.baseN + "</dd></div>" +
        "<div><dt>Coverage</dt><dd>" + Viz.esc(m.coverage) + "</dd></div>" +
        "<div><dt>Market</dt><dd>" + Viz.esc(m.market) + "</dd></div>" +
        "<div><dt>Generated</dt><dd>" + new Date().toLocaleDateString("en-GB",
          { day: "2-digit", month: "short", year: "numeric" }) + "</dd></div>" +
      "</dl>";
    }
    return h + "</div>";
  }

  function tocHtml(sel) {
    return '<div class="report-toc"><strong class="font-13 text-muted">CONTENTS</strong><ol>' +
      sel.map(function (s) {
        return "<li>" + Viz.esc(s.obj.title) +
               ' <span class="text-muted">— ' + s.items.length + " questions</span></li>";
      }).join("") + "</ol></div>";
  }

  function analysisHtml(s) {
    var lines = [];
    s.items.forEach(function (it) {
      var line = it.b ? Viz.readBattery(it.b) : Viz.readVar(it.id, it.t);
      if (line) lines.push(line);
    });
    if (!lines.length) return "";
    return '<div class="analysis-block">' +
      "<h4>Analysis · Objective " + s.obj.num + "</h4>" +
      lines.map(function (l) { return "<p>" + Viz.esc(l) + "</p>"; }).join("") +
      '<p class="disclaimer">Text generated automatically from the values in the data file ' +
      "using templates. It does not come from a language model: every figure quoted is verifiable " +
      "against the data table of the corresponding question.</p>" +
    "</div>";
  }

  function render() {
    Viz.destroyAll();
    var sel = selectedObjectives();

    if (!sel.length) {
      docEl.innerHTML = '<div class="empty-state">' +
        '<i data-feather="file-text" style="width:34px;height:34px;opacity:.35"></i>' +
        "<p class='mt-3 mb-0'>Select at least one question to preview the report.</p></div>";
      if (window.feather) feather.replace();
      return;
    }

    var show = opt.show.value;
    var pending = [];
    var html = "";

    if (opt.cover.checked) html += coverHtml();
    if (opt.facts.checked) html += tocHtml(sel);

    sel.forEach(function (s) {
      html += '<section class="report-section">' +
        "<h2>" + s.obj.num + ". " + Viz.esc(s.obj.title) + "</h2>" +
        '<p class="lead">' + Viz.esc(s.obj.subtitle) + "</p>";

      if (opt.analysis.checked) html += analysisHtml(s);

      html += '<div class="row">';
      s.items.forEach(function (it) {
        if (show === "table") {
          html += '<div class="col-12 mb-4">' + tableCard(it) + "</div>";
          return;
        }
        var card = Viz.buildCard(it);
        if (!card) return;
        pending.push(card);
        var wide = Viz.isWide(it);
        html += '<div class="col-12 ' + (wide ? "" : "col-md-6") + ' mb-4">' + card.html + "</div>";
      });
      html += "</div></section>";
    });

    docEl.innerHTML = html;
    pending.forEach(function (c) { c.draw(docEl); });

    // "Chart and data table" deja la tabla abierta desde el inicio
    if (show === "both") {
      [].forEach.call(docEl.querySelectorAll(".viz-table"), function (t) { t.classList.add("is-open"); });
      [].forEach.call(docEl.querySelectorAll(".viz-toggle"), function (b) { b.textContent = "Hide data table"; });
    }

    if (window.feather) feather.replace();
  }

  function tableCard(it) {
    var title = Viz.labelOf(it), code = Viz.codeOf(it);
    var body = it.b ? Viz.tableForBattery(STUDY.batteries[it.b])
                    : Viz.tableForVar(STUDY.vars[it.id]);
    return '<div class="card viz-card"><div class="card-body">' +
      '<div class="viz-head">' +
        (code ? '<span class="viz-code">' + Viz.esc(code) + "</span>" : "") +
        '<h3 class="viz-title">' + Viz.esc(title) + "</h3>" +
      "</div>" +
      '<div class="viz-table is-open">' + body + "</div>" +
    "</div></div>";
  }

  function scheduleRender() {
    updateSummary();
    save();
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(render, 140);   // agrupa clicks seguidos
  }

  /* ---------------------------------------------------------- eventos */

  secEl.addEventListener("change", function (e) {
    var cb = e.target;
    if (cb.hasAttribute("data-pick")) {
      var k = cb.getAttribute("data-pick");
      if (cb.checked) picked[k] = true; else delete picked[k];
    } else if (cb.hasAttribute("data-sec-all")) {
      var o = OBJECTIVES.filter(function (x) { return x.id === cb.getAttribute("data-sec-all"); })[0];
      o.items.forEach(function (it) {
        var k = Viz.keyOf(it);
        if (cb.checked) picked[k] = true; else delete picked[k];
      });
    } else return;
    syncChecks();
    scheduleRender();
  });

  secEl.addEventListener("click", function (e) {
    if (e.target.closest("input")) return;
    var head = e.target.closest(".rb-sec-head");
    if (!head) return;
    var id = head.parentNode.getAttribute("data-sec");
    secEl.querySelector('[data-items="' + id + '"]').classList.toggle("is-open");
  });

  document.getElementById("sel-all").addEventListener("click", function () {
    OBJECTIVES.forEach(function (o) {
      o.items.forEach(function (it) { picked[Viz.keyOf(it)] = true; });
    });
    syncChecks(); scheduleRender();
  });

  document.getElementById("sel-none").addEventListener("click", function () {
    picked = {}; syncChecks(); scheduleRender();
  });

  Object.keys(opt).forEach(function (k) {
    opt[k].addEventListener(k === "title" || k === "subtitle" ? "input" : "change", scheduleRender);
  });

  document.getElementById("btn-download").addEventListener("click", function () {
    if (!selectedObjectives().length) {
      alert("Select at least one question before generating the report.");
      return;
    }
    window.print();
  });

  /* --------------------------------------------------------- arranque */

  renderSections();

  if (!load()) {
    // Default: the first three objectives in full, so the screen does not
    // start empty.
    OBJECTIVES.slice(0, 3).forEach(function (o) {
      o.items.forEach(function (it) { picked[Viz.keyOf(it)] = true; });
    });
  }

  syncChecks();
  updateSummary();
  render();

  var first = secEl.querySelector(".rb-items");
  if (first) first.classList.add("is-open");

  Viz.fillChrome();

  if (window.feather) feather.replace();
})();

/* ---------------------------------------------------------------------------
 * builder.js - free canvas: pick questions, chart form and layout.
 *
 * It also accepts additional export files of the same format (one per segment)
 * to compare each segment against Total, with an index. Everything happens in
 * the browser via FileReader; no network request is made.
 * ------------------------------------------------------------------------- */

(function () {
  "use strict";

  var KEY = "viz.builder.v1";

  var listEl = document.getElementById("bd-list");
  var canvasEl = document.getElementById("bd-canvas");
  var emptyEl = document.getElementById("bd-empty");
  var qEl = document.getElementById("bd-q");
  var objEl = document.getElementById("bd-obj");
  var dropEl = document.getElementById("bd-drop");
  var fileEl = document.getElementById("bd-file");
  var filesEl = document.getElementById("bd-files");

  /** cards del lienzo: [{ key, chart, w }] */
  var cards = [];
  /** extra datasets: [{ name, vars, matched }] — Total is always series 0, segment i is series i + 1 */
  var segments = [];

  var CATALOG = buildCatalog();

  /* -------------------------------------------------------------- catalog */

  function buildCatalog() {
    var out = [];
    OBJECTIVES.forEach(function (o) {
      o.items.forEach(function (it) {
        out.push({
          key: Viz.keyOf(it),
          code: Viz.codeOf(it),
          label: Viz.labelOf(it),
          obj: o.id,
          objTitle: o.title,
          item: it
        });
      });
    });
    return out;
  }

  function entry(key) {
    return CATALOG.filter(function (c) { return c.key === key; })[0];
  }

  /* ---------------------------------------------------------- persistencia */

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ cards: cards })); }
    catch (e) { console.warn("Canvas not saved (private mode or storage full):", e); }
  }

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && Array.isArray(s.cards)) {
        cards = s.cards.filter(function (c) { return entry(c.key); });
      }
    } catch (e) { console.warn("Saved canvas could not be read; starting fresh:", e); }
  }

  /* ---------------------------------------------------------- panel izq. */

  function renderList() {
    objEl.innerHTML = '<option value="">All objectives</option>' +
      OBJECTIVES.map(function (o) {
        return '<option value="' + o.id + '">' + o.num + ". " + Viz.esc(o.title) + "</option>";
      }).join("");

    listEl.innerHTML = CATALOG.map(function (c) {
      return '<div class="bd-opt" data-obj="' + c.obj + '" data-text="' +
        Viz.esc((c.code + " " + c.label + " " + c.objTitle).toLowerCase()) + '">' +
        '<input class="form-check-input mt-0" type="checkbox" data-add="' + Viz.esc(c.key) +
          '" id="b-' + Viz.cssId(c.key) + '">' +
        '<label for="b-' + Viz.cssId(c.key) + '">' +
          (c.code ? '<span class="code">' + Viz.esc(c.code) + "</span> " : "") +
          Viz.esc(Viz.short(c.label, 74)) +
        "</label></div>";
    }).join("");
    syncList();
  }

  function syncList() {
    var have = {};
    cards.forEach(function (c) { have[c.key] = true; });
    [].forEach.call(listEl.querySelectorAll("[data-add]"), function (cb) {
      cb.checked = !!have[cb.getAttribute("data-add")];
    });
  }

  function filterList() {
    var q = (qEl.value || "").trim().toLowerCase();
    var o = objEl.value;
    [].forEach.call(listEl.children, function (row) {
      var ok = (!o || row.getAttribute("data-obj") === o) &&
               (!q || row.getAttribute("data-text").indexOf(q) >= 0);
      row.classList.toggle("is-hidden", !ok);
    });
  }

  /* -------------------------------------------------------- comparison */

  /** Barras agrupadas: una serie por dataset cargado, misma variable. */
  function renderCompare(el, vid) {
    var base = STUDY.vars[vid];
    var pairs = Viz.ranked(base);
    var labels = pairs.map(function (p) { return p[0]; });

    var series = [{ name: "Total", data: pairs.map(function (p) { return p[1]; }) }];
    segments.forEach(function (sg) {
      var v = sg.vars[vid];
      series.push({
        name: sg.name,
        data: labels.map(function (l) {
          if (!v) return null;
          var i = v.labels.indexOf(l);
          return i >= 0 ? v.values[i] : null;   // absent from the segment is "no data", not 0%
        })
      });
    });

    var c = new ApexCharts(el, {
      chart: {
        type: "bar", height: Math.min(700, Math.max(200, 60 + labels.length * (22 + series.length * 13))),
        fontFamily: Viz.FONT,
        foreColor: Viz.INK.secondary, toolbar: { show: false }, animations: { enabled: false },
        background: "transparent"
      },
      series: series,
      colors: Viz.CATEGORICAL.slice(0, series.length),
      plotOptions: { bar: { horizontal: true, barHeight: "78%", borderRadius: 3,
                            borderRadiusApplication: "end" } },
      stroke: { width: 2, colors: [Viz.INK.surface] },
      dataLabels: { enabled: false },
      xaxis: {
        categories: labels.map(function (l) { return Viz.short(l, 44); }),
        axisBorder: { show: false }, axisTicks: { show: false },
        labels: { style: { fontSize: "11px", colors: Viz.INK.muted } }
      },
      yaxis: { labels: { style: { fontSize: "12px", colors: Viz.INK.secondary }, maxWidth: 240 } },
      grid: { borderColor: Viz.INK.grid, yaxis: { lines: { show: false } } },
      legend: { position: "bottom", fontSize: "12px", markers: { radius: 3 } },
      tooltip: { y: { formatter: function (v) { return v == null ? "no data" : Viz.pct(v); } } }
    });
    c.render();
    return c;
  }

  /** Index table vs Total (100 = same as the total). */
  function indexTable(vid) {
    var base = STUDY.vars[vid];
    var rows = Viz.ranked(base);
    var head = '<table><thead><tr><th>Answer</th><th class="num">Total</th>' +
      segments.map(function (s) {
        return '<th class="num">' + Viz.esc(s.name) + '</th><th class="num">Index</th>';
      }).join("") + "</tr></thead><tbody>";
    var body = rows.map(function (r) {
      return "<tr><td>" + Viz.esc(r[0]) + '</td><td class="num">' + Viz.pct(r[1]) + "</td>" +
        segments.map(function (s) {
          var v = s.vars[vid];
          if (!v) return '<td class="num">–</td><td class="num">–</td>';
          var i = v.labels.indexOf(r[0]);
          if (i < 0) return '<td class="num">–</td><td class="num">–</td>';
          var idx = r[1] > 0 ? Math.round(v.values[i] / r[1] * 100) : "–";   // no index against 0%
          return '<td class="num">' + Viz.pct(v.values[i]) + '</td><td class="num">' + idx + "</td>";
        }).join("") + "</tr>";
    }).join("");
    return head + body + "</tbody></table>";
  }

  /** One labelled reading per dataset; a segment missing the question says so. */
  function readings(vid, label) {
    var lines = ["<strong>Total</strong> — " + Viz.esc(Viz.readVar(vid, label))];
    segments.forEach(function (s) {
      var line = Viz.readSegment(vid, s.vars[vid], label);
      lines.push("<strong>" + Viz.esc(s.name) + "</strong> — " +
                 (line ? Viz.esc(line) : "this file does not carry the question."));
    });
    return '<div class="viz-readings">' +
      lines.map(function (l) { return '<p class="viz-note">' + l + "</p>"; }).join("") + "</div>";
  }

  /* ----------------------------------------------------------- lienzo */

  function tools(i) {
    return '<div class="bd-card-tools no-print">' +
      '<select data-chart="' + i + '" title="Chart type">' +
        '<option value="auto">Auto</option>' +
        '<option value="bar">Bar</option>' +
        '<option value="column">Column</option>' +
        '<option value="donut">Donut</option>' +
      "</select>" +
      '<button data-move="' + i + '" data-dir="-1" title="Move up">&uarr;</button>' +
      '<button data-move="' + i + '" data-dir="1" title="Move down">&darr;</button>' +
      '<button data-width="' + i + '" title="Toggle width">&harr;</button>' +
      '<button data-remove="' + i + '" title="Remove">&times;</button>' +
    "</div>";
  }

  function render() {
    Viz.destroyAll();
    emptyEl.style.display = cards.length ? "none" : "";

    var pending = [];
    var html = cards.map(function (c, i) {
      var e = entry(c.key);
      if (!e) return "";

      // With segments loaded, a single variable switches to comparison mode.
      if (segments.length && !e.item.b) {
        var vid = e.item.id;
        var domId = "cmp" + i;
        pending.push({ fn: function () { renderCompare(document.getElementById(domId), vid); } });
        return '<div class="col-12 ' + (c.w === 6 ? "col-xl-6" : "") + ' mb-4">' +
          '<div class="card viz-card"><div class="card-body">' +
            '<div class="viz-head">' +
              (e.code ? '<span class="viz-code">' + Viz.esc(e.code) + "</span>" : "") +
              '<h3 class="viz-title">' + Viz.esc(e.label) + "</h3>" + tools(i) +
            "</div>" +
            '<div class="viz-meta"><span class="pill pill-info">Total vs ' +
              segments.length + " segment" + (segments.length > 1 ? "s" : "") + "</span></div>" +
            '<div class="viz-plot" id="' + domId + '"></div>' +
            readings(vid, e.item.t) +
            '<button class="viz-toggle no-print" data-table="' + domId + '">Show index vs Total</button>' +
            '<div class="viz-table" id="t-' + domId + '">' + indexTable(vid) + "</div>" +
          "</div></div></div>";
      }

      var card = Viz.buildCard(e.item, { chart: c.chart === "auto" ? null : c.chart, tools: tools(i) });
      if (!card) return "";
      if (segments.length && e.item.b) {
        card.html = card.html.replace('<div class="viz-meta">',
          '<div class="viz-meta"><span class="pill pill-warn">Total only — batteries are not compared by segment</span>');
      }
      pending.push({ card: card });
      return '<div class="col-12 ' + (c.w === 6 ? "col-xl-6" : "") + ' mb-4">' + card.html + "</div>";
    }).join("");

    canvasEl.innerHTML = html;
    pending.forEach(function (p) { p.card ? p.card.draw(canvasEl) : p.fn(); });

    cards.forEach(function (c, i) {
      var sel = canvasEl.querySelector('[data-chart="' + i + '"]');
      if (sel) sel.value = c.chart || "auto";
    });

    if (window.feather) feather.replace();
    save();
  }

  /* ---------------------------------------------------------- archivos */

  function addSegment(name, json) {
    var vars = {}, bad = [];
    Object.keys(json).forEach(function (k) {
      var v = json[k], id = k.trim();
      if (!v || !Array.isArray(v.labels) || !Array.isArray(v.values) ||
          v.labels.length !== v.values.length) { bad.push(id); return; }
      if (v.labels.length < 2) return;   // a single answer has nothing to compare; the importer warns
      vars[id] = { labels: v.labels, values: v.values, n: v.n };
    });
    if (bad.length) {
      alert('"' + name + '" is not a valid export: ' + bad.length + " variable(s) without matching " +
            "labels and values, e.g. " + bad.slice(0, 3).join("; "));
      return;
    }

    var matched = Object.keys(vars).filter(function (k) { return STUDY.vars[k]; }).length;
    if (!matched) {
      alert('"' + name + '" does not match the study: none of its variables line up with the Total file.');
      return;
    }

    segments.push({
      name: name.replace(/\.json$/i, ""),
      vars: vars,
      matched: matched
    });
    renderFiles();
    render();
  }

  function renderFiles() {
    filesEl.innerHTML =
      '<span class="file-chip"><span class="dot" style="background:' + Viz.CATEGORICAL[0] +
        '"></span> Total <span class="text-muted">· ' + STUDY.meta.varCount + " vars</span></span>" +
      segments.map(function (s, i) {
        return '<span class="file-chip"><span class="dot" style="background:' + Viz.CATEGORICAL[(i + 1) % 8] + '"></span> ' +
          Viz.esc(s.name) + ' <span class="text-muted">· ' + s.matched + " matched</span>" +
          '<button data-drop-seg="' + i + '" title="Remove">&times;</button></span>';
      }).join("");
    if (window.feather) feather.replace();
  }

  function readFiles(fileList) {
    [].forEach.call(fileList, function (f) {
      if (!/\.json$/i.test(f.name)) {
        alert('"' + f.name + '" is not a .json export. Convert a top-line sheet first with ' +
              "tools/import_topline_xlsx.py.");
        return;
      }
      var r = new FileReader();
      r.onload = function () {
        try { addSegment(f.name, JSON.parse(r.result)); }
        catch (e) { alert('Could not read "' + f.name + '": ' + e.message); }
      };
      r.readAsText(f, "utf-8");
    });
  }

  /* ----------------------------------------------------------- eventos */

  listEl.addEventListener("change", function (e) {
    var cb = e.target.closest("[data-add]");
    if (!cb) return;
    var key = cb.getAttribute("data-add");
    if (cb.checked) {
      if (!cards.some(function (c) { return c.key === key; })) {
        cards.push({ key: key, chart: "auto", w: 12 });
      }
    } else {
      cards = cards.filter(function (c) { return c.key !== key; });
    }
    render();
  });

  canvasEl.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-move],button[data-width],button[data-remove]");
    if (!b) return;
    if (b.hasAttribute("data-remove")) {
      cards.splice(+b.getAttribute("data-remove"), 1);
    } else if (b.hasAttribute("data-width")) {
      var i = +b.getAttribute("data-width");
      cards[i].w = cards[i].w === 6 ? 12 : 6;
    } else {
      var j = +b.getAttribute("data-move"), dir = +b.getAttribute("data-dir"), k = j + dir;
      if (k < 0 || k >= cards.length) return;
      var t = cards[j]; cards[j] = cards[k]; cards[k] = t;
    }
    syncList();
    render();
  });

  canvasEl.addEventListener("change", function (e) {
    var s = e.target.closest("select[data-chart]");
    if (!s) return;
    cards[+s.getAttribute("data-chart")].chart = s.value;
    render();
  });

  filesEl.addEventListener("click", function (e) {
    var b = e.target.closest("[data-drop-seg]");
    if (!b) return;
    segments.splice(+b.getAttribute("data-drop-seg"), 1);
    renderFiles();
    render();
  });

  qEl.addEventListener("input", filterList);
  objEl.addEventListener("change", filterList);

  dropEl.addEventListener("click", function () { fileEl.click(); });
  fileEl.addEventListener("change", function () { readFiles(fileEl.files); fileEl.value = ""; });

  ["dragenter", "dragover"].forEach(function (ev) {
    dropEl.addEventListener(ev, function (e) {
      e.preventDefault(); dropEl.classList.add("is-over");
    });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    dropEl.addEventListener(ev, function (e) {
      e.preventDefault(); dropEl.classList.remove("is-over");
    });
  });
  dropEl.addEventListener("drop", function (e) {
    if (e.dataTransfer && e.dataTransfer.files) readFiles(e.dataTransfer.files);
  });

  document.getElementById("btn-clear").addEventListener("click", function () {
    cards = []; syncList(); render();
  });
  document.getElementById("btn-export").addEventListener("click", function () {
    if (!cards.length) { alert("Add at least one question to the canvas first."); return; }
    window.print();
  });

  /* ---------------------------------------------------------- arranque */

  renderList();
  load();

  if (!cards.length) {
    // Start with something on screen: the first objective, as the map declares it.
    // Taken from the map rather than named here, so a rename cannot empty it.
    OBJECTIVES[0].items.forEach(function (it) {
      cards.push({ key: Viz.keyOf(it), chart: "auto", w: it.b ? 12 : 6 });
    });
  }

  syncList();
  renderFiles();
  render();

  Viz.fillChrome();

  if (window.feather) feather.replace();
})();

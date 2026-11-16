/* ---------------------------------------------------------------------------
 * charts.js — motor de render compartido por las tres pantallas.
 *
 * Palette: a validated instance of the dataviz method.
 *   - Categorical -> 8 slots in fixed order, never cycled.
 *   · Ordinal     → rampa azul (escalas 1-5, recencia, conteos).
 * Rules applied: one scale per chart, a legend whenever there are 2 or more
 * series, selective direct labels, 2px separation between segments,
 * extremos redondeados, grid recesivo y tabla de datos en toda card.
 * ------------------------------------------------------------------------- */

window.Viz = (function () {
  "use strict";

  var CATEGORICAL = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100",
                     "#e87ba4", "#008300", "#4a3aa7", "#e34948"];
  var ORDINAL = ["#86b6ef", "#6da7ec", "#5598e7", "#2a78d6",
                 "#1c5cab", "#184f95", "#104281"];

  var INK = { primary: "#0b0b0b", secondary: "#52514e", muted: "#898781",
              grid: "#e1e0d9", axis: "#c3c2b7", surface: "#ffffff" };

  var FONT = 'system-ui, -apple-system, "Segoe UI", Rubik, sans-serif';

  var charts = [];   // instancias vivas, para destruirlas al re-renderizar

  /* ---------------------------------------------------------------- utils */

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function pct(x) { return (Math.round(x * 10) / 10).toFixed(1) + "%"; }

  function uid() { return "v" + Math.random().toString(36).slice(2, 9); }

  /** Spreads the ordinal ramp over k categories, light to dark. */
  function ordinalScale(k) {
    if (k <= 1) return [ORDINAL[3]];
    var out = [], step = (ORDINAL.length - 1) / (k - 1);
    for (var i = 0; i < k; i++) out.push(ORDINAL[Math.round(i * step)]);
    return out;
  }

  function categorical(k) { return CATEGORICAL.slice(0, Math.min(k, 8)); }

  /** A variable's answers as [label, value] pairs, largest first. */
  function ranked(v) {
    return v.labels.map(function (l, i) { return [l, v.values[i]]; })
                   .sort(function (a, b) { return b[1] - a[1]; });
  }

  /** A yes/no battery as [item, % Yes] pairs, largest first. */
  function yesRows(bat) {
    return bat.items.map(function (it) {
      var v = STUDY.vars[it.id], i = v.labels.indexOf("Yes");
      return [it.label, i >= 0 ? v.values[i] : 0];
    }).sort(function (a, b) { return b[1] - a[1]; });
  }

  function cssId(k) { return k.replace(/[^A-Za-z0-9_-]/g, "_"); }

  /** Batteries and long answer lists get the wider layout slot. */
  function isWide(it) {
    return !!(it.b || (it.id && STUDY.vars[it.id] && STUDY.vars[it.id].labels.length > 8));
  }

  /** Header chip and footer source line, the same on every screen. */
  function fillChrome() {
    document.getElementById("study-chip").textContent =
      STUDY.meta.study + " · " + STUDY.meta.market + " · n = " + STUDY.meta.baseN;
    document.getElementById("src-name").textContent = STUDY.meta.source;
  }

  /** Etiqueta recortada para ejes; el tooltip siempre muestra la completa. */
  function short(s, max) {
    s = String(s);
    max = max || 42;
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
  }

  /* ------------------------------------------------------------ form heuristic */

  /**
   * El trabajo del dato elige la forma:
   *   - 2-3 non-numeric categories -> donut (readable part-of-whole)
   *   - numeric labels              -> columns in natural order
   *   · resto                       → barra horizontal ordenada por magnitud
   */
  function pickType(v, override) {
    if (override) return override;
    if (v.numeric) return "column";
    if (v.labels.length <= 3 && !v.multi) return "donut";
    return "bar";
  }

  function baseOptions(h) {
    return {
      chart: {
        height: h, fontFamily: FONT, foreColor: INK.secondary,
        toolbar: { show: false }, animations: { enabled: false },
        background: "transparent"
      },
      grid: {
        borderColor: INK.grid, strokeDashArray: 0,
        padding: { top: 0, right: 8, bottom: 0, left: 4 }
      },
      tooltip: { style: { fontSize: "12px", fontFamily: FONT } },
      legend: {
        fontSize: "12px", fontFamily: FONT, markers: { radius: 3 },
        itemMargin: { horizontal: 8, vertical: 3 }
      },
      noData: { text: "No data", style: { color: INK.muted } }
    };
  }

  /* ------------------------------------------------------------- renderers */

  function renderDonut(el, v) {
    var pairs = v.labels.map(function (l, i) { return [l, v.values[i]]; });
    var o = baseOptions(Math.max(200, 150 + pairs.length * 18));
    o.chart.type = "donut";
    o.series = pairs.map(function (p) { return p[1]; });
    o.labels = pairs.map(function (p) { return p[0]; });
    o.colors = categorical(pairs.length);
    o.stroke = { width: 2, colors: [INK.surface] };   // separation between slices
    o.dataLabels = {
      enabled: true,
      formatter: function (val) { return val >= 6 ? val.toFixed(1) + "%" : ""; },
      style: { fontSize: "12px", fontFamily: FONT, fontWeight: 500, colors: ["#fff"] },
      dropShadow: { enabled: false }
    };
    o.plotOptions = { pie: { donut: { size: "58%" }, expandOnClick: false } };
    o.legend.position = "bottom";
    o.legend.formatter = function (l) { return short(l, 38); };
    o.tooltip.y = { formatter: function (val) { return pct(val); } };
    return mount(el, o);
  }

  function renderBar(el, v) {
    // Sorted by magnitude: comparison is the chart's job.
    var pairs = ranked(v);
    var h = Math.min(560, Math.max(170, 46 + pairs.length * 27));
    var o = baseOptions(h);
    o.chart.type = "bar";
    o.series = [{ name: "% of base", data: pairs.map(function (p) { return p[1]; }) }];
    o.colors = [CATEGORICAL[0]];
    o.plotOptions = {
      bar: {
        horizontal: true, barHeight: "62%",
        borderRadius: 4, borderRadiusApplication: "end", distributed: false
      }
    };
    o.dataLabels = {
      enabled: true, offsetX: 26, textAnchor: "start",
      formatter: function (val) { return val.toFixed(1) + "%"; },
      style: { fontSize: "11.5px", fontFamily: FONT, fontWeight: 400, colors: [INK.secondary] }
    };
    o.xaxis = {
      categories: pairs.map(function (p) { return short(p[0], 46); }),
      axisBorder: { show: false }, axisTicks: { show: false },
      labels: { style: { fontSize: "11px", colors: INK.muted } }
    };
    o.yaxis = { labels: { style: { fontSize: "12px", colors: INK.secondary }, maxWidth: 240 } };
    o.grid.xaxis = { lines: { show: true } };
    o.grid.yaxis = { lines: { show: false } };
    o.grid.padding.right = 46;   // aire para la etiqueta al final de la barra
    o.legend.show = false;   // single series: the title already names it
    o.tooltip.y = { formatter: function (val) { return pct(val); } };
    return mount(el, o);
  }

  function renderColumn(el, v) {
    var o = baseOptions(260);
    o.chart.type = "bar";
    o.series = [{ name: "% of base", data: v.values }];
    o.colors = [CATEGORICAL[0]];
    o.plotOptions = {
      bar: { horizontal: false, columnWidth: v.labels.length > 20 ? "88%" : "58%",
             borderRadius: 3, borderRadiusApplication: "end" }
    };
    o.dataLabels = { enabled: false };   // demasiados puntos para etiquetar todos
    o.xaxis = {
      categories: v.labels,
      tickAmount: Math.min(v.labels.length, 14),
      axisBorder: { color: INK.axis }, axisTicks: { show: false },
      labels: { style: { fontSize: "11px", colors: INK.muted }, rotate: -45, hideOverlappingLabels: true }
    };
    o.yaxis = { labels: { formatter: function (x) { return x.toFixed(0) + "%"; },
                          style: { fontSize: "11px", colors: INK.muted } } };
    o.legend.show = false;
    o.tooltip.y = { formatter: function (val) { return pct(val); } };
    return mount(el, o);
  }

  /** Yes/no battery -> ranking of "% Yes", a single series. */
  function renderYesNo(el, bat) {
    var rows = yesRows(bat);

    var o = baseOptions(Math.min(620, Math.max(180, 46 + rows.length * 28)));
    o.chart.type = "bar";
    o.series = [{ name: "% Yes", data: rows.map(function (r) { return r[1]; }) }];
    o.colors = [CATEGORICAL[0]];
    o.plotOptions = { bar: { horizontal: true, barHeight: "62%",
                             borderRadius: 4, borderRadiusApplication: "end" } };
    o.dataLabels = {
      enabled: true, offsetX: 26, textAnchor: "start",
      formatter: function (val) { return val.toFixed(1) + "%"; },
      style: { fontSize: "11.5px", fontFamily: FONT, fontWeight: 400, colors: [INK.secondary] }
    };
    o.xaxis = {
      categories: rows.map(function (r) { return short(r[0], 52); }),
      axisBorder: { show: false }, axisTicks: { show: false },
      labels: { style: { fontSize: "11px", colors: INK.muted } }
    };
    o.yaxis = { labels: { style: { fontSize: "12px", colors: INK.secondary }, maxWidth: 300 } };
    o.grid.yaxis = { lines: { show: false } };
    o.grid.padding.right = 46;
    o.legend.show = false;
    o.tooltip.y = { formatter: function (val) { return pct(val); } };
    return mount(el, o);
  }

  /** Battery sharing one label set -> bars stacked to 100%. */
  function renderStacked(el, bat) {
    var labels = bat.labels;
    var ordinal = bat.mode === "scale";
    var colors = ordinal ? ordinalScale(labels.length) : categorical(labels.length);

    var series = labels.map(function (lab, li) {
      return {
        name: lab,
        data: bat.items.map(function (it) {
          var v = STUDY.vars[it.id];
          var i = v.labels.indexOf(lab);
          return i >= 0 ? v.values[i] : 0;
        })
      };
    });

    var o = baseOptions(Math.min(640, Math.max(200, 76 + bat.items.length * 32)));
    o.chart.type = "bar";
    o.chart.stacked = true;
    o.chart.stackType = "100%";
    o.series = series;
    o.colors = colors;
    o.plotOptions = { bar: { horizontal: true, barHeight: "66%", borderRadius: 4,
                             borderRadiusApplication: "end" } };
    o.stroke = { width: 2, colors: [INK.surface] };   // 2px de aire entre segmentos
    o.dataLabels = {
      enabled: true,
      formatter: function (val) { return val >= 9 ? Math.round(val) + "%" : ""; },
      style: { fontSize: "11px", fontFamily: FONT, fontWeight: 500, colors: ["#fff"] },
      dropShadow: { enabled: false }
    };
    o.xaxis = {
      categories: bat.items.map(function (it) { return short(it.label, 40); }),
      axisBorder: { show: false }, axisTicks: { show: false },
      labels: { style: { fontSize: "11px", colors: INK.muted } }
    };
    o.yaxis = { labels: { style: { fontSize: "12px", colors: INK.secondary }, maxWidth: 260 } };
    o.grid.yaxis = { lines: { show: false } };
    o.legend.position = "bottom";
    o.legend.formatter = function (l) { return short(l, 34); };
    o.tooltip.y = { formatter: function (val) { return pct(val); } };
    return mount(el, o);
  }

  function mount(el, options) {
    var c = new ApexCharts(el, options);
    c.render();
    charts.push(c);
    return c;
  }

  function destroyAll() {
    charts.forEach(function (c) {
      try { c.destroy(); } catch (e) { console.warn("Chart could not be destroyed:", e); }
    });
    charts = [];
  }

  /* ------------------------------------------------------------ tabla de datos */

  function tableForVar(v) {
    var rows = ranked(v);
    return '<table><thead><tr><th>Answer</th><th class="num">%</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return "<tr><td>" + esc(r[0]) + '</td><td class="num">' + pct(r[1]) + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  function tableForBattery(bat) {
    if (bat.mode === "yesno") {
      var rows = yesRows(bat);
      return '<table><thead><tr><th>Item</th><th class="num">% Yes</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return "<tr><td>" + esc(r[0]) + '</td><td class="num">' + pct(r[1]) + "</td></tr>";
        }).join("") + "</tbody></table>";
    }
    var head = '<table><thead><tr><th>Item</th>' +
      bat.labels.map(function (l) { return '<th class="num">' + esc(short(l, 24)) + "</th>"; }).join("") +
      "</tr></thead><tbody>";
    var body = bat.items.map(function (it) {
      var v = STUDY.vars[it.id];
      return "<tr><td>" + esc(it.label) + "</td>" +
        bat.labels.map(function (l) {
          var i = v.labels.indexOf(l);
          return '<td class="num">' + (i >= 0 ? pct(v.values[i]) : "–") + "</td>";
        }).join("") + "</tr>";
    }).join("");
    return head + body + "</tbody></table>";
  }

  /* -------------------------------------------------------------- cards */

  function metaPills(parts) {
    return '<div class="viz-meta">' + parts.join("") + "</div>";
  }

  /**
   * Builds the complete card for an item (variable or battery) and returns
   * { html, draw } - `draw` is called once the HTML is in the DOM.
   */
  function buildCard(item, opts) {
    opts = opts || {};
    var id = uid();
    var isBattery = !!item.b;
    var title, code, pills = [], note = "", tableHtml, drawFn;

    if (isBattery) {
      var bat = STUDY.batteries[item.b];
      if (!bat) return null;
      title = bat.title;
      code = bat.id;
      pills.push('<span class="pill">n = ' + bat.n + "</span>");
      pills.push('<span class="pill pill-info">' + bat.items.length + " items</span>");
      note = bat.mode === "yesno"
        ? "Each item is an independent yes/no question; the chart shows the % answering Yes."
        : "Distribution to 100% within each item.";
      tableHtml = tableForBattery(bat);
      drawFn = function (el) {
        return bat.mode === "yesno" ? renderYesNo(el, bat) : renderStacked(el, bat);
      };
    } else {
      var v = STUDY.vars[item.id];
      if (!v) return null;
      title = item.t || v.text;
      code = v.code || "";
      pills.push('<span class="pill">n = ' + v.n + "</span>");
      if (v.lowBase) pills.push('<span class="pill pill-warn">low base</span>');
      if (v.multi) pills.push('<span class="pill pill-info">multi-response</span>');
      if (item.inferred) pills.push('<span class="pill pill-info" title="The export carries no wording for this question; the title was inferred from its answer options.">inferred title</span>');
      if (v.multi) note = "Totals " + pct(v.sum) + " — each respondent could choose more than one option.";
      tableHtml = tableForVar(v);
      var type = pickType(v, item.chart || opts.chart);
      drawFn = function (el) {
        if (type === "donut") return renderDonut(el, v);
        if (type === "column") return renderColumn(el, v);
        return renderBar(el, v);
      };
    }

    var html =
      '<div class="card viz-card"><div class="card-body">' +
        '<div class="viz-head">' +
          (code ? '<span class="viz-code">' + esc(code) + "</span>" : "") +
          '<h3 class="viz-title">' + esc(title) + "</h3>" +
          (opts.tools || "") +
        "</div>" +
        metaPills(pills) +
        (note ? '<p class="viz-note">' + esc(note) + "</p>" : "") +
        '<div class="viz-plot" id="' + id + '"></div>' +
        '<button class="viz-toggle" data-table="' + id + '">Show data table</button>' +
        '<div class="viz-table" id="t-' + id + '">' + tableHtml + "</div>" +
      "</div></div>";

    return {
      html: html,
      draw: function (root) {
        var el = (root || document).querySelector("#" + id);
        if (el) drawFn(el);
      }
    };
  }

  /** Delegation: open and close the data table of any card. */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest(".viz-toggle");
    if (!btn) return;
    var t = document.getElementById("t-" + btn.getAttribute("data-table"));
    if (!t) return;
    var open = t.classList.toggle("is-open");
    btn.textContent = open ? "Hide data table" : "Show data table";
  });

  /* ------------------------------------------------------------- insights */

  /** One distribution read out as sentences anyone can check against its table. */
  function readDist(v, code, name) {
    var pairs = ranked(v);
    var s = "In " + (code ? code + ", " : "") + '“' + name + '”, the leading answer is ' +
            "“" + pairs[0][0] + "” at " + pct(pairs[0][1]);
    if (pairs.length > 1) {
      s += ", followed by “" + pairs[1][0] + "” at " + pct(pairs[1][1]) +
           " (" + (pairs[0][1] - pairs[1][1]).toFixed(1) + " points behind)";
    }
    s += v.n == null ? ". Base: not given" : ". Base: " + v.n + " cases";
    if (v.multi) s += "; multi-response, the total reaches " + pct(v.sum);
    if (v.lowBase) s += ". Note: base under " + STUDY.meta.lowBase +
                        " cases — indicative only, not projectable";
    return s + ".";
  }

  /** The Total reading of a study variable. */
  function readVar(vid, label) {
    var v = STUDY.vars[vid];
    if (!v) return null;
    return readDist(v, v.code, label || v.text);
  }

  /**
   * The same reading for one loaded segment's distribution of a study variable.
   * The flags are worked out from the segment's own numbers with the study's
   * thresholds; nothing is borrowed from Total except the question's wording.
   */
  function readSegment(vid, seg, label) {
    var base = STUDY.vars[vid];
    if (!base || !seg) return null;
    var sum = Math.round(seg.values.reduce(function (a, x) { return a + x; }, 0) * 10) / 10;
    return readDist({
      labels: seg.labels, values: seg.values, n: seg.n, sum: sum,
      multi: sum > STUDY.meta.multiSum,
      lowBase: seg.n != null && seg.n < STUDY.meta.lowBase
    }, base.code, label || base.text);
  }

  function readBattery(bid) {
    var bat = STUDY.batteries[bid];
    if (!bat) return null;
    if (bat.mode === "yesno") {
      var rows = yesRows(bat);
      return "In “" + bat.title + "”, the most selected is “" + rows[0][0] + "” at " +
             pct(rows[0][1]) + " and the least “" + rows[rows.length - 1][0] + "” at " +
             pct(rows[rows.length - 1][1]) + ", across " + bat.items.length +
             " items on a base of " + bat.n + " cases.";
    }
    if (bat.mode === "stacked") {
      // Categorical answers have no "top" end, so name each item's leading answer.
      return "In “" + bat.title + "”, the leading answer per item: " +
             bat.items.map(function (it) {
               var top = ranked(STUDY.vars[it.id])[0];
               return "“" + it.label + "” — “" + top[0] + "” at " + pct(top[1]);
             }).join("; ") + ". Base: " + bat.n + " cases.";
    }
    // scale: the item weighting highest on the top box, the last answer of the scale
    var lab = bat.labels[bat.labels.length - 1];
    var best = bat.items.map(function (it) {
      var v = STUDY.vars[it.id], i = v.labels.indexOf(lab);
      return [it.label, i >= 0 ? v.values[i] : 0];
    }).sort(function (a, b) { return b[1] - a[1] })[0];
    return "In “" + bat.title + "”, the item weighting highest on “" + lab + "” is “" +
           best[0] + "” at " + pct(best[1]) + ". Base: " + bat.n + " cases.";
  }

  function keyOf(it) { return it.b ? "b:" + it.b : "v:" + it.id; }

  /* --------------------------------------------------------------- export */

  return {
    CATEGORICAL: CATEGORICAL,
    INK: INK,
    FONT: FONT,
    ranked: ranked,
    cssId: cssId,
    isWide: isWide,
    fillChrome: fillChrome,
    esc: esc,
    pct: pct,
    short: short,
    buildCard: buildCard,
    destroyAll: destroyAll,
    tableForVar: tableForVar,
    tableForBattery: tableForBattery,
    readVar: readVar,
    readSegment: readSegment,
    readBattery: readBattery,
    keyOf: keyOf,
    labelOf: function (it) {
      if (it.b) { var b = STUDY.batteries[it.b]; return b ? b.title : it.b; }
      var v = STUDY.vars[it.id];
      return it.t || (v ? v.text : it.v);
    },
    codeOf: function (it) {
      if (it.b) return it.b;
      var v = STUDY.vars[it.id];
      return v ? v.code : "";
    }
  };
})();

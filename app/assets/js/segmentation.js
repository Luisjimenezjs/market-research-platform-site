/* ---------------------------------------------------------------------------
 * segmentation.js — the Segmentation screen.
 *
 * Reads window.RESPONDENTS (the invented respondent-level sample) and nothing
 * else; the clustering itself is kprototypes.js. This file only lists the
 * variables, collects the settings, and draws what KProto returns.
 * ------------------------------------------------------------------------- */

(function () {
  "use strict";

  var DATA = window.RESPONDENTS;
  var KEY = "mrp.segmentation";
  var KS = [2, 3, 4, 5, 6];

  // What a first run uses: who, where, what they watch and listen to, how much TV,
  // and two ad scales. Enough to show both kinds of variable at once.
  var DEFAULT_VARS = ["F1", "F2", "P1.Social video", "P1.Podcasts",
    "P1.Broadcast television", "P1.Streaming video", "P2", "P6.Radio", "P6.Social media"];

  var el = function (id) { return document.getElementById(id); };
  var kEl = el("seg-k"), gEl = el("seg-gamma"), sEl = el("seg-seed");
  var varsEl = el("seg-vars"), errEl = el("seg-error");
  var charts = [];

  /* ------------------------------------------------------------- state */

  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* works without it */ }
  }
  function restore() {
    try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; }
  }

  function settings() {
    var vars = [];
    varsEl.querySelectorAll("input[type=checkbox]").forEach(function (c) {
      if (c.checked) vars.push(c.value);
    });
    return {
      vars: vars,
      k: +kEl.value,
      gamma: Math.max(0, parseFloat(gEl.value) || 0),
      seed: parseInt(sEl.value, 10) || 0
    };
  }

  /* --------------------------------------------------------- variables */

  function renderVars(selected) {
    var html = "";
    [["numeric", "Numeric"], ["categorical", "Categorical"]].forEach(function (g) {
      html += '<div class="seg-group">' + g[1] + "</div>";
      DATA.vars.forEach(function (v) {
        if (v.type !== g[0]) return;
        var id = "sv-" + Viz.cssId(v.id);
        html +=
          '<div class="bd-opt">' +
            '<input class="form-check-input mt-0" type="checkbox" id="' + id + '" value="' +
              Viz.esc(v.id) + '"' + (selected.indexOf(v.id) >= 0 ? " checked" : "") + ">" +
            '<label for="' + id + '"><span class="code">' + Viz.esc(v.code) + "</span> " +
              Viz.esc(v.text) + "</label>" +
          "</div>";
      });
    });
    varsEl.innerHTML = html;
    countVars();
  }

  function countVars() {
    var s = settings(), byId = {};
    DATA.vars.forEach(function (v) { byId[v.id] = v; });
    var num = s.vars.filter(function (id) { return byId[id].type === "numeric"; }).length;
    el("seg-count").textContent = num + " numeric · " + (s.vars.length - num) + " categorical";
  }

  /* ----------------------------------------------------------- drawing */

  function color(q) { return Viz.CATEGORICAL[q % Viz.CATEGORICAL.length]; }

  function draw(target, options) {
    var c = new ApexCharts(target, options);
    c.render();
    charts.push(c);
  }

  function base(h) {
    return {
      chart: { height: h, fontFamily: Viz.FONT, foreColor: Viz.INK.secondary,
               toolbar: { show: false }, animations: { enabled: false } },
      grid: { borderColor: Viz.INK.grid },
      tooltip: { style: { fontSize: "12px", fontFamily: Viz.FONT } },
      legend: { fontSize: "12px", fontFamily: Viz.FONT, markers: { radius: 3 } }
    };
  }

  function kpi(value, label) {
    return '<div class="col-6 col-lg-3"><div class="card kpi-card"><div class="card-body">' +
      '<p class="kpi-value">' + Viz.esc(value) + '</p><p class="kpi-label">' + Viz.esc(label) +
      "</p></div></div></div>";
  }

  function fmt(x, d) { return (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
  function pc(x) { return Math.round(x * 100) + "%"; }

  function profileCard(c) {
    var traitSet = c.traits.map(function (t) { return t.source; });
    var rows = "";
    c.numeric.forEach(function (x) {
      rows += "<tr" + (traitSet.indexOf(x) >= 0 ? ' class="is-trait"' : "") + ">" +
        "<td>" + Viz.esc(x.v.code) + " " + Viz.esc(x.v.short || x.v.text) + "</td>" +
        '<td class="num">mean ' + fmt(x.mean, 1) + "</td>" +
        '<td class="num">' + fmt(x.sampleMean, 1) + "</td></tr>";
    });
    c.categorical.forEach(function (x) {
      var label = x.v.short ? x.v.short + ": " + x.mode : x.v.text + ": " + x.mode;
      rows += "<tr" + (traitSet.indexOf(x) >= 0 ? ' class="is-trait"' : "") + ">" +
        "<td>" + Viz.esc(x.v.code) + " " + Viz.esc(label) + "</td>" +
        '<td class="num">' + pc(x.share) + "</td>" +
        '<td class="num">' + pc(x.sampleShare) + "</td></tr>";
    });

    var small = c.small
      ? '<span class="pill pill-warn">under ' + KProto.SMALL_N + " respondents: too small to describe</span>"
      : "";
    var why = c.traits.length
      ? "Named after " + c.traits.map(function (t) {
          return "lift" in t.source
            ? "“" + t.text + "” (" + pc(t.source.share) + " here vs " + pc(t.source.sampleShare) + " overall)"
            : "“" + t.text + "” (" + fmt(t.source.z, 1) + " SD from the sample mean)";
        }).join(", ") + "."
      : "No trait differs enough from the sample to name it by.";

    return '<div class="col-12 col-lg-6 mb-4"><div class="card viz-card seg-card" style="--c:' +
      color(c.index) + '"><div class="card-body">' +
      '<div class="viz-head"><span class="seg-dot"></span><h3 class="viz-title">' +
        Viz.esc(c.name) + "</h3></div>" +
      '<div class="viz-meta"><span class="pill">n = ' + c.n + "</span>" +
        '<span class="pill">' + pc(c.share) + " of the sample</span>" + small + "</div>" +
      '<p class="viz-note">' + Viz.esc(why) + "</p>" +
      '<table class="seg-table"><thead><tr><th>Variable · mode</th>' +
        '<th class="num">Cluster</th><th class="num">Sample</th></tr></thead><tbody>' +
        rows + "</tbody></table>" +
      "</div></div></div>";
  }

  function render(s, result, prof, curve) {
    charts.forEach(function (c) { c.destroy(); });
    charts = [];

    el("seg-kpis").innerHTML =
      kpi(result.k, "clusters") +
      kpi(result.n, "respondents") +
      kpi(s.vars.length, "variables in the model") +
      kpi(fmt(result.cost, 1), "total cost (lower is tighter)");

    var names = prof.map(function (c) { return "Cluster " + (c.index + 1); });

    var o1 = base(60 + 44 * prof.length);
    o1.chart.type = "bar";
    o1.series = [{ name: "Respondents", data: prof.map(function (c) { return c.n; }) }];
    o1.xaxis = { categories: names, max: result.n };
    o1.plotOptions = { bar: { horizontal: true, distributed: true, barHeight: "62%", borderRadius: 3 } };
    o1.colors = prof.map(function (c) { return color(c.index); });
    o1.legend = { show: false };
    o1.dataLabels = { enabled: true, formatter: function (v) { return v + " (" + Math.round(v / result.n * 100) + "%)"; },
                      style: { fontSize: "12px", fontWeight: 500 } };
    draw(el("seg-sizes"), o1);

    var o2 = base(230);
    o2.chart.type = "line";
    o2.series = [{ name: "Total cost", data: curve.map(function (p) { return +fmt(p.cost, 1); }) }];
    o2.xaxis = { categories: curve.map(function (p) { return "k = " + p.k; }) };
    o2.stroke = { width: 2 };
    o2.colors = [Viz.CATEGORICAL[0]];
    o2.markers = {
      size: 4,
      discrete: [{ seriesIndex: 0, dataPointIndex: KS.indexOf(result.k),
                   fillColor: Viz.CATEGORICAL[1], strokeColor: "#fff", size: 8 }]
    };
    o2.dataLabels = { enabled: true, style: { fontSize: "11px" } };
    o2.yaxis = { labels: { formatter: function (v) { return fmt(v, 0); } } };
    draw(el("seg-curve"), o2);

    var nums = prof[0].numeric;
    el("seg-num-wrap").style.display = nums.length ? "" : "none";
    if (nums.length) {
      var o3 = base(70 + 40 * nums.length * Math.max(1, prof.length / 2));
      o3.chart.type = "bar";
      o3.series = prof.map(function (c) {
        return { name: c.name.split(" · ")[0], data: c.numeric.map(function (x) { return +fmt(x.z, 2); }) };
      });
      o3.xaxis = { categories: nums.map(function (x) { return x.v.short || x.v.text; }),
                   min: -2, max: 2, tickAmount: 8,
                   labels: { formatter: function (v) { return (v > 0 ? "+" : "") + fmt(+v, 1); } } };
      o3.plotOptions = { bar: { horizontal: true, barHeight: "75%", borderRadius: 2 } };
      o3.colors = prof.map(function (c) { return color(c.index); });
      o3.dataLabels = { enabled: false };
      o3.stroke = { width: 2, colors: ["#fff"] };
      o3.tooltip.y = { formatter: function (v) { return (v > 0 ? "+" : "") + v + " SD"; } };
      draw(el("seg-num"), o3);
    }

    el("seg-profiles").innerHTML = prof.map(profileCard).join("");
  }

  /* --------------------------------------------------------------- run */

  function run() {
    var s = settings();
    errEl.textContent = "";
    if (!s.vars.length) {
      errEl.textContent = "Tick at least one variable: there is nothing to cluster on.";
      return;
    }
    save(s);
    var result = KProto.run(DATA, s);
    var prof = KProto.profile(DATA, result);
    var curve = KProto.costCurve(DATA, s, KS);
    render(s, result, prof, curve);
  }

  /* ------------------------------------------------------------ wiring */

  varsEl.addEventListener("change", countVars);
  el("sel-default").addEventListener("click", function () { renderVars(DEFAULT_VARS); });
  el("sel-none").addEventListener("click", function () { renderVars([]); });
  el("btn-run").addEventListener("click", run);
  el("btn-export").addEventListener("click", function () { window.print(); });

  var saved = restore();
  var known = DATA.vars.map(function (v) { return v.id; });
  var start = saved && Array.isArray(saved.vars)
    ? saved.vars.filter(function (id) { return known.indexOf(id) >= 0; })
    : DEFAULT_VARS;
  if (saved) {
    if (KS.indexOf(saved.k) >= 0) kEl.value = String(saved.k);
    if (typeof saved.gamma === "number") gEl.value = saved.gamma;
    if (typeof saved.seed === "number") sEl.value = saved.seed;
  }
  renderVars(start.length ? start : DEFAULT_VARS);

  el("study-chip").textContent = DATA.meta.name + " · n = " + DATA.meta.n + " · invented";
  el("seg-n").textContent = DATA.meta.n;
  el("src-name").textContent = DATA.meta.source;

  run();   // something on screen from the start, with the default or remembered settings

  if (window.feather) feather.replace();
})();

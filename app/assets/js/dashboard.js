/* ---------------------------------------------------------------------------
 * dashboard.js - main view, split by research objective.
 * ------------------------------------------------------------------------- */

(function () {
  "use strict";

  var tabsEl = document.getElementById("tabs");
  var gridEl = document.getElementById("grid");
  var headEl = document.getElementById("obj-header");
  var kpiEl = document.getElementById("kpis");
  var crumbEl = document.getElementById("crumb");
  var qEl = document.getElementById("q");
  var aiEl = document.getElementById("ai-panel");

  var current = null;

  /* --------------------------------------------------------------- KPIs */

  function kpi(value, label, icon) {
    return '' +
      '<div class="col-sm-6 col-lg-3">' +
        '<div class="card kpi-card"><div class="card-body">' +
          '<div class="d-flex align-items-center">' +
            "<div>" +
              '<p class="kpi-value">' + Viz.esc(value) + "</p>" +
              '<p class="kpi-label">' + Viz.esc(label) + "</p>" +
            "</div>" +
            '<div class="ms-auto"><span class="opacity-7 text-muted">' +
              '<i data-feather="' + icon + '"></i></span></div>' +
          "</div>" +
        "</div></div>" +
      "</div>";
  }

  function renderKpis() {
    var m = STUDY.meta;
    kpiEl.innerHTML =
      kpi(m.baseN, "Respondents (n)", "users") +
      kpi(m.varCount, "Variables in the study", "list") +
      kpi(OBJECTIVES.length, "Research objectives", "target") +
      kpi(m.cities, "Cities covered", "map-pin");
  }

  /* --------------------------------------------------------- navigation */

  function renderTabs() {
    tabsEl.innerHTML = OBJECTIVES.map(function (o) {
      return '<button class="obj-tab" data-obj="' + o.id + '">' +
             '<span class="num">' + o.num + "</span>" + Viz.esc(o.title) + "</button>";
    }).join("");
  }

  // The sidebar, objectives included, is rendered and marked by nav.js.

  /* ------------------------------------------------------------- render */

  function countItems(obj) {
    return obj.items.reduce(function (acc, it) {
      return acc + (it.b ? (STUDY.batteries[it.b] ? STUDY.batteries[it.b].items.length : 0) : 1);
    }, 0);
  }

  function show(objId) {
    var obj = OBJECTIVES.filter(function (o) { return o.id === objId; })[0] || OBJECTIVES[0];
    current = obj;

    Viz.destroyAll();

    [].forEach.call(tabsEl.children, function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-obj") === obj.id);
    });

    crumbEl.textContent = obj.title;
    headEl.innerHTML =
      "<h2>Objective " + obj.num + " — " + Viz.esc(obj.title) + "</h2>" +
      "<p>" + Viz.esc(obj.subtitle) + " · " + countItems(obj) + " variables</p>";

    var pending = [];
    var html = obj.items.map(function (it) {
      var card = Viz.buildCard(it);
      if (!card) return "";
      pending.push(card);
      var wide = Viz.isWide(it);
      return '<div class="col-12 ' + (wide ? "col-xl-8" : "col-md-6 col-xl-4") +
             ' mb-4" data-card data-key="' + Viz.esc(Viz.keyOf(it)) + '">' + card.html + "</div>";
    }).join("");

    gridEl.innerHTML = html || '<div class="empty-state">This objective has no variables yet.</div>';
    pending.forEach(function (c) { c.draw(gridEl); });

    // Analysis panel for this objective (template-written demo; see insights.js).
    Insights.mount(aiEl, obj.items, { title: "Analysis · Objective " + obj.num, onFinding: focusCard });

    if (window.feather) feather.replace();
    applyFilter();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Scrolls to a chart card from the analysis panel and flashes it. */
  function focusCard(key) {
    var col = [].filter.call(gridEl.querySelectorAll("[data-key]"), function (c) {
      return c.getAttribute("data-key") === key;
    })[0];
    if (!col) return;
    col.style.display = "";
    col.scrollIntoView({ behavior: "smooth", block: "center" });
    col.classList.remove("is-flash");
    void col.offsetWidth;   // restart the animation
    col.classList.add("is-flash");
  }

  /* ---------------------------------------------------------- buscador */

  function applyFilter() {
    var q = (qEl.value || "").trim().toLowerCase();
    [].forEach.call(gridEl.querySelectorAll("[data-card]"), function (col) {
      if (!q) { col.style.display = ""; return; }
      col.style.display = col.textContent.toLowerCase().indexOf(q) >= 0 ? "" : "none";
    });
  }

  /* ---------------------------------------------------------- arranque */

  renderKpis();
  renderTabs();

  Viz.fillChrome();

  tabsEl.addEventListener("click", function (e) {
    var b = e.target.closest(".obj-tab");
    if (b) location.hash = b.getAttribute("data-obj");
  });

  qEl.addEventListener("input", applyFilter);

  window.addEventListener("hashchange", function () {
    show(location.hash.replace("#", ""));
  });

  show(location.hash.replace("#", "") || OBJECTIVES[0].id);
  if (window.feather) feather.replace();
})();

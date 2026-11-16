/* ---------------------------------------------------------------------------
 * dashboard.js - main view, split by research objective.
 * ------------------------------------------------------------------------- */

(function () {
  "use strict";

  var tabsEl = document.getElementById("tabs");
  var gridEl = document.getElementById("grid");
  var headEl = document.getElementById("obj-header");
  var kpiEl = document.getElementById("kpis");
  var sideEl = document.getElementById("sidebarnav");
  var crumbEl = document.getElementById("crumb");
  var qEl = document.getElementById("q");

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

  function renderSidebar() {
    var html = OBJECTIVES.map(function (o) {
      return '<li class="sidebar-item">' +
        '<a class="sidebar-link" href="#' + o.id + '" data-obj="' + o.id + '">' +
          '<i data-feather="' + (o.icon || "circle") + '" class="feather-icon"></i>' +
          '<span class="hide-menu">' + Viz.esc(o.title) + "</span>" +
        "</a></li>";
    }).join("");
    sideEl.insertAdjacentHTML("beforeend", html);
  }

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
    [].forEach.call(sideEl.querySelectorAll("a[data-obj]"), function (a) {
      a.parentNode.classList.toggle("selected", a.getAttribute("data-obj") === obj.id);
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
             ' mb-4" data-card>' + card.html + "</div>";
    }).join("");

    gridEl.innerHTML = html || '<div class="empty-state">This objective has no variables yet.</div>';
    pending.forEach(function (c) { c.draw(gridEl); });

    if (window.feather) feather.replace();
    applyFilter();
    window.scrollTo({ top: 0, behavior: "smooth" });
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
  renderSidebar();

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

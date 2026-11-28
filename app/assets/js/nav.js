/* ---------------------------------------------------------------------------
 * nav.js - the sidebar, the same on every screen.
 *
 * One definition replaces the five hand-copied menus that had drifted apart.
 * Every screen gets the same top-bar actions (Add study, Report) and the same
 * sidebar: Add Study first, then the study's screens, then one entry
 * per research objective (from objectives.js), each opening the dashboard on
 * that objective. The current screen, and on the dashboard the current
 * objective, are marked; the mark follows the URL hash as objectives change.
 *
 * Load after objectives.js (for the objective entries) and before the page's
 * own script. Renders immediately; re-marks on DOM ready, after the theme's
 * sidebarmenu.js has run, so the theme's own guess does not win.
 * ------------------------------------------------------------------------- */

(function () {
  "use strict";

  var ul = document.getElementById("sidebarnav");
  if (!ul) return;

  var SCREENS = [
    { href: "index.html",        label: "Dashboard",       icon: "grid" },
    { href: "report.html",       label: "Standard Report", icon: "file-text" },
    { href: "builder.html",      label: "View Builder",    icon: "sliders" },
    { href: "segmentation.html", label: "Segmentation",    icon: "users" }
  ];

  var page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  var objectives = window.OBJECTIVES || [];

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function item(href, label, icon, extra) {
    return '<li class="sidebar-item">' +
      '<a class="sidebar-link" href="' + href + '"' + (extra || "") + ' title="' + esc(label) + '">' +
        '<i data-feather="' + icon + '" class="feather-icon"></i>' +
        '<span class="hide-menu">' + esc(label) + "</span>" +
      "</a></li>";
  }

  function cap(text) {
    return '<li class="nav-small-cap"><span class="hide-menu">' + esc(text) + "</span></li>";
  }

  ul.innerHTML =
    item("add-study.html", "Add Study", "upload-cloud", ' data-page="add-study.html"') +
    '<li class="list-divider"></li>' +
    cap("Study") +
    SCREENS.map(function (s) { return item(s.href, s.label, s.icon, ' data-page="' + s.href + '"'); }).join("") +
    (objectives.length
      ? '<li class="list-divider"></li>' + cap("Objectives") +
        objectives.map(function (o) {
          return '<li class="sidebar-item nav-obj">' +
            '<a class="sidebar-link" href="index.html#' + esc(o.id) + '" data-obj="' + esc(o.id) + '" title="' + esc(o.title) + '">' +
              '<span class="nav-num">' + o.num + "</span>" +
              '<span class="hide-menu">' + esc(o.title) + "</span>" +
            "</a></li>";
        }).join("")
      : "");

  function mark() {
    [].forEach.call(ul.querySelectorAll(".selected, .active, .is-parent"), function (el) {
      el.classList.remove("selected", "active", "is-parent");
    });
    var onDash = page === "index.html";
    var obj = onDash ? (location.hash.replace("#", "") || (objectives[0] && objectives[0].id)) : null;
    var byObj = function (id) {
      return [].filter.call(ul.querySelectorAll("a[data-obj]"), function (a) { return a.getAttribute("data-obj") === id; })[0];
    };
    var objLink = obj && byObj(obj);
    if (onDash && !objLink && objectives[0]) objLink = byObj(objectives[0].id);

    var pageLink = ul.querySelector('a[data-page="' + page + '"]');
    if (objLink) {
      // On the dashboard the objective carries the highlight; Dashboard is marked as its parent.
      objLink.classList.add("active");
      objLink.parentNode.classList.add("selected");
      if (pageLink) pageLink.parentNode.classList.add("is-parent");
    } else if (pageLink) {
      pageLink.classList.add("active");
      pageLink.parentNode.classList.add("selected");
    }
  }

  /* Top bar: the same actions on every screen, whatever the page's HTML carried. */
  var bar = document.getElementById("navbarSupportedContent");
  if (bar) {
    [].forEach.call(bar.querySelectorAll("ul.navbar-nav.float-end"), function (u) { u.parentNode.removeChild(u); });
    var act = function (href, label, icon) {
      var on = page === href ? " is-current" : "";
      return '<li class="nav-item"><a class="nav-link top-act' + on + '" href="' + href + '"' +
        (on ? ' aria-current="page"' : "") + '>' +
        '<i data-feather="' + icon + '" class="svg-icon"></i>' +
        '<span class="ms-1 d-none d-lg-inline-block">' + esc(label) + "</span></a></li>";
    };
    bar.insertAdjacentHTML("beforeend",
      '<ul class="navbar-nav float-end top-actions">' +
        act("add-study.html", "Add study", "upload-cloud") +
        act("report.html", "Report", "download") +
      "</ul>");
  }

  mark();
  window.addEventListener("hashchange", mark);
  ul.addEventListener("click", function () { setTimeout(mark, 0); });   // undo the theme's click toggling
  if (window.jQuery) jQuery(mark);          // after the theme's own auto-select
  if (window.feather) feather.replace();
})();

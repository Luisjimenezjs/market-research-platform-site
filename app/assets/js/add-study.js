/* ---------------------------------------------------------------------------
 * add-study.js - the "Add Market Research Study" screen.
 *
 *   Excel / CSV  - REAL. SheetJS turns the workbook into rows, ToplineImport
 *                  reads them with the Python importer's rules, and the study
 *                  is previewed with the shared chart engine and the analysis
 *                  panel. Nothing is uploaded.
 *   Database     - MOCK-UP. No network request is made and nothing typed is
 *                  stored. "Test connection" plays a scripted sequence over an
 *                  invented schema; "Import" feeds invented top-line rows
 *                  through the same reader and preview as a file.
 *   Library      - previewed studies kept in localStorage (try/catch), per
 *                  browser only.
 *
 * The compiled study (data.js) is used for the page chrome only. While a
 * preview is open, window.STUDY points at the imported study so that Viz and
 * Insights read it; no other screen is affected.
 * ------------------------------------------------------------------------- */

(function () {
  "use strict";

  var MAIN = window.STUDY;
  var LIB_KEY = "mrp.studyLibrary.v1";
  var $ = function (id) { return document.getElementById(id); };
  var esc = Viz.esc;

  var state = { workbook: null, fileName: "", current: null };   // current = {study, parsed, source}

  Viz.fillChrome();

  /* -------------------------------------------------------- source tabs */

  [].forEach.call(document.querySelectorAll(".src-tab"), function (t) {
    t.addEventListener("click", function () {
      var src = t.getAttribute("data-src");
      [].forEach.call(document.querySelectorAll(".src-tab"), function (o) {
        var on = o === t;
        o.classList.toggle("is-active", on);
        o.setAttribute("aria-selected", on ? "true" : "false");
      });
      [].forEach.call(document.querySelectorAll("[data-pane]"), function (p) {
        p.hidden = p.getAttribute("data-pane") !== src;
      });
    });
  });

  /* ======================================================= Excel / CSV */

  var drop = $("dropzone"), input = $("file");

  drop.addEventListener("click", function () { input.click(); });
  drop.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); }
  });
  ["dragenter", "dragover"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); });
  });
  drop.addEventListener("drop", function (e) {
    var f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) readFile(f);
  });
  input.addEventListener("change", function () {
    if (input.files[0]) readFile(input.files[0]);
    input.value = "";
  });

  function readFile(file) {
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      showError(file.name, "This is not an Excel or CSV file. Use .xlsx, .xls or .csv.");
      return;
    }
    var fr = new FileReader();
    fr.onload = function () { openWorkbook(new Uint8Array(fr.result), file.name); };
    fr.onerror = function () { showError(file.name, "The browser could not read this file."); };
    fr.readAsArrayBuffer(file);
  }

  function openWorkbook(bytes, name) {
    var wb;
    try {
      wb = XLSX.read(bytes, { type: "array", codepage: 65001 });
    } catch (e) {
      showError(name, "The file could not be opened as a spreadsheet (" + e.message + ").");
      return;
    }
    state.workbook = wb;
    state.fileName = name;
    var sel = $("sheet");
    sel.innerHTML = wb.SheetNames.map(function (s, i) {
      return '<option value="' + i + '">' + esc(s) + "</option>";
    }).join("");
    $("sheet-row").hidden = wb.SheetNames.length < 2;
    readSheet(0);
  }

  $("sheet").addEventListener("change", function () { readSheet(+this.value); });

  /** The sheet as rows of cell values, row 0 = sheet row 1, whatever its used range. */
  function sheetRows(ws) {
    if (!ws || !ws["!ref"]) return [];
    var rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    var start = XLSX.utils.decode_range(ws["!ref"]).s.r;
    for (var i = 0; i < start; i++) rows.unshift([]);
    return rows;
  }

  function readSheet(i) {
    var wb = state.workbook, sheetName = wb.SheetNames[i];
    var parsed = ToplineImport.fromRows(sheetRows(wb.Sheets[sheetName]));
    renderReport(parsed, state.fileName, sheetName);
    if (!parsed.ok) { closePreview(); return; }
    var name = $("st-name").value.trim() ||
               state.fileName.replace(/\.(xlsx|xls|csv)$/i, "").replace(/[_-]+/g, " ");
    var study = ToplineImport.toStudy(parsed, {
      study: name, market: $("st-market").value.trim(), coverage: $("st-wave").value.trim(),
      source: state.fileName + (wb.SheetNames.length > 1 ? " · " + sheetName : "")
    });
    showPreview({ study: study, parsed: parsed, kind: "Excel" });
  }

  /* Shown on every upload: this screen is a demonstration and reads one fixed layout. */
  var DEMO_NOTE =
    '<div class="notice demo-note" role="status">' +
      '<i data-feather="info" style="width:16px;height:16px"></i>' +
      "<div><b>We are still working on this for you!</b> This is just a demo. " +
      "For now your data has to follow one format: any title rows, then a header row with " +
      "<b>Variable</b>, <b>Answer</b>, <b>%</b> and <b>Base</b>, and one row per answer. " +
      '<a href="javascript:void(0)" data-demo-template>Download the template</a>.</div>' +
    "</div>";

  function renderReport(r, file, sheet) {
    $("report-card").hidden = false;
    var html = DEMO_NOTE + '<h4 class="card-title mb-1">Read report</h4>' +
      '<div class="font-12 text-muted">' + esc(file) + (sheet ? " · sheet “" + esc(sheet) + "”" : "") +
      (r.headerRow ? " · header on row " + r.headerRow : "") + "</div>";
    if (!r.ok) {
      html += '<p class="rr-err mt-2 mb-0"><b>Nothing imported.</b> ' + esc(r.error) + "</p>";
    } else {
      var dropped = r.skipped.filter(function (s) { return !s.kept; });
      var kept = r.skipped.filter(function (s) { return s.kept; });
      html += '<div class="rr-stats">' +
        "<div><b>" + r.order.length + "</b>variables</div>" +
        "<div><b>" + r.answerRows + "</b>answer rows read</div>" +
        "<div><b>" + dropped.length + "</b>rows skipped</div>" +
        "<div><b>" + r.warnings.length + "</b>warnings</div></div>";
      html += r.skipped.length || r.warnings.length ? "" :
        '<p class="rr-ok mb-0">Every row under the header was read.</p>';
    }
    var rowList = function (title, list) {
      if (!list.length) return "";
      return '<div class="mt-2"><b class="font-13">' + title + '</b><ul class="rr-list">' +
        list.slice(0, 12).map(function (s) { return "<li>Row " + s.row + ": " + esc(s.reason) + "</li>"; }).join("") +
        (list.length > 12 ? "<li>… and " + (list.length - 12) + " more</li>" : "") + "</ul></div>";
    };
    html += rowList("Skipped rows", r.skipped.filter(function (s) { return !s.kept; }));
    html += rowList("Kept, with a note", r.skipped.filter(function (s) { return s.kept; }));
    if (r.warnings.length) {
      html += '<div class="mt-2"><b class="font-13">Warnings</b><ul class="rr-list">' +
        r.warnings.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul></div>";
    }
    $("read-report").innerHTML = html;
    if (window.feather) feather.replace();
  }

  function showError(file, msg) {
    renderReport({ ok: false, error: msg, skipped: [], warnings: [] }, file, "");
    closePreview();
  }

  $("read-report").addEventListener("click", function (e) {
    if (e.target.closest("[data-demo-template]")) $("dl-template").click();
  });

  /* Template: the expected layout, with two example questions. */
  $("dl-template").addEventListener("click", function () {
    var aoa = [
      ["Study name — top-line"],
      ["Total sample | Base: n = 500"],
      [],
      ["Variable", "Answer", "%", "Base"],
      ["Q1. Example single-response question", "Option A", 55, 500],
      ["Q1. Example single-response question", "Option B", 45, 500],
      ["Q2. Example multi-response question", "Option A", 62, 500],
      ["Q2. Example multi-response question", "Option B", 48, 500],
      ["Q2. Example multi-response question", "Option C", 21, 500]
    ];
    var wb = XLSX.utils.book_new();
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 44 }, { wch: 20 }, { wch: 8 }, { wch: 8 }];
    XLSX.utils.book_append_sheet(wb, ws, "Top-line");
    XLSX.writeFile(wb, "topline_template.xlsx");
  });

  /* The shipped samples, fetched (needs the local server; file:// blocks fetch). */
  function loadSample(file, market) {
    fetch("assets/samples/" + file).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      if (market && !$("st-market").value.trim()) $("st-market").value = market;
      openWorkbook(new Uint8Array(buf), file);
    }).catch(function () {
      showError(file, "The sample could not be loaded from this page (opened from file://?). " +
        "Download it with the link next to this button and drop it here instead.");
    });
  }
  $("use-sample").addEventListener("click", function () { loadSample("sample_topline_beverages.xlsx"); });
  $("use-media").addEventListener("click", function () { loadSample("media_habits_topline.xlsx", "Dominican Republic"); });

  /* ============================================================ Preview */

  var pv = {
    root: $("preview"), title: $("pv-title"), sub: $("pv-sub"),
    kpis: $("pv-kpis"), ai: $("pv-ai"), grid: $("pv-grid")
  };

  function kpi(value, label) {
    return '<div class="col-sm-6 col-lg-3"><div class="card kpi-card"><div class="card-body">' +
      '<p class="kpi-value">' + esc(value) + '</p><p class="kpi-label">' + esc(label) + "</p>" +
      "</div></div></div>";
  }

  function showPreview(cur) {
    state.current = cur;
    var s = cur.study, m = s.meta;
    Viz.destroyAll();
    window.STUDY = s;     // Viz and Insights read window.STUDY

    pv.title.textContent = m.study;
    pv.sub.textContent = [cur.kind + " import", m.source, m.market !== "—" ? m.market : "", m.coverage]
      .filter(Boolean).join(" · ");

    var vars = Object.keys(s.vars).map(function (k) { return s.vars[k]; });
    pv.kpis.innerHTML =
      kpi(m.baseN == null ? "—" : m.baseN, "Largest base (n)") +
      kpi(m.varCount, "Variables") +
      kpi(vars.filter(function (v) { return v.multi; }).length, "Multi-response") +
      kpi(vars.filter(function (v) { return v.lowBase || v.n == null; }).length, "Low or unknown base");

    var items = Object.keys(s.vars).map(function (id) { return { id: id }; });
    var pending = [];
    pv.grid.innerHTML = items.map(function (it) {
      var card = Viz.buildCard(it);
      if (!card) return "";
      pending.push(card);
      return '<div class="col-12 ' + (Viz.isWide(it) ? "col-xl-8" : "col-md-6 col-xl-4") +
             ' mb-4" data-card data-key="' + esc(Viz.keyOf(it)) + '">' + card.html + "</div>";
    }).join("");

    pv.root.hidden = false;
    pending.forEach(function (c) { c.draw(pv.grid); });
    Insights.mount(pv.ai, items, { title: "Analysis · " + m.study, delay: 1200, onFinding: focusCard });
    $("pv-save").disabled = false;
    $("pv-save").textContent = "Save to library";
    if (window.feather) feather.replace();
    pv.root.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function closePreview() {
    Viz.destroyAll();
    Insights.unmount(pv.ai);           // a render still pending must not refill a closed preview
    pv.root.hidden = true;
    pv.grid.innerHTML = pv.kpis.innerHTML = "";
    state.current = null;
    window.STUDY = MAIN;
  }

  function focusCard(key) {
    var col = [].filter.call(pv.grid.querySelectorAll("[data-key]"), function (c) {
      return c.getAttribute("data-key") === key;
    })[0];
    if (!col) return;
    col.scrollIntoView({ behavior: "smooth", block: "center" });
    col.classList.remove("is-flash");
    void col.offsetWidth;
    col.classList.add("is-flash");
  }

  $("pv-clear").addEventListener("click", function () {
    closePreview();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* ============================================================ Library */

  function libRead() {
    try { return JSON.parse(localStorage.getItem(LIB_KEY) || "[]"); } catch (e) { return null; }
  }
  function libWrite(list) {
    try { localStorage.setItem(LIB_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  function renderLibrary() {
    var list = libRead(), el = $("library");
    if (list === null) {
      el.innerHTML = '<p class="font-13 text-muted mb-0">This browser does not allow saving here; imports still work.</p>';
      return;
    }
    if (!list.length) {
      el.innerHTML = '<div class="lib-empty"><i data-feather="inbox"></i><p>No studies saved yet.<br>Import one and press <b>Save to library</b>.</p></div>';
      if (window.feather) feather.replace();
      return;
    }
    el.innerHTML = list.map(function (e) {
      return '<div class="lib-item"><span class="lib-name">' + esc(e.study.meta.study) +
        "<small>" + esc(e.kind) + " · " + e.study.meta.varCount + " variables · saved " +
        esc(new Date(e.savedAt).toLocaleDateString()) + "</small></span>" +
        '<button class="btn btn-sm btn-outline-primary rounded-pill" data-open="' + esc(e.id) + '">Open</button>' +
        '<button class="btn btn-sm btn-light rounded-pill" data-del="' + esc(e.id) + '" aria-label="Delete">✕</button></div>';
    }).join("");
  }

  $("library").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var list = libRead() || [];
    if (b.hasAttribute("data-open")) {
      var hit = list.filter(function (x) { return x.id === b.getAttribute("data-open"); })[0];
      if (hit) showPreview({ study: hit.study, kind: hit.kind });
    } else if (b.hasAttribute("data-del")) {
      libWrite(list.filter(function (x) { return x.id !== b.getAttribute("data-del"); }));
      renderLibrary();
    }
  });

  $("pv-save").addEventListener("click", function () {
    var cur = state.current;
    if (!cur) return;
    var list = libRead();
    var ok = list !== null && libWrite([{
      id: "s" + Date.now().toString(36), kind: cur.kind, savedAt: Date.now(), study: cur.study
    }].concat(list));
    this.textContent = ok ? "Saved ✓" : "Could not save here";
    this.disabled = true;
    renderLibrary();
  });

  /* ================================================ Database (mock-up) */

  var ENGINES = {
    postgresql: { name: "PostgreSQL", port: 5432, fields: ["host", "port", "database", "user", "password", "ssl"] },
    bigquery:   { name: "BigQuery", fields: ["project", "dataset", "keyfile"] },
    snowflake:  { name: "Snowflake", fields: ["account", "warehouse", "database", "user", "password"] },
    sqlserver:  { name: "SQL Server", port: 1433, fields: ["host", "port", "database", "user", "password", "ssl"] },
    mysql:      { name: "MySQL", port: 3306, fields: ["host", "port", "database", "user", "password", "ssl"] }
  };
  var FIELD = {
    host:      { label: "Host", ph: "db.company.internal", col: 6, req: true },
    port:      { label: "Port", col: 2, req: true },
    database:  { label: "Database", ph: "research", col: 4, req: true },
    user:      { label: "User", ph: "analyst", col: 6, req: true },
    password:  { label: "Password", type: "password", col: 6, req: true },
    ssl:       { label: "Require SSL", type: "check", col: 12 },
    project:   { label: "Project ID", ph: "my-research-project", col: 6, req: true },
    dataset:   { label: "Dataset", ph: "market_research", col: 6, req: true },
    keyfile:   { label: "Service account key (JSON)", type: "file", col: 12, req: true },
    account:   { label: "Account", ph: "xy12345.us-east-1", col: 6, req: true },
    warehouse: { label: "Warehouse", ph: "ANALYTICS_WH", col: 6, req: true }
  };
  var engine = "postgresql";
  var timers = [];

  function renderEngines() {
    $("engines").innerHTML = Object.keys(ENGINES).map(function (k) {
      return '<button type="button" class="db-engine' + (k === engine ? " is-active" : "") + '" data-engine="' + k + '">' +
        esc(ENGINES[k].name) + "<small>" + (ENGINES[k].port ? "port " + ENGINES[k].port : "cloud") + "</small></button>";
    }).join("");
    $("db-fields").innerHTML = ENGINES[engine].fields.map(function (f) {
      var d = FIELD[f], id = "db-" + f;
      if (d.type === "check") {
        return '<div class="col-' + d.col + '"><div class="form-check"><input class="form-check-input" type="checkbox" id="' + id + '" checked>' +
          '<label class="form-check-label font-13" for="' + id + '">' + d.label + "</label></div></div>";
      }
      var val = f === "port" ? ' value="' + ENGINES[engine].port + '"' : "";
      var type = d.type === "password" ? "password" : d.type === "file" ? "file" : "text";
      return '<div class="col-md-' + d.col + '"><label class="seg-label" for="' + id + '">' + d.label + "</label>" +
        '<input class="form-control" id="' + id + '" type="' + type + '"' + val +
        (d.ph ? ' placeholder="e.g. ' + d.ph + '"' : "") +
        (type === "file" ? ' accept=".json"' : ' autocomplete="' + (type === "password" ? "new-password" : "off") + '"') +
        (d.req ? " data-req" : "") + "></div>";
    }).join("");
  }

  $("engines").addEventListener("click", function (e) {
    var b = e.target.closest("[data-engine]");
    if (!b) return;
    engine = b.getAttribute("data-engine");
    resetDb();
    renderEngines();
  });

  function resetDb() {
    timers.forEach(clearTimeout);
    timers = [];
    $("db-log").innerHTML = "";
    $("db-schema").hidden = true;
    $("db-map").hidden = true;
    $("db-import").disabled = false;   // its re-enable timer was just cleared
  }

  function log(lines, done) {
    var el = $("db-log"), t = 0;
    lines.forEach(function (l) {
      t += l[1] || 450;
      timers.push(setTimeout(function () {
        el.insertAdjacentHTML("beforeend", (el.innerHTML ? "\n" : "") +
          (l[2] ? '<span class="ok">' + esc(l[0]) + "</span>" : esc(l[0])));
      }, t));
    });
    timers.push(setTimeout(done || function () {}, t + 200));
  }

  function target() {
    var get = function (k) { var el = $("db-" + k); return el ? el.value.trim() : ""; };
    if (engine === "bigquery") return "bigquery://" + (get("project") || "project") + "/" + (get("dataset") || "dataset");
    if (engine === "snowflake") return "snowflake://" + (get("account") || "account") + "/" + (get("database") || "db");
    return engine + "://" + (get("host") || "host") + ":" + get("port") + "/" + (get("database") || "db");
  }

  $("db-test").addEventListener("click", function () {
    resetDb();
    var missing = [].filter.call($("db-fields").querySelectorAll("[data-req]"), function (el) {
      return el.type === "file" ? !el.files.length : !el.value.trim();
    }).map(function (el) { return el.previousElementSibling.textContent; });
    if (missing.length) {
      $("db-log").textContent = "✗ Fill in: " + missing.join(", ") + ".";
      return;
    }
    var who = $("db-user") ? $("db-user").value.trim() : "service account";
    log([
      ["$ connect " + target() + "   # simulated, nothing is sent", 200],
      ["→ Resolving host…"],
      ["→ Opening TLS session…"],
      ["→ Authenticating as " + who + "…", 600],
      ["✓ Connected (demo)", 500, true],
      ["→ Reading schema…", 500],
      ["✓ 4 tables found", 400, true]
    ], renderSchema);
  });

  var TABLES = [
    { name: "topline_results", rows: 1284, desc: "Variable / answer / % / base per study", ok: true },
    { name: "studies", rows: 12, desc: "Study catalogue", ok: false },
    { name: "survey_waves", rows: 36, desc: "Fieldwork waves", ok: false },
    { name: "respondents_raw", rows: 48210, desc: "Respondent-level records, not a top-line", ok: false }
  ];

  function renderSchema() {
    $("db-schema").hidden = false;
    $("db-tables").innerHTML = "<thead><tr><th>Table</th><th>Contents</th><th class=\"num\">Rows</th></tr></thead><tbody>" +
      TABLES.map(function (t) {
        return '<tr data-table="' + t.name + '"' + (t.ok ? "" : ' class="text-muted"') + "><td><code>" + t.name + "</code></td>" +
          "<td>" + esc(t.desc) + '</td><td class="num">' + t.rows.toLocaleString("en-US") + "</td></tr>";
      }).join("") + "</tbody>";
    $("db-schema").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  $("db-tables").addEventListener("click", function (e) {
    var tr = e.target.closest("tr[data-table]");
    if (!tr) return;
    var t = TABLES.filter(function (x) { return x.name === tr.getAttribute("data-table"); })[0];
    [].forEach.call(this.querySelectorAll("tr"), function (r) { r.classList.toggle("is-pick", r === tr); });
    if (!t.ok) {
      $("db-map").hidden = true;
      $("db-log").insertAdjacentHTML("beforeend", "\n✗ " + t.name + " is not a top-line table: pick topline_results.");
      return;
    }
    $("db-study").innerHTML = MOCK_STUDIES.map(function (s, i) {
      return '<option value="' + i + '">' + esc(s.name) + "</option>";
    }).join("");
    $("db-cols").innerHTML = "<code>variable_name</code> → Variable · <code>answer_label</code> → Answer · " +
      "<code>pct</code> → % · <code>base_n</code> → Base";
    $("db-map").hidden = false;
  });

  $("db-import").addEventListener("click", function () {
    var s = MOCK_STUDIES[+$("db-study").value];
    var btn = this;
    btn.disabled = true;
    log([
      ["$ SELECT variable_name, answer_label, pct, base_n FROM topline_results", 200],
      ["  WHERE study_id = " + s.id + " ORDER BY var_order, answer_order;", 100],
      ["✓ " + s.rows.length + " rows (demo data)", 700, true]
    ], function () {
      btn.disabled = false;
      var parsed = ToplineImport.fromRows([["Variable", "Answer", "%", "Base"]].concat(s.rows));
      showPreview({
        kind: "Database",
        parsed: parsed,
        study: ToplineImport.toStudy(parsed, { study: s.name, market: s.market, coverage: s.wave,
                                               source: target() + " · topline_results" })
      });
    });
  });

  /* Invented top-lines for the mock database. Nobody was surveyed. */
  function rows(vid, n, pairs) { return pairs.map(function (p) { return [vid, p[0], p[1], n]; }); }
  var MOCK_STUDIES = [
    {
      id: 7, name: "Streaming Services Tracker — Wave 3", market: "Dominican Republic", wave: "Q3 2026",
      rows: [].concat(
        rows("S1. Age group", 1000, [["18-24", 24.5], ["25-34", 29.0], ["35-44", 21.5], ["45-54", 14.0], ["55 or older", 11.0]]),
        rows("Q1. Which kinds of streaming service do you pay for?", 1000, [["Films and series", 68.4], ["Music", 52.1],
          ["Sports", 31.7], ["Local TV channel apps", 22.9], ["Kids' content", 15.3], ["None of these", 12.6]]),
        rows("Q2. Number of paid streaming services", 1000, [["0", 12.6], ["1", 27.4], ["2", 31.0], ["3", 18.5], ["4", 7.5], ["5", 3.0]]),
        rows("Q3. Main reason to subscribe", 874, [["A specific series or film", 34.5], ["Live sports", 18.0],
          ["Price or promotion", 21.5], ["Recommended by family", 14.0], ["Bundled with internet plan", 12.0]]),
        rows("Q4. Preferred plan", 874, [["Cheaper, with adverts", 44.0], ["Full price, no adverts", 41.5], ["Undecided", 14.5]]),
        rows("Q5. Likelihood to cancel a service in the next 3 months", 874, [["1 Very unlikely", 22.0], ["2", 25.5],
          ["3", 24.0], ["4", 17.5], ["5 Very likely", 11.0]])
      )
    },
    {
      id: 11, name: "Radio Audience Pulse — Santiago", market: "Dominican Republic", wave: "Oct 2026",
      rows: [].concat(
        rows("R1. Listened to radio yesterday", 400, [["Yes", 63.5], ["No", 36.5]]),
        rows("R2. Where do you listen to radio?", 254, [["In the car", 58.3], ["At home", 49.6], ["At work", 27.2], ["On the phone", 33.1]]),
        rows("R3. Preferred programme type", 254, [["Music", 46.0], ["News", 24.5], ["Sports", 16.5], ["Talk shows", 13.0]]),
        rows("R4. Hours of radio on an average day", 254, [["0", 4.0], ["1", 31.5], ["2", 29.0], ["3", 18.0], ["4", 10.5], ["5", 7.0]])
      )
    }
  ];

  /* -------------------------------------------------------------- start */

  renderEngines();
  renderLibrary();
  if (window.feather) feather.replace();
})();

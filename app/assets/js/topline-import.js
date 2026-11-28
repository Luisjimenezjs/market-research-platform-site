/* ---------------------------------------------------------------------------
 * topline-import.js - reads a top-line sheet in the browser.
 *
 * The browser twin of tools/import_topline_xlsx.py, with the same rules so the
 * two agree on the same file (tests/topline-import.test.js holds them to it):
 *
 *   - the header row is the first of the first 25 rows carrying Variable,
 *     Answer and % (Base optional; case and column order do not matter);
 *   - a fully blank row is layout and is skipped silently;
 *   - a row missing a variable, an answer or a %, or whose % is not a number,
 *     is skipped and reported with its row number and the reason;
 *   - answers keep the sheet's order (the questionnaire's order);
 *   - % is rounded to one decimal; a missing base is unknown (n = null), never 0.
 *
 * Two browser-only conveniences, both reported as warnings, never silent:
 *   - "59%" is read as 59 (a CSV often carries the sign);
 *   - when every % in the file is between 0 and 1, the sheet was formatted as
 *     Excel percentages, so the values are multiplied by 100.
 *
 * No DOM and no SheetJS in here: the page turns the workbook into rows (arrays
 * of cell values) and hands them to fromRows(), which keeps this testable.
 * ------------------------------------------------------------------------- */

window.ToplineImport = (function () {
  "use strict";

  var WANTED = { "variable": "variable", "answer": "answer", "%": "pct",
                 "percent": "pct", "pct": "pct", "base": "base", "n": "base",
                 "base (n)": "base" };
  var HEADER_LIMIT = 25;
  var LOW_BASE = 30;      // as tools/generate_study_data.py
  var MULTI_SUM = 101.0;
  var CODE_RE = /^([A-Za-z_0-9]+)\.\s*(.+)$/;

  function blank(x) { return x === null || x === undefined || String(x).trim() === ""; }
  function round1(x) { return Math.round(x * 10) / 10; }

  function toNumber(x, stripPct) {
    if (typeof x === "number") return isFinite(x) ? x : NaN;
    var s = String(x).trim();
    if (stripPct) s = s.replace(/%$/, "").trim();
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return NaN;
    return parseFloat(s);
  }

  function findHeader(rows) {
    for (var r = 0; r < Math.min(rows.length, HEADER_LIMIT); r++) {
      var seen = {};
      (rows[r] || []).forEach(function (cell, c) {
        if (blank(cell)) return;
        var key = WANTED[String(cell).trim().toLowerCase()];
        if (key && seen[key] === undefined) seen[key] = c;
      });
      if (seen.variable !== undefined && seen.answer !== undefined && seen.pct !== undefined) {
        return { index: r, cols: seen };
      }
    }
    return null;
  }

  /**
   * rows: array of arrays of cell values, row 0 = sheet row 1.
   * Returns { ok, error?, headerRow, vars, order, answerRows, skipped, warnings }.
   */
  function fromRows(rows) {
    rows = rows || [];
    var head = findHeader(rows);
    if (!head) {
      return { ok: false, error: "No header row found in the first " + HEADER_LIMIT +
               " rows: expected columns Variable / Answer / % (and optionally Base).",
               vars: {}, order: [], skipped: [], warnings: [] };
    }
    var cols = head.cols;
    var vars = {}, order = [], skipped = [], warnings = [], stripped = 0;
    var pending = [];

    for (var r = head.index + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var at = function (k) { var c = cols[k]; return c === undefined ? null : row[c]; };
      var vid = at("variable"), label = at("answer"), p = at("pct"), base = at("base");
      var rowNo = r + 1;

      if (blank(vid) && blank(label) && blank(p)) continue;
      if (blank(vid) || blank(label) || blank(p)) {
        skipped.push({ row: rowNo, reason: "missing variable, answer or %" });
        continue;
      }
      var num = toNumber(p, true);
      if (isNaN(num)) {
        skipped.push({ row: rowNo, reason: "% is not a number: " + JSON.stringify(String(p)) });
        continue;
      }
      if (typeof p === "string" && /%\s*$/.test(p)) stripped++;

      var n = null;
      if (!blank(base)) {
        var b = toNumber(base, false);
        if (isNaN(b)) {
          skipped.push({ row: rowNo, kept: true, reason: "base is not a number: " + JSON.stringify(String(base)) +
                         " (kept the row, base unknown)" });
        } else {
          n = Math.trunc(b);
        }
      }
      pending.push({ vid: String(vid).trim(), label: String(label).trim(), pct: num, n: n });
    }

    if (!pending.length) {
      return { ok: false, error: "The sheet carried no readable rows under its header (row " +
               (head.index + 1) + ").", headerRow: head.index + 1, vars: {}, order: [],
               skipped: skipped, warnings: warnings };
    }

    var fractions = pending.every(function (x) { return x.pct >= 0 && x.pct <= 1; });
    if (fractions) {
      warnings.push("Every % was between 0 and 1, so the sheet looks formatted as Excel percentages: values were multiplied by 100.");
    }
    if (stripped) warnings.push(stripped + " % value(s) carried a % sign, which was removed.");

    pending.forEach(function (x) {
      if (!vars[x.vid]) { vars[x.vid] = { labels: [], values: [], n: null }; order.push(x.vid); }
      vars[x.vid].labels.push(x.label);
      vars[x.vid].values.push(round1(fractions ? x.pct * 100 : x.pct));
      if (x.n) vars[x.vid].n = x.n;     // as the Python tool: a base of 0 is not a base
    });

    var noBase = order.filter(function (k) { return vars[k].n === null; });
    if (noBase.length) warnings.push(noBase.length + " variable(s) with no base, kept as n unknown: " + noBase.slice(0, 5).join(", ") + (noBase.length > 5 ? "…" : ""));
    var thin = order.filter(function (k) { return vars[k].labels.length < 2; });
    if (thin.length) warnings.push(thin.length + " variable(s) with a single answer: " + thin.slice(0, 5).join(", ") + (thin.length > 5 ? "…" : ""));

    return {
      ok: true, headerRow: head.index + 1, vars: vars, order: order,
      answerRows: pending.length, skipped: skipped, warnings: warnings
    };
  }

  function splitCode(vid) {
    var m = CODE_RE.exec(vid);
    return m ? [m[1], m[2]] : [vid, vid];
  }

  /** The parsed sheet in window.STUDY's shape, as generate_study_data.py builds it. */
  function toStudy(parsed, meta) {
    meta = meta || {};
    var variables = {};
    parsed.order.forEach(function (vid) {
      var v = parsed.vars[vid], cs = splitCode(vid);
      var sum = round1(v.values.reduce(function (a, x) { return a + x; }, 0));
      variables[vid] = {
        id: vid, code: cs[0], text: cs[1],
        labels: v.labels.slice(), values: v.values.slice(), n: v.n,
        sum: sum, multi: sum > MULTI_SUM,
        numeric: v.labels.every(function (l) { return /^\d+$/.test(l); }),
        lowBase: v.n !== null && v.n < LOW_BASE,
        battery: null
      };
    });
    var ns = parsed.order.map(function (k) { return parsed.vars[k].n; }).filter(function (n) { return n !== null; });
    return {
      meta: {
        study: meta.study || "Imported study",
        market: meta.market || "—",
        coverage: meta.coverage || "",
        baseN: ns.length ? Math.max.apply(null, ns) : null,
        cities: null,
        source: meta.source || "upload",
        varCount: parsed.order.length,
        lowBase: LOW_BASE,
        multiSum: MULTI_SUM
      },
      vars: variables,
      batteries: {}
    };
  }

  return { fromRows: fromRows, toStudy: toStudy, LOW_BASE: LOW_BASE };
})();

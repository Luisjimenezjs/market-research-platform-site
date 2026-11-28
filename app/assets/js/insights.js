/* ---------------------------------------------------------------------------
 * insights.js - the "Analysis · Powered by AI" panel.
 *
 * DEMONSTRATION MOCK-UP. Despite the badge, no language model is called and the
 * panel makes no network request of any kind: the text is fixed. Every
 * sentence is written by deterministic templates from the distributions in
 * window.STUDY, the same way the standard report's analysis block is written.
 * The panel footer says so, and every figure quoted can be checked against the
 * chart's data table.
 *
 * Top-line rule (AGENTS.md): each distribution is described on its own. No
 * sentence relates one variable to another; where a comparison by segment is
 * the natural next question, the panel points to segment exports in the View
 * Builder instead.
 *
 *   Insights.analyze(items)          -> { summary, findings, caveats, next }   (no DOM)
 *   Insights.panelHtml(result, opts) -> HTML string                            (no DOM)
 *   Insights.mount(el, items, opts)  -> renders with a short "generating" state (DOM)
 *
 * `items` are objective items: { id } for a variable, { b } for a battery, with
 * the optional `t` (title override) and `inferred` flags of objectives.js.
 * ------------------------------------------------------------------------- */

window.Insights = (function () {
  "use strict";

  var MAJORITY = 50;     // above this, a single answer is a majority
  var NEAR_TIE = 5;      // a lead under this many points is called a near tie
  var NONE_RE = /^(none|none of these|i do not|i don't|no one|ninguno)/i;

  function pct(x) { return Viz.pct(x); }
  function pts(x) { return (Math.round(x * 10) / 10).toFixed(1); }
  function q(s) { return "“" + s + "”"; }

  /* ----------------------------------------------------- one item at a time */

  function readVariable(it) {
    var v = STUDY.vars[it.id];
    if (!v || !v.labels.length) return null;
    var r = Viz.ranked(v);
    var top = r[0], second = r[1];
    var lead = r.filter(function (p) { return !NONE_RE.test(p[0]); })[0];
    var f = { key: Viz.keyOf(it), code: v.code || "", title: it.t || v.text, kind: "single",
              strength: lead && !v.lowBase && v.n != null ? lead[1] : null,
              figure: lead ? q(lead[0]) + " at " + pct(lead[1]) : "" };

    if (v.numeric) {
      var w = 0, s = 0;
      v.labels.forEach(function (l, i) { w += Number(l) * v.values[i]; s += v.values[i]; });
      var avg = s ? w / s : 0;
      var two = second ? top[1] + second[1] : top[1];
      f.kind = "numeric";
      f.strength = null;
      f.headline = "Averages " + avg.toFixed(1) + ", with " + q(top[0]) + " the most common answer (" + pct(top[1]) + ")";
      f.detail = second
        ? "The two most common values, " + q(top[0]) + " and " + q(second[0]) + ", hold " + pct(two) + " of the base."
        : "A single value carries the whole base.";
      return f;
    }

    if (v.multi) {
      var wide = v.labels.filter(function (l, i) { return v.values[i] > MAJORITY && !NONE_RE.test(l); }).length;
      var none = null;
      v.labels.forEach(function (l, i) { if (NONE_RE.test(l)) none = [l, v.values[i]]; });
      f.kind = "multi";
      f.headline = q(top[0]) + " has the widest reach, at " + pct(top[1]);
      f.detail = "Respondents chose " + (v.sum / 100).toFixed(1) + " options on average; " +
        (wide === 0 ? "no option reaches" : wide === 1 ? "one option reaches" : wide + " options reach") + " more than half the base.";
      if (none && none[1] >= 20 && none[0] !== top[0]) {
        f.detail += " " + q(none[0]) + " at " + pct(none[1]) + " is a sizeable group outside every option.";
      }
      return f;
    }

    // A rating scale ("1 Not at all" … "5 Very"): read the ends, not a winner.
    var SCALE_RE = /^(\d+)(\s|$)/;
    if (v.labels.length >= 4 && v.labels.every(function (l) { return SCALE_RE.test(l); })) {
      var sw = 0, ss = 0;
      v.labels.forEach(function (l, i) { sw += Number(SCALE_RE.exec(l)[1]) * v.values[i]; ss += v.values[i]; });
      var k = v.labels.length;
      var hiBox = v.values[k - 1] + v.values[k - 2], loBox = v.values[0] + v.values[1];
      f.kind = "scale";
      f.strength = v.lowBase || v.n == null ? null : hiBox;
      f.figure = pct(hiBox) + " in the top two boxes";
      f.headline = pct(hiBox) + " in the top two boxes, against " + pct(loBox) + " in the bottom two";
      f.detail = "Average " + (ss ? sw / ss : 0).toFixed(1) + " on a " + SCALE_RE.exec(v.labels[0])[1] + "–" +
                 SCALE_RE.exec(v.labels[k - 1])[1] + " scale; the most common answer is " + q(top[0]) + " (" + pct(top[1]) + ").";
      return f;
    }

    var gap = second ? top[1] - second[1] : top[1];
    var cover = second ? top[1] + second[1] : top[1];
    if (second && gap < NEAR_TIE) {
      f.kind = "tie";
      f.headline = "Near tie: " + q(top[0]) + " (" + pct(top[1]) + ") and " + q(second[0]) + " (" + pct(second[1]) + ")";
      f.detail = "The lead is " + pts(gap) + " points, too small to name a single winner from a top-line.";
    } else if (top[1] > MAJORITY) {
      f.kind = "majority";
      f.headline = "Clear majority: " + q(top[0]) + " at " + pct(top[1]);
      f.detail = second
        ? q(second[0]) + " follows at " + pct(second[1]) + ", " + pts(gap) + " points behind."
        : "No other answer was given.";
    } else {
      f.kind = "plurality";
      f.headline = q(top[0]) + " leads at " + pct(top[1]) + ", short of a majority";
      f.detail = second
        ? q(second[0]) + " follows " + pts(gap) + " points behind; the top two answers cover " + pct(cover) + " of the base."
        : "It is the only answer the file gives for this question.";
    }
    return f;
  }

  function readBattery(it) {
    var bat = STUDY.batteries[it.b];
    if (!bat || !bat.items.length) return null;
    var f = { key: Viz.keyOf(it), code: bat.id, title: bat.title, kind: bat.mode };

    if (bat.mode === "yesno") {
      var rows = bat.items.map(function (bi) {
        var v = STUDY.vars[bi.id], i = v.labels.indexOf("Yes");
        return [bi.label, i >= 0 ? v.values[i] : 0];
      }).sort(function (a, b) { return b[1] - a[1]; });
      var lo = rows[rows.length - 1];
      f.strength = bat.n < STUDY.meta.lowBase ? null : rows[0][1];
      f.figure = q(rows[0][0]) + " at " + pct(rows[0][1]) + " Yes";
      f.headline = q(rows[0][0]) + " leads at " + pct(rows[0][1]) + " Yes";
      f.detail = q(lo[0]) + " is lowest at " + pct(lo[1]) + ", a spread of " +
                 pts(rows[0][1] - lo[1]) + " points across " + rows.length + " items.";
      return f;
    }

    if (bat.mode === "scale") {
      var hi = bat.labels.slice(-2);   // the scale runs low -> high
      var t2b = bat.items.map(function (bi) {
        var v = STUDY.vars[bi.id], s = 0;
        hi.forEach(function (l) { var i = v.labels.indexOf(l); if (i >= 0) s += v.values[i]; });
        return [bi.label, s];
      }).sort(function (a, b) { return b[1] - a[1]; });
      var worst = t2b[t2b.length - 1];
      f.strength = bat.n < STUDY.meta.lowBase ? null : t2b[0][1];
      f.figure = q(t2b[0][0]) + " with " + pct(t2b[0][1]) + " in the top two boxes";
      f.headline = q(t2b[0][0]) + " scores highest, " + pct(t2b[0][1]) + " in the top two boxes";
      f.detail = q(worst[0]) + " scores lowest at " + pct(worst[1]) + ". Top two boxes = " +
                 hi.map(q).join(" + ") + ".";
      return f;
    }

    // stacked: which answer leads most often across the items
    var leads = {}, order = [];
    var perItem = bat.items.map(function (bi) {
      var top = Viz.ranked(STUDY.vars[bi.id])[0];
      if (!leads[top[0]]) { leads[top[0]] = 0; order.push(top[0]); }
      leads[top[0]]++;
      return [bi.label, top[0], top[1]];
    });
    order.sort(function (a, b) { return leads[b] - leads[a]; });
    var best = perItem.slice().sort(function (a, b) { return b[2] - a[2]; })[0];
    var real = perItem.filter(function (p) { return !NONE_RE.test(p[1]); })
                      .sort(function (a, b) { return b[2] - a[2]; })[0];
    f.strength = real && bat.n >= STUDY.meta.lowBase ? real[2] : null;
    f.figure = real ? q(real[1]) + " for " + q(real[0]) + " at " + pct(real[2]) : "";
    f.headline = q(order[0]) + " is the leading answer in " + leads[order[0]] + " of " + perItem.length + " items";
    f.detail = "Strongest: " + q(best[0]) + " — " + q(best[1]) + " at " + pct(best[2]) + ".";
    return f;
  }

  function caveatsFor(it) {
    var out = [];
    if (it.b) {
      var bat = STUDY.batteries[it.b];
      if (bat && bat.n != null && bat.n < STUDY.meta.lowBase) {
        out.push(bat.id + ": base of " + bat.n + " is under " + STUDY.meta.lowBase + " — indicative only.");
      }
      return out;
    }
    var v = STUDY.vars[it.id];
    if (!v) return out;
    var c = v.code || v.id;
    if (v.n == null) out.push(c + ": the file gives no base, so the size behind these percentages is unknown.");
    else if (v.lowBase) out.push(c + ": base of " + v.n + " is under " + STUDY.meta.lowBase + " — indicative only, not projectable.");
    if (v.multi) out.push(c + ": multi-response, totals " + pct(v.sum) + "; percentages do not add to 100.");
    if (it.inferred) out.push(c + ": the title was inferred from the answer options, not taken from the questionnaire.");
    return out;
  }

  /* ---------------------------------------------------------- whole panel */

  function analyze(items) {
    var findings = [], caveats = [];
    (items || []).forEach(function (it) {
      var f = it.b ? readBattery(it) : readVariable(it);
      if (f) findings.push(f);
      caveats = caveats.concat(caveatsFor(it));
    });

    var summary = [];
    if (!findings.length) return { summary: summary, findings: findings, caveats: caveats, next: [] };

    var bases = items.map(function (it) {
      return it.b ? (STUDY.batteries[it.b] || {}).n : (STUDY.vars[it.id] || {}).n;
    }).filter(function (n) { return n != null; });
    var maxN = bases.length ? Math.max.apply(null, bases) : null;

    summary.push("This view covers " + findings.length + (findings.length === 1 ? " chart" : " charts") +
      (maxN != null ? " on a base of up to " + maxN + " respondents" : "") + ".");

    var ranked = findings.filter(function (f) { return f.strength != null; })
                         .sort(function (a, b) { return b.strength - a.strength; });
    if (ranked.length) {
      var s = ranked[0];
      summary.push("The standout figure is " + s.figure + " (" + (s.code ? s.code + ", " : "") + s.title + ").");
    }

    var maj = findings.filter(function (f) { return f.kind === "majority"; });
    var ties = findings.filter(function (f) { return f.kind === "tie"; });
    if (maj.length || ties.length) {
      var parts = [];
      if (maj.length) parts.push(maj.length + (maj.length === 1 ? " question has" : " questions have") + " a clear majority answer");
      if (ties.length) parts.push(ties.length + (maj.length ? "" : (ties.length === 1 ? " question" : " questions")) +
        (ties.length === 1 ? " is" : " are") + " a near tie (" +
        ties.map(function (f) { return f.code; }).join(", ") + ")");
      summary.push(parts.join("; ") + ".");
    }

    var next = [];
    var focus = ties[0] || ranked[0] || findings[0];
    next.push("Compare segments for " + (focus.code || q(focus.title)) +
      " in the View Builder: load one export per segment and read the distributions side by side. " +
      "A top-line cannot be cross-tabulated.");
    var low = items.filter(function (it) {
      var v = it.id && STUDY.vars[it.id];
      return v && (v.lowBase || v.n == null);
    });
    if (low.length) {
      next.push("Before quoting " + low.map(function (it) { return STUDY.vars[it.id].code || it.id; }).join(", ") +
        ", ask for a larger base: the current one is too small or unknown.");
    }
    next.push("Add this view to the Standard Report to share the reading with the charts.");

    return { summary: summary, findings: findings, caveats: caveats, next: next };
  }

  /* ---------------------------------------------------------------- HTML */

  var esc = function (s) { return Viz.esc(s); };

  function panelHtml(res, opts) {
    opts = opts || {};
    if (!res.findings.length) return "";
    var title = opts.title || "Analysis";
    return '' +
      '<section class="ai-panel" aria-label="' + esc(title) + '">' +
        '<header class="ai-head">' +
          '<span class="ai-spark" aria-hidden="true">✦</span>' +
          '<h3>' + esc(title) + "</h3>" +
          '<span class="ai-badge">Powered by AI</span>' +
          '<span class="ai-tools">' +
            '<button type="button" class="ai-btn" data-ai="copy">Copy</button>' +
          "</span>" +
        "</header>" +
        '<div class="ai-body">' +
          '<div class="ai-summary">' + res.summary.map(function (s) { return "<p>" + esc(s) + "</p>"; }).join("") + "</div>" +
          '<div class="ai-cols">' +
            '<div class="ai-col">' +
              "<h4>Key findings</h4>" +
              '<ol class="ai-findings">' +
              res.findings.map(function (f) {
                return '<li><button type="button" class="ai-finding" data-key="' + esc(f.key) + '">' +
                  (f.code ? '<span class="viz-code">' + esc(f.code) + "</span>" : "") +
                  '<span class="ai-f-text"><strong>' + esc(f.headline) + "</strong>" +
                  '<span class="ai-f-detail">' + esc(f.detail) + "</span></span>" +
                "</button></li>";
              }).join("") +
              "</ol>" +
            "</div>" +
            '<div class="ai-col ai-side">' +
              (res.caveats.length
                ? "<h4>Read with care</h4><ul class=\"ai-list ai-caveats\">" +
                  res.caveats.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul>"
                : "") +
              "<h4>Suggested next steps</h4><ul class=\"ai-list\">" +
                res.next.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul>" +
            "</div>" +
          "</div>" +
        "</div>" +
        '<footer class="ai-foot">Demonstration: this analysis is written from the figures on screen. ' +
          "Every percentage can be checked against the chart's data table.</footer>" +
      "</section>";
  }

  function skeletonHtml(opts) {
    var title = (opts && opts.title) || "Analysis";
    return '<section class="ai-panel is-loading" aria-busy="true">' +
      '<header class="ai-head"><span class="ai-spark" aria-hidden="true">✦</span><h3>' + esc(title) + "</h3>" +
      '<span class="ai-badge">Powered by AI</span></header>' +
      '<div class="ai-body"><p class="ai-status">Analyzing the charts…</p>' +
      '<div class="ai-skel" style="width:92%"></div><div class="ai-skel" style="width:78%"></div>' +
      '<div class="ai-skel" style="width:85%"></div><div class="ai-skel" style="width:60%"></div></div></section>';
  }

  function plainText(res) {
    return ["ANALYSIS (Powered by AI — demonstration)", ""]
      .concat(res.summary, ["", "Key findings:"])
      .concat(res.findings.map(function (f, i) {
        return (i + 1) + ". " + (f.code ? "[" + f.code + "] " : "") + f.headline + ". " + f.detail;
      }))
      .concat(res.caveats.length ? ["", "Read with care:"].concat(res.caveats.map(function (c) { return "- " + c; })) : [])
      .concat(["", "Suggested next steps:"], res.next.map(function (c) { return "- " + c; }))
      .join("\n");
  }

  /**
   * Renders the panel into `el` after a short generating state.
   * opts: { title, delay (ms), onFinding(key) }
   */
  function mount(el, items, opts) {
    opts = opts || {};
    var token = {};
    el._aiToken = token;
    var res = analyze(items);
    if (!res.findings.length) { el.innerHTML = ""; return; }

    function render() {
      if (el._aiToken !== token) return;   // a newer mount replaced this one
      el.innerHTML = panelHtml(res, opts);
      var panel = el.firstChild;
      panel.classList.add("is-revealed");
      panel.addEventListener("click", function (e) {
        var fb = e.target.closest(".ai-finding");
        if (fb && opts.onFinding) { opts.onFinding(fb.getAttribute("data-key")); return; }
        var b = e.target.closest("[data-ai]");
        if (!b) return;
        var txt = plainText(res);
        var say = function (t) { b.textContent = t; setTimeout(function () { b.textContent = "Copy"; }, 1400); };
        var done = function () { say("Copied"); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(done, function () { say("Copy failed"); });
        } else { say("Copy failed"); }
      });
    }

    el.innerHTML = skeletonHtml(opts);
    setTimeout(render, opts.delay == null ? 900 : opts.delay);
  }

  /** Cancels a pending render and empties the panel. */
  function unmount(el) { el._aiToken = {}; el.innerHTML = ""; }

  return { analyze: analyze, panelHtml: panelHtml, plainText: plainText, mount: mount, unmount: unmount };
})();

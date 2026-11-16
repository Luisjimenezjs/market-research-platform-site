/* ---------------------------------------------------------------------------
 * objectives.js - the research-objective map.
 *
 * This is the only file to touch in order to reorganize the study.
 * Each objective holds a list of `items`:
 *     { v: "P1" }            -> a single variable (by short code or exact id)
 *     { b: "P3" }            -> a whole battery (defined in data.js)
 *     { v: "F2", t: "City" } -> `t` overrides the displayed title
 *
 * A title marked `inferred: true` is one the export does not carry: it was
 * deduced from the answer options, and the interface shows it as unverified.
 * Check those against the questionnaire and correct them here.
 * ------------------------------------------------------------------------- */

window.OBJECTIVES = [
  {
    id: "profile",
    title: "Audience Profile",
    subtitle: "Who the respondents are: age and where they live",
    icon: "users",
    items: [
      { v: "F1" },
      { v: "F2", t: "City", inferred: true }
    ]
  },
  {
    id: "screens",
    title: "Television & Streaming",
    subtitle: "Which screens are used, for how long, and where each kind of content is watched",
    icon: "tv",
    items: [
      { v: "P1" },
      { v: "P2", chart: "column" },
      { b: "P3" }
    ]
  },
  {
    id: "audio",
    title: "Audio & Radio",
    subtitle: "When and on what people listen",
    icon: "radio",
    items: [
      { v: "P4" },
      { b: "P5" }
    ]
  },
  {
    id: "advertising",
    title: "Advertising & Trust",
    subtitle: "Appetite for advertising by medium, who is trusted, and why subscriptions end",
    icon: "layers",
    items: [
      { b: "P6" },
      { v: "P7" },
      { v: "P8" }
    ]
  }
];

/* --------------------------------------------------------------------------
 * Resolution: items are declared by short code (P1, F2...) or by exact id,
 * which avoids transcribing long question wording into this file by hand.
 * ------------------------------------------------------------------------ */
(function () {
  var byCode = {};
  Object.keys(window.STUDY.vars).forEach(function (id) {
    var c = window.STUDY.vars[id].code;
    if (c && !byCode[c]) byCode[c] = id;
  });

  window.resolveVar = function (ref) {
    if (window.STUDY.vars[ref]) return ref;
    var up = String(ref).toUpperCase();
    return byCode[up] || null;
  };

  // Reverse index: variable id -> the objective that owns it.
  var owner = {};
  window.OBJECTIVES.forEach(function (obj, i) {
    obj.num = i + 1;
    obj.items.forEach(function (it) {
      if (it.b) {
        var bat = window.STUDY.batteries[it.b];
        if (!bat) { console.warn("Battery not found:", it.b); return; }
        bat.items.forEach(function (bi) { owner[bi.id] = obj.id; });
      } else {
        var id = window.resolveVar(it.v);
        if (!id) { console.warn("Variable not found:", it.v); return; }
        it.id = id;
        owner[id] = obj.id;
      }
    });
  });

  var orphans = Object.keys(window.STUDY.vars).filter(function (id) { return !owner[id]; });
  if (orphans.length) console.warn("Variables with no objective:", orphans);
})();

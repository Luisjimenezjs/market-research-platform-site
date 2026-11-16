/* ---------------------------------------------------------------------------
 * kprototypes.js — K-prototypes clustering (Huang, 1997), in the browser.
 *
 * No DOM here: segmentation.js draws, this file only computes, so the tests run
 * the same file the screen ships.
 *
 * A dataset is { vars: [...], rows: [...] } as in window.RESPONDENTS: each var
 * has `id` and `type` ("numeric" | "categorical", the latter with `labels`), and
 * each row holds a value for every var id.
 *
 *   distance(row, prototype) = Σ (z_row − z_proto)²  +  γ · (categorical mismatches)
 *
 * Numeric variables are standardized over the sample first, so a 0-6 scale and a
 * 1-5 scale weigh the same. A prototype holds the mean of each numeric variable
 * and the mode of each categorical one. With only categorical variables this is
 * k-modes; with only numeric ones, k-means.
 * ------------------------------------------------------------------------- */

window.KProto = (function () {
  "use strict";

  var DEFAULTS = { k: 3, gamma: 0.5, seed: 7, starts: 10, maxIter: 100 };

  // Naming thresholds (see the segmentation spec: names come from the numbers).
  var LIFT_MIN = 1.3;     // the answer is this many times more common than in the sample
  var SHARE_MIN = 0.40;   // ...and held by at least this share of the cluster
  var Z_MIN = 0.5;        // a numeric mean this many SDs away from the sample mean
  var MAX_TRAITS = 3;
  var SMALL_N = 10;       // under this, a cluster is too small to describe

  /** mulberry32: a small seeded generator, so a run can be repeated exactly. */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Splits the chosen variables by type and encodes the rows as numbers. */
  function prepare(data, ids) {
    var byId = {};
    data.vars.forEach(function (v) { byId[v.id] = v; });
    var num = [], cat = [];
    ids.forEach(function (id) {
      var v = byId[id];
      if (!v) throw new Error("unknown variable: " + id);
      (v.type === "numeric" ? num : cat).push(v);
    });
    if (!num.length && !cat.length) throw new Error("no variables selected");

    var n = data.rows.length;
    var stats = num.map(function (v) {
      var m = 0, s = 0;
      data.rows.forEach(function (r) { m += +r[v.id]; });
      m /= n;
      data.rows.forEach(function (r) { s += Math.pow(+r[v.id] - m, 2); });
      return { mean: m, sd: Math.sqrt(s / n) };
    });

    var X = data.rows.map(function (r) {
      return num.map(function (v, j) {
        var sd = stats[j].sd;
        return sd > 0 ? (+r[v.id] - stats[j].mean) / sd : 0;
      });
    });
    var C = data.rows.map(function (r) {
      return cat.map(function (v) {
        var i = v.labels.indexOf(r[v.id]);
        if (i < 0) throw new Error(v.id + ": answer not in labels: " + r[v.id]);
        return i;
      });
    });
    return { num: num, cat: cat, stats: stats, X: X, C: C, n: n };
  }

  function distance(P, i, proto, gamma) {
    var d = 0, x = P.X[i], c = P.C[i];
    for (var j = 0; j < x.length; j++) d += (x[j] - proto.x[j]) * (x[j] - proto.x[j]);
    for (var m = 0; m < c.length; m++) if (c[m] !== proto.c[m]) d += gamma;
    return d;
  }

  function protoOf(P, i) { return { x: P.X[i].slice(), c: P.C[i].slice() }; }

  /** Mean of each numeric column and mode of each categorical one (ties: first label). */
  function update(P, members) {
    var x = P.num.map(function (_, j) {
      var s = 0;
      members.forEach(function (i) { s += P.X[i][j]; });
      return s / members.length;
    });
    var c = P.cat.map(function (v, m) {
      var counts = v.labels.map(function () { return 0; });
      members.forEach(function (i) { counts[P.C[i][m]]++; });
      var best = 0;
      for (var l = 1; l < counts.length; l++) if (counts[l] > counts[best]) best = l;
      return best;
    });
    return { x: x, c: c };
  }

  function onePass(P, k, gamma, rand, maxIter) {
    // k distinct records as the starting prototypes
    var idx = [];
    for (var i = 0; i < P.n; i++) idx.push(i);
    for (var s = P.n - 1; s > 0; s--) {
      var t = Math.floor(rand() * (s + 1));
      var tmp = idx[s]; idx[s] = idx[t]; idx[t] = tmp;
    }
    var protos = idx.slice(0, k).map(function (r) { return protoOf(P, r); });
    var assign = new Array(P.n).fill(-1);
    var iter = 0, changed = true;

    while (changed && iter < maxIter) {
      iter++;
      changed = false;
      for (var r = 0; r < P.n; r++) {
        var best = 0, bd = Infinity;
        for (var q = 0; q < k; q++) {
          var d = distance(P, r, protos[q], gamma);
          if (d < bd) { bd = d; best = q; }
        }
        if (assign[r] !== best) { assign[r] = best; changed = true; }
      }
      var members = protos.map(function () { return []; });
      assign.forEach(function (q, r2) { members[q].push(r2); });

      // An empty cluster takes the record farthest from its own prototype.
      members.forEach(function (mem, q) {
        if (mem.length) return;
        var far = -1, fd = -1;
        assign.forEach(function (q2, r2) {
          if (members[q2].length < 2) return;
          var d2 = distance(P, r2, protos[q2], gamma);
          if (d2 > fd) { fd = d2; far = r2; }
        });
        var from = members[assign[far]];
        from.splice(from.indexOf(far), 1);
        mem.push(far);
        assign[far] = q;
        changed = true;
      });

      protos = members.map(function (mem) { return update(P, mem); });
    }

    var cost = 0;
    assign.forEach(function (q, r3) { cost += distance(P, r3, protos[q], gamma); });
    return { assign: assign, protos: protos, cost: cost, iterations: iter };
  }

  /**
   * Runs K-prototypes. opts: { vars: [ids], k, gamma, seed, starts, maxIter }.
   * Returns the best of `starts` runs (lowest cost).
   */
  function run(data, opts) {
    var o = {};
    Object.keys(DEFAULTS).forEach(function (key) {
      o[key] = opts[key] !== undefined ? opts[key] : DEFAULTS[key];
    });
    var P = prepare(data, opts.vars);
    if (!(o.k >= 1 && o.k <= P.n)) throw new Error("k must be between 1 and n");

    var rand = rng(o.seed), best = null;
    for (var s = 0; s < o.starts; s++) {
      var res = onePass(P, o.k, o.gamma, rand, o.maxIter);
      if (!best || res.cost < best.cost - 1e-9) best = res;
    }
    var sizes = best.protos.map(function () { return 0; });
    best.assign.forEach(function (q) { sizes[q]++; });

    return {
      k: o.k, gamma: o.gamma, seed: o.seed, n: P.n,
      vars: opts.vars.slice(),
      assign: best.assign, sizes: sizes,
      cost: best.cost, iterations: best.iterations,
      prepared: P
    };
  }

  /** Total cost for each k, with everything else held fixed. */
  function costCurve(data, opts, ks) {
    return ks.map(function (k) {
      var o = Object.assign({}, opts, { k: k });
      return { k: k, cost: run(data, o).cost };
    });
  }

  /** Each cluster read against the whole sample, and named by template. */
  function profile(data, result) {
    var P = result.prepared, n = P.n;
    var sample = {
      num: P.num.map(function (v, j) { return P.stats[j].mean; }),
      cat: P.cat.map(function (v, m) {
        var counts = v.labels.map(function () { return 0; });
        P.C.forEach(function (c) { counts[c[m]]++; });
        return counts.map(function (x) { return x / n; });
      })
    };

    return result.sizes.map(function (size, q) {
      var mem = [];
      result.assign.forEach(function (a, i) { if (a === q) mem.push(i); });

      var numeric = P.num.map(function (v, j) {
        var mean = 0;
        mem.forEach(function (i) { mean += +data.rows[i][v.id]; });
        mean = mem.length ? mean / mem.length : NaN;
        var sd = P.stats[j].sd;
        return { v: v, mean: mean, sampleMean: sample.num[j],
                 z: sd > 0 ? (mean - sample.num[j]) / sd : 0 };
      });

      var categorical = P.cat.map(function (v, m) {
        var counts = v.labels.map(function () { return 0; });
        mem.forEach(function (i) { counts[P.C[i][m]]++; });
        var mode = 0;
        for (var l = 1; l < counts.length; l++) if (counts[l] > counts[mode]) mode = l;
        var share = mem.length ? counts[mode] / mem.length : 0;
        var sampleShare = sample.cat[m][mode];
        return { v: v, mode: v.labels[mode], share: share, sampleShare: sampleShare,
                 lift: sampleShare > 0 ? share / sampleShare : 0 };
      });

      return {
        index: q, n: size, share: size / n, small: size < SMALL_N,
        numeric: numeric, categorical: categorical,
        traits: traits(numeric, categorical)
      };
    }).map(function (c) {
      c.name = "Cluster " + (c.index + 1) + " · " +
        (c.traits.length ? c.traits.map(function (t) { return t.text; }).join(" · ")
                         : "close to the sample average");
      return c;
    });
  }

  /** The traits a cluster is named by, strongest first. */
  function traits(numeric, categorical) {
    var out = [];
    categorical.forEach(function (c) {
      var yesNo = c.v.labels.length === 2 && c.v.labels[0] === "Yes";
      if (yesNo && c.mode !== "Yes") return;               // "not Podcasts" names nothing
      if (c.lift >= LIFT_MIN && c.share >= SHARE_MIN) {
        out.push({ score: c.lift - 1, source: c,
                   text: yesNo ? (c.v.short || c.v.text) : (c.v.prefix || "") + c.mode });
      }
    });
    numeric.forEach(function (x) {
      if (Math.abs(x.z) >= Z_MIN) {
        var word = x.z > 0 ? (x.v.hi || "high " + (x.v.short || x.v.text))
                           : (x.v.lo || "low " + (x.v.short || x.v.text));
        out.push({ score: Math.abs(x.z), source: x, text: word });
      }
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, MAX_TRAITS);
  }

  return {
    DEFAULTS: DEFAULTS, SMALL_N: SMALL_N,
    LIFT_MIN: LIFT_MIN, SHARE_MIN: SHARE_MIN, Z_MIN: Z_MIN,
    rng: rng, prepare: prepare, run: run, costCurve: costCurve, profile: profile
  };
})();

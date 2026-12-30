// Works out a recipe from example pictures. With a before/after pair each colour is compared directly;
// with one picture the "before" is a guess (neutral greys, normal contrast and colour), so the answer is rougher.
'use strict';
const Match = (() => {
  const med = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
  const data = cv => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  function shrink(cv, box, W, H) { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(cv, box[0] * cv.width, box[1] * cv.height, (box[2] - box[0]) * cv.width, (box[3] - box[1]) * cv.height, 0, 0, W, H); return c; }

  // Finds the picture inside a screenshot. Pair: the area that changed. Single: the area that is not page background.
  const span = (f, min) => { let best = [0, f.length], len = 0, s = -1, gap = 0; const cut = Math.max(...f) * min;
    for (let i = 0; i <= f.length; i++) { if (i < f.length && f[i] > cut) { if (s < 0) s = i; gap = 0; } else if (s >= 0 && (++gap > 3 || i === f.length)) { const e = i - gap + 1; if (e - s > len) { len = e - s; best = [s, e]; } s = -1; gap = 0; } } return best; };
  function find(a, b) {
    const W = 160, H = Math.max(8, Math.round(W * a.height / a.width)), A = data(shrink(a, [0, 0, 1, 1], W, H)), B = b && data(shrink(b, [0, 0, 1, 1], W, H)), m = new Uint8Array(W * H);
    if (B) for (let i = 0; i < W * H; i++) m[i] = Math.max(Math.abs(A[i * 4] - B[i * 4]), Math.abs(A[i * 4 + 1] - B[i * 4 + 1]), Math.abs(A[i * 4 + 2] - B[i * 4 + 2])) > 7;
    else {
      const n = new Map(); for (let i = 0; i < W * H; i++) { const k = (A[i * 4] >> 4) << 8 | (A[i * 4 + 1] >> 4) << 4 | A[i * 4 + 2] >> 4; n.set(k, (n.get(k) || 0) + 1); }
      const [k, c] = [...n].sort((x, y) => y[1] - x[1])[0]; if (c < W * H * .12) return [0, 0, 1, 1];
      const g = [(k >> 8) * 16 + 8, (k >> 4 & 15) * 16 + 8, (k & 15) * 16 + 8]; for (let i = 0; i < W * H; i++) m[i] = Math.max(...g.map((v, q) => Math.abs(A[i * 4 + q] - v))) > 22;
    }
    const rows = Array.from({ length: H }, (_, y) => { let s = 0; for (let x = 0; x < W; x++) s += m[y * W + x]; return s; }), [y0, y1] = span(rows, .45);
    const cols = Array.from({ length: W }, (_, x) => { let s = 0; for (let y = y0; y < y1; y++) s += m[y * W + x]; return s; }), [x0, x1] = span(cols, .3);
    if ((x1 - x0) * (y1 - y0) < W * H * .06) return [0, 0, 1, 1];
    const p = b ? .4 : .8; return [(x0 + (x0 ? p : 0)) / W, (y0 + (y0 ? p : 0)) / H, (x1 - (x1 < W ? p : 0)) / W, (y1 - (y1 < H ? p : 0)) / H];
  }

  // Same colour before -> its usual colour after. Grouping hides text, buttons and small misalignment.
  function group(src, dst, n) {
    const bins = new Map();
    for (let i = 0; i < n; i++) { const r = src[i * 3], g = src[i * 3 + 1], b = src[i * 3 + 2], k = (r * 15.99 | 0) << 8 | (g * 15.99 | 0) << 4 | b * 15.99 | 0; let e = bins.get(k); if (!e) bins.set(k, e = []); e.push(i); }
    const l = [...bins.values()].filter(e => e.length >= Math.max(3, n / 20000)).sort((a, b) => b.length - a.length).slice(0, 360), pts = [], to = [], w = [];
    for (const e of l) { for (let c = 0; c < 3; c++) pts.push(med(e.map(i => src[i * 3 + c]))); to.push(Film.toLab(...[0, 1, 2].map(c => med(e.map(i => dst[i * 3 + c]))))); w.push(Math.sqrt(e.length)); }
    return { pts, to, w, all: w.reduce((a, b) => a + b, 0) };
  }
  function alike(s, d, n) { // correlation of brightness, pixel by pixel
    let a = 0, b = 0, aa = 0, bb = 0, ab = 0; for (let i = 0; i < n; i++) { const x = s[i * 3] + 2 * s[i * 3 + 1] + s[i * 3 + 2], y = d[i * 3] + 2 * d[i * 3 + 1] + d[i * 3 + 2]; a += x; b += y; aa += x * x; bb += y * y; ab += x * y; }
    return (n * ab - a * b) / Math.sqrt((n * aa - a * a) * (n * bb - b * b) + 1e-9);
  }
  const flat = (d, n) => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = d[i * 4 + c] / 255; return o; };
  function pair(a, b, box) {
    const w = (box[2] - box[0]) * a.width, h = (box[3] - box[1]) * a.height, k = Math.min(1, 360 / Math.max(w, h)), W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k));
    const s = flat(data(shrink(a, box, W, H)), W * H), d = flat(data(shrink(b, box, W, H)), W * H), g = group(s, d, W * H); g.alike = alike(s, d, W * H); return g;
  }
  // The guessed "before": greys made neutral at each brightness, full range of tones, usual amount of colour.
  function alone(b, box) {
    const w = (box[2] - box[0]) * b.width, h = (box[3] - box[1]) * b.height, k = Math.min(1, 300 / Math.max(w, h)), W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k)), n = W * H, dst = flat(data(shrink(b, box, W, H)), n), src = new Float32Array(n * 3);
    const lab = []; for (let i = 0; i < n; i++) lab.push(Film.toLab(dst[i * 3], dst[i * 3 + 1], dst[i * 3 + 2]));
    const Ls = lab.map(v => v[0]).sort((x, y) => x - y), q = p => Ls[Math.min(n - 1, p * n | 0)], lo = q(.01), hi = q(.99), cs = lab.map(v => Math.hypot(v[1], v[2])).sort((x, y) => x - y), cm = cs[n >> 1];
    const zone = [0, 1, 2].map(z => { const s = lab.filter(v => (v[0] - lo) / (hi - lo + 1e-6) * 3 >= z && (v[0] - lo) / (hi - lo + 1e-6) * 3 < z + 1.01 && Math.hypot(v[1], v[2]) < .05); return s.length > n * .01 ? [1, 2].map(c => med(s.map(v => v[c])) * .8 * Math.min(1, s.length / n / .08)) : null; }), any = zone.find(Boolean) || [0, 0], Z = zone.map(z => z || any);
    const a0 = Math.min(lo, .12), b0 = Math.max(hi, .96); const sat = Math.max(.95, Math.min(1.35, .085 / (cs[n * .75 | 0] + .01)));
    for (let i = 0; i < n; i++) { const [L, x, y] = lab[i], t = Math.max(0, Math.min(1, (L - lo) / (hi - lo + 1e-6))), p = t * 2, j = Math.min(1, p | 0), u = p - j, N = [0, 1].map(c => Z[j][c] + (Z[j + 1][c] - Z[j][c]) * u), c = Film.unLab(a0 * .5 + lo * .5 + t * ((b0 * .5 + hi * .5) - (a0 * .5 + lo * .5)), (x - N[0]) * sat, (y - N[1]) * sat); for (let q2 = 0; q2 < 3; q2++) src[i * 3 + q2] = c[q2]; }
    const g = group(src, dst, n); g.mono = cs[n * .9 | 0] < .02 || cs[n * .9 | 0] < .06 && med(lab.map(v => Math.hypot(v[1] - med0(lab, 1), v[2] - med0(lab, 2)))) < .008; return g;
  }
  let memo = new WeakMap(); const med0 = (l, c) => { let m = memo.get(l); if (!m) memo.set(l, m = {}); return m[c] ??= med(l.map(v => v[c])); };

  function score(g, r) {
    const o = Film.lut(r, 0, {}, g.pts).data; let s = 0;
    for (let i = 0; i < g.to.length; i++) { const v = Film.toLab(o[i * 4], o[i * 4 + 1], o[i * 4 + 2]), t = g.to[i], d = Math.hypot(v[0] - t[0], (v[1] - t[1]) * 1.6, (v[2] - t[2]) * 1.6); s += g.w[i] * (d < .05 ? d * d / .1 : d - .025); }
    return s / g.all;
  }
  // Mean colour distance in percent (0 = same)
  function off(g, r) { const o = Film.lut(r, 0, {}, g.pts).data; let s = 0; for (let i = 0; i < g.to.length; i++) { const v = Film.toLab(o[i * 4], o[i * 4 + 1], o[i * 4 + 2]), t = g.to[i]; s += g.w[i] * Math.hypot(v[0] - t[0], v[1] - t[1], v[2] - t[2]); } return s / g.all * 100; }
  const raw = g => { let s = 0; for (let i = 0; i < g.to.length; i++) { const v = Film.toLab(...g.pts.slice(i * 3, i * 3 + 3)), t = g.to[i]; s += g.w[i] * Math.hypot(v[0] - t[0], v[1] - t[1], v[2] - t[2]); } return s / g.all * 100; };
  const steps = k => { const [a, b, s] = Film.NUM[k], l = []; for (let v = a; v <= b + 1e-9; v += s) l.push(k === 'exp' ? Math.round(v * 3) / 3 : +v.toFixed(1)); return l; };
  // What recipe values cannot explain is learned per hue band, only where the picture has that hue.
  function refine(g, r) {
    if (Film.isMono(r)) return r; let fix = new Array(24).fill(0), size = [8, .16, .04]; const max = Film.FIXMAX;
    const cost = f => { let p = 0; f.forEach((v, i) => { p += (v / max[i % 3]) ** 2; }); return score(g, { ...r, fix: f }) + .0009 * p; }; let best = cost(fix);
    for (let n = 0; n < 7; n++) { for (let turn = 0; turn < 3; turn++) for (let i = 0; i < 24; i++) for (const d of [-1, 1]) { const f = [...fix]; f[i] = Math.max(-max[i % 3], Math.min(max[i % 3], f[i] + d * size[i % 3])); const c = cost(f); if (c < best - 1e-8) { best = c; fix = f; } } size = size.map(v => v / 1.8); }
    fix = fix.map((v, i) => +v.toFixed([1, 3, 4][i % 3])); return fix.some(Boolean) ? { ...r, fix } : r;
  }
  async function fit(g, { rough = false, signal, on } = {}) {
    const mono = g.mono ?? g.to.every((t, i) => g.w[i] / g.all < .0005 || Math.hypot(t[1], t[2]) < .035), sims = Film.ENUM.sim.filter(s => !!Film.SIMS[s].mono === !!mono), lam = rough ? .001 : .00012;
    const keys = mono ? ['exp', 'highlight', 'shadow', 'dr', 'monoWC', 'monoMG'] : ['exp', 'wbR', 'wbB', 'highlight', 'shadow', 'color', 'dr', 'cce', 'ccb'].filter(k => !rough || k !== 'exp'), vals = Object.fromEntries(keys.map(k => [k, k === 'dr' ? ['Auto', 'DR200', 'DR400'] : Film.NUM[k] ? steps(k) : Film.ENUM[k]]));
    const cost = r => { let p = 0; for (const k of keys) p += Film.NUM[k] ? Math.abs(r[k]) / Film.NUM[k][1] : vals[k].indexOf(r[k]) * .4; return score(g, r) + lam * p; };
    const climb = (r, best, rounds) => {
      for (let n = 0; n < rounds; n++) { const was = best;
        for (const k of keys) { const l = vals[k], at = l.indexOf(r[k]), set = n && l.length > 7 ? l.slice(Math.max(0, at - 3), at + 4) : l; let bv = r[k]; for (const v of set) { if (v === r[k]) continue; const c = cost({ ...r, [k]: v }); if (c < best) { best = c; bv = v; } } r = { ...r, [k]: bv }; }
        for (const [x, y] of mono ? [['highlight', 'shadow']] : [['wbR', 'wbB'], ['highlight', 'shadow'], ...(rough ? [] : [['exp', 'highlight'], ['exp', 'shadow']]), ['color', 'wbB']]) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { if (!i && !j) continue; const X = vals[x][vals[x].indexOf(r[x]) + i], Y = vals[y][vals[y].indexOf(r[y]) + j]; if (X === undefined || Y === undefined) continue; const t = { ...r, [x]: X, [y]: Y }, c = cost(t); if (c < best) { best = c; r = t; } }
        if (was - best < 1e-6) break; }
      return [best, r]; };
    const l = [];
    for (const [i, sim] of sims.entries()) { if (signal?.aborted) throw { code: 'cancelled' }; on?.(i / sims.length); await new Promise(s => setTimeout(s)); for (const exp of rough ? [0] : [0, 2 / 3, -2 / 3]) { const r = { ...Film.BASE, sim, exp }; l.push(climb(r, cost(r), 3)); } }
    l.sort((a, b) => a[0] - b[0]); const top = l.filter((x, i) => l.findIndex(y => y[1].sim === x[1].sim) === i).slice(0, 3).map(([c, r]) => climb(r, c, 6)).sort((a, b) => a[0] - b[0]);
    const out = top.map(([, r]) => { const plain = off(g, r), x = rough ? r : refine(g, r), o = off(g, x); return plain - o > .3 ? { recipe: x, off: o, plain } : { recipe: r, off: plain, plain }; });
    return { before: raw(g), all: rough ? out : out.sort((a, b) => a.plain - b.plain) }; // the one plain recipe values explain best comes first
  }
  return { find, pair, alone, fit, off };
})();

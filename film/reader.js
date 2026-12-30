// Reads recipe settings out of text, or out of a screenshot with on-device OCR (Tesseract, in ocr/).
'use strict';
const Reader = (() => {
  // Order matters: the specific names come before the short ones they contain.
  const LABELS = [
    ['ccb', /colou?r (?:chrome )?(?:fx|effect)[ -]*blue|(?:chrome )?fx blue|chrome blue/],
    ['cce', /colou?r chrome(?: effects?| fx)?|colou?r (?:fx|effects?)|chrome effects?/],
    ['mono', /mono(?:chromatic|chrome)? colou?r/],
    ['grainSize', /grain size/], ['grain', /grain(?: effects?)?(?: roughness)?/],
    ['sim', /film ?sim(?:ulation)?s?(?: mode)?|simulation|base film/],
    ['wbs', /(?:white balance|w\/?b)\.? ?(?:shift|fine ?tune)/], ['wb', /white balance|w\/?b\b/],
    ['drp', /(?:d|dynamic)[ -]?range priority|dr priority/], ['dr', /dynamic range|d[ -]?range/],
    ['tone', /tone curve/], ['highlight', /high ?lights?(?: tone)?/], ['shadow', /shadows?(?: tone)?/],
    ['nr', /(?:high )?[i1l][s5][o0] n\.?r\.?|noise reduction|\bnr\b/], ['sharpness', /sharp(?:ness|ening)?/], ['clarity', /clarity/],
    ['iso', /[i1l][s5][o0]\b/], ['ev', /exposure(?: comp(?:ensation)?\.?)?|\bev\b/],
    ['color', /colou?r(?: saturation)?|saturation/], ['red', /red/], ['blue', /blue/],
    ['other', /(?:built-?in )?flash|aperture|shutter(?: speed)?|total|lens|camera|by/],
  ].map(([f, r]) => [f, new RegExp(r.source, 'gi')]);
  const NUMS = ['highlight', 'shadow', 'color', 'sharpness', 'nr', 'clarity'];
  const RANGE = { highlight: [-2, 4], shadow: [-2, 4], color: [-4, 4], sharpness: [-4, 4], nr: [-4, 4], clarity: [-5, 5] };
  const tidy = s => String(s).replace(/[−–—‒﹣－]/g, '-').replace(/[＋]/g, '+').replace(/[：]/g, ':').replace(/[|¦]/g, ' ').replace(/\s+/g, ' ').trim();
  const level = s => /\bstrong\b/i.test(s) ? 'Strong' : /\bweak\b/i.test(s) ? 'Weak' : /\b(?:off|none|0ff|no)\b/i.test(s) ? 'Off' : null;

  function number(s, f) {
    s = tidy(s).replace(/^[:=\s.]+/, '').replace(/^([+-]?) ?[©oOQ@]\b/, '$10').replace(/^©/, '0');
    const m = /^([+-]?) ?(\d)(?:[.,](\d))?(?![\d/])/.exec(s); if (!m) return null;
    const v = +(m[2] + '.' + (m[3] || 0)) * (m[1] === '-' ? -1 : 1), [a, b] = RANGE[f];
    return v < a || v > b ? null : { [f]: v, unsure: !m[1] && v ? [f] : [] }; // a bare "4" may have lost its minus sign
  }
  function shift(s) {
    const o = {}, n = '([+-]? ?\\d)';
    let m = new RegExp('\\bR(?:ed)?[ :=]*' + n + '[ ,/&]*B(?:lue)?[ :=]*' + n, 'i').exec(s);
    if (!m) m = new RegExp(n + ' ?R(?:ed)?\\b[ ,/&and]*' + n + ' ?B(?:lue)?\\b', 'i').exec(s);
    if (m) { o.wbR = +m[1].replace(' ', ''); o.wbB = +m[2].replace(' ', ''); }
    return m ? o : null;
  }
  function wb(s) {
    s = tidy(s); const o = shift(s) || {}; let m;
    if ((m = /\b([2-9]\d{3}|10000)\s?k?\b/i.exec(s))) { o.wb = 'Kelvin'; o.kelvin = +m[1]; }
    else if (/white priority/i.test(s)) o.wb = 'Auto White Priority'; else if (/ambien/i.test(s)) o.wb = 'Auto Ambience Priority';
    else if (/\bauto|awb/i.test(s)) o.wb = 'Auto'; else if (/daylight|sunny|\bfine\b/i.test(s)) o.wb = 'Daylight'; else if (/shade|cloudy/i.test(s)) o.wb = 'Shade';
    else if ((m = /fluor\w*(?: light)?[ -]*([123])?/i.exec(s))) o.wb = 'Fluorescent ' + (m[1] || 1); else if (/incandescent|tungsten/i.test(s)) o.wb = 'Incandescent'; else if (/underwater/i.test(s)) o.wb = 'Underwater';
    return Object.keys(o).length ? o : null;
  }
  // The text beside or under a label -> fields, or null when it is not a value for that label
  function value(f, s) {
    s = tidy(s).replace(/^[:=\s]+/, ''); if (!s) return null;
    if (NUMS.includes(f)) return number(s, f);
    if (f === 'sim') { const w = s.split(/ {3,}|[,;(]/)[0]; if (w.length > 34) return null; const v = Film.simOf(w) || Film.simOf(w.split(' ').slice(0, 2).join(' ')) || Film.simOf(w.split(' ')[0]); return v && { sim: v }; }
    if (f === 'cce' || f === 'ccb') { const v = level(s); return v && { [f]: v }; }
    if (f === 'grain') { const v = level(s), z = /\blarge\b/i.test(s) ? 'Large' : /\bsmall\b/i.test(s) ? 'Small' : ''; return v || z ? { ...(v && { grain: v }), ...(z && { grainSize: z }) } : null; }
    if (f === 'grainSize') return /large/i.test(s) ? { grainSize: 'Large' } : /small/i.test(s) ? { grainSize: 'Small' } : null;
    if (f === 'wb') return wb(s); if (f === 'wbs') return shift(s);
    if (f === 'dr') { const m = /\b(?:dr ?)?([124])[0oO©]{2}\b%?/i.exec(s); return m ? { dr: 'DR' + m[1] + '00' } : /auto/i.test(s) ? { dr: 'Auto' } : null; }
    if (f === 'drp') { const v = level(s) || (/auto/i.test(s) ? 'Auto' : null); return v && { drp: v }; }
    if (f === 'tone') { const h = /\bH\w*[ :]*([+-]? ?\d(?:\.\d)?)/i.exec(s), d = /\bS\w*[ :]*([+-]? ?\d(?:\.\d)?)/i.exec(s); return h || d ? { ...(h && { highlight: +h[1].replace(' ', '') }), ...(d && { shadow: +d[1].replace(' ', '') }) } : null; }
    if (f === 'mono') { const m = s.match(/[+-]? ?\d{1,2}/g); return m ? { monoWC: +m[0].replace(' ', ''), ...(m[1] && { monoMG: +m[1].replace(' ', '') }) } : null; }
    if (f === 'red' || f === 'blue') { const m = /^([+-]? ?\d)\b/.exec(s); if (m) return { [f === 'red' ? 'wbR' : 'wbB']: +m[1].replace(' ', '') }; const v = f === 'blue' && level(s); return v ? { ccb: v } : null; }
    if (f === 'iso' || f === 'ev') return /\d|auto|^a\b/i.test(s) && s.length < 60 ? { [f]: s } : null;
    return null;
  }
  // Labels in one line. A label starts the line, follows a wide gap or another label, or is followed by ":".
  function labels(line) {
    const used = [], out = [];
    for (const [f, re] of LABELS) { re.lastIndex = 0; let m; while ((m = re.exec(line))) {
      const a = m.index, b = a + m[0].length; if (used.some(u => a < u[1] && b > u[0])) continue;
      if (/[a-z]/i.test(line[a - 1] || '') || /[a-z]/i.test(line[b] || '')) continue; used.push([a, b]); out.push({ f, a, b }); } }
    out.sort((x, y) => x.a - y.a); let last = null;
    return out.filter(l => { const pre = line.slice(last ? last.b : 0, l.a);
      const ok = /^\s*:/.test(line.slice(l.b)) || !/[a-z0-9]/i.test(pre) || /(?:\t|\s{3,})\W*$/.test(pre); if (ok) last = l; return ok; });
  }
  const need = f => f === 'red' ? 'wbR' : f === 'tone' ? 'highlight' : f === 'wbs' ? 'wbR' : f === 'mono' ? 'monoWC' : f;
  const merge = (r, v) => { const u = v.unsure || []; for (const k in v) if (k !== 'unsure' && !(k in r.o)) { r.o[k] = v[k]; if (u.includes(k)) r.unsure.add(k); } };

  function parse(text, r = { o: {}, unsure: new Set() }) {
    let wait = [];
    for (const raw of String(text).replace(/[−–—]/g, '-').split(/\r?\n/)) {
      const line = raw.replace(/ {3,}/g, '\t').trim(); if (!line) continue; const ls = labels(line);
      const rest = v => { // a line with only values feeds the labels that are still waiting
        const i = wait.findIndex(w => value(w.f, v)); if (i >= 0) { merge(r, value(wait[i].f, v)); wait.splice(i, 1); } };
      if (!ls.length) { for (const p of line.split('\t')) rest(p); wait = wait.filter(w => w.n++ < 8); continue; }
      ls.forEach((l, i) => { const s = line.slice(l.b, ls[i + 1]?.a), v = value(l.f, s); if (v) merge(r, v); else if (l.f !== 'other') wait.push({ f: l.f, n: 0 }); });
    }
    const t = tidy(text); let m;
    if (!r.o.dr && (m = /\bDR ?([124])00\b/i.exec(t))) r.o.dr = 'DR' + m[1] + '00';
    if (!('wbR' in r.o) && (m = shift(t))) merge(r, m);
    if (!r.o.sim) for (const s of String(text).split(/\r?\n/)) if (/^\W*(classic (chrome|neg\w*)|nostalgic neg\w*|velvia|provia|astia|acros|eterna|reala|pro neg)/i.test(s)) { r.o.sim = Film.simOf(s.trim()) || undefined; if (r.o.sim) break; delete r.o.sim; }
    return r;
  }
  const SKIP = /fuji|recipe|follow|shorts|instagram|reels|subscribe|suggested|settings|^x-?(?:100|t|e|pro|s|m)[ -]?\w* ?\w*$|[@:]|^\W*\d/i;
  const pack = r => ({ ...r.o, seen: Object.keys(r.o), unsure: [...r.unsure] });
  function fromText(text) {
    const r = parse(text), first = String(text).split(/\r?\n/).map(s => s.trim()).find(s => /[a-zก-๙]{3}/i.test(s));
    if (first && first.length < 41 && !SKIP.test(first) && !labels(first).length && !Film.simOf(first)) r.o.name = first;
    return pack(r);
  }

  // ---------- OCR ----------
  let worker = null;
  function engine(onLoad) {
    return worker ||= (async () => {
      onLoad?.(); if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = () => no(new Error('load')); document.head.append(s); });
      const at = f => new URL('ocr/' + f, document.baseURI).href;
      return Tesseract.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' });
    })().catch(e => { worker = null; throw e; });
  }
  async function ocr(w, cv, psm) {
    await w.setParameters({ tessedit_pageseg_mode: String(psm) });
    const d = (await w.recognize(cv, {}, { text: true, blocks: true })).data;
    const lines = (d.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => l.words.filter(x => x.text.trim()).map(x => ({ t: x.text, ...x.bbox }))).filter(l => l.length);
    return { text: d.text, lines };
  }
  // One value, cut out, enlarged, and turned into dark text on white
  function cut(src, x0, y0, x1, y1, h) {
    x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); x1 = Math.min(src.width, x1 | 0); y1 = Math.min(src.height, y1 | 0); if (x1 - x0 < 8 || y1 - y0 < 8) return null;
    const k = Math.min(6, Math.max(1.5, 42 / h)), pad = 24, c = document.createElement('canvas'); c.width = (x1 - x0) * k + pad * 2; c.height = (y1 - y0) * k + pad * 2;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, x0, y0, x1 - x0, y1 - y0, pad, pad, c.width - pad * 2, c.height - pad * 2);
    const im = x.getImageData(pad, pad, c.width - pad * 2, c.height - pad * 2), d = im.data, hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) hist[d[i] = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10 | 0]++;
    const q = f => { let n = 0; for (let i = 0; i < 256; i++) if ((n += hist[i]) >= f * d.length / 4) return i; return 255; }, lo = q(.005), hi = q(.995), inv = q(.5) < (lo + hi) / 2, s = 255 / Math.max(30, hi - lo);
    for (let i = 0; i < d.length; i += 4) { let v = Math.max(0, Math.min(255, (d[i] - lo) * s)); if (inv) v = 255 - v; d[i] = d[i + 1] = d[i + 2] = v; }
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.putImageData(im, pad, pad); return c;
  }
  const CORE = ['sim', 'wb', 'highlight', 'shadow', 'color', 'sharpness', 'nr', 'grain', 'cce', 'clarity', 'dr'];
  function turn(src, deg) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d');
    x.translate(c.width / 2, c.height / 2); x.rotate(deg * Math.PI / 180); x.imageSmoothingQuality = 'high'; x.drawImage(src, -c.width / 2, -c.height / 2); return c;
  }
  async function fromImage(cv, { onLoad, signal } = {}) {
    const w = await engine(onLoad), r = { o: {}, unsure: new Set() }, found = new Map(), passes = [], probe = { o: {}, unsure: new Set() };
    const stop = () => { if (signal?.aborted) throw { code: 'cancelled' }; };
    const scan = async (img, psm) => {
      stop(); const p = await ocr(w, img, psm); passes.push(p); parse(p.text, probe);
      for (const line of p.lines) {
        let s = '', at = []; line.forEach((x, i) => { const g = i ? x.x0 - line[i - 1].x1 : 0; s += i ? (g > 1.3 * (x.y1 - x.y0) ? '\t' : ' ') : ''; at.push(s.length); s += x.t; });
        const ls = labels(s); ls.forEach((l, i) => {
          if (l.f === 'other') return; const ws = line.filter((x, j) => at[j] < l.b && at[j] + x.t.length > l.a); if (!ws.length) return;
          const box = { x0: Math.min(...ws.map(x => x.x0)), y0: Math.min(...ws.map(x => x.y0)), x1: Math.max(...ws.map(x => x.x1)), y1: Math.max(...ws.map(x => x.y1)) };
          const inline = s.slice(l.b, ls[i + 1]?.a), after = line.filter((x, j) => at[j] >= l.b && at[j] < (ls[i + 1]?.a ?? 1e9)).at(-1);
          const e = found.get(l.f) || []; e.push({ box, inline, colon: /^\s*:/.test(inline), end: after?.x1, words: p.lines.flat(), img }); found.set(l.f, e); });
      }
    };
    await scan(cv, 3); await scan(cv, 11);
    // too little found: the page may be tilted, so read it again turned a few degrees
    for (const a of [3, -3, 7, -7]) { if (CORE.filter(k => k in probe.o).length >= 7) break; await scan(turn(cv, a), 3); }
    for (const [f, list] of found) {
      const got = []; const push = (s, by) => { const v = value(f, s); if (v) got.push({ v, by }); return v; };
      for (const e of list) {
        const { box: b } = e, h = b.y1 - b.y0, wide = b.x1 - b.x0;
        if (push(e.inline, 'in')) continue;
        const under = e.words.filter(x => x.y0 >= b.y1 - h * .3 && x.y0 < b.y1 + h * 2.6 && x.x1 > b.x0 - h * 2 && x.x0 < b.x1 + h * 2).sort((p, q) => p.x0 - q.x0);
        push(under.map(x => x.t).join(' '), 'under');
      }
      const num = NUMS.includes(f) || f === 'tone' || f === 'red' || f === 'blue', weak = !got.length || (num && got.every(g => g.v.unsure?.length)) || new Set(got.map(g => JSON.stringify(g.v))).size > 1;
      if (weak) { // look closer: right of the label, then below it
        for (const e of list.slice(0, 2)) {
          stop(); const { box: b } = e, h = b.y1 - b.y0, tries = [[b.x1 + h * .1, b.y0 - h * .5, Math.max(e.end || 0, b.x1 + h * 9) + h, b.y1 + h * .5, 'in2'], [b.x0 - h * 2.2, b.y1 + h * .12, b.x1 + h * 2.2, b.y1 + h * 2.7, 'under2']];
          if (!e.colon && !value(f, e.inline)) tries.reverse(); let ok = false;
          for (const [x0, y0, x1, y1, by] of tries) { const c = cut(e.img, x0, y0, x1, y1, h * 1.3); if (!c) continue; const t = (await ocr(w, c, by === 'in2' ? 7 : 6)).text; if (window.OCRLOG) console.log(f, by, JSON.stringify(t)); if (push(t, by)) { ok = true; break; } }
          if (ok) break;
        }
      }
      if (!got.length) continue; const best = got.filter(g => !g.v.unsure?.length).at(weak ? -1 : 0) || got.at(-1); merge(r, best.v);
      if (new Set(got.map(g => JSON.stringify({ ...g.v, unsure: 0 }))).size > 1) for (const k in best.v) if (k !== 'unsure') r.unsure.add(k);
    }
    for (const p of passes) parse(p.text, r);
    // the biggest line above the first label is most likely the recipe's title
    const top = Math.min(...[...found.values()].flat().map(e => e.box.y0)), size = l => { const a = l.map(x => x.y1 - x.y0).sort((p, q) => p - q); return a[a.length >> 1]; };
    const title = passes.flatMap(p => p.lines).filter(l => l[0].y1 < top && top - l[0].y1 < cv.height * .2).map(l => [l.map(x => x.t).join(' ').replace(/^\W+|\W+$/g, ''), size(l)])
      .filter(([s]) => s.length > 3 && s.length < 41 && /^[a-z][a-z0-9 '&.-]+$/i.test(s) && !SKIP.test(s) && s.split(' ').some(q => q.length > 3)).sort((p, q) => q[1] - p[1])[0];
    if (title && Object.keys(r.o).length > 4) r.o.name = title[0] === title[0].toUpperCase() ? title[0].toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : title[0];
    return pack(r);
  }
  return { fromText, fromImage };
})();

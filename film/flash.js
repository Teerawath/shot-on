// Flash look: finds what the flash should hit, on the device. Uses MediaPipe (in flash/, version 0.10.21 on purpose: later ones report usage to Google).
// The light itself is in engine.js (lit). A mask is a small grey canvas: white = near the camera, lit by the flash.
'use strict';
const Flash = (() => {
  const EDGE = 640; let lib = null, files = null; const made = {};
  const at = f => new URL('flash/' + f, document.baseURI).href;
  async function tool(kind) {
    if (made[kind]) return made[kind];
    lib ||= await import(at('vision_bundle.mjs')); files ||= { wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') };
    const o = { baseOptions: { modelAssetPath: at(kind + '.tflite'), delegate: 'CPU' }, canvas: document.createElement('canvas'), outputConfidenceMasks: true, outputCategoryMask: false };
    return made[kind] = await (kind === 'person' ? lib.ImageSegmenter.createFromOptions(files, { ...o, runningMode: 'IMAGE' }) : lib.InteractiveSegmenter.createFromOptions(files, o));
  }
  const close = () => { for (const k in made) { try { made[k].close(); } catch {} delete made[k]; } };
  const sized = (im, edge) => { const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, edge / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c; };
  const grey = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = new Float32Array(c.width * c.height); for (let i = 0; i < g.length; i++) g[i] = (.2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2]) / 255; return g; };
  function blur(a, w, h, r) { // box average, edges shortened
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = 0; x < Math.min(r, w); x++) { s += a[y * w + x]; n++; } for (let x = 0; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; n++; } if (x - r > 0) { s -= a[y * w + x - r - 1]; n--; } t[y * w + x] = s / n; } }
    for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { s += t[y * w + x]; n++; } for (let y = 0; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r > 0) { s -= t[(y - r - 1) * w + x]; n--; } o[y * w + x] = s / n; } }
    return o;
  }
  function snap(g, m, w, h) { // guided filter: pulls the mask's edge onto the picture's own edges
    const r = Math.max(2, Math.round(Math.max(w, h) / 110)), mul = (a, b) => a.map((v, i) => v * b[i]), G = blur(g, w, h, r), M = blur(m, w, h, r), GG = blur(mul(g, g), w, h, r), GM = blur(mul(g, m), w, h, r);
    const a = G.map((v, i) => (GM[i] - v * M[i]) / (GG[i] - v * v + 3e-3)), b = M.map((v, i) => v - a[i] * G[i]), A = blur(a, w, h, r), B = blur(b, w, h, r);
    return g.map((v, i) => { const t = Math.max(0, Math.min(1, (A[i] * v + B[i] - .2) / .65)); return t * t * (3 - 2 * t); });
  }
  const read = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, a = new Float32Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255; return a; };
  function paint(a, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }), d = x.createImageData(w, h); for (let i = 0; i < a.length; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = a[i] * 255; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0); return c; }
  async function run(kind, im, spot) {
    const s = await tool(kind), pic = sized(im, 1024), r = spot ? s.segment(pic, { keypoint: spot }) : s.segment(pic), all = r.confidenceMasks, k = all[all.length - 1], mw = k.width, mh = k.height;
    const raw = paint(k.getAsFloat32Array(), mw, mh); r.close?.(); const g = sized(pic, EDGE), c = document.createElement('canvas'); c.width = g.width; c.height = g.height; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(raw, 0, 0, c.width, c.height);
    return { a: snap(grey(g), read(c), c.width, c.height), w: c.width, h: c.height };
  }
  const people = async im => { const m = await run('person', im); return paint(m.a, m.w, m.h); };
  // Adds the thing at the tapped spot, or takes it away if the flash already hits it.
  async function tap(im, mask, spot) {
    const m = await run('touch', im, spot), old = mask ? read(sized(mask, EDGE)) : new Float32Array(m.a.length), on = old[Math.min(m.h - 1, Math.floor(spot.y * m.h)) * m.w + Math.min(m.w - 1, Math.floor(spot.x * m.w))] > .5;
    return paint(m.a.map((v, i) => on ? Math.min(old[i], 1 - v) : Math.max(old[i], v)), m.w, m.h);
  }
  // Turns a mask into what the shader needs: red = where the flash lands, green = stops of light / 4, worked out from how dark that part of
  // the subject is, so a face in shadow gets a lot and something already bright gets little. null when nothing is selected.
  function light(im, mask) {
    const src = sized(im, EDGE), w = src.width, h = src.height, m0 = document.createElement('canvas'); m0.width = w; m0.height = h; m0.getContext('2d').drawImage(mask, 0, 0, w, h);
    const a = read(m0), y = grey(src).map(v => v ** 2.2); let sum = 0; for (const v of a) sum += v; if (sum < a.length * .002) return null;
    const r = Math.round(Math.max(w, h) / 9), core = a.map(v => v > .9 ? v : 0), wide = (v, n) => blur(blur(v, w, h, n), w, h, n), M = wide(core, r), Y = wide(core.map((v, i) => v * Math.log(Math.max(.002, y[i]))), r), near = blur(a, w, h, 3);
    const ev = new Float32Array(a.length), on = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const l = Math.max(.002, M[i] > 1e-4 ? Math.exp(Y[i] / M[i]) : .1), t = Math.max(.45 * l ** .28, l); ev[i] = Math.max(.6, Math.min(3.9, Math.log2(t * (1 - l) / (l * (1 - t)))));
      // along the outline, bright pixels next to a dark subject are background showing through: keep the flash off them
      const edge = Math.max(0, Math.min(1, (.9 - near[i]) / .3)), over = Math.max(0, Math.min(1, (y[i] / l - 9) / 14)); on[i] = a[i] * (1 - edge * over);
    }
    const c = paint(on, w, h), x = c.getContext('2d'), d = x.getImageData(0, 0, w, h); for (let i = 0; i < ev.length; i++) d.data[i * 4 + 1] = ev[i] / 4 * 255; x.putImageData(d, 0, 0); return c;
  }
  return { people, tap, light, close };
})();

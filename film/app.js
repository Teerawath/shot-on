'use strict';
{
const $ = i => document.getElementById(i);
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };
const touch = matchMedia('(pointer:coarse)').matches, MAXPX = touch ? 12.6e6 : 24e6;

const STOCK = Object.keys(Film.SIMS).map(s => ({ ...Film.BASE, id: 'stock:' + s, name: s, sim: s }));
const FRAMES = { none: tr('ไม่มีกรอบ'), bar: tr('แถบ Shot on'), border: tr('ขอบขาว'), polaroid: tr('โพลารอยด์'), over: tr('ตัวหนังสือบนภาพ'), card: tr('การ์ดสูตร') };
const S = { sel: 'stock:Classic Neg.', tab: 'rec', view: 'lib', strength: 100, ev: 0, warm: 0, tint: 0, frame: 'bar', dark: false, cam: '', all: true, ...store.get('film-ui', {}) };
// First visit only. Values read from posts by @mericpando and @clubderetro.
const START = [
  { id: 'start-golden', at: 2, name: 'Golden Memory', sim: 'Classic Chrome', wb: 'Kelvin', kelvin: 5600, wbR: 5, wbB: -6, dr: 'DR400', highlight: -1, shadow: 2, color: 2, sharpness: -2, nr: -4, clarity: -4, grain: 'Weak', grainSize: 'Large', cce: 'Strong', ccb: 'Weak', notes: 'Warm - Soft - Everyday\nจาก @mericpando' },
  { id: 'start-retro', at: 1, name: 'Club De Retro CC', sim: 'Classic Chrome', highlight: -1, shadow: -1, cce: 'Strong', iso: 'Auto', notes: 'FUJIFILM X100VI, แฟลชในตัว M 1/1\nจาก @clubderetro' },
];
function load() { const l = store.get('film-recipes', null); return Array.isArray(l) ? l.filter(x => x && x.id) : START; }
let mine = load().map(clean), draft = null, queue = [], photoExif = {}, showSrc = false;
// Open photos. Each keeps its own film and sliders; with S.all on, every change goes to all of them.
let P = [], cur = 0, pid = 0;
const targets = () => S.all ? P : P[cur] ? [P[cur]] : [];
function wear(id) { S.sel = id; S.mod = null; for (const p of targets()) { p.sel = id; p.mod = null; } keep(); }
// mod: recipe values changed at the moment of shooting, on top of the stored recipe
const setOf = p => ({ sel: p.sel, mod: p.mod || null, strength: p.strength, ev: p.ev, warm: p.warm, tint: p.tint, flash: p.flash || 0, fbg: p.fbg ?? 70 });
const byId = id => mine.find(r => r.id === id) || STOCK.find(r => r.id === id);
const withMod = (id, m) => { const b = byId(id) || STOCK[0]; return m ? { ...b, ...m } : b; };
const current = () => draft || withMod(S.sel, S.mod);
const keep = () => store.set('film-ui', { sel: S.sel, tab: S.tab, view: S.view, frame: S.frame, dark: S.dark, cam: S.cam, all: S.all });
function clean(o) { return { ...Film.norm(o), id: String(o.id), at: +o.at || 0, shot: typeof o.shot === 'string' ? o.shot : '' }; }

let tt, tEnd;
function toast(msg, act, fn, end) {
  clearTimeout(tt); tEnd?.(); tEnd = end; const b = $('toast').lastElementChild;
  $('toast').firstElementChild.textContent = msg; b.textContent = act || tr('ปิด');
  b.onclick = () => { clearTimeout(tt); $('toast').hidden = true; const e = tEnd; tEnd = null; fn ? fn() : e?.(); };
  $('toast').hidden = false; tt = setTimeout(() => { $('toast').hidden = true; const e = tEnd; tEnd = null; e?.(); }, 6500);
}

// ---------- photo ----------
let big, small;
try { big = new Film.Renderer(); small = new Film.Renderer(); } catch { $('stage').prepend(el('p', { className: 'warn', textContent: tr('เบราว์เซอร์นี้ไม่รองรับ WebGL2 จึงแต่งภาพไม่ได้ ลองอัปเดตเบราว์เซอร์หรือเปิดด้วยเครื่องอื่น') })); }
async function decode(blob) {
  const u = URL.createObjectURL(blob), i = new Image(); i.src = u;
  // not img.decode(): Safari refuses some large photos there that it can still draw
  try { await new Promise((ok, no) => { i.onload = ok; i.onerror = no; }); if (!i.naturalWidth) throw new Error('empty'); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 20000); }
}
function fit(im, edge, area = Infinity) {
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, edge / Math.max(w, h), Math.sqrt(area / (w * h)));
  const c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
}
const toBlob = (c, q = .95) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('encode')), 'image/jpeg', q));
function readExif(buf) {
  const d = new DataView(buf), o = {}; if (d.byteLength < 12 || d.getUint16(0) !== 0xffd8) return o;
  for (let p = 2; p + 4 < d.byteLength;) {
    const m = d.getUint16(p); if ((m & 0xff00) !== 0xff00 || m === 0xffda) break;
    if (m === 0xffe1 && d.getUint32(p + 4) === 0x45786966) {
      const t = p + 10, le = d.getUint16(t) === 0x4949, u16 = a => d.getUint16(a, le), u32 = a => d.getUint32(a, le);
      const ifd = a => { for (let i = 0, n = u16(a); i < n; i++) {
        const e = a + 2 + i * 12, tag = u16(e), ty = u16(e + 2), n2 = u32(e + 4), at = t + u32(e + 8);
        const str = () => { let s = ''; const b = n2 > 4 ? at : e + 8; for (let j = 0; j < n2 && j < 80; j++) { const c = d.getUint8(b + j); if (!c) break; s += String.fromCharCode(c); } return s.trim(); };
        if (tag === 0x10f) o.make = str(); else if (tag === 0x110) o.model = str(); else if (tag === 0x8769) ifd(at);
        else if (tag === 0x829a) o.t = u32(at) / u32(at + 4); else if (tag === 0x829d) o.f = u32(at) / u32(at + 4);
        else if (tag === 0x8827) o.iso = ty === 3 ? u16(e + 8) : u32(e + 8); else if (tag === 0xa405) o.mm = u16(e + 8);
      } };
      try { ifd(t + u32(t + 4)); } catch {} break;
    }
    p += 2 + d.getUint16(p + 2);
  }
  return o;
}
const camName = (exif = photoExif) => S.cam || (exif.model ? (/fuji|sony|nikon|canon|ricoh|leica|panasonic/i.test(exif.make || '') && !exif.model.toLowerCase().includes(exif.make.toLowerCase().split(' ')[0]) ? exif.make + ' ' : '') + exif.model : '');
const shotLine = (exif = photoExif) => [exif.mm && exif.mm + 'mm', exif.f && 'f/' + +exif.f.toFixed(1), exif.t && (exif.t < .4 ? '1/' + Math.round(1 / exif.t) : +exif.t.toFixed(1)) + 's', exif.iso && 'ISO ' + exif.iso].filter(Boolean).join('  ');

const idb = (mode, f) => new Promise(ok => { try { const q = indexedDB.open('filmlab', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onerror = () => ok(); q.onsuccess = () => { try { const r = f(q.result.transaction('p', mode).objectStore('p')); r.onsuccess = () => ok(r.result); r.onerror = () => ok(); } catch { ok(); } }; } catch { ok(); } });
const remember = () => putIdb('last', P.filter(p => p.key).map(p => ({ key: p.key, name: p.name, set: setOf(p) })));
// Pictures are stored as bytes: Safari cannot keep Blobs in IndexedDB in every mode.
const pack = async b => ({ buf: await b.arrayBuffer(), type: b.type });
const unpack = x => x instanceof Blob ? x : x?.buf ? new Blob([x.buf], { type: x.type || 'image/jpeg' }) : null;
const putIdb = (k, v) => idb('readwrite', s => s.put(v, k));
let adding = Promise.resolve(), showN = 0, remT = 0;
// items: [{blob, name?, set?, sample?}]
function addPhotos(items) {
  return adding = adding.then(async () => {
    let bad = 0, first = -1;
    for (const [i, it] of items.entries()) {
      if (items.length > 1) $('now').textContent = tr('กำลังเปิดรูป {0} จาก {1}…', i + 1, items.length);
      try {
        const sm = fit(await decode(it.blob), 400), exif = await it.blob.slice(0, 262144).arrayBuffer().then(readExif).catch(() => ({}));
        if (!it.sample) P = P.filter(p => !p.sample);
        const key = it.sample ? '' : it.key || 'ph:' + Date.now() + '-' + pid; if (key && !it.key) await putIdb(key, await pack(it.blob)).catch(() => {});
        P.push({ id: ++pid, key, blob: it.blob, name: it.name || it.blob.name || 'photo', sm, exif, sample: !!it.sample, sel: S.sel, mod: S.mod || null, strength: S.strength, ev: S.all ? S.ev : 0, warm: S.all ? S.warm : 0, tint: S.all ? S.tint : 0, flash: 0, fbg: 70, ...it.set, mask: it.mask || null, lit: it.mask ? Flash.light(sm, it.mask) : null });
        if (first < 0) first = P.length - 1;
      } catch { bad++; }
    }
    if (first >= 0) await show(first); else draw(); strip();
    if (!items.every(i => i.sample || i.saved)) remember();
    if (bad) toast(tr('เปิดไม่ได้ {0} รูป ลองใช้ไฟล์ JPG, PNG หรือ WebP', bad));
  });
}
async function show(i) {
  cur = Math.max(0, Math.min(i, P.length - 1)); const p = P[cur], n = ++showN; if (!p) return;
  Object.assign(S, setOf(p)); keep(); photoExif = p.exif; vals(true); tune(); marks(); if (S.tab === 'frame') frame(); stripMarks();
  if ($('camin')) $('camin').placeholder = camName() || tr('เช่น FUJIFILM X100VI');
  try { const im = fit(await decode(p.blob), 1600); if (n !== showN) return; big?.source(im); im.width = 0; } catch { toast(tr('เปิดรูปนี้ไม่ได้')); }
  draw(); thumbs();
}
const addSample = async () => { const b = await sampleBlob(); if (!P.length) await addPhotos([{ blob: b, sample: true }]); };
function dropPhoto(i) { // the last one gives way to the sample photo
  const [p] = P.splice(i, 1), at = i; remember(); if (P.length) { if (i <= cur) show(i < cur ? cur - 1 : cur); strip(); } else addSample().catch(() => {});
  toast(tr('เอารูปออกแล้ว'), tr('เลิกทำ'), async () => { await adding; P = P.filter(x => !x.sample); P.splice(at, 0, p); remember(); show(at); strip(); });
}
const lookOf = p => draft && (S.all || p === P[cur]) ? draft : withMod(p.sel, p.mod);
function strip() {
  $('multi').hidden = P.length < 2; $('drop1').hidden = P.length !== 1 || !!P[0].sample; $('save').textContent = P.length > 1 ? tr('บันทึก {0} รูป', P.length) : tr('บันทึกรูป');
  $('strip').replaceChildren(...P.map((p, i) => {
    const a = el('button', { type: 'button', className: 't' }, el('canvas', { width: 1, height: 1 })), x = el('button', { type: 'button', className: 'x', textContent: '×' });
    a.setAttribute('aria-label', tr('เลือกรูปที่ ') + (i + 1)); x.setAttribute('aria-label', tr('เอารูปที่ ') + (i + 1) + tr(' ออก')); a.onclick = () => { if (draft) return toast(tr('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน')); show(P.indexOf(p)); }; x.onclick = () => { if (draft) return toast(tr('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน')); dropPhoto(P.indexOf(p)); }; return el('div', {}, a, x); }));
  stripMarks(); stripDraw();
}
function stripMarks() { [...$('strip').children].forEach((d, i) => { d.firstChild.setAttribute('aria-pressed', i === cur); if (i === cur && P.length > 1) $('strip').scrollTo({ left: d.offsetLeft - ($('strip').clientWidth - d.offsetWidth) / 2, behavior: 'smooth' }); }); }
let stripT = 0;
function stripDraw() { // small previews of every open photo, after the main picture has settled
  clearTimeout(stripT); if (P.length < 2 || !small) return; stripT = setTimeout(() => {
    [...$('strip').children].forEach((d, i) => { const p = P[i]; if (!p) return; const r = lookOf(p); small.source(p.sm); small.flash(flOf(p)); const o = small.draw({ ...r, grain: 'Off' }, lutFor(r, 17, { ev: p.ev, warm: p.warm, tint: p.tint }), p.strength / 100), v = d.querySelector('canvas'); v.width = o.width; v.height = o.height; v.getContext('2d').drawImage(o, 0, 0); });
  }, 120);
}

// ---------- render ----------
const lutMemo = new Map();
function lutFor(r, n, adj) {
  const k = JSON.stringify([n, adj || 0, r.sim, r.exp, r.fix, r.wb, r.kelvin, r.wbR, r.wbB, r.dr, r.drp, r.highlight, r.shadow, r.color, r.cce, r.ccb, r.monoWC, r.monoMG, r.curve, r.mix]);
  if (!lutMemo.has(k)) { if (lutMemo.size > 120) lutMemo.delete(lutMemo.keys().next().value); lutMemo.set(k, Film.lut(r, n, adj)); }
  return lutMemo.get(k);
}
const adj = () => ({ ev: S.ev, warm: S.warm, tint: S.tint });
let raf = 0;
function draw() { stripDraw(); clearTimeout(remT); remT = setTimeout(() => { if (P.some(p => p.key)) remember(); }, 800); if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
function paint() {
  if (!big?.w) return; const r = current(); big.flash(showSrc ? null : flOf(P[cur]));
  compose($('view'), big.draw(r, lutFor(r, 33, adj()), showSrc ? 0 : S.strength / 100), r);
  $('now').textContent = (P.length > 1 ? `${cur + 1}/${P.length}  ` : '') + (showSrc ? tr('ต้นฉบับ') : r.name || tr('สูตรใหม่')); const m = !draft && !!S.mod; $('unmod').disabled = $('keepmod').disabled = !m; $('keepmod').classList.toggle('on', m);
}
let job = 0;
// The library always shows the sample photo, so films can be compared on the same picture; the editor's picker shows the open photo.
let demo = null;
const sampleBlob = () => fetch('sample.jpg').then(r => { if (!r.ok) throw 0; return r.blob(); });
sampleBlob().then(decode).then(i => { demo = fit(i, 600); if (S.view === 'lib') thumbs(); }).catch(() => {});
function thumbs() {
  const src = () => S.view === 'lib' ? demo || P[cur]?.sm : P[cur]?.sm;
  if (!small || !src()) return; const me = ++job, list = [...document.querySelectorAll('.card')].filter(c => c.offsetParent);
  const step = () => { if (me !== job || !src()) return; small.source(src()); if (S.view !== 'lib') small.flash(flOf(P[cur])); const t = performance.now();
    while (list.length && performance.now() - t < 14) { const c = list.shift(), r = byId(c.dataset.id); if (!r) continue;
      const v = c.querySelector('canvas'), s = small.draw({ ...r, grain: 'Off' }, lutFor(r, 17)); v.width = s.width; v.height = s.height; v.getContext('2d').drawImage(s, 0, 0); }
    if (list.length) setTimeout(step, 0); };
  step();
}

// ---------- frames ----------
const third = v => { const n = Math.round(Math.abs(v) * 3), w = n / 3 | 0, f = ['', '⅓', '⅔'][n % 3]; return (n ? v > 0 ? '+' : '−' : '') + (w || !f ? w : '') + f; };
const sg = v => v > 0 ? '+' + v : String(v).replace('-', '−');
const wbText = r => (r.wb === 'Kelvin' ? r.kelvin + 'K' : r.wb) + (r.wbR || r.wbB ? ` R${sg(r.wbR)} B${sg(r.wbB)}` : '');
function rows(r) {
  const m = Film.isMono(r);
  return [['Film', r.sim], r.exp && [tr('แสงของสูตร'), third(r.exp) + ' EV'], ['White balance', wbText(r)], ['Dynamic range', r.dr], r.drp !== 'Off' && ['DR priority', r.drp], ['Highlight', sg(r.highlight)], ['Shadow', sg(r.shadow)],
    m ? (r.monoWC || r.monoMG) && ['Mono WC / MG', sg(r.monoWC) + ' / ' + sg(r.monoMG)] : ['Color', sg(r.color)],
    ['Sharpness', sg(r.sharpness)], ['Noise red.', sg(r.nr)], ['Clarity', sg(r.clarity)], ['Grain', r.grain === 'Off' ? 'Off' : r.grain + ', ' + r.grainSize], ['Color Chrome', r.cce], ['FX Blue', r.ccb], r.iso && ['ISO', r.iso], r.ev && ['Exposure', r.ev], r.fix && [tr('สีละเอียด'), tr('จากรูปตัวอย่าง')], r.curve && [tr('เส้นโค้ง'), tr('ปรับเอง')], r.mix && [tr('แยกสี'), tr('ปรับเอง')]].filter(Boolean);
}
const FONT = 'Inter,Anuphan,system-ui,sans-serif';
function compose(cv, img, r, ex) {
  const w = img.width, h = img.height, f = S.frame, u = Math.sqrt(w * h) / 100, x = cv.getContext('2d');
  const list = rows(r), narrow = w < h * 1.15, cols = narrow ? 2 : 4, nr = Math.ceil(list.length / cols);
  let l = 0, t = 0, b = 0;
  if (f === 'bar') b = 13 * u; if (f === 'border') { l = t = 4.5 * u; b = 13 * u; } if (f === 'polaroid') { l = t = 5 * u; b = 21 * u; } if (f === 'card') b = (13 + nr * 5.2) * u;
  const W = Math.round(w + 2 * l), H = Math.round(h + t + b); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } cv.photo = { x: Math.round(l), y: Math.round(t), w, h };
  const paper = S.dark ? '#111312' : '#fff', ink = S.dark ? '#f3f5f3' : '#151a17', mut = S.dark ? '#a5ada8' : '#66706a';
  x.fillStyle = paper; x.fillRect(0, 0, W, H); x.drawImage(img, Math.round(l), Math.round(t));
  if (f === 'none') return;
  const name = r.name || tr('สูตรใหม่'), film = name === r.sim ? '' : r.sim, cam = camName(ex), sl = shotLine(ex), col = Film.SIMS[r.sim].col, by = t + h;
  const txt = (s, px, py, size, wt, color, al = 'left', max = W) => {
    x.textAlign = al; x.textBaseline = 'middle'; x.fillStyle = color; x.font = `${wt} ${size}px ${FONT}`;
    const m = x.measureText(s).width; if (m > max) x.font = `${wt} ${size * max / m}px ${FONT}`; x.fillText(s, px, py);
  };
  if (f === 'bar') {
    const p = 4.5 * u, half = W / 2 - p - 2 * u, y = by + b / 2; x.fillStyle = col; x.fillRect(W - p - 1.4 * u, y - 3.6 * u, 1.4 * u, 7.2 * u);
    const two = (a, c, px, al, mx) => { if (c) { txt(a, px, y - 2 * u, 3.5 * u, 700, ink, al, mx); txt(c, px, y + 2.6 * u, 2.4 * u, 500, mut, al, mx); } else txt(a, px, y, 3.5 * u, 700, ink, al, mx); };
    const left = cam ? 'Shot on ' + cam : sl; if (left) two(left, cam && sl, p, 'left', half);
    two(name, film || wbText(r), W - p - 3 * u, 'right', left ? half - 3 * u : W - 2 * p);
  } else if (f === 'border') {
    txt(cam ? 'Shot on ' + cam : name, W / 2, by + b * .4, 3.4 * u, 700, ink, 'center', w);
    txt([cam && name, film, sl].filter(Boolean).join('  ·  ') || wbText(r), W / 2, by + b * .72, 2.3 * u, 500, mut, 'center', w);
  } else if (f === 'polaroid') {
    txt(name, W / 2, by + b * .42, 5.4 * u, 600, ink, 'center', w);
    txt([cam && 'Shot on ' + cam, film].filter(Boolean).join('  ·  ') || sl, W / 2, by + b * .72, 2.4 * u, 500, mut, 'center', w);
  } else if (f === 'over') {
    const g = x.createLinearGradient(0, h - 16 * u, 0, h); g.addColorStop(0, '#0000'); g.addColorStop(1, '#0009'); x.fillStyle = g; x.fillRect(0, h - 16 * u, W, 16 * u);
    txt(cam ? 'Shot on ' + cam : name, W / 2, h - 7.6 * u, 3.2 * u, 700, '#fff', 'center', W * .9);
    txt([cam && name, film, sl].filter(Boolean).join('  ·  ') || wbText(r), W / 2, h - 3.7 * u, 2.2 * u, 500, '#fff', 'center', W * .9);
  } else if (f === 'card') {
    const p = 4.5 * u, y = by + 5.6 * u; x.fillStyle = col; x.fillRect(0, by, W, 1.2 * u);
    txt(name, p, y, 4 * u, 700, ink, 'left', W * (cam ? .56 : 1) - p * 1.5); if (cam) txt('Shot on ' + cam, W - p, y, 2.4 * u, 500, mut, 'right', W * .4 - p);
    const gap = 3 * u, cw = (W - 2 * p + gap) / cols;
    list.forEach(([k, v], i) => { const cx = p + (i / nr | 0) * cw, cy = by + 11.4 * u + (i % nr) * 5.2 * u, mw = cw - gap; txt(k, cx, cy, 2 * u, 500, mut, 'left', mw * .46); txt(v, cx + mw, cy, 2.1 * u, 700, ink, 'right', mw * .52); });
  }
}

// ---------- library ----------
function card(r, onclick) {
  const c = el('button', { type: 'button', className: 'card', onclick }, el('span', {}, el('canvas', { width: 1, height: 1 })), el('b', { textContent: r.name || tr('ไม่มีชื่อ') }));
  if (r.name !== r.sim) c.append(el('small', {}, el('i', { className: 'tab' }), r.sim));
  c.dataset.id = r.id; c.style.setProperty('--c', Film.SIMS[r.sim].col); return c;
}
const marks = () => { let on; for (const e of $('pickr').children) { const y = e.dataset.id === S.sel; e.setAttribute('aria-pressed', y); if (y) on = e; } if (on) $('pickr').scrollTo({ left: on.offsetLeft - $('pickr').offsetLeft - ($('pickr').clientWidth - on.offsetWidth) / 2, behavior: 'smooth' }); vals(); };
function library() {
  const q = $('q').value.trim().toLowerCase(), hit = r => !q || (r.name + ' ' + r.sim + ' ' + r.notes).toLowerCase().includes(q);
  mine.sort((a, b) => b.at - a.at); const m = mine.filter(hit);
  $('cnt').textContent = mine.length ? tr('{0} สูตร', mine.length) : '';
  $('mine').replaceChildren(...m.map(r => card(r, () => info(r.id)))); if (!m.length) $('mine').append(el('p', { className: 'empty', textContent: q ? tr('ไม่พบสูตรที่ค้นหา') : tr('ยังไม่มีสูตร ไปที่ “นำเข้า” เพื่อเพิ่มสูตรแรก') }));
  $('stock').replaceChildren(...STOCK.filter(hit).map(r => card(r, () => info(r.id))));
  $('pickr').replaceChildren(...[...mine, ...STOCK].map(r => card(r, () => { wear(r.id); marks(); draw(); }))); marks(); thumbs();
}
const btn = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
// Recipe details slide up over any screen
let shFrom = null;
function closeInfo() { if ($('sheet').hidden) return; $('sheet').hidden = true; $('info').replaceChildren(); shFrom?.isConnected && shFrom.focus(); }
function info(id) {
  const r = byId(id), box = $('info'); if (!r) return closeInfo(); if ($('sheet').hidden) shFrom = document.activeElement;
  const own = !r.id.startsWith('stock:'), d = el('dl', {}, ...rows(r).slice(1).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v })))), then = f => () => { closeInfo(); f(); };
  const sim = el('p', { className: 'sim' }, el('i', { className: 'tab' }), r.sim); sim.style.setProperty('--c', Film.SIMS[r.sim].col);
  box.replaceChildren(el('h3', { textContent: r.name || tr('ไม่มีชื่อ') }), sim); if (r.notes) box.append(el('p', { textContent: r.notes })); box.append(d);
  if (own && r.shot) { const e = el('details', {}, el('summary', { textContent: tr('ดูรูปแคปต้นฉบับ') })); e.ontoggle = async () => { if (!e.open || e.dataset.on) return; e.dataset.on = 1; const b = unpack(await idb('readonly', s => s.get('shot:' + r.shot))); e.append(b ? el('img', { className: 'shot', alt: tr('รูปแคปของสูตร ') + r.name, src: URL.createObjectURL(b) }) : el('p', { textContent: tr('ไม่พบรูปแคปในเครื่องนี้') })); }; box.append(e); }
  box.append(el('div', { className: 'row' }, btn(tr('ใช้กับรูป'), then(() => { if (draft) return; wear(r.id); marks(); draw(); go('ed'); tab('rec'); }), 'go'), btn(tr('ถ่ายด้วยสูตรนี้'), then(() => { S.sel = r.id; openCam(); }))),
    own ? el('div', { className: 'row' }, btn(tr('แก้ไข'), then(() => openEdit({ ...r }))), btn(tr('ทำสำเนา'), then(() => openEdit({ ...r, id: '', shot: '', name: r.name + ' 2' }))), btn(tr('ลบ'), then(() => del(r))))
      : el('div', { className: 'row' }, btn(tr('สร้างสูตรจากฟิล์มนี้'), then(() => openEdit({ ...r, id: '', name: '' })))));
  $('sheet').hidden = false; $('sheet').firstElementChild.scrollTop = 0; $('sheet').firstElementChild.focus();
}
// ---------- screens ----------
function go(v) {
  closeInfo();
  S.view = v; keep(); for (const k of ['lib', 'imp', 'ed']) $(k).hidden = k !== v; $('home').hidden = v === 'ed';
  for (const b of $('home').children) b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if (v === 'ed') { marks(); frame(); const b = $('tabs').querySelector('[aria-selected=true]'); if (b) $('tabs').scrollLeft = b.offsetLeft - ($('tabs').clientWidth - b.offsetWidth) / 2; } thumbs();
}
function put(r) { mine = mine.some(x => x.id === r.id) ? mine.map(x => x.id === r.id ? r : x) : mine.concat(r); keepAll(); }
function keepAll() { note(store.set('film-recipes', mine) ? '' : tr('เก็บสูตรลงเครื่องไม่ได้ พื้นที่อาจเต็มหรือเปิดแบบส่วนตัวอยู่ กด “สำรองสูตร” ไว้ก่อน')); }
function del(r) {
  mine = mine.filter(x => x.id !== r.id); keepAll(); const used = P.filter(p => p.sel === r.id).map(p => [p, p.mod]), m0 = S.mod; for (const [p] of used) { p.sel = 'stock:' + r.sim; p.mod = null; } S.sel = 'stock:' + r.sim; S.mod = null; keep(); library(); draw();
  toast(tr('ลบ “') + r.name + tr('” แล้ว'), tr('เลิกทำ'), () => { put(r); for (const [p, m] of used) { p.sel = r.id; p.mod = m; } S.sel = r.id; S.mod = m0; keep(); library(); draw(); },
    () => { if (r.shot && !mine.some(x => x.shot === r.shot)) idb('readwrite', s => s.delete('shot:' + r.shot)); });
}
function note(s) { $('note').hidden = !s; $('note').textContent = s || ''; }
async function send(...files) { // share sheet on the phone, download elsewhere
  let can = false; try { can = touch && navigator.canShare?.({ files }); } catch {}
  if (can) { try { await navigator.share({ files }); return true; } catch (e) { if (e?.name === 'AbortError') return false; } }
  for (const file of files) { const a = el('a', { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); if (files.length > 1) await new Promise(ok => setTimeout(ok, 300)); }
  return true;
}
const backup = () => send(new File([JSON.stringify({ app: 'film-lab', recipes: mine.map(({ shot, ...r }) => r) }, null, 1)], 'film-recipes.json', { type: 'application/json' }));
async function restore(f) {
  let l; try { l = JSON.parse(await f.text()).recipes; } catch {} if (!Array.isArray(l) || !l.length) return toast(tr('ไฟล์นี้ไม่ใช่ไฟล์สำรองสูตร'));
  let n = 0; for (const o of l) if (o && typeof o === 'object' && o.id && !mine.some(x => x.id === String(o.id))) { mine.push(clean({ ...o, shot: '' })); n++; }
  keepAll(); library(); toast(n ? tr('เพิ่ม {0} สูตรแล้ว', n) : tr('มีสูตรในไฟล์นี้ครบอยู่แล้ว'));
}

// ---------- import ----------
let ctl = null;
const drafted = (o, shot) => ({ r: Film.norm(o), shot, seen: o.seen, noSim: !o.sim, unsure: o.unsure });
const enough = o => o.seen.filter(k => k !== 'name' && k !== 'iso' && k !== 'ev').length >= 2;
async function importShots(files) {
  files = [...files].filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name)); if (!files.length) return;
  if (ctl) return toast(tr('กำลังอ่านรูปชุดก่อนอยู่ รอสักครู่')); if (draft) return toast(tr('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน'));
  go('imp'); const my = ctl = new AbortController(); $('job').hidden = false; $('import').disabled = true; $('jobt').textContent = tr('กำลังเตรียมตัวอ่าน…');
  let bad = 0, why = ''; const got = [];
  try {
    for (let i = 0; i < files.length && !my.signal.aborted; i++) {
      const say = () => { $('jobt').textContent = tr('กำลังอ่านรูป {0} จาก {1}…', i + 1, files.length); }; say();
      try {
        const cv = fit(await decode(files[i]).catch(() => { throw { code: 'image' }; }), 3200, 12e6);
        const o = await Reader.fromImage(cv, { signal: my.signal, onLoad: () => { $('jobt').textContent = tr('กำลังโหลดตัวอ่าน ครั้งแรกประมาณ 5 MB…'); } });
        if (enough(o)) got.push(drafted(o, await toBlob(fit(cv, 1400), .85))); else { bad++; why ||= tr('ไม่พบค่าสูตรในรูป'); } cv.width = cv.height = 0;
      } catch (e) { if (e.code === 'cancelled') break; bad++; why = e.code === 'image' ? tr('เปิดไฟล์รูปนี้ไม่ได้ ลองใช้ JPG หรือ PNG') : tr('โหลดหรือเปิดตัวอ่านไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่ หรือวางข้อความแทน'); }
    }
  } finally { ctl = null; $('job').hidden = true; $('import').disabled = false; }
  if (bad) toast(files.length > 1 ? tr('อ่านไม่ได้ {0} รูป: {1}', bad, why) : why + tr(' ลองวางข้อความหรือกรอกเอง'));
  if (draft) queue.push(...got); else if (got.length) { queue = got; next(); }
}
function importText() {
  const o = Reader.fromText($('ptext').value); if (!enough(o)) return toast(tr('ไม่พบค่าสูตรในข้อความ'));
  $('ptext').value = ''; $('pbox').open = false; queue = [drafted(o, null)]; next();
}
function next() { const q = queue.shift(); if (q) openEdit({ ...q.r, id: '' }, q); else closeEdit(); }

// ---------- editor ----------
const LABEL = { exp: tr('แสงของสูตร (EV)'), sim: 'Film simulation', wb: 'White balance', kelvin: tr('อุณหภูมิสี (K)'), wbR: 'WB shift: Red', wbB: 'WB shift: Blue', dr: 'Dynamic range', drp: 'D range priority', highlight: 'Highlight', shadow: 'Shadow', color: 'Color', sharpness: 'Sharpness', nr: 'Noise reduction', clarity: 'Clarity', grain: 'Grain effect', grainSize: 'Grain size', cce: 'Color Chrome Effect', ccb: 'Color Chrome FX Blue', monoWC: 'Mono: Warm / Cool', monoMG: 'Mono: Magenta / Green', iso: 'ISO', ev: 'Exposure compensation', notes: tr('โน้ต') };
function slider(id, label, [min, max, step], value, fn, show = sg) {
  const o = el('output', { textContent: show(value) }), i = el('input', { type: 'range', id, min, max, step }); i.value = value;
  i.oninput = () => { o.textContent = show(+i.value); fn(+i.value); }; return el('label', { className: 'sl' }, el('span', {}, label, o), i);
}
let meta = null, editFrom = 'lib';
function openEdit(r, m = null) {
  if (!draft) editFrom = S.view === 'imp' ? 'lib' : S.view; go('ed');
  draft = { ...Film.norm(r), id: r.id || '', at: r.at || 0, shot: r.shot || '' }; meta = m; const f = $('edit');
  const set = (k, v) => { draft[k] = v; vis(); draw(); };
  const pick = k => { const s = el('select', { id: 'e-' + k }, ...Film.ENUM[k].map(v => el('option', { value: v, textContent: v }))); s.value = draft[k]; s.onchange = () => set(k, s.value); return el('label', {}, LABEL[k], s); };
  const num = k => slider('e-' + k, LABEL[k], Film.NUM[k], draft[k], v => set(k, v), k === 'kelvin' ? v => v + 'K' : k === 'exp' ? third : sg);
  const text = (k, tag = 'input') => { const i = el(tag, { id: 'e-' + k }); if (tag === 'input') i.type = 'text'; i.value = draft[k]; i.oninput = () => { draft[k] = i.value; if (k === 'name') { same(); draw(); } }; return el('label', {}, k === 'name' ? tr('ชื่อสูตร') : LABEL[k], i); };
  const two = (...a) => el('div', { className: 'two' }, ...a);
  const rep = el('input', { type: 'checkbox', id: 'e-rep' }), repL = el('label', { hidden: true }, rep, tr('แทนที่สูตรเดิมที่ชื่อนี้'));
  const twin = () => mine.find(x => x.id !== draft.id && x.name.trim().toLowerCase() === draft.name.trim().toLowerCase());
  const same = () => { repL.hidden = !twin(); };
  f.replaceChildren(el('h2', { textContent: draft.id ? tr('แก้ไขสูตร') : m ? tr('ตรวจค่าก่อนบันทึก') + (queue.length ? tr(' (เหลืออีก {0})', queue.length) : '') : tr('สูตรใหม่') }));
  if (m?.say) f.append(el('p', { className: 'warn', textContent: m.say }));
  if (m) {
    const miss = ['wb', 'dr', 'highlight', 'shadow', 'color', 'sharpness', 'nr', 'clarity', 'grain', 'cce', 'ccb'].filter(k => !m.seen.includes(k) && !(k === 'color' && Film.isMono(draft))), un = m.unsure.filter(k => LABEL[k]);
    const w = [m.noSim && tr('ไม่พบชื่อ film simulation เลือกเองก่อนบันทึก'), un.length && tr('อ่านไม่ชัด เช็กเครื่องหมาย + − ด้วย: ') + un.map(k => LABEL[k]).join(', '), miss.length && tr('หาไม่เจอ ใช้ค่ากลางแทน: ') + miss.map(k => LABEL[k]).join(', ')].filter(Boolean);
    if (w.length) f.append(el('p', { className: 'warn', textContent: w.join('\n') })), f.lastChild.style.whiteSpace = 'pre-line';
    if (m.shot) m.url = URL.createObjectURL(m.shot); if (m.shot) f.append(el('details', { open: innerWidth > 820 }, el('summary', { textContent: tr('รูปแคป') }), el('img', { className: 'shot', src: m.url, alt: tr('รูปแคปที่นำเข้า') })));
  }
  const kel = num('kelvin'), mono = two(num('monoWC'), num('monoMG')), colr = num('color'), gs = pick('grainSize');
  const vis = () => { kel.hidden = draft.wb !== 'Kelvin'; const mo = Film.isMono(draft); mono.hidden = !mo; colr.hidden = mo; gs.hidden = draft.grain === 'Off'; };
  const fx = el('input', { type: 'checkbox', checked: !!draft.fix }), fix0 = draft.fix; fx.onchange = () => set('fix', fx.checked ? fix0 : null);
  const own = { curve: draft.curve, mix: draft.mix }, ox = el('input', { type: 'checkbox', checked: true }); ox.onchange = () => { Object.assign(draft, ox.checked ? own : { curve: null, mix: null }); draw(); };
  f.append(text('name'), repL, ...(own.curve || own.mix ? [el('label', { className: 'chk' }, ox, tr('ใช้เส้นโค้งและแยกสี (มีผลเฉพาะในแอปนี้)'))] : []), ...(fix0 ? [el('label', { className: 'chk' }, fx, tr('ใช้สีละเอียดจากรูปตัวอย่าง (มีผลเฉพาะในแอปนี้)'))] : []), pick('sim'), num('exp'), pick('wb'), kel, two(num('wbR'), num('wbB')), two(pick('dr'), pick('drp')), two(num('highlight'), num('shadow')), colr, mono, two(num('sharpness'), num('nr')), num('clarity'), two(pick('grain'), gs), two(pick('cce'), pick('ccb')), two(text('iso'), text('ev')), text('notes', 'textarea'),
    el('div', { className: 'row' }, btn(m ? (queue.length ? tr('ข้ามสูตรนี้') : tr('ไม่บันทึก')) : tr('ยกเลิก'), () => { drop(); next(); }), el('button', { type: 'submit', className: 'go', textContent: tr('บันทึกสูตร') })));
  const drop = () => { if (m?.url) URL.revokeObjectURL(m.url); };
  vis(); same();
  f.onsubmit = async e => {
    e.preventDefault(); if (!draft) return; const t = !repL.hidden && rep.checked && twin();
    const r = { ...clean({ ...draft, id: draft.id || t?.id || 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: draft.id ? draft.at : Date.now(), shot: draft.shot || t?.shot || '' }) };
    r.name = r.name.trim() || r.sim; const shot = m?.shot; delete C.mods[r.id]; keepCam(); put(r); wear(r.id); drop(); next(); library(); toast(tr('บันทึก “') + r.name + tr('” แล้ว'));
    if (shot) { const packed = await pack(shot); await idb('readwrite', s => s.put(packed, 'shot:' + r.id)); const now = mine.find(x => x.id === r.id); if (now) { put({ ...now, shot: r.id }); } }
    navigator.storage?.persist?.().catch(() => {});
  };
  for (const p of PANES) $(p).hidden = true; $('tabs').hidden = true; $('top').hidden = true; f.hidden = false; f.scrollTop = 0; draw();
}
function closeEdit() { draft = null; meta = null; $('edit').hidden = true; $('edit').replaceChildren(); $('tabs').hidden = $('top').hidden = false; tab(S.tab); go(editFrom); draw(); }

// ---------- tabs ----------
const PANE = { rec: 'rec', film: 'val', tone: 'val', wb: 'val', curve: 'curve', mix: 'mix', light: 'tune', flash: 'flash', frame: 'frame' };
const PANES = [...new Set(Object.values(PANE))];
function tab(t) { S.tab = PANE[t] ? t : 'rec'; keep(); if (draft) return; for (const b of $('tabs').children) { const on = b.dataset.t === S.tab; b.setAttribute('aria-selected', on); if (on) $('tabs').scrollTo({ left: b.offsetLeft - ($('tabs').clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); } for (const p of PANES) $(p).hidden = PANE[S.tab] !== p; if (S.tab !== 'flash' && !flBusy) Flash.close(); $('val').scrollTop = 0; vals(true); if (S.tab === 'frame') frame(); if (S.tab === 'rec') { marks(); thumbs(); } }
// Recipe values as tiles. Changes go to the open photo (its mod), never to the stored recipe.
const TILES = { film: ['sim', 'grain', 'grainSize', 'cce', 'ccb', 'clarity', 'sharpness', 'nr'], tone: ['exp', 'highlight', 'shadow', 'color', 'monoWC', 'monoMG', 'dr', 'drp'], wb: ['wb', 'kelvin', 'wbR', 'wbB'] };
const TICON = { sim: 'film', grain: 'grain', grainSize: 'size', cce: 'layer', ccb: 'drop', clarity: 'sharp', sharpness: 'sharp', nr: 'grain', exp: 'light', highlight: 'hi', shadow: 'lo', color: 'drop', monoWC: 'drop', monoMG: 'drop', dr: 'range', drp: 'range', wb: 'wb', kelvin: 'wb', wbR: 'drop', wbB: 'drop' };
const tileOn = { film: 'sim', tone: 'highlight', wb: 'wb' };
function modSet(k, v) {
  for (const p of targets()) {
    if (k === 'sim' && p.sel.startsWith('stock:')) { p.sel = 'stock:' + v; continue; } // a plain film simply becomes the other film
    const b = byId(p.sel) || STOCK[0], m = { ...p.mod }; if (same3(v, b[k])) delete m[k]; else m[k] = v; p.mod = Object.keys(m).length ? m : null;
  }
  if (P[cur]) { S.sel = P[cur].sel; S.mod = P[cur].mod; } keep(); vals(); draw();
}
const same3 = (a, b) => typeof a === 'number' ? Math.abs(a - b) < .01 : JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function control(box, k, r, set) { // slider with steps for numbers, a row of choices for the rest
  const n = Film.NUM[k]; box.classList.add('ctl');
  if (n) {
    const i = el('input', { type: 'range', min: n[0], max: n[1], step: n[2] }); i.value = r[k]; i.setAttribute('aria-label', LABEL[k]); const put = () => set(k, k === 'exp' ? Film.norm({ exp: +i.value }).exp : +i.value); i.oninput = put;
    const by = d => { i.value = +i.value + d * n[2]; put(); }, less = btn('−', () => by(-1)), more = btn('+', () => by(1)); less.setAttribute('aria-label', tr('ลด ') + LABEL[k]); more.setAttribute('aria-label', tr('เพิ่ม ') + LABEL[k]);
    box.replaceChildren(less, i, more);
  } else box.replaceChildren(...Film.ENUM[k].map(v => { const b = btn(v, () => { set(k, v); for (const x of box.children) x.setAttribute('aria-pressed', x === b); }); b.setAttribute('aria-pressed', v === r[k]); return b; }));
  const on = box.querySelector('[aria-pressed=true]'); box.scrollLeft = on ? on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2 : 0;
}
// Tone curves: 5 points per channel that move up and down, as in the camera-app style editors.
let chOn = 0, ptOn = 2;
const CHN = [tr('รวมทุกสี'), tr('แดง'), tr('เขียว'), tr('น้ำเงิน')], CHC = ['#f4f3f0', '#ff4b45', '#3fcf5f', '#5b8cff'];
const curveOn = () => withMod(S.sel, S.mod).curve || [0, 1, 2, 3].flatMap(() => Film.LINE);
function setPt(i, v) { const l = [...curveOn()]; l[chOn * 5 + i] = Math.max(0, Math.min(255, Math.round(v))); ptOn = i; modSet('curve', Film.flat(l) ? null : l); }
function curves() {
  const box = $('curve');
  if (!box.firstChild) {
    const g = el('div', { id: 'graph' }), chs = el('div', { id: 'chs', role: 'group' }, ...CHN.map((n, c) => { const b = btn('', () => { chOn = c; curves(); }); b.setAttribute('aria-label', n); b.style.setProperty('--c', c ? CHC[c] : 'conic-gradient(#ff4b45,#ffd54a,#3fcf5f,#4fd0e0,#5b8cff,#d76be0,#ff4b45)'); return b; }));
    g.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="gr" d="M0 0H100V100H0ZM25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100M0 100L100 0"/><path class="ln"/></svg>';
    for (let i = 0; i < 5; i++) { const d = el('div', { className: 'pt', tabIndex: 0 }); d.setAttribute('role', 'slider'); d.setAttribute('aria-valuemin', 0); d.setAttribute('aria-valuemax', 255); d.setAttribute('aria-label', tr('จุดที่ {0} จาก 5', i + 1)); d.style.left = i * 25 + '%'; d.onfocus = () => { if (ptOn !== i) { ptOn = i; curves(); } };
      d.onkeydown = e => { const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (s) { e.preventDefault(); setPt(i, curveOn()[chOn * 5 + i] + s); } }; g.append(d); }
    let drag = null;
    g.onpointerdown = e => { if (drag || e.button) return; const q = g.getBoundingClientRect(), i = Math.max(0, Math.min(4, Math.round((e.clientX - q.left) / q.width * 4))); e.preventDefault(); g.setPointerCapture(e.pointerId); drag = { id: e.pointerId, i, y: e.clientY, v: curveOn()[chOn * 5 + i], h: q.height }; ptOn = i; curves(); };
    g.onpointermove = e => { if (drag?.id === e.pointerId) setPt(drag.i, drag.v + (drag.y - e.clientY) / drag.h * 255); };
    g.onpointerup = g.onpointercancel = g.onlostpointercapture = e => { if (drag?.id === e.pointerId) drag = null; };
    box.append(el('div', { id: 'cvrow' }, chs, el('div', { id: 'gwrap' }, g)), el('div', { id: 'cvfoot' }, el('output', { id: 'cvsay' }), btn(tr('คืนค่าเส้นโค้ง'), () => modSet('curve', null))));
  }
  const l = curveOn(), y = l.slice(chOn * 5, chOn * 5 + 5), f = Film.spline(y), ln = box.querySelector('.ln'); let d = ''; for (let i = 0; i <= 64; i++) d += `${i ? 'L' : 'M'}${(i / .64).toFixed(2)} ${(100 - f(i / 64) / 2.55).toFixed(2)}`;
  ln.setAttribute('d', d); ln.style.stroke = CHC[chOn];
  [...box.querySelectorAll('.pt')].forEach((p, i) => { p.style.top = 100 - y[i] / 2.55 + '%'; p.setAttribute('aria-valuenow', y[i]); p.classList.toggle('on', i === ptOn); });
  [...$('chs').children].forEach((b, c) => { b.setAttribute('aria-pressed', c === chOn); b.classList.toggle('mod', !Film.flat(l.slice(c * 5, c * 5 + 5))); });
  const dv = y[ptOn] - Film.LINE[ptOn]; $('cvsay').textContent = `${CHN[chOn]}  ${sg(dv)}`; box.querySelector('#cvfoot button').disabled = Film.flat(l);
}
// Flash: light the people or things chosen in the photo, let the rest go dark. Belongs to the photo, not the recipe.
const flOf = p => p?.flash && p.lit ? { mask: p.lit, up: p.flash / 100, down: 1.6 * p.fbg / 100 } : null;
let flBusy = false, flMsg = '';
const flSay = s => { flMsg = s; if ($('flsay') && s) $('flsay').textContent = s; };
function setMask(p, m) { p.mask = m; p.lit = Flash.light(p.sm, m); if (p.key) m.toBlob(async b => { if (b) putIdb(p.key + ':m', await pack(b)).catch(() => {}); }, 'image/png'); }
async function flJob(say, fn) { // one at a time; the first run fetches the finder
  if (flBusy) return; flBusy = true; flMsg = say; flashUI(); await new Promise(s => setTimeout(s, 30));
  let bad = ''; try { await fn(); } catch (e) { console.warn(e); Flash.close(); for (const p of P) if (p.flash && !p.mask) p.flash = 0; bad = tr('ใช้แฟลชไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่'); }
  flBusy = false; flMsg = bad; if (S.tab !== 'flash' || S.view !== 'ed') Flash.close(); flashUI(); draw(); thumbs();
}
const flFind = (list, force) => flJob(tr('กำลังหาคนในรูป… ครั้งแรกโหลดตัวช่วยประมาณ 10 MB'), async () => { for (const p of list) if (force || !p.mask) setMask(p, await Flash.people(await decode(p.blob))); });
function flashUI() {
  const box = $('flash'), p = P[cur]; if (box.hidden || !p) return;
  const on = !!p.flash, t = el('input', { type: 'checkbox', id: 'flon', checked: on, disabled: flBusy });
  t.onchange = () => { const l = [...targets()]; for (const q of l) q.flash = t.checked ? 100 : 0; S.flash = p.flash; if (t.checked && l.some(q => !q.mask)) flFind(l); else { flashUI(); draw(); thumbs(); } };
  const s = (k, n, min, max) => slider('f-' + k, n, [min, max, 5], p[k], v => { for (const q of targets()) if (q.flash) q[k] = v; S[k] = v; draw(); }, v => v + '%');
  const say = flMsg || (!on ? tr('ทำให้เหมือนเปิดแฟลชถ่าย คนสว่างขึ้น ฉากหลังมืดลง') : p.lit ? tr('แตะสิ่งของหรือคนในรูป เพื่อเพิ่มหรือเอาแฟลชออกจากตรงนั้น') : tr('ไม่พบคนในรูป แตะสิ่งที่อยากให้โดนแฟลชในรูปได้เลย'));
  const note = el('p', { className: 'hint', id: 'flsay', textContent: say }); note.setAttribute('role', 'status'); const again = btn(tr('หาคนในรูปใหม่'), () => flFind([P[cur]], true)); again.disabled = flBusy;
  box.replaceChildren(el('label', { className: 'chk' }, t, tr('เปิดแฟลช')), note, ...(on ? [s('flash', tr('แรงแฟลช'), 10, 150), s('fbg', tr('ฉากหลังมืดลง'), 0, 100), again] : [])); if (!flBusy) flMsg = '';
}
$('view').onclick = e => {
  const p = P[cur], v = $('view'), q = v.photo; if (S.tab !== 'flash' || draft || flBusy || !p?.flash || !q) return;
  const b = v.getBoundingClientRect(), k = Math.min(b.width / v.width, b.height / v.height), x = ((e.clientX - b.left - (b.width - v.width * k) / 2) / k - q.x) / q.w, y = ((e.clientY - b.top - (b.height - v.height * k) / 2) / k - q.y) / q.h;
  if (x < 0 || y < 0 || x > 1 || y > 1) return; const old = p.mask;
  flJob(tr('กำลังดูตรงที่แตะ…'), async () => { setMask(p, await Flash.tap(await decode(p.blob), old, { x, y })); toast(tr('ปรับจุดที่โดนแฟลชแล้ว'), tr('เลิกทำ'), () => { if (old) setMask(p, old); else { p.mask = p.lit = null; } flashUI(); draw(); thumbs(); }); });
};
// Colour mix: hue, saturation and lightness for one colour family at a time.
let mixOn = 0;
const MIXN = [tr('แดง'), tr('ส้ม'), tr('เหลือง'), tr('เขียว'), tr('ฟ้า'), tr('น้ำเงิน'), tr('ม่วง'), tr('ชมพู')], MIXC = Film.BANDS.map(([, h]) => `rgb(${Film.unLab(.7, .15 * Math.cos(h * Math.PI / 180), .15 * Math.sin(h * Math.PI / 180)).map(v => Math.round(v * 255))})`);
const mixVal = () => withMod(S.sel, S.mod).mix || Array(24).fill(0);
function mixer(fresh) {
  const box = $('mix'), r = withMod(S.sel, S.mod), l = mixVal();
  if (Film.isMono(r)) { box.replaceChildren(el('p', { className: 'hint', textContent: tr('ฟิล์มขาวดำไม่มีสีให้แยกปรับ เลือกฟิล์มสีก่อน') })); return; }
  if (fresh || !$('hues')) {
    const row = el('div', { id: 'hues', role: 'group' }, ...MIXN.map((n, i) => { const b = btn('', () => { mixOn = i; mixer(true); $('hues').children[i].focus(); }); b.setAttribute('aria-label', n); b.style.setProperty('--c', MIXC[i]); b.setAttribute('aria-pressed', i === mixOn); return b; }));
    const s = (q, n) => slider('m-' + q, `${n} (${MIXN[mixOn]})`, [-100, 100, 1], l[mixOn * 3 + q], v => { const m = [...mixVal()]; m[mixOn * 3 + q] = v; modSet('mix', m.some(Boolean) ? m : null); });
    box.replaceChildren(row, s(0, tr('เฉดสี')), s(1, tr('ความอิ่มสี')), s(2, tr('ความสว่างสี')), btn(tr('คืนค่าทุกสี'), () => { modSet('mix', null); mixer(true); }));
  }
  [...$('hues').children].forEach((b, i) => b.classList.toggle('mod', l.slice(i * 3, i * 3 + 3).some(Boolean))); box.lastChild.disabled = !l.some(Boolean);
}
function vals(fresh) {
  if (!draft && S.tab === 'flash') return flashUI(); if (!draft && S.tab === 'curve') return curves(); if (!draft && S.tab === 'mix') return mixer(fresh);
  const l = TILES[S.tab]; if (!l || draft) return; const r = withMod(S.sel, S.mod), stock = r.id.startsWith('stock:'), has = k => k === 'sim' || adjHas(k, r), box = $('tiles');
  let k0 = tileOn[S.tab]; if (!has(k0)) { k0 = tileOn[S.tab] = l.find(has); fresh = true; }
  if (box.dataset.t !== S.tab) { box.dataset.t = S.tab; fresh = true; box.replaceChildren(...l.map(k => { const b = btn('', () => { tileOn[S.tab] = k; vals(true); }); b.dataset.k = k; b.innerHTML = `<svg class="i" aria-hidden="true"><use href="#i-${TICON[k]}"/></svg>`; b.append(el('div', {}, el('span', { textContent: ADJ[k] }), el('b'))); return b; })); }
  for (const b of box.children) { const k = b.dataset.k; b.hidden = !has(k); b.setAttribute('aria-pressed', k === k0); b.classList.toggle('mod', !!S.mod && k in S.mod); b.querySelector('b').textContent = adjShow(k, r[k]); }
  const c = $('vctl'), key = k0 + S.sel + cur; if (fresh || c.dataset.k !== key && !c.contains(document.activeElement)) { control(c, k0, r, modSet); } c.dataset.k = key;
}
function tune() {
  const s = (k, l, r, show) => slider('t-' + k, l, r, S[k], v => { S[k] = v; for (const p of targets()) p[k] = v; draw(); }, show);
  $('tune').replaceChildren(s('strength', tr('ความเข้มของฟิล์ม'), [0, 100, 1], v => v + '%'), s('ev', tr('ความสว่าง (EV)'), [-2, 2, .1], v => sg(+v.toFixed(1))), s('warm', tr('อุ่น / เย็น'), [-10, 10, 1]), s('tint', tr('ม่วง / เขียว'), [-10, 10, 1]),
    btn(tr('คืนค่าเดิม'), () => { const z = { strength: 100, ev: 0, warm: 0, tint: 0 }; Object.assign(S, z); for (const p of targets()) Object.assign(p, z); tune(); draw(); }), el('p', { className: 'hint', textContent: tr('ค่าตรงนี้ใช้กับรูป ไม่เปลี่ยนสูตรที่เก็บไว้ ถ้าติ๊ก “แต่งทุกรูปพร้อมกัน” จะปรับทุกรูปที่เปิดอยู่') }));
}
function frame() {
  const g = el('div', { className: 'opts' }, ...Object.entries(FRAMES).map(([k, v]) => { const b = btn('', () => { S.frame = k; keep(); for (const x of g.children) x.setAttribute('aria-pressed', x === b); draw(); }), c = el('canvas', { width: 1, height: 1 }); c.dataset.f = k; b.append(c, v); b.setAttribute('aria-pressed', S.frame === k); return b; }));
  const c = el('input', { type: 'text', id: 'camin', maxLength: 50, placeholder: camName() || tr('เช่น FUJIFILM X100VI') }); c.value = S.cam; c.oninput = () => { S.cam = c.value.trim(); keep(); draw(); };
  const d = el('input', { type: 'checkbox', id: 'fdark', checked: S.dark }); d.onchange = () => { S.dark = d.checked; keep(); draw(); framePics(); };
  $('frame').replaceChildren(g, el('label', {}, tr('ชื่อกล้องหลังคำว่า Shot on'), c), el('label', {}, d, tr('กรอบสีดำ')), el('p', { className: 'hint', textContent: tr('ถ้าเว้นว่างไว้ จะใช้ชื่อกล้องและค่าถ่ายที่ติดมากับไฟล์รูป (ถ้ามี)') })); framePics();
}
function framePics() { // each frame drawn around the open photo
  if (!small || !P[cur] || $('frame').hidden) return; const r = current(), was = S.frame; small.source(P[cur].sm); small.flash(flOf(P[cur])); const o = small.draw(r, lutFor(r, 17, adj()), S.strength / 100);
  for (const c of $('frame').querySelectorAll('canvas')) { S.frame = c.dataset.f; compose(c, o, r); } S.frame = was;
}

// ---------- save ----------
const jpeg = (blob, name, id = Date.now().toString(36)) => new File([blob], (name || 'film').replace(/[\\/:*?"<>|]+/g, '-').trim() + '-' + id + '.jpg', { type: 'image/jpeg' });
let saveN = 0;
async function save() {
  const list = [...P]; if (!list.length || !big) return; const me = ++saveN, many = list.length > 1, urls = [], files = [], bad = []; $('save').disabled = true;
  const o = $('out'), box = $('outs'); box.className = many ? '' : 'one'; box.replaceChildren(); $('outgo').hidden = true; o.hidden = false;
  $('outx').onclick = () => { saveN++; o.hidden = true; box.replaceChildren(); urls.forEach(u => URL.revokeObjectURL(u)); };
  for (const [i, p] of list.entries()) {
    if (me !== saveN) break; $('outt').textContent = many ? tr('กำลังสร้างรูป {0} จาก {1}…', i + 1, list.length) : tr('กำลังสร้างรูป…'); await new Promise(s => setTimeout(s, 40));
    const c = el('canvas'); let full;
    try {
      const r = { ...lookOf(p) }; full = fit(await decode(p.blob), Math.min(big.max, 8192), MAXPX); small.source(full); small.flash(flOf(p)); full.width = full.height = 0;
      compose(c, small.draw(r, lutFor(r, 33, { ev: p.ev, warm: p.warm, tint: p.tint }), p.strength / 100), r, p.exif); const blob = await toBlob(c); if (me !== saveN) break;
      files.push(jpeg(blob, r.name, Date.now().toString(36) + (many ? '-' + (i + 1) : ''))); const u = URL.createObjectURL(many ? await toBlob(fit(c, 480), .85) : blob); urls.push(u); box.append(el('img', { src: u, alt: tr('รูปที่ ') + (i + 1) }));
    } catch { bad.push(i + 1); } finally { c.width = c.height = 0; if (full) full.width = 0; }
  }
  $('save').disabled = false; small.source(P[cur]?.sm || list[0].sm); small.canvas.width = 1; thumbs(); stripDraw(); if (me !== saveN) return;
  $('outt').textContent = [files.length && (many ? tr('เสร็จแล้ว {0} รูป', files.length) : touch ? tr('กดบันทึกแล้วเลือก “บันทึกภาพ” หรือแตะค้างที่รูป') : tr('รูปพร้อมแล้ว')), bad.length && tr('สร้างไม่ได้: รูปที่ {0}', bad.join(', '))].filter(Boolean).join(' · ');
  $('outgo').hidden = !files.length; $('outgo').textContent = files.length > 1 ? tr('บันทึก {0} รูป', files.length) : tr('บันทึก / แชร์'); $('outgo').onclick = async () => { if (await send(...files)) $('outt').textContent = touch ? tr('ส่งไปยังแผ่นแชร์แล้ว') : tr('ดาวน์โหลดแล้ว'); }; $('outgo').focus();
}

// ---------- recipe from example pictures ----------
const X = { a: null, b: null, box: [0, 0, 1, 1], job: 0, blob: null };
const LONG = 1600;
function openMatch() { if (draft) return toast(tr('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน')); $('ex').hidden = false; matchPaint(); }
function closeMatch() { X.job++; X.a = X.b = null; $('ex').hidden = true; $('xres').replaceChildren(); $('xerr').hidden = true; }
const matchSay = t => { $('xerr').hidden = !t; $('xerr').textContent = t || ''; };
async function matchAdd(slot, files) {
  files = [...files].filter(f => f.type.startsWith('image/') || /\.(hei[cf]|jpe?g|png|webp)$/i.test(f.name)).slice(0, 2); if (!files.length) return; matchSay('');
  try { for (const [i, f] of files.entries()) { const cv = fit(await decode(f), LONG); if (files.length === 2) X[i ? 'b' : 'a'] = cv; else X[slot] = cv; } } catch { return matchSay(tr('เปิดรูปนี้ไม่ได้ ลองใช้ JPG หรือ PNG')); }
  matchFind();
}
const sameShape = () => !X.a || !X.b || Math.abs(X.a.width / X.a.height / (X.b.width / X.b.height) - 1) < .02;
function matchFind() { X.job++; if (X.b) X.box = X.a && sameShape() ? Match.find(X.a, X.b) : Match.find(X.b); matchPaint(); }
function matchPaint() {
  $('xres').replaceChildren(); for (const k of ['a', 'b']) { const w = $('x' + k), c = w.querySelector('canvas'), v = X[k]; w.classList.toggle('has', !!v); if (v) { const s = fit(v, 900); c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); } w.querySelector('.box').hidden = !v || k === 'a' && !X.b; }
  $('xswap').hidden = !(X.a && X.b); $('xadel').hidden = !X.a; $('xgo').disabled = !X.b; $('xhint').hidden = !X.b; $('xgo').textContent = tr('แกะสูตร'); boxPaint(); matchSay(sameShape() ? '' : tr('สองรูปสัดส่วนไม่เท่ากัน ใช้รูปแคปขนาดเดียวกันทั้งคู่ หรือเอารูปก่อนแต่งออก'));
}
function boxPaint() { const [l, t, r, b] = X.box.map(v => v * 100 + '%'); for (const e of document.querySelectorAll('#ex .box')) Object.assign(e.style, { left: l, top: t, width: `calc(${r} - ${l})`, height: `calc(${b} - ${t})` }); }
for (const e of document.querySelectorAll('#ex .box')) { // drag a corner to resize, the middle to move
  let from = null;
  e.onpointerdown = v => { v.preventDefault(); e.setPointerCapture(v.pointerId); const p = e.parentElement.getBoundingClientRect(); from = { x: v.clientX, y: v.clientY, w: p.width, h: p.height, box: [...X.box], c: v.target.dataset.c || 'm' }; };
  e.onpointermove = v => { if (!from) return; const dx = (v.clientX - from.x) / from.w, dy = (v.clientY - from.y) / from.h, [l, t, r, b] = from.box, c = from.c, lim = (x, a, z) => Math.max(a, Math.min(z, x)), m = .08;
    if (c === 'm') { const x = lim(dx, -l, 1 - r), y = lim(dy, -t, 1 - b); X.box = [l + x, t + y, r + x, b + y]; }
    else X.box = [c.includes('w') ? lim(l + dx, 0, r - m) : l, c.includes('n') ? lim(t + dy, 0, b - m) : t, c.includes('e') ? lim(r + dx, l + m, 1) : r, c.includes('s') ? lim(b + dy, t + m, 1) : b]; boxPaint(); };
  e.onpointerup = e.onpointercancel = () => { if (!from) return; from = null; X.job++; $('xres').replaceChildren(); $('xgo').disabled = false; $('xgo').textContent = tr('แกะสูตร'); };
}
const cutBox = (cv, edge) => { const [l, t, r, b] = X.box, w = (r - l) * cv.width, h = (b - t) * cv.height, k = Math.min(1, edge / Math.max(w, h)), c = el('canvas', { width: Math.max(1, w * k), height: Math.max(1, h * k) }); c.getContext('2d').drawImage(cv, l * cv.width, t * cv.height, w, h, 0, 0, c.width, c.height); return c; };
async function matchGo() {
  if (!X.b || !sameShape()) return; const me = ++X.job, two = !!X.a, go = $('xgo'); matchSay(''); go.disabled = true; $('xres').replaceChildren(); go.textContent = tr('กำลังแกะ…'); await new Promise(s => setTimeout(s, 30));
  try {
    const g = two ? Match.pair(X.a, X.b, X.box) : Match.alone(X.b, X.box);
    if (two && g.alike < .6) return matchSay(tr('สองรูปนี้ดูไม่ใช่ภาพเดียวกัน หรือวางไม่ตรงกัน ใช้รูปแคปก่อนและหลังจากโพสต์เดียวกัน'));
    if (g.to.length < 6) return matchSay(tr('รูปนี้มีสีน้อยเกินไป ลองขยายกรอบหรือใช้รูปอื่น'));
    const res = await Match.fit(g, { rough: !two, signal: { get aborted() { return me !== X.job; } }, on: v => { if (me === X.job) go.textContent = tr('กำลังแกะ {0}%', Math.round(v * 100)); } });
    if (me === X.job) matchShow(res, two);
  } catch (e) { if (e?.code !== 'cancelled') matchSay(tr('แกะไม่สำเร็จ ลองปรับกรอบแล้วลองใหม่')); }
  finally { if (me === X.job) { go.disabled = false; go.textContent = tr('แกะสูตร'); } }
}
function matchShow(res, two) {
  let on = 0; const want = cutBox(X.b, 700), src = two ? cutBox(X.a, 700) : P[cur] ? fit(P[cur].sm, 700) : null, got = el('canvas'), info = el('div'), pickRow = el('div', { className: 'row' });
  const close = o => Math.max(0, Math.round(100 - o * 5)), show = i => {
    on = i; const { recipe: r, off, plain } = res.all[i]; [...pickRow.children].forEach((b, q) => b.setAttribute('aria-pressed', q === i));
    if (src && small) { small.source(src); const o = small.draw(r, lutFor(r, 33, {}), 1); got.width = o.width; got.height = o.height; got.getContext('2d').drawImage(o, 0, 0); if (P[cur]) small.source(P[cur].sm); }
    info.replaceChildren(el('p', { textContent: two ? tr('สีต่างจากตัวอย่างเฉลี่ย {0}% (ก่อนแต่งต่าง {1}%)', off.toFixed(1), res.before.toFixed(1)) + (r.fix ? tr(' ถ้าใช้แค่ค่าสูตรบนกล้องจริงจะต่าง {0}%', plain.toFixed(1)) : '') : tr('มีรูปเดียว แอปต้องเดาว่าสีเดิมเป็นอย่างไร ค่าที่ได้จึงเป็นแค่จุดเริ่มต้น ถ้ามีรูปก่อนแต่งจะแม่นกว่ามาก') }),
      el('dl', {}, ...rows(r).filter(([k]) => !['Sharpness', 'Noise red.', 'Clarity', 'Grain'].includes(k)).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v })))));
  };
  res.all.forEach((x, i) => pickRow.append(btn(x.recipe.sim, () => show(i))));
  $('xres').replaceChildren(el('div', { className: 'xcmp' }, el('figure', {}, want, el('figcaption', { textContent: tr('ตัวอย่าง') })), ...(src ? [el('figure', {}, got, el('figcaption', { textContent: two ? tr('สูตรที่แกะได้') : tr('ใส่กับรูปที่เปิดอยู่') }))] : [])), el('h3', { textContent: tr('ฟิล์มที่ใกล้ที่สุด') }), pickRow, info,
    btn(tr('ใช้สูตรนี้'), async () => {
      const r = res.all[on].recipe, shot = await toBlob(cutBox(X.b, 1200), .85); closeMatch();
      queue = [{ r: { ...r, name: '', notes: two ? tr('แกะโทนจากรูปก่อน/หลัง') : tr('เดาโทนจากรูปเดียว') }, shot, seen: Object.keys(LABEL), unsure: [], say: tr('ตั้งชื่อแล้วบันทึกได้เลย เกรน ความคม และ Clarity แกะจากรูปไม่ได้ เลือกเองได้ด้านล่าง') }]; next(); $('e-name')?.focus();
    }, 'go'));
  show(0); $('xres').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('match').onclick = openMatch; $('xclose').onclick = closeMatch; $('xgo').onclick = matchGo;
let xslot = 'b'; for (const k of ['a', 'b']) $('x' + k + 'pick').onclick = () => { xslot = k; $('fMatch').click(); };
$('fMatch').onchange = e => { matchAdd(xslot, e.target.files); e.target.value = ''; };
$('xswap').onclick = () => { [X.a, X.b] = [X.b, X.a]; X.job++; matchPaint(); }; $('xadel').onclick = () => { X.a = null; matchFind(); };

// ---------- camera ----------
// Live view: video frame -> small canvas -> the same shader as the editor. A shot is the full video frame.
const RATIO = { '4:3': 4 / 3, '3:2': 3 / 2, '1:1': 1, '16:9': 16 / 9 };
const C = { on: false, front: false, ratio: '4:3', ev: 0, mods: {}, ...store.get('film-cam', {}), stream: null, busy: 0 };
Object.assign(C, { on: false, stream: null, busy: 0, zoom: 1, dz: 1, range: null, best: '' });
const vid = el('video', { muted: true, playsInline: true, autoplay: true }); for (const a of ['playsinline', 'muted', 'autoplay']) vid.setAttribute(a, '');
$('cbox').prepend(vid); // iOS only plays a stream that is on the page
let lens = null, seq = 0, tick = 0, lastT = -1;
const keepCam = () => store.set('film-cam', { front: C.front, ratio: C.ratio, ev: C.ev, mods: C.mods });
function crop() { // centre crop of the current frame, following the way the phone is held
  const w = vid.videoWidth, h = vid.videoHeight, q = RATIO[C.ratio], a = w >= h ? q : 1 / q;
  const cw = Math.min(w, h * a) / C.dz, ch = Math.min(h, w / a) / C.dz; return [(w - cw) / 2, (h - ch) / 2, cw, ch];
}
function grab(cv, edge) {
  const [x, y, w, h] = crop(), k = Math.min(1, edge / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } cv.getContext('2d').drawImage(vid, x, y, w, h, 0, 0, W, H); return cv;
}
const liveCv = el('canvas'), camLut = r => lutFor(r, 33, { ev: C.ev, warm: 0, tint: 0 });
function live() {
  if (!C.on) return;
  if (vid.readyState >= 2 && vid.videoWidth && vid.currentTime !== lastT) {
    lastT = vid.currentTime;
    lens.source(grab(liveCv, 1080)); const r = camLook(), o = lens.draw(r, camLut(r)), v = $('cview');
    if (v.width !== o.width || v.height !== o.height) { v.width = o.width; v.height = o.height; } v.getContext('2d').drawImage(o, 0, 0); $('cwait').hidden = true;
  }
  tick = requestAnimationFrame(live);
}
function halt() { seq++; C.on = false; lastT = -1; clearTimeout(C.wait); cancelAnimationFrame(tick); C.stream?.getTracks().forEach(t => t.stop()); C.stream = null; vid.srcObject = null; }
const camSay = (t, fail) => { $('cwait').hidden = false; $('cwait').firstElementChild.textContent = t; $('cfail').hidden = !fail; };
const CAMFAIL = { NoApi: tr('เบราว์เซอร์นี้เปิดกล้องในหน้าเว็บไม่ได้ ถ้าเปิดลิงก์จากในแอปอื่น ให้เปิดใน Safari แทน'), NotAllowedError: tr('ยังไม่ได้อนุญาตให้ใช้กล้อง ไปที่ ตั้งค่า > แอป > Safari > กล้อง เลือก “ถาม” หรือ “อนุญาต” แล้วเปิดใหม่'), NotFoundError: tr('ไม่พบกล้องในเครื่องนี้'), NotReadableError: tr('แอปอื่นใช้กล้องอยู่ ปิดแอปนั้นแล้วลองใหม่') };
// ---------- lenses ----------
// An iPhone lists each lens, plus one combined back camera that covers all of them and switches lens as it zooms.
// The combined one is recognised by a zoom range that starts below 1. Its zoom numbers match the Camera app.
const FULL = { width: { ideal: 4032 }, height: { ideal: 3024 } };
async function widest(st, ask) {
  const has = st.getVideoTracks()[0], now = has.getSettings?.().deviceId, own = has.getCapabilities?.().zoom; C.best = now || 'default';
  if (own?.min < 1) return st;
  const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput'), zoomOf = d => { try { return d.getCapabilities?.() || {}; } catch { return {}; } };
  const pickd = all.map(d => ({ d, c: zoomOf(d) })).filter(x => x.d.deviceId !== now && !(x.c.facingMode || []).includes('user') && x.c.zoom?.min < 1).sort((a, b) => b.c.zoom.max - a.c.zoom.max)[0]
    || all.filter(d => /triple|dual wide|สามตัว|สามเลนส์/i.test(d.label)).map(d => ({ d }))[0];
  if (!pickd) return st;
  st.getTracks().forEach(t => t.stop()); // a phone opens one camera at a time
  try { const n = await ask({ deviceId: { exact: pickd.d.deviceId }, ...FULL }); C.best = pickd.d.deviceId; return n; }
  catch { return ask({ facingMode: { ideal: 'environment' }, ...FULL }); }
}
// iPhone 18 Pro Max: ultra wide 13 mm, main 24 mm (2x is its centre crop), telephoto 100 mm (8x is its centre crop)
const STOPS = [.5, 1, 2, 4, 8], MAXZ = 15, mmOf = z => z < 1 ? z * 26 : z < 4 ? z * 24 : z * 25;
const zmin = () => C.range ? Math.min(1, C.range[0]) : 1, zmax = () => Math.max(MAXZ, 1);
let zWant = null, zBusy = false;
function setZoom(z) {
  C.zoom = Math.max(zmin(), Math.min(zmax(), z)); const hw = C.range ? Math.max(C.range[0], Math.min(C.range[1], C.zoom)) : 1; C.dz = Math.max(1, C.zoom / hw); lensMarks();
  if (C.range) { zWant = hw; pushZoom(); }
}
async function pushZoom() { // one request at a time, always the newest
  if (zBusy) return; zBusy = true;
  while (zWant !== null) { const v = zWant, t = C.stream?.getVideoTracks()[0]; zWant = null; if (t) await t.applyConstraints({ advanced: [{ zoom: v }] }).catch(() => {}); }
  zBusy = false;
}
const zt = z => String(+z.toFixed(1)).replace(/^0/, '');
function lenses() {
  $('clens').replaceChildren(...(C.front ? [1, 2] : STOPS).filter(z => z >= zmin() - .01).map(z => { const b = btn('', () => setZoom(z)); b.dataset.z = z; b.setAttribute('aria-label', tr('ซูม {0} เท่า', z)); return b; }));
}
function lensMarks() { // the nearest lens at or below the zoom shows the live number, as on the iPhone
  const l = [...$('clens').children], on = l.filter(b => +b.dataset.z <= C.zoom + .001).at(-1) || l[0];
  for (const b of l) { const a = b === on; b.setAttribute('aria-pressed', a); b.textContent = a ? zt(C.zoom) + '×' : zt(+b.dataset.z); }
  $('cmm').textContent = C.front ? '' : `≈ ${Math.round(mmOf(C.zoom))} mm`;
}
async function start() {
  halt(); const me = seq; camSay(tr('กำลังเปิดกล้อง…'));
  try {
    lens ||= new Film.Renderer(); if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NoApi' };
    const ask = video => navigator.mediaDevices.getUserMedia({ audio: false, video }), side = { ideal: C.front ? 'user' : 'environment' };
    let st = await ask({ ...(C.best && !C.front ? { deviceId: { ideal: C.best } } : { facingMode: side }), ...FULL }).catch(e => { if (e?.name === 'NotAllowedError' || e?.name === 'NotFoundError') throw e; return ask({ facingMode: side }); });
    if (!C.front && !C.best && me === seq) st = await widest(st, ask);
    if (me !== seq || $('cam').hidden) { st.getTracks().forEach(t => t.stop()); return; }
    C.stream = st; vid.srcObject = st; vid.play().catch(() => {}); $('cview').classList.toggle('flip', C.front); C.on = true; live();
    C.wait = setTimeout(() => { if (me === seq && lastT < 0) camSay(tr('กล้องยังไม่ส่งภาพ แตะ “ลองใหม่” อีกครั้ง'), true); }, 7000);
    const t = st.getVideoTracks()[0]; t.onended = () => { if (me === seq) { halt(); camSay(tr('กล้องหยุดทำงาน'), true); } };
    const cap = t.getCapabilities?.() || {}; C.range = cap.zoom && cap.zoom.max > cap.zoom.min ? [cap.zoom.min, cap.zoom.max] : null; $('ctorch').hidden = !cap.torch; $('ctorch').setAttribute('aria-pressed', false);
    lenses(); setZoom(1);
  } catch (e) { if (me === seq) camSay(CAMFAIL[e?.name] || tr('เปิดกล้องไม่สำเร็จ ({0}: {1})', e?.name || 'Error', String(e?.message || '').slice(0, 80)), true); }
}
function camLabel() {
  const r = byId(S.sel) || STOCK[0]; $('cratio').textContent = C.ratio; $('cevo').textContent = sg(+(+C.ev).toFixed(1)); $('cevb').textContent = 'EV ' + $('cevo').textContent; $('cev').value = C.ev;
  for (const b of $('cstrip').children) { const on = b.dataset.id === r.id; b.setAttribute('aria-pressed', on); b.classList.toggle('mod', !!C.mods[b.dataset.id]); if (on) $('cstrip').scrollTo({ left: b.offsetLeft - ($('cstrip').clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }
}
function choose(id) { S.sel = id; keep(); camLabel(); adjPaint(); }
function camStrip() { $('cstrip').replaceChildren(...[...mine, ...STOCK].map(r => { const b = btn(r.name || tr('ไม่มีชื่อ'), () => choose(r.id)); b.dataset.id = r.id; return b; })); }
// ---------- recipe values while shooting ----------
// Changes sit in C.mods, one set per recipe, and stay until reset or saved. The stored recipe is not touched.
const camLook = () => withMod(S.sel, C.mods[S.sel]);
const ADJ = { sim: 'Film', exp: 'Exposure', highlight: 'Highlight', shadow: 'Shadow', color: 'Color', monoWC: 'Mono WC', monoMG: 'Mono MG', wb: 'WB', kelvin: 'Kelvin', wbR: 'WB Red', wbB: 'WB Blue', dr: 'DR', drp: 'DR priority', clarity: 'Clarity', grain: 'Grain', grainSize: 'Grain size', cce: 'Color Chrome', ccb: 'FX Blue', sharpness: 'Sharpness', nr: 'Noise red.' };
const adjHas = (k, r) => k === 'sim' ? !r.id.startsWith('stock:') : k === 'kelvin' ? r.wb === 'Kelvin' : k === 'color' ? !Film.isMono(r) : k === 'monoWC' || k === 'monoMG' ? Film.isMono(r) : k === 'grainSize' ? r.grain !== 'Off' : true;
const adjShow = (k, v) => k === 'kelvin' ? v + 'K' : k === 'exp' ? third(v) : Film.NUM[k] ? sg(v) : v;
let adjKey = 'highlight';
function adjSet(k, v) {
  if (k === 'exp') v = Film.norm({ exp: v }).exp;
  const id = camLook().id, b = byId(id), m = { ...C.mods[id] }; if (same3(v, b[k])) delete m[k]; else m[k] = v;
  if (Object.keys(m).length) C.mods[id] = m; else delete C.mods[id];
  keepCam(); adjMarks(); for (const c of $('cstrip').children) c.classList.toggle('mod', !!C.mods[c.dataset.id]);
}
function adjust(on) { $('cadj').hidden = !on; $('cpick').hidden = on; if (on) { $('aname').hidden = true; $('amain').hidden = false; adjPaint(true); } else { camLabel(); adjMarks(); } }
function adjMarks() {
  const r = camLook(), m = C.mods[r.id]; $('atitle').textContent = r.name || tr('ไม่มีชื่อ'); $('areset').disabled = $('asave').disabled = !m; $('cadjb').classList.toggle('on', !!m);
  for (const b of $('akeys').children) { const k = b.dataset.k; b.hidden = !adjHas(k, r); b.setAttribute('aria-pressed', k === adjKey); b.classList.toggle('mod', !!m && k in m); b.lastChild.textContent = adjShow(k, r[k]); }
}
function adjPaint(jump) {
  if ($('cadj').hidden) return adjMarks(); const r = camLook(); if (!adjHas(adjKey, r)) adjKey = 'highlight';
  if (!$('akeys').children.length) $('akeys').append(...Object.keys(ADJ).map(k => { const b = btn('', () => { adjKey = k; adjPaint(true); }); b.dataset.k = k; b.append(el('span', { textContent: ADJ[k] }), el('b')); return b; }));
  adjMarks(); const k = adjKey, box = $('actl');
  control(box, k, r, adjSet);
  if (jump) for (const [w, b] of [[$('akeys'), $('akeys').querySelector('[aria-pressed=true]')], [box, box.querySelector('[aria-pressed=true]')]]) w.scrollLeft = b ? b.offsetLeft - (w.clientWidth - b.offsetWidth) / 2 : 0;
}
function adjSave() { // name form: the same name replaces the recipe, a new name adds one
  const r = camLook(), own = !r.id.startsWith('stock:'); $('amain').hidden = true; $('aname').hidden = false; $('aover').hidden = !own; let n = 2, base = r.name || r.sim; while (mine.some(x => x.name === base + ' ' + n)) n++; $('anew').value = base + ' ' + n;
}
function adjStore(over) {
  const r = camLook(), m = C.mods[r.id], old = byId(r.id); if (!m) return;
  const x = over ? clean(r) : clean({ ...r, id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: Date.now(), shot: '', name: $('anew').value.trim() || r.sim });
  delete C.mods[r.id]; keepCam(); put(x); S.sel = x.id; keep(); camStrip(); adjust(false); navigator.storage?.persist?.().catch(() => {});
  toast(over ? tr('อัปเดตสูตร “{0}” แล้ว', x.name) : tr('เพิ่มสูตร “{0}” แล้ว', x.name), tr('เลิกทำ'), () => {
    if (over) put(old); else { mine = mine.filter(y => y.id !== x.id); keepAll(); } C.mods[r.id] = m; keepCam(); S.sel = r.id; keep();
    if ($('cam').hidden) { if (P[cur]) Object.assign(S, setOf(P[cur])); library(); draw(); } else { camStrip(); choose(r.id); }
  });
}
function openCam() {
  if (draft) return toast(tr('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน'));
  camStrip(); $('cam').hidden = false; adjust(false); camLabel(); rollInfo(); start();
}
function closeCam() { halt(); $('cam').hidden = true; if (P[cur]) Object.assign(S, setOf(P[cur])); keep(); library(); draw(); }
async function shoot() {
  if (!C.on || !vid.videoWidth || C.busy > 2) return; C.busy++;
  const r = { ...camLook() }, mod = C.mods[r.id] ? { ...C.mods[r.id] } : null, lt = camLut(r), raw = grab(el('canvas'), Math.min(lens.max, 4096)), c = el('canvas'), id = Date.now();
  $('cview').classList.remove('snap'); void $('cview').offsetWidth; $('cview').classList.add('snap');
  try {
    lens.source(raw); compose(c, lens.draw(r, lt), r, {}); const shot = { id, name: r.name, sel: r.id, mod, ev: C.ev, saved: false, out: await toBlob(c).then(pack), raw: await toBlob(raw).then(pack) };
    if (await idb('readwrite', s => s.put(shot, 'roll:' + id)) === undefined) toast(tr('เก็บรูปลงเครื่องไม่ได้ พื้นที่อาจเต็ม')); else navigator.storage?.persist?.().catch(() => {});
  } catch { toast(tr('ถ่ายไม่สำเร็จ ลองอีกครั้ง')); } finally { raw.width = c.width = 0; C.busy--; rollInfo(); }
}
const rollAll = async () => ((await idb('readonly', s => s.getAll(IDBKeyRange.bound('roll:', 'roll:~')))) || []).map(x => ({ ...x, out: unpack(x.out), raw: unpack(x.raw) })).filter(x => x.out && x.raw).sort((a, b) => b.id - a.id);
const putShot = async x => putIdb('roll:' + x.id, { ...x, out: await pack(x.out), raw: await pack(x.raw) });
let rollUrls = [], thumbUrl = '';
async function rollInfo() {
  const l = await rollAll(), n = l.filter(x => !x.saved).length, b = $('croll'); URL.revokeObjectURL(thumbUrl); thumbUrl = l[0] ? URL.createObjectURL(l[0].out) : '';
  b.style.backgroundImage = thumbUrl ? `url(${thumbUrl})` : ''; b.firstElementChild.textContent = n || ''; b.setAttribute('aria-label', tr('รูปที่ถ่าย {0} รูป ยังไม่บันทึก {1}', l.length, n));
}
async function openRoll() {
  halt(); const l = await rollAll(), left = l.filter(x => !x.saved); rollUrls.forEach(u => URL.revokeObjectURL(u)); rollUrls = [];
  $('rollt').textContent = l.length ? tr('รูปที่ถ่าย {0} รูป', l.length) : tr('ยังไม่มีรูป กดปุ่มชัตเตอร์เพื่อถ่าย');
  $('rsave').hidden = !l.length; $('rsave').textContent = left.length ? tr('บันทึก {0} รูป', left.length) : tr('บันทึกทั้งหมดอีกครั้ง'); $('rclear').hidden = !l.some(x => x.saved);
  $('rsave').onclick = async () => { const q = left.length ? left : l; if (await send(...q.map(x => jpeg(x.out, x.name, x.id.toString(36))))) { for (const x of q) await putShot({ ...x, saved: true }); await openRoll(); } };
  $('rclear').onclick = async () => { for (const x of l) if (x.saved) await idb('readwrite', s => s.delete('roll:' + x.id)); openRoll(); };
  $('rgrid').replaceChildren(...l.map(x => { const u = URL.createObjectURL(x.out); rollUrls.push(u);
    return el('figure', {}, el('img', { src: u, alt: tr('รูปที่ถ่ายด้วย ') + x.name }), el('figcaption', { textContent: x.name + (x.saved ? tr(' · บันทึกแล้ว') : '') }), el('div', { className: 'row' },
      btn(tr('แต่งต่อ'), async () => { $('roll').hidden = true; await addPhotos([{ blob: x.raw, name: x.name, set: { sel: byId(x.sel) ? x.sel : S.sel, mod: x.mod || null, strength: 100, ev: x.ev || 0, warm: 0, tint: 0 } }]); closeCam(); go('ed'); }),
      btn(tr('ลบ'), async () => { await idb('readwrite', s => s.delete('roll:' + x.id)); await openRoll(); toast(tr('ลบรูปแล้ว'), tr('เลิกทำ'), async () => { await putShot(x); openRoll(); }); }))); }));
  $('roll').hidden = false;
}
$('camb').onclick = openCam; $('cclose').onclick = closeCam; $('cshot').onclick = shoot; $('croll').onclick = openRoll;
$('rback').onclick = () => { $('roll').hidden = true; rollInfo(); start(); };
$('cflip').onclick = () => { C.front = !C.front; keepCam(); start(); };
$('cratio').onclick = () => { const k = Object.keys(RATIO); C.ratio = k[(k.indexOf(C.ratio) + 1) % k.length]; keepCam(); camLabel(); };
$('cev').oninput = () => { C.ev = +$('cev').value; $('cevo').textContent = sg(+C.ev.toFixed(1)); $('cevb').textContent = 'EV ' + $('cevo').textContent; keepCam(); };
$('cevb').onclick = () => { const o = $('cevw'); o.hidden = !o.hidden; $('cevb').setAttribute('aria-expanded', !o.hidden); };
$('ctorch').onclick = () => { const b = $('ctorch'), v = b.getAttribute('aria-pressed') !== 'true'; C.stream?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: v }] }).then(() => b.setAttribute('aria-pressed', v)).catch(() => { b.hidden = true; }); };
$('cnative').onclick = () => $('fNative').click();
$('fNative').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) addPhotos([{ blob: f, set: { sel: S.sel, mod: C.mods[S.sel] ? { ...C.mods[S.sel] } : null, strength: 100, ev: C.ev, warm: 0, tint: 0 } }]).then(() => { closeCam(); go('ed'); }); };
$('cadjb').onclick = () => adjust(true); $('adone').onclick = () => adjust(false); $('asave').onclick = adjSave; $('aover').onclick = () => adjStore(true);
$('areset').onclick = () => { const id = camLook().id, m = C.mods[id]; if (!m) return; delete C.mods[id]; keepCam(); adjPaint(); toast(tr('กลับเป็นค่าเดิมของสูตรแล้ว'), tr('เลิกทำ'), () => { C.mods[id] = m; keepCam(); adjPaint(); }); };
$('acancel').onclick = () => { $('aname').hidden = true; $('amain').hidden = false; }; $('aname').onsubmit = e => { e.preventDefault(); adjStore(false); };
$('cretry').onclick = start; $('cnat2').onclick = () => $('fNative').click();
{ // one finger sideways changes the recipe, two fingers zoom
  const v = $('cbox'), pt = new Map(); let x0 = null, gap = 0, z0 = 1;
  const span = () => { const [a, b] = [...pt.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  v.addEventListener('pointerdown', e => { if (e.target.closest('button,input')) return; pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 1) x0 = e.clientX; else if (pt.size === 2) { x0 = null; gap = span(); z0 = C.zoom; } });
  v.addEventListener('pointermove', e => { if (!pt.has(e.pointerId)) return; pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 2 && gap && C.on) setZoom(z0 * span() / gap); });
  const up = e => { if (!pt.delete(e.pointerId)) return; gap = 0; const d = x0 === null || e.type !== 'pointerup' ? 0 : e.clientX - x0; x0 = null; if (Math.abs(d) < 45) return;
    const l = [...$('cstrip').children].map(b => b.dataset.id), i = l.indexOf(S.sel); choose(l[(i + (d < 0 ? 1 : -1) + l.length) % l.length]); };
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) v.addEventListener(t, up);
  v.addEventListener('wheel', e => { e.preventDefault(); if (C.on) setZoom(C.zoom * Math.exp(-e.deltaY / 400)); }, { passive: false });
}
document.addEventListener('visibilitychange', () => { if ($('cam').hidden || !$('roll').hidden) return; if (document.hidden) halt(); else start(); });
addEventListener('keydown', e => { if ($('cam').hidden || !$('roll').hidden) return; if (e.key === 'Escape') { if ($('cadj').hidden) closeCam(); else adjust(false); } else if (e.key === ' ' && !/^(BUTTON|INPUT)$/.test(e.target.tagName)) { e.preventDefault(); shoot(); } });

// ---------- events ----------
$('open').onclick = () => $('fPhoto').click(); $('import').onclick = () => $('fShot').click(); $('blank').onclick = () => openEdit({ ...Film.BASE });
const openFiles = l => { l = [...l].filter(f => f.type.startsWith('image/') || /\.(hei[cf]|jpe?g|png|webp)$/i.test(f.name)); if (draft) return toast(tr('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน')); if (l.length) addPhotos(l.map(blob => ({ blob }))); };
$('fPhoto').onchange = e => { openFiles(e.target.files); e.target.value = ''; };
$('all').checked = S.all; $('all').onchange = () => { S.all = $('all').checked; if (S.all && P[cur]) for (const p of P) { p.sel = P[cur].sel; p.mod = P[cur].mod; } keep(); draw(); };
$('fShot').onchange = e => { importShots(e.target.files); e.target.value = ''; };
$('stop').onclick = () => ctl?.abort(); $('q').oninput = library; $('save').onclick = save;
for (const b of $('tabs').children) b.onclick = () => tab(b.dataset.t);
for (const b of $('home').children) if (b.dataset.v) b.onclick = () => go(b.dataset.v);
$('back').onclick = $('all2').onclick = () => go('lib'); $('more').onclick = () => info(S.sel); $('shx').onclick = closeInfo; $('sheet').onclick = e => { if (e.target === $('sheet')) closeInfo(); };
$('unmod').onclick = () => { const old = targets().map(p => [p, p.mod]), back = l => { for (const [p, m] of l) p.mod = m; S.mod = P[cur]?.mod || null; vals(true); draw(); }; back(old.map(([p]) => [p, null])); toast(tr('กลับเป็นค่าเดิมของสูตรแล้ว'), tr('เลิกทำ'), () => back(old)); };
$('keepmod').onclick = () => { const r = withMod(S.sel, S.mod); openEdit({ ...r, id: '', shot: '', name: (r.name || r.sim) + ' 2' }); };
addEventListener('keydown', e => { if (e.key === 'Escape') closeInfo(); });
for (const b of document.querySelectorAll('.lang button')) { b.setAttribute('aria-pressed', b.dataset.l === LANG); b.onclick = async () => { if (b.dataset.l === LANG || ctl) return; try { localStorage.setItem('film-lang', b.dataset.l); } catch { return; } if (P.some(p => p.key)) await remember(); location.reload(); }; }
// iOS home-screen quirk: the page is laid out shorter than the screen by the status bar, although it starts under it (top inset > 0)
const short = () => { const p = document.body.appendChild(el('i')); p.style.cssText = 'position:fixed;visibility:hidden;height:var(--sat)'; const top = p.offsetHeight; p.remove();
  document.documentElement.classList.toggle('short', !!navigator.standalone && innerHeight > innerWidth && top > 0 && screen.height - innerHeight > 20); };
short(); addEventListener('resize', short); addEventListener('pageshow', short);
$('drop1').onclick = () => { if (draft) return toast(tr('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน')); if (P.length) dropPhoto(cur); };
$('cmp').onclick = () => { showSrc = !showSrc; $('cmp').setAttribute('aria-pressed', showSrc); draw(); };
for (const [id, fn] of [['stage', openFiles], ['lib', importShots], ['imp', importShots]]) {
  const z = $(id); z.ondragover = e => { e.preventDefault(); z.classList.add('drop'); }; z.ondragleave = e => { if (!z.contains(e.relatedTarget)) z.classList.remove('drop'); };
  z.ondrop = e => { e.preventDefault(); z.classList.remove('drop'); if (e.dataTransfer.files.length) fn(e.dataTransfer.files); };
}
addEventListener('paste', e => { const f = [...e.clipboardData?.files || []]; if (f.length) { e.preventDefault(); importShots(f); } });

$('pgo').onclick = importText; $('backup').onclick = backup; $('restore').onclick = () => $('fBack').click();
$('fBack').onchange = e => { const f = e.target.files[0]; if (f) restore(f); e.target.value = ''; };
tune(); frame(); library(); tab(S.tab); go(['lib', 'imp', 'ed'].includes(S.view) ? S.view : 'lib');
if (/^https?:$/.test(location.protocol)) navigator.serviceWorker?.register('sw.js').catch(() => {});
(async () => {
  const b = await idb('readonly', s => s.get('last')), l = [];
  if (b instanceof Blob) l.push({ blob: b });
  else if (Array.isArray(b)) for (const x of b) { const blob = unpack(x.key && await idb('readonly', s => s.get(x.key))); if (!blob) continue; const mk = x.set?.flash && unpack(await idb('readonly', s => s.get(x.key + ':m'))); l.push({ blob, key: x.key, name: x.name, set: x.set, saved: true, mask: mk ? await decode(mk).then(i => fit(i, 640)).catch(() => null) : null }); }
  const known = new Set(l.flatMap(x => [x.key, x.key + ':m'])), all = await idb('readonly', s => s.getAllKeys(IDBKeyRange.bound('ph:', 'ph:~'))) || []; if (P.length) return;
  for (const k of all) if (!known.has(k)) await idb('readwrite', s => s.delete(k));
  if (l.length) await addPhotos(l);
  if (!P.length) await addSample();
})().catch(() => {});
Promise.all(['500 20px Inter', '700 20px Inter', '500 20px Anuphan', '600 20px Anuphan', '700 20px Anuphan'].map(f => document.fonts.load(f, 'aก'))).then(draw).catch(() => {});
}

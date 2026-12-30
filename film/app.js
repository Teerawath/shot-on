'use strict';
{
const $ = i => document.getElementById(i);
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };
const touch = matchMedia('(pointer:coarse)').matches, MAXPX = touch ? 12.6e6 : 24e6;

const STOCK = Object.keys(Film.SIMS).map(s => ({ ...Film.BASE, id: 'stock:' + s, name: s, sim: s }));
const FRAMES = { none: 'ไม่มีกรอบ', bar: 'แถบ Shot on', border: 'ขอบขาว', polaroid: 'โพลารอยด์', over: 'ตัวหนังสือบนภาพ', card: 'การ์ดสูตร' };
const S = { sel: 'stock:Classic Neg.', tab: 'film', strength: 100, ev: 0, warm: 0, tint: 0, frame: 'bar', dark: false, cam: '', ...store.get('film-ui', {}) };
// First visit only. Values read from posts by @mericpando and @clubderetro.
const START = [
  { id: 'start-golden', at: 2, name: 'Golden Memory', sim: 'Classic Chrome', wb: 'Kelvin', kelvin: 5600, wbR: 5, wbB: -6, dr: 'DR400', highlight: -1, shadow: 2, color: 2, sharpness: -2, nr: -4, clarity: -4, grain: 'Weak', grainSize: 'Large', cce: 'Strong', ccb: 'Weak', notes: 'Warm - Soft - Everyday\nจาก @mericpando' },
  { id: 'start-retro', at: 1, name: 'Club De Retro CC', sim: 'Classic Chrome', highlight: -1, shadow: -1, cce: 'Strong', iso: 'Auto', notes: 'FUJIFILM X100VI, แฟลชในตัว M 1/1\nจาก @clubderetro' },
];
function load() { const l = store.get('film-recipes', null); return Array.isArray(l) ? l.filter(x => x && x.id) : START; }
let mine = load().map(clean), draft = null, queue = [], photo = null, photoExif = {}, showSrc = false;
const byId = id => mine.find(r => r.id === id) || STOCK.find(r => r.id === id);
const current = () => draft || byId(S.sel) || STOCK[0];
const keep = () => store.set('film-ui', { sel: S.sel, tab: S.tab, frame: S.frame, dark: S.dark, cam: S.cam });
function clean(o) { return { ...Film.norm(o), id: String(o.id), at: +o.at || 0, shot: typeof o.shot === 'string' ? o.shot : '' }; }

let tt, tEnd;
function toast(msg, act, fn, end) {
  clearTimeout(tt); tEnd?.(); tEnd = end; const b = $('toast').lastElementChild;
  $('toast').firstElementChild.textContent = msg; b.textContent = act || 'ปิด';
  b.onclick = () => { clearTimeout(tt); $('toast').hidden = true; const e = tEnd; tEnd = null; fn ? fn() : e?.(); };
  $('toast').hidden = false; tt = setTimeout(() => { $('toast').hidden = true; const e = tEnd; tEnd = null; e?.(); }, 6500);
}

// ---------- photo ----------
let big, small;
try { big = new Film.Renderer(); small = new Film.Renderer(); } catch { $('stage').prepend(el('p', { className: 'warn', textContent: 'เบราว์เซอร์นี้ไม่รองรับ WebGL2 จึงแต่งภาพไม่ได้ ลองอัปเดตเบราว์เซอร์หรือเปิดด้วยเครื่องอื่น' })); }
async function decode(blob) {
  const u = URL.createObjectURL(blob), i = new Image(); i.src = u;
  try { await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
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
let loadN = 0;
async function setPhoto(blob, save) {
  const n = ++loadN; let im;
  try { im = await decode(blob); } catch { toast('เปิดรูปนี้ไม่ได้ ลองใช้ไฟล์ JPG, PNG หรือ WebP'); return; }
  const ex = await blob.slice(0, 262144).arrayBuffer().then(readExif).catch(() => ({})); if (n !== loadN) return;
  photo = blob; photoExif = ex;
  if (big) { big.source(fit(im, 1600)); small.source(fit(im, 220)); }
  if (save) idb('readwrite', s => s.put(blob, 'last'));
  if ($('camin')) $('camin').placeholder = camName() || 'เช่น FUJIFILM X100VI';
  draw(); thumbs();
}

// ---------- render ----------
const lutMemo = new Map();
function lutFor(r, n, adj) {
  const k = JSON.stringify([n, adj || 0, r.sim, r.wb, r.kelvin, r.wbR, r.wbB, r.dr, r.drp, r.highlight, r.shadow, r.color, r.cce, r.ccb, r.monoWC, r.monoMG]);
  if (!lutMemo.has(k)) { if (lutMemo.size > 120) lutMemo.delete(lutMemo.keys().next().value); lutMemo.set(k, Film.lut(r, n, adj)); }
  return lutMemo.get(k);
}
const adj = () => ({ ev: S.ev, warm: S.warm, tint: S.tint });
let raf = 0;
function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
function paint() {
  if (!big?.w) return; const r = current();
  compose($('view'), big.draw(r, lutFor(r, 33, adj()), showSrc ? 0 : S.strength / 100), r);
  $('now').textContent = showSrc ? 'ต้นฉบับ' : r.name || 'สูตรใหม่';
}
let job = 0;
function thumbs() {
  if (!small?.w) return; const me = ++job, list = [...document.querySelectorAll('.card')];
  const step = () => { if (me !== job) return; const t = performance.now();
    while (list.length && performance.now() - t < 14) { const c = list.shift(), r = byId(c.dataset.id); if (!r) continue;
      const v = c.firstElementChild, s = small.draw({ ...r, grain: 'Off' }, lutFor(r, 17)); v.width = s.width; v.height = s.height; v.getContext('2d').drawImage(s, 0, 0); }
    if (list.length) setTimeout(step, 0); };
  step();
}

// ---------- frames ----------
const sg = v => v > 0 ? '+' + v : String(v).replace('-', '−');
const wbText = r => (r.wb === 'Kelvin' ? r.kelvin + 'K' : r.wb) + (r.wbR || r.wbB ? ` R${sg(r.wbR)} B${sg(r.wbB)}` : '');
function rows(r) {
  const m = Film.isMono(r);
  return [['Film', r.sim], ['White balance', wbText(r)], ['Dynamic range', r.dr], r.drp !== 'Off' && ['DR priority', r.drp], ['Highlight', sg(r.highlight)], ['Shadow', sg(r.shadow)],
    m ? (r.monoWC || r.monoMG) && ['Mono WC / MG', sg(r.monoWC) + ' / ' + sg(r.monoMG)] : ['Color', sg(r.color)],
    ['Sharpness', sg(r.sharpness)], ['Noise red.', sg(r.nr)], ['Clarity', sg(r.clarity)], ['Grain', r.grain === 'Off' ? 'Off' : r.grain + ', ' + r.grainSize], ['Color Chrome', r.cce], ['FX Blue', r.ccb], r.iso && ['ISO', r.iso], r.ev && ['Exposure', r.ev]].filter(Boolean);
}
const FONT = 'Inter,Anuphan,system-ui,sans-serif';
function compose(cv, img, r, ex) {
  const w = img.width, h = img.height, f = S.frame, u = Math.sqrt(w * h) / 100, x = cv.getContext('2d');
  const list = rows(r), narrow = w < h * 1.15, cols = narrow ? 2 : 4, nr = Math.ceil(list.length / cols);
  let l = 0, t = 0, b = 0;
  if (f === 'bar') b = 13 * u; if (f === 'border') { l = t = 4.5 * u; b = 13 * u; } if (f === 'polaroid') { l = t = 5 * u; b = 21 * u; } if (f === 'card') b = (13 + nr * 5.2) * u;
  const W = Math.round(w + 2 * l), H = Math.round(h + t + b); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const paper = S.dark ? '#111312' : '#fff', ink = S.dark ? '#f3f5f3' : '#151a17', mut = S.dark ? '#a5ada8' : '#66706a';
  x.fillStyle = paper; x.fillRect(0, 0, W, H); x.drawImage(img, Math.round(l), Math.round(t));
  if (f === 'none') return;
  const name = r.name || 'สูตรใหม่', film = name === r.sim ? '' : r.sim, cam = camName(ex), sl = shotLine(ex), col = Film.SIMS[r.sim].col, by = t + h;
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
function card(r) {
  const c = el('button', { type: 'button', className: 'card' }, el('canvas', { width: 1, height: 1 }), el('b', { textContent: r.name || 'ไม่มีชื่อ' }));
  c.dataset.id = r.id; c.setAttribute('aria-pressed', r.id === S.sel); c.style.setProperty('--c', Film.SIMS[r.sim].col);
  c.onclick = () => { S.sel = r.id; keep(); document.querySelectorAll('.card').forEach(e => e.setAttribute('aria-pressed', e.dataset.id === S.sel)); info(); draw(); }; return c;
}
function library() {
  const q = $('q').value.trim().toLowerCase(), hit = r => !q || (r.name + ' ' + r.sim + ' ' + r.notes).toLowerCase().includes(q);
  mine.sort((a, b) => b.at - a.at); const m = mine.filter(hit);
  $('cnt').textContent = mine.length ? mine.length + ' สูตร' : '';
  $('mine').replaceChildren(...m.map(card)); if (!m.length) $('mine').append(el('p', { className: 'empty', textContent: q ? 'ไม่พบสูตรที่ค้นหา' : 'ยังไม่มีสูตร กด “นำเข้าสูตรจากรูปแคป” เพื่อเพิ่มสูตรแรก' }));
  $('stock').replaceChildren(...STOCK.filter(hit).map(card)); info(); thumbs();
}
const btn = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
function info() {
  const r = byId(S.sel), box = $('info'); if (!r) { box.replaceChildren(); return; }
  const own = !r.id.startsWith('stock:'), d = el('dl', {}, ...rows(r).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  box.replaceChildren(el('h3', { textContent: r.name || 'ไม่มีชื่อ' }), d); if (r.notes) box.append(el('p', { textContent: r.notes }));
  if (own && r.shot) { const e = el('details', {}, el('summary', { textContent: 'ดูรูปแคปต้นฉบับ' })); e.ontoggle = async () => { if (!e.open || e.dataset.on) return; e.dataset.on = 1; const b = await idb('readonly', s => s.get('shot:' + r.shot)); e.append(b instanceof Blob ? el('img', { className: 'shot', alt: 'รูปแคปของสูตร ' + r.name, src: URL.createObjectURL(b) }) : el('p', { textContent: 'ไม่พบรูปแคปในเครื่องนี้' })); }; box.append(e); }
  box.append(own ? el('div', { className: 'row' }, btn('แก้ไข', () => openEdit({ ...r })), btn('ทำสำเนา', () => openEdit({ ...r, id: '', shot: '', name: r.name + ' 2' })), btn('ลบ', () => del(r)))
    : el('div', { className: 'row' }, btn('สร้างสูตรจากฟิล์มนี้', () => openEdit({ ...r, id: '', name: '' }))));
}
function put(r) { mine = mine.filter(x => x.id !== r.id).concat(r); keepAll(); }
function keepAll() { note(store.set('film-recipes', mine) ? '' : 'เก็บสูตรลงเครื่องไม่ได้ พื้นที่อาจเต็มหรือเปิดแบบส่วนตัวอยู่ กด “สำรองสูตร” ไว้ก่อน'); }
function del(r) {
  mine = mine.filter(x => x.id !== r.id); keepAll(); S.sel = 'stock:' + r.sim; keep(); library(); draw();
  toast('ลบ “' + r.name + '” แล้ว', 'เลิกทำ', () => { put(r); S.sel = r.id; keep(); library(); draw(); },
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
  let l; try { l = JSON.parse(await f.text()).recipes; } catch {} if (!Array.isArray(l) || !l.length) return toast('ไฟล์นี้ไม่ใช่ไฟล์สำรองสูตร');
  let n = 0; for (const o of l) if (o && typeof o === 'object' && o.id && !mine.some(x => x.id === String(o.id))) { mine.push(clean({ ...o, shot: '' })); n++; }
  keepAll(); library(); toast(n ? `เพิ่ม ${n} สูตรแล้ว` : 'มีสูตรในไฟล์นี้ครบอยู่แล้ว');
}

// ---------- import ----------
let ctl = null;
const drafted = (o, shot) => ({ r: Film.norm(o), shot, seen: o.seen, noSim: !o.sim, unsure: o.unsure });
const enough = o => o.seen.filter(k => k !== 'name' && k !== 'iso' && k !== 'ev').length >= 2;
async function importShots(files) {
  files = [...files].filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name)); if (!files.length) return;
  if (ctl) return toast('กำลังอ่านรูปชุดก่อนอยู่ รอสักครู่'); if (draft) return toast('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน');
  tab('film'); const my = ctl = new AbortController(); $('job').hidden = false; $('import').disabled = true; $('jobt').textContent = 'กำลังเตรียมตัวอ่าน…';
  let bad = 0, why = ''; const got = [];
  try {
    for (let i = 0; i < files.length && !my.signal.aborted; i++) {
      const say = () => { $('jobt').textContent = `กำลังอ่านรูป ${i + 1} จาก ${files.length}…`; }; say();
      try {
        const cv = fit(await decode(files[i]).catch(() => { throw { code: 'image' }; }), 3200, 12e6);
        const o = await Reader.fromImage(cv, { signal: my.signal, onLoad: () => { $('jobt').textContent = 'กำลังโหลดตัวอ่าน ครั้งแรกประมาณ 5 MB…'; } });
        if (enough(o)) got.push(drafted(o, await toBlob(fit(cv, 1400), .85))); else { bad++; why ||= 'ไม่พบค่าสูตรในรูป'; } cv.width = cv.height = 0;
      } catch (e) { if (e.code === 'cancelled') break; bad++; why = e.code === 'image' ? 'เปิดไฟล์รูปนี้ไม่ได้ ลองใช้ JPG หรือ PNG' : 'โหลดหรือเปิดตัวอ่านไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่ หรือวางข้อความแทน'; }
    }
  } finally { ctl = null; $('job').hidden = true; $('import').disabled = false; }
  if (bad) toast(files.length > 1 ? `อ่านไม่ได้ ${bad} รูป: ${why}` : why + ' ลองวางข้อความหรือกรอกเอง');
  if (draft) queue.push(...got); else if (got.length) { queue = got; next(); }
}
function importText() {
  const o = Reader.fromText($('ptext').value); if (!enough(o)) return toast('ไม่พบค่าสูตรในข้อความ');
  $('ptext').value = ''; $('pbox').open = false; queue = [drafted(o, null)]; next();
}
function next() { const q = queue.shift(); if (q) openEdit({ ...q.r, id: '' }, q); else closeEdit(); }

// ---------- editor ----------
const LABEL = { sim: 'Film simulation', wb: 'White balance', kelvin: 'อุณหภูมิสี (K)', wbR: 'WB shift: Red', wbB: 'WB shift: Blue', dr: 'Dynamic range', drp: 'D range priority', highlight: 'Highlight', shadow: 'Shadow', color: 'Color', sharpness: 'Sharpness', nr: 'Noise reduction', clarity: 'Clarity', grain: 'Grain effect', grainSize: 'Grain size', cce: 'Color Chrome Effect', ccb: 'Color Chrome FX Blue', monoWC: 'Mono: Warm / Cool', monoMG: 'Mono: Magenta / Green', iso: 'ISO', ev: 'Exposure compensation', notes: 'โน้ต' };
function slider(id, label, [min, max, step], value, fn, show = sg) {
  const o = el('output', { textContent: show(value) }), i = el('input', { type: 'range', id, min, max, step }); i.value = value;
  i.oninput = () => { o.textContent = show(+i.value); fn(+i.value); }; return el('label', { className: 'sl' }, el('span', {}, label, o), i);
}
let meta = null;
function openEdit(r, m = null) {
  draft = { ...Film.norm(r), id: r.id || '', at: r.at || 0, shot: r.shot || '' }; meta = m; const f = $('edit');
  const set = (k, v) => { draft[k] = v; vis(); draw(); };
  const pick = k => { const s = el('select', { id: 'e-' + k }, ...Film.ENUM[k].map(v => el('option', { value: v, textContent: v }))); s.value = draft[k]; s.onchange = () => set(k, s.value); return el('label', {}, LABEL[k], s); };
  const num = k => slider('e-' + k, LABEL[k], Film.NUM[k], draft[k], v => set(k, v), k === 'kelvin' ? v => v + 'K' : sg);
  const text = (k, tag = 'input') => { const i = el(tag, { id: 'e-' + k }); if (tag === 'input') i.type = 'text'; i.value = draft[k]; i.oninput = () => { draft[k] = i.value; if (k === 'name') { same(); draw(); } }; return el('label', {}, k === 'name' ? 'ชื่อสูตร' : LABEL[k], i); };
  const two = (...a) => el('div', { className: 'two' }, ...a);
  const rep = el('input', { type: 'checkbox', id: 'e-rep' }), repL = el('label', { hidden: true }, rep, 'แทนที่สูตรเดิมที่ชื่อนี้');
  const twin = () => mine.find(x => x.id !== draft.id && x.name.trim().toLowerCase() === draft.name.trim().toLowerCase());
  const same = () => { repL.hidden = !twin(); };
  f.replaceChildren(el('h2', { textContent: draft.id ? 'แก้ไขสูตร' : m ? 'ตรวจค่าก่อนบันทึก' + (queue.length ? ` (เหลืออีก ${queue.length})` : '') : 'สูตรใหม่' }));
  if (m) {
    const miss = ['wb', 'dr', 'highlight', 'shadow', 'color', 'sharpness', 'nr', 'clarity', 'grain', 'cce', 'ccb'].filter(k => !m.seen.includes(k) && !(k === 'color' && Film.isMono(draft))), un = m.unsure.filter(k => LABEL[k]);
    const w = [m.noSim && 'ไม่พบชื่อ film simulation เลือกเองก่อนบันทึก', un.length && 'อ่านไม่ชัด เช็กเครื่องหมาย + − ด้วย: ' + un.map(k => LABEL[k]).join(', '), miss.length && 'หาไม่เจอ ใช้ค่ากลางแทน: ' + miss.map(k => LABEL[k]).join(', ')].filter(Boolean);
    if (w.length) f.append(el('p', { className: 'warn', textContent: w.join('\n') })), f.lastChild.style.whiteSpace = 'pre-line';
    if (m.shot) m.url = URL.createObjectURL(m.shot); if (m.shot) f.append(el('details', { open: innerWidth > 820 }, el('summary', { textContent: 'รูปแคป' }), el('img', { className: 'shot', src: m.url, alt: 'รูปแคปที่นำเข้า' })));
  }
  const kel = num('kelvin'), mono = two(num('monoWC'), num('monoMG')), colr = num('color'), gs = pick('grainSize');
  const vis = () => { kel.hidden = draft.wb !== 'Kelvin'; const mo = Film.isMono(draft); mono.hidden = !mo; colr.hidden = mo; gs.hidden = draft.grain === 'Off'; };
  f.append(text('name'), repL, pick('sim'), pick('wb'), kel, two(num('wbR'), num('wbB')), two(pick('dr'), pick('drp')), two(num('highlight'), num('shadow')), colr, mono, two(num('sharpness'), num('nr')), num('clarity'), two(pick('grain'), gs), two(pick('cce'), pick('ccb')), two(text('iso'), text('ev')), text('notes', 'textarea'),
    el('div', { className: 'row' }, btn(m ? (queue.length ? 'ข้ามสูตรนี้' : 'ไม่บันทึก') : 'ยกเลิก', () => { drop(); next(); }), el('button', { type: 'submit', className: 'go', textContent: 'บันทึกสูตร' })));
  const drop = () => { if (m?.url) URL.revokeObjectURL(m.url); };
  vis(); same();
  f.onsubmit = async e => {
    e.preventDefault(); if (!draft) return; const t = !repL.hidden && rep.checked && twin();
    const r = { ...clean({ ...draft, id: draft.id || t?.id || 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: draft.id ? draft.at : Date.now(), shot: draft.shot || t?.shot || '' }) };
    r.name = r.name.trim() || r.sim; const shot = m?.shot; put(r); S.sel = r.id; keep(); drop(); next(); library(); toast('บันทึก “' + r.name + '” แล้ว');
    if (shot) { await idb('readwrite', s => s.put(shot, 'shot:' + r.id)); const now = mine.find(x => x.id === r.id); if (now) { put({ ...now, shot: r.id }); info(); } }
    navigator.storage?.persist?.().catch(() => {});
  };
  for (const p of ['film', 'tune', 'frame']) $(p).hidden = true; $('tabs').hidden = true; f.hidden = false; f.scrollTop = 0; draw();
}
function closeEdit() { draft = null; meta = null; $('edit').hidden = true; $('edit').replaceChildren(); $('tabs').hidden = false; tab(S.tab); draw(); }

// ---------- tabs ----------
function tab(t) { S.tab = t; keep(); if (draft) return; for (const b of $('tabs').children) { b.setAttribute('aria-selected', b.dataset.t === t); $(b.dataset.t).hidden = b.dataset.t !== t; } }
function tune() {
  const s = (k, l, r, show) => slider('t-' + k, l, r, S[k], v => { S[k] = v; draw(); }, show);
  $('tune').replaceChildren(s('strength', 'ความเข้มของฟิล์ม', [0, 100, 1], v => v + '%'), s('ev', 'ความสว่าง (EV)', [-2, 2, .1], v => sg(+v.toFixed(1))), s('warm', 'อุ่น / เย็น', [-10, 10, 1]), s('tint', 'ม่วง / เขียว', [-10, 10, 1]),
    btn('คืนค่าเดิม', () => { Object.assign(S, { strength: 100, ev: 0, warm: 0, tint: 0 }); tune(); draw(); }), el('p', { className: 'hint', textContent: 'ค่าตรงนี้ใช้กับภาพนี้เท่านั้น ไม่เปลี่ยนสูตรที่เก็บไว้' }));
}
function frame() {
  const g = el('div', { className: 'opts' }, ...Object.entries(FRAMES).map(([k, v]) => { const b = btn(v, () => { S.frame = k; keep(); frame(); draw(); }); b.setAttribute('aria-pressed', S.frame === k); return b; }));
  const c = el('input', { type: 'text', id: 'camin', maxLength: 50, placeholder: camName() || 'เช่น FUJIFILM X100VI' }); c.value = S.cam; c.oninput = () => { S.cam = c.value.trim(); keep(); draw(); };
  const d = el('input', { type: 'checkbox', id: 'fdark', checked: S.dark }); d.onchange = () => { S.dark = d.checked; keep(); draw(); };
  $('frame').replaceChildren(g, el('label', {}, 'ชื่อกล้องหลังคำว่า Shot on', c), el('label', {}, d, 'กรอบสีดำ'), el('p', { className: 'hint', textContent: 'ถ้าเว้นว่างไว้ จะใช้ชื่อกล้องและค่าถ่ายที่ติดมากับไฟล์รูป (ถ้ามี)' }));
}

// ---------- save ----------
const jpeg = (blob, name, id = Date.now().toString(36)) => new File([blob], (name || 'film').replace(/[\\/:*?"<>|]+/g, '-').trim() + '-' + id + '.jpg', { type: 'image/jpeg' });
async function save() {
  if (!photo || !big) return; const b = $('save'); b.disabled = true; b.textContent = 'กำลังบันทึก…';
  let blob; const r = { ...current() }, lt = lutFor(r, 33, adj());
  try {
    await new Promise(s => setTimeout(s, 30)); const full = fit(await decode(photo), Math.min(big.max, 8192), MAXPX), c = el('canvas');
    small.source(full); full.width = full.height = 0; compose(c, small.draw(r, lt, S.strength / 100), r); blob = await toBlob(c); c.width = c.height = 0;
  } catch { toast('สร้างไฟล์ไม่สำเร็จ ภาพอาจใหญ่เกินไปสำหรับเครื่องนี้'); }
  finally { try { small.source(fit(await decode(photo), 220)); small.canvas.width = 1; } catch {} thumbs(); }
  b.disabled = false; b.textContent = 'บันทึกรูป'; if (!blob) return;
  const file = jpeg(blob, r.name);
  const o = $('out'), i = o.querySelector('img'), u = i.src = URL.createObjectURL(blob); $('outt').textContent = touch ? 'กดปุ่มบันทึกแล้วเลือก “บันทึกภาพ” หรือแตะค้างที่รูป' : 'รูปพร้อมแล้ว'; o.hidden = false; $('outgo').focus();
  $('outgo').onclick = async () => { if (await send(file) && !touch) $('outt').textContent = 'ดาวน์โหลดแล้ว'; }; $('outx').onclick = () => { o.hidden = true; i.removeAttribute('src'); URL.revokeObjectURL(u); };
}

// ---------- camera ----------
// Live view: video frame -> small canvas -> the same shader as the editor. A shot is the full video frame.
const RATIO = { '4:3': 4 / 3, '3:2': 3 / 2, '1:1': 1, '16:9': 16 / 9 };
const C = { on: false, front: false, ratio: '4:3', ev: 0, ...store.get('film-cam', {}), stream: null, busy: 0 };
C.on = false; C.stream = null; C.busy = 0;
const vid = el('video', { muted: true, playsInline: true, autoplay: true }); vid.setAttribute('playsinline', '');
let lens = null, seq = 0, tick = 0;
const keepCam = () => store.set('film-cam', { front: C.front, ratio: C.ratio, ev: C.ev });
function crop() { // centre crop of the current frame, following the way the phone is held
  const w = vid.videoWidth, h = vid.videoHeight, q = RATIO[C.ratio], a = w >= h ? q : 1 / q;
  const cw = Math.min(w, h * a), ch = Math.min(h, w / a); return [(w - cw) / 2, (h - ch) / 2, cw, ch];
}
function grab(cv, edge) {
  const [x, y, w, h] = crop(), k = Math.min(1, edge / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } cv.getContext('2d').drawImage(vid, x, y, w, h, 0, 0, W, H); return cv;
}
const liveCv = el('canvas'), camLut = r => lutFor(r, 33, { ev: C.ev, warm: 0, tint: 0 });
function live() {
  if (!C.on) return;
  if (vid.readyState >= 2 && vid.videoWidth) {
    lens.source(grab(liveCv, 1080)); const r = byId(S.sel) || STOCK[0], o = lens.draw(r, camLut(r)), v = $('cview');
    if (v.width !== o.width || v.height !== o.height) { v.width = o.width; v.height = o.height; } v.getContext('2d').drawImage(o, 0, 0); $('cwait').hidden = true;
  }
  tick = vid.requestVideoFrameCallback ? vid.requestVideoFrameCallback(live) : requestAnimationFrame(live);
}
function halt() { seq++; C.on = false; vid.cancelVideoFrameCallback?.(tick); cancelAnimationFrame(tick); C.stream?.getTracks().forEach(t => t.stop()); C.stream = null; vid.srcObject = null; }
const CAMFAIL = { NotAllowedError: 'ยังไม่ได้อนุญาตให้ใช้กล้อง ไปที่ ตั้งค่า > แอป > Safari > กล้อง เลือก “ถาม” หรือ “อนุญาต” แล้วเปิดใหม่', NotFoundError: 'ไม่พบกล้องในเครื่องนี้', NotReadableError: 'แอปอื่นใช้กล้องอยู่ ปิดแอปนั้นแล้วลองใหม่' };
async function start() {
  halt(); const me = seq; $('cwait').hidden = false; $('cwait').textContent = 'กำลังเปิดกล้อง…'; $('czoomw').hidden = true;
  try {
    lens ||= new Film.Renderer(); if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotFoundError' };
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: C.front ? 'user' : 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 } } });
    if (me !== seq || $('cam').hidden) { st.getTracks().forEach(t => t.stop()); return; }
    C.stream = st; vid.srcObject = st; await vid.play(); if (me !== seq) return; $('cview').classList.toggle('flip', C.front); C.on = true; live();
    const t = st.getVideoTracks()[0], z = t.getCapabilities?.().zoom; t.onended = () => { if (me === seq) { halt(); $('cwait').hidden = false; $('cwait').textContent = 'กล้องหยุดทำงาน กดสลับกล้องเพื่อเปิดใหม่'; } };
    if (z && z.max > z.min) { const i = $('czoom'); i.min = z.min; i.max = Math.min(z.max, 10); i.step = .1; i.value = t.getSettings().zoom || 1; i.oninput = () => t.applyConstraints({ advanced: [{ zoom: +i.value }] }).catch(() => {}); $('czoomw').hidden = false; }
  } catch (e) { if (me === seq) $('cwait').textContent = CAMFAIL[e?.name] || 'เปิดกล้องไม่สำเร็จ ลองปิดแล้วเปิดใหม่'; }
}
function camLabel() {
  const r = byId(S.sel) || STOCK[0]; $('cratio').textContent = C.ratio; $('cevo').textContent = sg(+(+C.ev).toFixed(1)); $('cev').value = C.ev;
  for (const b of $('cstrip').children) { const on = b.dataset.id === r.id; b.setAttribute('aria-pressed', on); if (on) $('cstrip').scrollTo({ left: b.offsetLeft - ($('cstrip').clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }
}
function choose(id) { S.sel = id; keep(); camLabel(); }
function openCam() {
  if (draft) return toast('บันทึกหรือปิดสูตรที่แก้อยู่ก่อน');
  $('cstrip').replaceChildren(...[...mine, ...STOCK].map(r => { const b = btn(r.name || 'ไม่มีชื่อ', () => choose(r.id)); b.dataset.id = r.id; b.style.setProperty('--c', Film.SIMS[r.sim].col); return b; }));
  $('cam').hidden = false; camLabel(); rollInfo(); start();
}
function closeCam() { halt(); $('cam').hidden = true; library(); draw(); }
async function shoot() {
  if (!C.on || !vid.videoWidth || C.busy > 2) return; C.busy++;
  const r = { ...(byId(S.sel) || STOCK[0]) }, lt = camLut(r), raw = grab(el('canvas'), Math.min(lens.max, 4096)), c = el('canvas'), id = Date.now();
  $('cview').classList.remove('snap'); void $('cview').offsetWidth; $('cview').classList.add('snap');
  try {
    lens.source(raw); compose(c, lens.draw(r, lt), r, {}); const shot = { id, name: r.name, sel: r.id, ev: C.ev, saved: false, out: await toBlob(c), raw: await toBlob(raw) };
    if (await idb('readwrite', s => s.put(shot, 'roll:' + id)) === undefined) toast('เก็บรูปลงเครื่องไม่ได้ พื้นที่อาจเต็ม'); else navigator.storage?.persist?.().catch(() => {});
  } catch { toast('ถ่ายไม่สำเร็จ ลองอีกครั้ง'); } finally { raw.width = c.width = 0; C.busy--; rollInfo(); }
}
const rollAll = async () => ((await idb('readonly', s => s.getAll(IDBKeyRange.bound('roll:', 'roll:~')))) || []).sort((a, b) => b.id - a.id);
let rollUrls = [], thumbUrl = '';
async function rollInfo() {
  const l = await rollAll(), n = l.filter(x => !x.saved).length, b = $('croll'); URL.revokeObjectURL(thumbUrl); thumbUrl = l[0] ? URL.createObjectURL(l[0].out) : '';
  b.style.backgroundImage = thumbUrl ? `url(${thumbUrl})` : ''; b.firstElementChild.textContent = n || ''; b.setAttribute('aria-label', `รูปที่ถ่าย ${l.length} รูป ยังไม่บันทึก ${n}`);
}
async function openRoll() {
  halt(); const l = await rollAll(), left = l.filter(x => !x.saved); rollUrls.forEach(u => URL.revokeObjectURL(u)); rollUrls = [];
  $('rollt').textContent = l.length ? `รูปที่ถ่าย ${l.length} รูป` : 'ยังไม่มีรูป กดปุ่มชัตเตอร์เพื่อถ่าย';
  $('rsave').hidden = !l.length; $('rsave').textContent = left.length ? `บันทึก ${left.length} รูป` : 'บันทึกทั้งหมดอีกครั้ง'; $('rclear').hidden = !l.some(x => x.saved);
  $('rsave').onclick = async () => { const q = left.length ? left : l; if (await send(...q.map(x => jpeg(x.out, x.name, x.id.toString(36))))) { for (const x of q) await idb('readwrite', s => s.put({ ...x, saved: true }, 'roll:' + x.id)); await openRoll(); } };
  $('rclear').onclick = async () => { for (const x of l) if (x.saved) await idb('readwrite', s => s.delete('roll:' + x.id)); openRoll(); };
  $('rgrid').replaceChildren(...l.map(x => { const u = URL.createObjectURL(x.out); rollUrls.push(u);
    return el('figure', {}, el('img', { src: u, alt: 'รูปที่ถ่ายด้วย ' + x.name }), el('figcaption', { textContent: x.name + (x.saved ? ' · บันทึกแล้ว' : '') }), el('div', { className: 'row' },
      btn('แต่งต่อ', async () => { $('roll').hidden = true; if (byId(x.sel)) S.sel = x.sel; Object.assign(S, { strength: 100, ev: x.ev || 0, warm: 0, tint: 0 }); keep(); tune(); await setPhoto(x.raw, true); closeCam(); }),
      btn('ลบ', async () => { await idb('readwrite', s => s.delete('roll:' + x.id)); await openRoll(); toast('ลบรูปแล้ว', 'เลิกทำ', async () => { await idb('readwrite', s => s.put(x, 'roll:' + x.id)); openRoll(); }); }))); }));
  $('roll').hidden = false;
}
$('camb').onclick = openCam; $('cclose').onclick = closeCam; $('cshot').onclick = shoot; $('croll').onclick = openRoll;
$('rback').onclick = () => { $('roll').hidden = true; rollInfo(); start(); };
$('cflip').onclick = () => { C.front = !C.front; keepCam(); start(); };
$('cratio').onclick = () => { const k = Object.keys(RATIO); C.ratio = k[(k.indexOf(C.ratio) + 1) % k.length]; keepCam(); camLabel(); };
$('cev').oninput = () => { C.ev = +$('cev').value; $('cevo').textContent = sg(+C.ev.toFixed(1)); keepCam(); };
$('cnative').onclick = () => $('fNative').click();
$('fNative').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { setPhoto(f, true); closeCam(); } };
{ let x0 = null; const v = $('cbox'); v.onpointerdown = e => { x0 = e.clientX; }; v.onpointerup = e => { const d = x0 === null ? 0 : e.clientX - x0; x0 = null; if (Math.abs(d) < 45) return; const l = [...$('cstrip').children].map(b => b.dataset.id), i = l.indexOf(S.sel); choose(l[(i + (d < 0 ? 1 : -1) + l.length) % l.length]); }; }
document.addEventListener('visibilitychange', () => { if ($('cam').hidden || !$('roll').hidden) return; if (document.hidden) halt(); else start(); });
addEventListener('keydown', e => { if ($('cam').hidden || !$('roll').hidden) return; if (e.key === 'Escape') closeCam(); else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); shoot(); } });

// ---------- events ----------
$('open').onclick = () => $('fPhoto').click(); $('import').onclick = () => $('fShot').click(); $('blank').onclick = () => openEdit({ ...Film.BASE });
$('fPhoto').onchange = e => { const f = e.target.files[0]; if (f) setPhoto(f, true); e.target.value = ''; };
$('fShot').onchange = e => { importShots(e.target.files); e.target.value = ''; };
$('stop').onclick = () => ctl?.abort(); $('q').oninput = library; $('save').onclick = save;
for (const b of $('tabs').children) b.onclick = () => tab(b.dataset.t);
$('cmp').onclick = () => { showSrc = !showSrc; $('cmp').setAttribute('aria-pressed', showSrc); draw(); };
for (const [id, fn] of [['stage', f => setPhoto(f[0], true)], ['panel', importShots]]) {
  const z = $(id); z.ondragover = e => { e.preventDefault(); z.classList.add('drop'); }; z.ondragleave = e => { if (!z.contains(e.relatedTarget)) z.classList.remove('drop'); };
  z.ondrop = e => { e.preventDefault(); z.classList.remove('drop'); if (e.dataTransfer.files.length) fn(e.dataTransfer.files); };
}
addEventListener('paste', e => { const f = [...e.clipboardData?.files || []]; if (f.length) { e.preventDefault(); importShots(f); } });

$('pgo').onclick = importText; $('backup').onclick = backup; $('restore').onclick = () => $('fBack').click();
$('fBack').onchange = e => { const f = e.target.files[0]; if (f) restore(f); e.target.value = ''; };
tab(FRAMES[S.tab] ? 'film' : S.tab); tune(); frame(); library();
if (/^https?:$/.test(location.protocol)) navigator.serviceWorker?.register('sw.js').catch(() => {});
(async () => { const b = await idb('readonly', s => s.get('last')); if (b instanceof Blob) return setPhoto(b); const r = await fetch('sample.jpg'); if (!photo && !loadN) setPhoto(await r.blob()); })().catch(() => {});
Promise.all(['500 20px Inter', '700 20px Inter', '500 20px Anuphan', '600 20px Anuphan', '700 20px Anuphan'].map(f => document.fonts.load(f, 'aก'))).then(draw).catch(() => {});
}

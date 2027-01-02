// Film engine: recipe -> 3D LUT (all colour) + shader (grain, clarity, sharpness).
// The looks are hand-tuned approximations for finished JPEGs, not Fujifilm's own data.
'use strict';
const Film = (() => {
  // c contrast, toe black lift, sh white drop, mid midtone shift, sat chroma,
  // hue: per band [hue shift deg, chroma x, lightness shift], sTint/hTint: oklab [a,b] in shadows/highlights
  const BANDS = [['red', 29], ['orange', 60], ['yellow', 105], ['green', 145], ['cyan', 195], ['blue', 255], ['purple', 300], ['magenta', 345]];
  const SIMS = {
    'PROVIA / Standard': { col: '#1f6fb5', c: .06, sat: 1.03 },
    'Velvia / Vivid': { col: '#c4163c', c: .27, sat: 1.27, mid: -.01, hue: { red: [-2, 1.08, -.01], green: [2, 1.08, -.02], cyan: [4, 1.08, -.02], blue: [4, 1.14, -.045], magenta: [0, 1.08, 0] } },
    'ASTIA / Soft': { col: '#d9708f', c: -.04, sat: 1.06, mid: .015, hue: { red: [-2, 1, .01], orange: [-3, .96, .015], green: [0, 1.06, 0], blue: [2, 1.08, -.01] } },
    'Classic Chrome': { col: '#5b6f7d', c: .17, sat: .77, mid: -.01, hue: { red: [3, .92, -.02], orange: [2, .92, -.01], yellow: [-5, .84, -.02], green: [-8, .78, -.03], cyan: [6, .85, -.03], blue: [-13, .88, -.045], purple: [-10, .8, -.02], magenta: [4, .8, -.01] }, sTint: [-.002, -.006], hTint: [.001, .004] },
    'REALA ACE': { col: '#2f8f6b', c: .1, sat: .95, hue: { green: [-3, .95, -.01], blue: [-4, .97, -.015], yellow: [-1, .96, 0] }, hTint: [0, .002] },
    'PRO Neg. Hi': { col: '#8a5a9e', c: .11, sat: .87, hue: { orange: [-2, .97, .01], green: [-2, .9, 0], blue: [-3, .92, 0] } },
    'PRO Neg. Std': { col: '#a98bb4', c: -.1, sat: .81, mid: .005, hue: { orange: [-2, .97, .01], green: [-2, .88, 0], blue: [-3, .9, 0] } },
    'Classic Neg.': { col: '#d4532b', c: .25, sat: .87, toe: .012, hue: { red: [5, 1.08, -.02], orange: [-3, .96, 0], yellow: [-7, .86, -.01], green: [15, .74, -.04], cyan: [6, .92, -.03], blue: [-15, .9, -.02], purple: [-12, .8, -.02], magenta: [8, .92, 0] }, sTint: [-.011, .001], hTint: [.006, .008] },
    'Nostalgic Neg.': { col: '#d08a1d', c: .02, sat: 1.02, mid: .008, sh: .015, hue: { red: [5, 1.06, -.01], orange: [3, 1.04, 0], yellow: [-6, 1.05, 0], green: [-9, .86, -.02], cyan: [-6, .84, 0], blue: [-17, .78, .01], purple: [-6, .85, 0] }, sTint: [.006, .005], hTint: [.004, .022] },
    'ETERNA / Cinema': { col: '#4c7d86', c: -.25, sat: .69, toe: .03, sh: .03, mid: -.012, hue: { green: [3, .86, 0], blue: [-8, .9, 0], red: [2, .95, 0] }, sTint: [-.004, -.003], hTint: [0, .003] },
    'ETERNA Bleach Bypass': { col: '#70777a', c: .36, sat: .42, toe: .012, mid: -.01, hue: { blue: [-6, .9, -.02] }, sTint: [-.003, -.003] },
    'ACROS': { col: '#2b2b2b', c: .16, mono: [.3, .59, .11], grain: .3 },
    'ACROS + Ye': { col: '#7c6a12', c: .19, mono: [.42, .53, .05], grain: .3 },
    'ACROS + R': { col: '#7d1f1f', c: .24, mono: [.72, .27, .01], grain: .3 },
    'ACROS + G': { col: '#2c5c38', c: .15, mono: [.13, .76, .11], grain: .3 },
    'Monochrome': { col: '#555555', c: .03, mono: [.3, .59, .11] },
    'Monochrome + Ye': { col: '#8d7a2a', c: .06, mono: [.42, .53, .05] },
    'Monochrome + R': { col: '#8f3a3a', c: .11, mono: [.72, .27, .01] },
    'Monochrome + G': { col: '#47724f', c: .02, mono: [.13, .76, .11] },
    'Sepia': { col: '#8a6239', c: .02, mono: [.3, .59, .11], tone: [.022, .044] },
  };
  const WB = { 'Auto': 5500, 'Auto White Priority': 5300, 'Auto Ambience Priority': 5900, 'Daylight': 5500, 'Shade': 7300, 'Kelvin': 0, 'Fluorescent 1': 6300, 'Fluorescent 2': 4700, 'Fluorescent 3': 4100, 'Incandescent': 3200, 'Underwater': 6600 };
  const LV = { 'Off': 0, 'Weak': 1, 'Strong': 2 };
  const DR = { 'Auto': 0, 'DR100': 0, 'DR200': .45, 'DR400': 1 };
  const PRI = { 'Off': 0, 'Auto': .5, 'Weak': .6, 'Strong': 1.1 };

  const NUM = { exp: [-2, 2, 1 / 3], kelvin: [2500, 10000, 50], wbR: [-9, 9, 1], wbB: [-9, 9, 1], highlight: [-2, 4, .5], shadow: [-2, 4, .5], color: [-4, 4, 1], sharpness: [-4, 4, 1], nr: [-4, 4, 1], clarity: [-5, 5, 1], monoWC: [-18, 18, 1], monoMG: [-18, 18, 1] };
  const ENUM = { sim: Object.keys(SIMS), wb: Object.keys(WB), grain: Object.keys(LV), grainSize: ['Small', 'Large'], cce: Object.keys(LV), ccb: Object.keys(LV), dr: Object.keys(DR), drp: Object.keys(PRI) };
  // fix: 8 hue bands x [hue shift, chroma, lightness], learned from a before/after pair; null for a normal recipe
  const FIXMAX = [40, .8, .15];
  const BASE = { fix: null, exp: 0, name: '', sim: 'PROVIA / Standard', wb: 'Auto', kelvin: 5500, wbR: 0, wbB: 0, dr: 'Auto', drp: 'Off', highlight: 0, shadow: 0, color: 0, sharpness: 0, nr: 0, clarity: 0, grain: 'Off', grainSize: 'Small', cce: 'Off', ccb: 'Off', monoWC: 0, monoMG: 0, iso: '', ev: '', notes: '' };

  const ALIAS = { cc: 'Classic Chrome', cn: 'Classic Neg.', cneg: 'Classic Neg.', nc: 'Classic Neg.', nn: 'Nostalgic Neg.', ebb: 'ETERNA Bleach Bypass', bb: 'ETERNA Bleach Bypass', ph: 'PRO Neg. Hi', ps: 'PRO Neg. Std', pnh: 'PRO Neg. Hi', pns: 'PRO Neg. Std', ra: 'REALA ACE', std: 'PROVIA / Standard' };
  const key = s => String(s).toLowerCase().replace(/[^a-z0-9+]/g, '');
  function simOf(s) {
    const k = key(s); if (!k) return null;
    if (ALIAS[k]) return ALIAS[k];
    const exact = ENUM.sim.find(x => key(x) === k); if (exact) return exact;
    const f = /\+?(ye|yellow)(filter)?$/.test(k) ? ' + Ye' : /(\+r|red|redfilter)$/.test(k) ? ' + R' : /(\+g|green|greenfilter)$/.test(k) ? ' + G' : '';
    if (/acros/.test(k)) return 'ACROS' + f;
    if (/mono|b&?w|blackwhite/.test(k)) return 'Monochrome' + f;
    return [[/bleach|bypass/, 'ETERNA Bleach Bypass'], [/eterna|cinema/, 'ETERNA / Cinema'], [/nostalgic/, 'Nostalgic Neg.'], [/classicneg/, 'Classic Neg.'], [/classicchrome|chrome/, 'Classic Chrome'], [/reala/, 'REALA ACE'], [/pro.*hi/, 'PRO Neg. Hi'], [/pro.*(std|standard)|proneg/, 'PRO Neg. Std'], [/velvia|vivid/, 'Velvia / Vivid'], [/astia|soft/, 'ASTIA / Soft'], [/sepia/, 'Sepia'], [/provia|standard/, 'PROVIA / Standard']].find(([r]) => r.test(k))?.[1] || null;
  }
  // Any object (AI answer, stored row) -> a complete, in-range recipe
  // curve: heights (0-255) at 5 even steps for all channels, then red, green, blue. mix: hue, saturation, lightness (-100..100) per hue band.
  const LINE = [0, 64, 128, 191, 255], flat = l => l.every((v, i) => v === LINE[i % 5]);
  function spline(y) { // smooth line through the 5 points that never overshoots them
    const d = [0, 1, 2, 3].map(i => y[i + 1] - y[i]), m = [d[0], 0, 0, 0, d[3]];
    for (let i = 1; i < 4; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
    return x => { x = clip(x) * 4; const i = Math.min(3, Math.floor(x)), t = x - i, u = 1 - t; return y[i] * (1 + 2 * t) * u * u + m[i] * t * u * u + y[i + 1] * t * t * (3 - 2 * t) - m[i + 1] * t * t * u; };
  }
  function norm(o) {
    const r = { ...BASE }; o = o && typeof o === 'object' ? o : {};
    for (const k of ['name', 'iso', 'ev', 'notes']) if (o[k] != null) r[k] = String(o[k]).slice(0, k === 'notes' ? 600 : 80);
    for (const k in NUM) {
      const v = typeof o[k] === 'number' ? o[k] : parseFloat(String(o[k] ?? '').replace('−', '-'));
      if (Number.isFinite(v)) { const [a, b, st] = NUM[k]; r[k] = Math.min(b, Math.max(a, Math.round(v / st) * st)); }
    }
    for (const k in ENUM) if (k !== 'sim') { const m = ENUM[k].find(x => key(x) === key(o[k] ?? '')); if (m) r[k] = m; }
    if (Array.isArray(o.fix) && o.fix.length === 24 && o.fix.every(Number.isFinite) && o.fix.some(Boolean)) r.fix = o.fix.map((v, i) => Math.max(-FIXMAX[i % 3], Math.min(FIXMAX[i % 3], v)));
    const ints = (l, n, lo, hi) => Array.isArray(l) && l.length === n && l.every(Number.isFinite) ? l.map(v => Math.max(lo, Math.min(hi, Math.round(v)))) : null;
    const cv = ints(o.curve, 20, 0, 255), mx = ints(o.mix, 24, -100, 100);
    if (cv && !flat(cv)) r.curve = cv; if (mx?.some(Boolean)) r.mix = mx;
    r.sim = simOf(o.sim ?? '') || BASE.sim;
    return r;
  }
  const isMono = r => !!SIMS[r.sim].mono;

  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const enc = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

  function curveOf(sim, r) {
    const dr = DR[r.dr] + PRI[r.drp];
    const hi = r.highlight - dr * 1.1, lo = r.shadow - PRI[r.drp] * 1.1;
    const { c = 0, toe = 0, sh = 0, mid = 0 } = sim, t = new Float32Array(1025);
    for (let i = 0; i <= 1024; i++) {
      let x = i / 1024;
      x += c * .62 * x * (1 - x) * (2 * x - 1) * 1.9;            // S-curve that keeps 0, .5 and 1
      x += mid * 4 * x * (1 - x);
      const a = Math.max(0, (x - .42) / .58), b = Math.max(0, (.58 - x) / .58);
      x += hi * .034 * 4 * a * a * (1 - a) * 1.7;                // highlight tone
      x -= lo * .034 * 4 * b * b * (1 - b) * 1.7;                // shadow tone: + is darker
      if (hi < 0) x += hi * .012 * a * a;                        // soft highlights also hold back white
      if (lo < 0) x -= lo * .008 * b * b;
      t[i] = Math.min(1, Math.max(0, toe + x * (1 - toe - sh)));
    }
    return v => { v = Math.min(1, Math.max(0, v)) * 1024; const i = v | 0; return i >= 1024 ? t[1024] : t[i] + (t[i + 1] - t[i]) * (v - i); };
  }

  function wbGains(r) {
    const k = r.wb === 'Kelvin' ? r.kelvin : WB[r.wb];
    const w = Math.max(-.38, Math.min(.38, (1e6 / 5500 - 1e6 / k) * .0034));
    const g = [Math.exp(w + .033 * r.wbR), 1, Math.exp(-w + .033 * r.wbB)];
    const y = .2126 * g[0] + .7152 + .0722 * g[2];
    return g.map(v => v / y);
  }

  // adj: {ev, warm, tint} from the photo sliders
  // pts: flat list of 0..1 colours to run instead of the full cube
  function lut(r, n = 33, adj = {}, pts = null) {
    const sim = SIMS[r.sim], curve = curveOf(sim, r), out = new Float32Array(pts ? pts.length / 3 * 4 : n * n * n * 4);
    const g = wbGains(r), ev = 2 ** ((adj.ev || 0) + (r.exp || 0)), w = (adj.warm || 0) * .05, tn = (adj.tint || 0) * .03;
    const gr = g[0] * ev * Math.exp(w + tn / 2), gg = ev * g[1] * Math.exp(-tn), gb = g[2] * ev * Math.exp(-w + tn / 2);
    const shoulder = v => v <= .8 ? v : .8 + .2 * (1 - Math.exp(-(v - .8) / .2));
    const pushes = Math.max(gr, gg, gb) > 1.02, hold = v => pushes ? v + (shoulder(v) - v) * Math.min(1, (Math.max(gr, gg, gb) - 1) * 4) : v;
    const cce = LV[r.cce], ccb = LV[r.ccb], satR = (sim.sat || 1) * (1 + (r.color > 0 ? .055 : .07) * r.color);
    const bands = BANDS.map(([b, h], i) => [h, ...(sim.hue?.[b] || [0, 1, 0]).map((v, q) => v + (r.fix ? r.fix[i * 3 + q] : 0))]);
    const sT = sim.sTint || [0, 0], hT = sim.hTint || [0, 0];
    let p = 0;
    const px = (ri, gi, bi) => {
      let R = hold(lin(ri) * gr), G = hold(lin(gi) * gg), B = hold(lin(bi) * gb);
      if (sim.mono) {
        const m = sim.mono, y = curve(enc(Math.min(1, m[0] * R + m[1] * G + m[2] * B)));
        R = G = B = lin(y);
        const t = sim.tone || [0, 0], a = t[0] + r.monoMG * -.0022 + r.monoWC * .0011, b = t[1] + r.monoWC * .0028;
        if (!a && !b) { out[p++] = y; out[p++] = y; out[p++] = y; out[p++] = 1; return; }
        const L = Math.cbrt(R), f = 4 * L * (1 - L) * .9 + .1 * (1 - L);
        [R, G, B] = fromLab(L, a * f, b * f);
        out[p++] = enc(clip(R)); out[p++] = enc(clip(G)); out[p++] = enc(clip(B)); out[p++] = 1; return;
      }
      // tone: half per channel (film-like colour density), half on luminance (keeps hue)
      R = enc(Math.min(1, R)); G = enc(Math.min(1, G)); B = enc(Math.min(1, B));
      const y0 = .2126 * R + .7152 * G + .0722 * B, k = y0 > 1e-4 ? curve(y0) / y0 : 1;
      R = lin(clip(.5 * curve(R) + .5 * R * k)); G = lin(clip(.5 * curve(G) + .5 * G * k)); B = lin(clip(.5 * curve(B) + .5 * B * k));
      let [L, a, b] = toLab(R, G, B);
      let C = Math.hypot(a, b), H = Math.atan2(b, a) * 180 / Math.PI; if (H < 0) H += 360;
      let i = 7; for (let q = 0; q < 8; q++) if (H < bands[q][0]) { i = (q + 7) % 8; break; }
      const A = bands[i], Z = bands[(i + 1) % 8], span = (Z[0] - A[0] + 360) % 360, u = smooth(0, 1, ((H - A[0] + 360) % 360) / span);
      const mx = q => A[q] + (Z[q] - A[q]) * u, chroma = smooth(.01, .12, C);
      const mq = q => r.mix ? (r.mix[i * 3 + q] + (r.mix[(i + 1) % 8 * 3 + q] - r.mix[i * 3 + q]) * u) / 100 : 0;
      H += (mx(1) + mq(0) * 30) * chroma; L += (mx(3) + mq(2) * .15) * chroma;
      C *= satR * (1 + (mx(2) * (1 + mq(1)) - 1) * chroma);
      const dens = smooth(.08, .24, C);
      if (cce) L -= cce * .022 * dens;                            // Color Chrome: deeper saturated colour
      if (ccb) { const d = Math.abs(((H - 250 + 540) % 360) - 180), bl = Math.max(0, 1 - d / 58); L -= ccb * .03 * bl * smooth(.02, .13, C); C *= 1 + ccb * .03 * bl; }
      const h = H * Math.PI / 180, lo = 1 - smooth(.15, .7, L), up = smooth(.45, .95, L) * (1 - .7 * smooth(.96, 1, L));
      const edge = smooth(0, .18, L);
      a = C * Math.cos(h) + (sT[0] * lo + hT[0] * up) * edge; b = C * Math.sin(h) + (sT[1] * lo + hT[1] * up) * edge;
      L = clip(L);
      let c3 = fromLab(L, a, b);
      if (Math.min(...c3) < -.0005 || Math.max(...c3) > 1.0005) { // pull chroma in until it fits sRGB
        let s0 = 0, s1 = 1; for (let q = 0; q < 7; q++) { const s = (s0 + s1) / 2; c3 = fromLab(L, a * s, b * s); (Math.min(...c3) < -.0005 || Math.max(...c3) > 1.0005) ? s1 = s : s0 = s; }
        // soften the clamp so saturated areas keep some separation
        c3 = fromLab(L, a * s0, b * s0);
      }
      out[p++] = enc(clip(c3[0])); out[p++] = enc(clip(c3[1])); out[p++] = enc(clip(c3[2])); out[p++] = 1;
    };
    if (pts) for (let i = 0; i < pts.length; i += 3) px(pts[i], pts[i + 1], pts[i + 2]);
    else for (let bi = 0; bi < n; bi++) for (let gi = 0; gi < n; gi++) for (let ri = 0; ri < n; ri++) px(ri / (n - 1), gi / (n - 1), bi / (n - 1));
    if (r.curve) {
      const all = spline(r.curve.slice(0, 5)), ch = [1, 2, 3].map(c => spline(r.curve.slice(c * 5, c * 5 + 5)));
      for (let i = 0; i < out.length; i++) if (i % 4 < 3) out[i] = clip(ch[i % 4](all(out[i]) / 255) / 255);
    }
    return { n, data: out };
  }
  const clip = v => v < 0 ? 0 : v > 1 ? 1 : v;
  function toLab(r, g, b) {
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  function fromLab(L, a, b) {
    const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
  }

  const VS = `#version 300 es
in vec2 p;out vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p.x,p.y,0.,1.);}`;
  const FS = `#version 300 es
precision highp float;precision highp sampler3D;
in vec2 v;out vec4 o;
uniform sampler2D img,mask;uniform sampler3D lut;uniform vec2 fl;
uniform vec2 size;uniform float n,mixv,sharp,nr,clar,grain,gsize,bw;
const vec3 W=vec3(.2126,.7152,.0722);
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// Flash: fl.x = flash power (1 = normal; the mask's green channel holds how many stops each part needs), fl.y = how far the rest falls into the dark. The subject's shadows open up most; the rest gets darker, steeper and cooler.
vec3 shot(vec2 uv,float lod){
 vec3 c=lod>0.?textureLod(img,uv,lod).rgb:texture(img,uv).rgb;if(fl.x==0.)return c;
 vec2 k=texture(mask,uv).rg;c=pow(c,vec3(2.2));float y=max(dot(c,W),1e-4),e=k.g*4.*fl.x,g=exp2(e);
 float a=g/(1.+(g-1.)*y);vec3 near=a*mix(vec3(1),vec3(1.17,.97,.82),min(1.,e/3.5)*(1.-smoothstep(.12,.5,a*y)));
 vec3 far=pow(y,fl.y)*mix(vec3(1),vec3(.93,1.,1.09),min(1.,fl.y));
 return pow(clamp(c*exp2(mix(log2(far),log2(near),k.r)),0.,1.),vec3(1./2.2));}
void main(){
 vec2 uv=vec2(v.x,1.-v.y);vec3 c=shot(uv,0.),src=c;float lg=max(size.x,size.y);
 vec2 px=max(1.,lg/3000.)/size;
 if(sharp!=0.||nr>0.){
  vec3 avg=vec3(0),bil=c;float wb=1.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){if(x==0&&y==0)continue;
   vec3 s=shot(uv+vec2(x,y)*px,0.);avg+=s/8.;float w=exp(-dot(s-c,s-c)*180.);bil+=s*w;wb+=w;}
  c=mix(c,bil/wb,clamp(nr*.2,0.,.8));
  float d=dot(src-avg,W);
  c+=sharp>0.?vec3(clamp(d*sharp*.24,-.09,.09)):(avg-src)*(-sharp)*.17;
 }
 if(clar!=0.){
  float lod=max(0.,log2(lg/260.)),m=0.;vec2 r=exp2(lod)/size;
  for(int i=0;i<16;i++){float a=float(i)*2.39996,q=sqrt((float(i)+.5)/16.)*2.6;m+=dot(shot(uv+vec2(cos(a),sin(a))*q*r,lod),W)/16.;}
  float y=dot(c,W);c+=(y-m)*clar*.075*(4.*y*(1.-y)*.8+.2);
 }
 c=clamp(c,0.,1.);
 vec3 f=texture(lut,c*(n-1.)/n+.5/n).rgb;
 if(grain>0.){
  vec2 q=v*size/(max(1.,lg/2200.)*gsize);
  float g=(noise(q)+.6*noise(q*2.03+17.)+.5*noise(q*.51+41.))/2.1-.5;
  float y=dot(f,W);f+=g*grain*(.35+2.6*y*(1.-y))*(bw>0.?1.15:1.);
 }
 f+=(hash(v*size+3.)-.5)/255.;
 o=vec4(clamp(mix(src,f,mixv),0.,1.),1.);
}`;

  class Renderer {
    constructor() {
      this.canvas = document.createElement('canvas');
      const gl = this.gl = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false });
      if (!gl) throw new Error('webgl2');
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const pr = this.pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      this.u = new Proxy({}, { get: (o, k) => o[k] ??= gl.getUniformLocation(pr, k) });
      this.img = gl.createTexture(); this.lt = gl.createTexture();
      gl.uniform1i(this.u.img, 0); gl.uniform1i(this.u.lut, 1); gl.uniform1i(this.u.mask, 2); this.mt = gl.createTexture(); this.fl = null;
      this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    }
    flash(f) { // { mask, up, down } or null; source() clears it
      this.fl = f; if (!f || this.lastMask === f.mask) return; const gl = this.gl; this.lastMask = f.mask;
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.mt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.mask);
      for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
    }
    source(cv) {
      const gl = this.gl; this.fl = null; this.w = cv.width; this.h = cv.height;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.img);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
    }
    draw(r, L, mix = 1) {
      const gl = this.gl, u = this.u;
      if (this.canvas.width !== this.w || this.canvas.height !== this.h) { this.canvas.width = this.w; this.canvas.height = this.h; }
      gl.viewport(0, 0, this.w, this.h);
      if (this.last !== L) {
        this.last = L; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, this.lt);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, L.n, L.n, L.n, 0, gl.RGBA, gl.FLOAT, L.data);
        for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, x);
      }
      const s = SIMS[r.sim];
      gl.uniform2f(u.size, this.w, this.h); gl.uniform1f(u.n, L.n); gl.uniform1f(u.mixv, mix); gl.uniform2f(u.fl, this.fl ? this.fl.up : 0, this.fl ? this.fl.down : 0);
      gl.uniform1f(u.sharp, r.sharpness); gl.uniform1f(u.nr, Math.max(0, r.nr)); gl.uniform1f(u.clar, r.clarity);
      gl.uniform1f(u.grain, [0, .11, .19][LV[r.grain]] + (s.grain || 0) * .1); gl.uniform1f(u.gsize, r.grainSize === 'Large' ? 1.75 : 1.05); gl.uniform1f(u.bw, s.mono ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); return this.canvas;
    }
  }
  return { LINE, flat, spline, BANDS, simOf, FIXMAX, SIMS, NUM, ENUM, BASE, norm, isMono, lut, toLab: (r, g, b) => toLab(lin(r), lin(g), lin(b)), unLab: (L, a, b) => fromLab(L, a, b).map(v => enc(clip(v))), Renderer };
})();

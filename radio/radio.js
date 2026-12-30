{
/* ---------- the numbers you can change ---------- */
const LOW = 87.5, HIGH = 108;      /* the band, in MHz */
const START = 96.5;                /* where a visitor lands: noise, beside the residency under way */
const FADE_PER_YEAR = 0.17;        /* how fast a station weakens once a project stops */
const FAINTEST = 0.24;             /* it never goes below this */
const UNFINISHED = 0.3;            /* the name of an unfinished work never gets louder than this (0 to 1) */
const REACH = 0.17;                /* how close you must be to hear a station */
const TOP = 'name';                /* what the display on top shows: 'name' or 'mhz' (tapping it swaps them) */
const NIGHT = [21, 6];             /* old stations carry further at night, visitor's own clock */

/* ---------- stations, read from the articles ---------- */
const $ = id => document.getElementById(id), root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} } };
const heard = store.get('aldoweb-heard', {}), trail = store.get('aldoweb-trail', []), now = new Date(), hour = now.getHours();
const night = hour >= NIGHT[0] || hour < NIGHT[1];
const stations = [...document.querySelectorAll('main article')].map(el => {
  const [y, m] = el.dataset.last.split('-').map(Number), age = Math.max(0, now.getFullYear() - y + (now.getMonth() + 1 - m) / 12);
  const h = heard[el.id], tended = h ? clamp(h.s / 180, 0, .3) * Math.max(0, 1 - (Date.now() - h.t) / 2592e6) : 0;
  const s = { id: el.id, el, mhz: +el.dataset.mhz, title: el.querySelector('h2').textContent, short: el.dataset.short || el.querySelector('h2').textContent, year: el.querySelector('.y').textContent, line: el.querySelector('p:not(.y)').textContent, sound: el.dataset.sound, key: el.dataset.sound?.split('/').pop().replace(/\.\w+$/, ''), track: 'track' in el.dataset, forming: 'forming' in el.dataset, near: el.dataset.forming === 'now', next: el.dataset.next || '', kind: el.dataset.kind || 'project', of: el.dataset.of, game: el.dataset.kind === 'game', concept: el.dataset.kind === 'concept', wip: 'wip' in el.dataset, draw: el.dataset.draw, on: false, drift: 0 };
  s.base = clamp(1 - age * FADE_PER_YEAR, FAINTEST, 1) * (s.forming ? .5 : s.wip ? .55 : s.concept ? .7 : 1) + (night && age > 1 ? .12 : 0); s.tended = tended;
  s.power = () => clamp(s.base + s.tended, 0, 1);
  /* how large and how red its name is written: 1 for what is alive, towards 0 for what is old or unfinished */
  s.voice = () => Math.min(clamp((s.power() - FAINTEST) / (.92 - FAINTEST), 0, 1), s.forming || s.concept || s.wip ? UNFINISHED : 1);
  return s;
}).sort((a, b) => a.mhz - b.mhz);
const SIG = window.SIGNALS || {};
/* neighbours are relatives: in the noise between two stations, the word they share (data-next) */
const between = x => { let w = ''; for (const s of stations) if (s.mhz <= x) w = s.next; return w };
const STATEMENT = "Can we listen to it? What happens when we do? In a circumscribed human space, an anthroposphere keeps its own rhythm. It encloses, projects, becomes the productive center of itself and its relations. How does the space of interactions shift? At what rhythm does the interstitial space move? This void, which is space, is sound. All of us, constantly, emitting and receiving, co-creating ourselves with the environment of the living and the non-living. What is left is the attempt to make audible what isn't: not the totality, but the intermediate space, the continuously mutable, imperfect sound of relation, the poles excluded.".split(' ');

/* ---------- tuning ---------- */
let f = START, target = null, speed = 0, ppm = 130, held = false, opened = null, W = 0, view = innerWidth, touched = 0, touchAt = null;
const near = (x = f) => stations.reduce((a, s) => Math.abs(s.mhz + s.drift - x) < Math.abs(a.mhz + a.drift - x) ? s : a);
const clear = (s, x = f) => { const d = Math.abs(s.mhz + s.drift - x); return d < .035 ? 1 : clamp(1 - (d - .035) / (REACH - .035), 0, 1) };
/* a work still forming is heard from further away, but only faintly */
const audible = s => s.near ? Math.max(clear(s), clamp(1 - Math.abs(s.mhz - f) / .75, 0, 1) * (1 - Math.max(...stations.filter(o => o !== s).map(o => clear(o))))) : clear(s);
const go = x => { target = clamp(x, LOW, HIGH); speed = 0 };
const step = d => { const l = stations, i = d > 0 ? l.findIndex(s => s.mhz > f + .06) : l.findLastIndex(s => s.mhz < f - .06); go(l[i < 0 ? (d > 0 ? 0 : l.length - 1) : i].mhz) };

/* ---------- sound ---------- */
let ac, out, hiss, power = false, wanted = true;
function startSound() {
  if (!wanted) return;
  if (!ac) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      ac = new (window.AudioContext || window.webkitAudioContext)();
      out = ac.createGain(); out.gain.value = 0; const lim = ac.createDynamicsCompressor(); out.connect(lim); lim.connect(ac.destination);
      const b = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = b.getChannelData(0); let q = 0;
      for (let i = 0; i < d.length; i++) { q = .72 * q + .28 * (Math.random() * 2 - 1); d[i] = q * (1 + (Math.random() < .0004 ? 5 : 0)) }
      const n = ac.createBufferSource(); n.buffer = b; n.loop = true; hiss = ac.createGain(); hiss.gain.value = 0;
      const bp = ac.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 5200; n.connect(bp); bp.connect(hiss); hiss.connect(out); n.start();
    } catch { ac = null; return }
  }
  if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))) for (const s of stations) if (s.sound && !s.gain) { load(s, true) }
  ac.resume(); power = true; out.gain.setTargetAtTime(.9, ac.currentTime, .9); label();
}
function stopSound() { wanted = power = false; if (ac) out.gain.setTargetAtTime(0, ac.currentTime, .08); label() }
function label() { $('pw').textContent = power ? '\u25A0' : '\u25B6\uFE0E'; $('pw').setAttribute('aria-label', power ? 'Sound off' : 'Sound on') }
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
const EDGES = Array.from({ length: 17 }, (_, i) => 40 * Math.pow(9000 / 40, i / 16));
/* every station streams from its own file, and keeps time even when nobody listens */
function load(s, prime) {
  if (!ac || !s.sound) return;
  if (!s.gain) {
    s.a = new Audio(); s.a.loop = true; s.a.preload = 'auto'; s.gain = ac.createGain(); s.gain.gain.value = 0; s.tone = ac.createBiquadFilter(); s.tone.type = 'lowpass'; s.tone.frequency.value = 600;
    s.eye = ac.createAnalyser(); s.eye.fftSize = 2048; s.eye.smoothingTimeConstant = .35; s.bytes = new Uint8Array(1024); s.hi = .75; s.lo = .3;
    const n = ac.createMediaElementSource(s.a); n.connect(s.eye); n.connect(s.tone); s.tone.connect(s.gain); s.gain.connect(out);
    s.a.addEventListener('error', () => { if (s.real) { s.missing = true; s.real = false } });
    s.a.addEventListener('loadedmetadata', () => { if (s.real) { s.dur = s.a.duration; align(s) } });
    if (prime) { s.a.src = SILENCE; s.a.play().catch(() => {}); return }
  }
  if (!s.real && !s.missing) { s.real = true; s.a.src = s.sound }
}
const align = s => { if (s.dur > 1 && isFinite(s.dur)) try { s.a.currentTime = (Date.now() / 1000 + (s.shift || 0)) % s.dur } catch {} };
const place = s => { const d = s.dur || SIG[s.key]?.d || 60; return s.real && s.a && !s.a.paused && s.a.readyState > 1 ? s.a.currentTime : (Date.now() / 1000 + (s.shift || 0)) % d };
function seek(s, t) { load(s); s.shift = t - Date.now() / 1000; if (s.dur) { s.shift = ((s.shift % s.dur) + s.dur) % s.dur; align(s) } }
function mix() {
  if (!power) return; const t = ac.currentTime; let quiet = 0;
  for (const s of stations) {
    const game = opened === s && s.game, c = game ? 0 : audible(s), full = opened === s ? 1 : .55 + .45 * s.power();
    const by = Math.abs(s.mhz - f);
    if (c > 0 || s.on || by < .3) load(s);
    if (s.real) { const want = !game && (c > 0 || s.on || by < .3); if (want && s.a.paused && !s.asked) { s.asked = true; align(s); s.a.play().catch(() => {}).finally(() => s.asked = false) } else if (!s.a.paused && !s.on && (game || by > .6)) s.a.pause() }
    quiet = Math.max(quiet, c * (s.sound && !s.missing ? full : 1));
    if (s.gain) { const g = Math.max(s.on && !game ? .75 : 0, Math.pow(c, 1.4) * full); s.gain.gain.setTargetAtTime(g, t, .06); s.tone.frequency.setTargetAtTime(s.on || c > .98 ? 16000 : 500 + 7000 * c * c, t, .06) }
  }
  hiss.gain.setTargetAtTime((opened ? 0 : .22) * Math.pow(1 - quiet, .8), t, .06);
}

/* ---------- the signal: one line of spectrum at a time ---------- */
const BIN = 120, N = Math.round((HIGH - LOW) * BIN), ROWS = 420, line = new Float32Array(N), ink = new Float32Array(N), slow = new Float32Array(N).fill(.1);
const map = ['000014', '00001e', '000046', '00108c', '1e78ff', 'ffffff', 'ffff00', 'fe6d16', 'ff0000', 'c60000', '9f0000'].map(h => [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)));
const LUT = new Uint32Array(256).map((_, i) => { const x = i / 255 * (map.length - 1), a = Math.floor(x), b = Math.min(a + 1, map.length - 1), t = x - a, c = map[a].map((v, k) => v + (map[b][k] - v) * t); return 255 << 24 | c[2] << 16 | c[1] << 8 | c[0] });
const mem = document.createElement('canvas'); mem.width = N; mem.height = ROWS; const mc = mem.getContext('2d'), row = mc.createImageData(N, 1), px = new Uint32Array(row.data.buffer);
mc.fillStyle = '#000014'; mc.fillRect(0, 0, N, ROWS);
/* Dysographies: the photographs themselves, falling as colour */
let sun = null; const sky = stations.find(s => s.draw === 'light');
if (sky) { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = i.width; c.height = i.height; g.drawImage(i, 0, 0); try { sun = g.getImageData(0, 0, i.width, i.height) } catch {} }; i.src = sky.el.dataset.light }
let head = 0, tick = 0, paint = null, wait = 6, trailI = 0; const path = [];
const put = (x, v) => { x |= 0; if (x >= 0 && x < N && line[x] < v) line[x] = v };
/* the title of the tuned station, written into the waterfall */
function write(s) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), words = s.title.split(' '), lines = [];
  const max = s.title.length > 14 ? 13 : 99; for (const w of words) { const l = lines[lines.length - 1]; l && (l + ' ' + w).length <= max ? lines[lines.length - 1] += ' ' + w : lines.push(w) }
  const long = Math.max(4, ...lines.map(l => l.length)), cssW = Math.min(view * .8, 620), size = Math.max(Math.min(cssW / long / .6, 92) * (.48 + .52 * s.voice()), 24), w = Math.ceil(long * .6 * size / ppm * BIN), lh = Math.ceil(size * .86 / rowPx);
  c.width = w; c.height = lh * lines.length; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.setTransform(BIN / ppm, 0, 0, 1 / rowPx, w / 2, 0); g.font = '700 ' + size + "px 'Courier New',Courier,monospace"; lines.forEach((l, i) => g.fillText(l, 0, (i + .5) * lh * rowPx));
  const d = g.getImageData(0, 0, w, c.height).data; return { s, w, h: c.height, r: c.height - 1, a: i => d[i * 4 + 3], x0: Math.round((s.mhz - LOW) * BIN - w / 2) };
}
const world = Array.from({ length: 30 }, () => Array.from({ length: 41 }, () => Math.random() < .3 ? 1 : 0)); let gen = 0;
function live() { const o = world.map(r => r.slice()), h = 30, w = 41; let n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (i || j) c += o[(y + j + h) % h][(x + i + w) % w]; n += world[y][x] = c === 3 || (o[y][x] && c === 2) ? 1 : 0 } if (n < 70 || ++gen % 40 === 0) for (const r of world) for (let x = 0; x < w; x++) if (Math.random() < .2) r[x] = 1 }
/* sixteen bands of a station at this moment: listened to if it is playing, read from signals.js if not */
const now16 = new Float32Array(16);
function bands(s) {
  if (power && s.real && !s.a.paused && s.a.readyState > 2) {
    s.eye.getByteFrequencyData(s.bytes); const w = ac.sampleRate / 2048;
    for (let b = 0; b < 16; b++) { let m = 0; const z = Math.max(EDGES[b] / w + 1, EDGES[b + 1] / w); for (let i = Math.floor(EDGES[b] / w); i < z; i++) m = Math.max(m, s.bytes[i]); m = m / 255 + b * .012; s.hi = Math.max(m, s.hi - .0002); s.lo = Math.min(m, s.lo + .0004); now16[b] = clamp((m - s.lo) / Math.max(.2, s.hi - s.lo), 0, 1) }
    return now16;
  }
  const g = SIG[s.key]; if (!g) return now16.fill(.4);
  const n = g.s.length / 16, x = place(s) / g.d * n, i = Math.floor(x) % n, j = (i + 1) % n, t = x % 1;
  for (let b = 0; b < 16; b++) { const u = parseInt(g.s[i * 16 + b], 16), v = parseInt(g.s[j * 16 + b], 16); now16[b] = clamp((u + (v - u) * t) / 15 + (Math.random() - .5) * .12, 0, 1) }
  return now16;
}
function emit() {
  tick++; ink.fill(0); const floor = night ? .075 : .1;
  for (let i = 0; i < N; i++) line[i] = floor + -Math.log(Math.random() + 1e-4) * .042;
  for (const s of stations) {
    const p = s.power(); if (s.forming) s.drift = Math.sin(tick / 61) * .05 + Math.sin(tick / 23) * .025;
    const c = (s.mhz + s.drift - LOW) * BIN, pk = .24 + .62 * p;
    if (s.draw && (s.game || !SIG[s.key])) {
      if (s.draw === 'life') { const k = tick % 60; if (!k) live(); if (k % 2 < 2) { const r = world[k >> 1]; for (let i = 0; i < 41; i++) if (r[i]) put(c - 20 + i, pk) } }
      else if (s.draw === 'bounce') { const t = tick % 68, x = Math.abs(t - 34) * 1.3 - 22; for (let i = -1.5; i < 2; i++) put(c + x + i, pk + .1); if (tick % 34 < 2) for (let i = 0; i < 10; i++) put(c + (tick % 68 < 2 ? 14 : -23) + i, pk) }
      /* concepts, objects and light have no sound: each leaves its own drawing */
      else if (s.draw === 'lines') { for (let i = -3; i <= 3; i++) if ((tick + i * 7) % 46 < 40) put(c + i * 6 + Math.sin(tick / 40 + i) * .8, pk + (Math.random() < .05 ? .25 : 0)) }
      else if (s.draw === 'stone') { const x = c + Math.sin(tick / 26) * 11; put(x, pk + .12); put(x + 1, pk + .12); if (tick % 2) put(c, pk * .7) }
      else if (s.draw === 'leaves') { put(c, pk + .1); if (tick % 90 < 26) for (let i = 0; i < 3; i++) put(c + (Math.random() - .5) * (tick % 90) * 1.3, pk + .05); else if (Math.random() < .1) { const x = c + (Math.random() - .5) * 40; put(x, .8); put(x + 1, .8) } }
      else if (s.draw === 'ground') { const q = Math.pow(Math.max(0, Math.sin(tick / 37) * Math.sin(tick / 11.3 + 1) * Math.sin(tick / 90)), 2), w = 3 + q * 26; for (let i = -w; i <= w; i++) put(c + i + (Math.random() - .5) * 2, (pk + .1) * (1 - Math.abs(i) / (w * 1.5))) }
      else if (s.draw === 'light') { if (sun) { const y = (sun.height - 1 - tick % sun.height) * sun.width; for (let i = 0; i < sun.width; i++) { const k = (y + i) * 4, d = sun.data; put(c - sun.width / 2 + i, .16 + (d[k] + d[k + 1] + d[k + 2]) / 765 * .42) } } }
      else { const k = tick % 150, u = k % 50, w = k < 50 ? u * .42 : k < 100 ? (u < 34 ? 9 : 0) : (50 - u) * .42, o = k >= 50 && k < 100 ? (u - 17) * .5 : 0; for (let i = -w; i <= w; i++) if (w > .5) put(c + o + i, pk) }
      continue;
    }
    if (!s.sound || s.missing || (!SIG[s.key] && !s.real)) { for (let i = -1; i < 2; i++) put(c + i, pk + .1); for (let i = 3; i < 20; i++) { line[Math.round(c + i)] *= .35; line[Math.round(c - i)] *= .35 } continue }
    const v = bands(s), w = s.track ? 12 : 20, gate = s.forming && Math.sin(tick / 9) + Math.sin(tick / 5.3) < -.5 ? .3 : 1;
    for (let k = -w; k <= w; k++) { const q = Math.abs(k) / w * 15, i = Math.floor(q), d = v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (q - i); put(c + k * (s.forming ? 1.5 : 1), (pk * (.3 + .72 * d) * (1 - Math.abs(k) / (w * 2.2))) * gate * (s.forming ? .5 + Math.random() * .5 : 1)) }
    if (!s.forming) { put(c, pk + .12); put(c + 1, pk + .06) }
  }
  /* yourself: your hand near the aerial, and the path of your last visit */
  if (touchAt !== null && held) { const c = (f + (touchAt - view / 2) / ppm - LOW) * BIN; for (let i = -16; i <= 16; i++) if (Math.random() < .75) put(c + i, .42 * Math.exp(-i * i / 70) + .1) }
  if (trail.length > 20 && tick % 1 === 0) { const x = trailI / 10, a = trail[Math.floor(x) % trail.length], b = trail[(Math.floor(x) + 1) % trail.length]; trailI++; const c = (a + (Math.abs(b - a) < 6 ? (b - a) * (x % 1) : 0) - LOW) * BIN; put(c, .36); put(c + 1, .3) }
  if (tick % 10 === 0) { path.push(+f.toFixed(2)); if (path.length > 600) path.shift(); if (tick % 60 === 0 && path.length > 20) store.set('aldoweb-trail', path) }
  /* the title */
  const s = near(), c = clear(s);
  if (c > .8 && !opened && !held) { if (paint && paint.s === s) { if (paint.r < 0 && --wait < 0) { paint = write(s); wait = 90 } } else if (--wait < 0) { paint = write(s); wait = 90 } } else { if (paint && paint.s !== s) paint = null; wait = 5 }
  if (paint && paint.r >= 0) { const y = paint.r-- * paint.w; for (let x = 0; x < paint.w; x++) { const v = paint.a(y + x); if (v > 90 && !((paint.s.forming || paint.s.concept) && Math.random() < .3)) { const i = paint.x0 + x; if (i >= 0 && i < N) { const o = .5 + .5 * paint.s.voice(); ink[i] = o * (.86 + Math.random() * .14); line[i] = .22 + .55 * o } } else if (v < 40 && paint.x0 + x >= 0 && line[paint.x0 + x] > .3) line[paint.x0 + x] *= .4 } }
  if (c > .8 && power) { s.t = (s.t || 0) + 1; if (s.t % 100 === 0) { const h = heard[s.id] || { s: 0 }; heard[s.id] = { s: h.s + 5, t: Date.now() }; s.tended = clamp(heard[s.id].s / 180, 0, .3); store.set('aldoweb-heard', heard) } }
  for (let i = 0; i < N; i++) { slow[i] += (line[i] - slow[i]) * (line[i] > slow[i] ? .5 : .22); px[i] = LUT[clamp(line[i] * 255, 0, 255) | 0] }
  /* the red of a name, thinner when the work is old or unfinished */
  const red = (v, to, a) => v + (to - v) * a | 0;
  if (sun) { const y = (sun.height - 1 - tick % sun.height) * sun.width, x0 = Math.round((sky.mhz - LOW) * BIN - sun.width / 2), d = sun.data; for (let i = 0; i < sun.width; i++) if (!ink[x0 + i]) { const k = (y + i) * 4; px[x0 + i] = 255 << 24 | d[k + 2] << 16 | d[k + 1] << 8 | d[k] } }
  for (let i = 0; i < N; i++) if (ink[i]) { const a = ink[i]; px[i] = (255 << 24 | red(24, 6, a) << 16 | red(4, 10, a) << 8 | red(0, 240, a)) }
  head = (head - 1 + ROWS) % ROWS; mc.putImageData(row, 0, head);
}

/* ---------- drawing ---------- */
const rowPx = 1.6, A = $('fft').querySelector('canvas'), B = $('fall').querySelector('canvas'), a = A.getContext('2d'), b = B.getContext('2d'); let dpr = 1, hA = 0, hB = 0, tagged = '';
const names = stations.map((s, i) => { const l = document.createElement('a'); l.href = '#' + s.id; l.innerHTML = '<span></span>'; l.firstChild.textContent = s.short; l.draggable = false; l.onclick = e => { e.preventDefault(); if (moved < 8) go(s.mhz) }; $('names').append(l); s.row = i % 3; if (s.track) l.className = 'track'; return l });
function size() {
  dpr = Math.min(devicePixelRatio || 1, 2); view = $('fft').clientWidth; hA = $('fft').clientHeight; hB = $('fall').clientHeight;
  for (const [c, h] of [[A, hA], [B, hB]]) { c.width = view * dpr; c.height = h * dpr } names.forEach(l => l.w = l.offsetWidth);
}
new ResizeObserver(size).observe($('fft')); new ResizeObserver(size).observe($('fall'));
let face = TOP; $('freq').onclick = () => { face = face === 'mhz' ? 'name' : 'mhz' };
function dial(html, n) { if (html === tagged) return; tagged = html; const e = $('freq'); e.innerHTML = html; e.style.fontSize = clamp(e.clientWidth / n / .63, 15, 34) + 'px' }
const X = m => view / 2 + (m - f) * ppm;
function draw() {
  a.setTransform(dpr, 0, 0, dpr, 0, 0); a.clearRect(0, 0, view, hA); const base = hA - 20, top = 4;
  a.font = "12px 'Courier New',monospace"; a.strokeStyle = '#2a2a2a'; a.fillStyle = '#8c8c8c'; a.lineWidth = 1; a.beginPath();
  for (let k = 1; k < 5; k++) { const y = Math.round(top + (base - top) * k / 5) + .5; a.moveTo(0, y); a.lineTo(view, y) }
  const st = ppm > 90 ? .5 : 1; for (let m = Math.ceil((f - view / 2 / ppm) / st) * st; m < f + view / 2 / ppm; m += st) if (m >= LOW - .01 && m <= HIGH + .01) { const x = Math.round(X(m)) + .5; a.moveTo(x, top); a.lineTo(x, base + 4); a.textAlign = 'center'; a.fillText(m.toFixed(1), x, hA - 5) }
  a.stroke();
  const i0 = (f - view / 2 / ppm - LOW) * BIN, y = v => base - clamp((v - .04) / .98, 0, 1) * (base - top);
  a.beginPath(); a.moveTo(0, base); for (let x = 0; x <= view; x++) { const i = i0 + x / ppm * BIN, j = Math.floor(i); let v = 0; if (j >= 0 && j < N - 1) { v = slow[j] + (slow[j + 1] - slow[j]) * (i - j); if (ppm < BIN) v = Math.max(v, slow[j + 1]) } a.lineTo(x, y(v)) }
  a.lineTo(view, base); a.fillStyle = '#1e78ff38'; a.fill(); a.strokeStyle = '#cfe6ff'; a.stroke();
  b.setTransform(dpr, 0, 0, dpr, 0, 0); b.imageSmoothingEnabled = false; b.fillStyle = '#000'; b.fillRect(0, 0, view, hB);
  const left = X(LOW), wide = N / BIN * ppm, n1 = ROWS - head; b.drawImage(mem, 0, head, N, n1, left, 0, wide, n1 * rowPx); if (head) b.drawImage(mem, 0, 0, N, head, left, n1 * rowPx, wide, head * rowPx);
  for (const [c, h] of [[a, base], [b, hB]]) {
    for (const s of stations) if (s.on) { const x = X(s.mhz + s.drift); c.fillStyle = '#e0282e40'; c.fillRect(x - .1 * ppm, 0, .2 * ppm, h) }
    c.fillStyle = '#ffffff22'; c.fillRect(view / 2 - .1 * ppm, 0, .2 * ppm, h); c.fillStyle = '#ff2a30'; c.fillRect(view / 2 - .75, 0, 1.5, h);
  }
  const cur = near(), tuned = clear(cur) > .8 ? cur : null;
  names.forEach((l, i) => { const s = stations[i], x = X(s.mhz + s.drift); if (x < -120 || x > view + 120) { l.style.visibility = 'hidden'; return } l.style.visibility = 'visible'; l.style.transform = `translate(${Math.round(x - (l.w || 60) / 2)}px,${s.row * 21 - 3}px)`; l.style.opacity = s === tuned || s.on ? 1 : clamp(.34 + .66 * s.power(), .5, 1); l.classList.toggle('on', s.on || s === tuned) });
  if (face === 'mhz') { const hz = f.toFixed(3).padStart(7, '0').split('.'), z = hz[0].match(/^0*/)[0]; dial(`<i>${z}</i>${hz[0].slice(z.length)}.${hz[1]}`, 10) }
}

/* ---------- words that come out of the noise ---------- */
const DUST = ' .:-~=+*/|\u00b7'; const mess = (t, q) => q > .97 ? t : [...t].map(c => c === ' ' || c === '\n' || Math.random() < q ? c : DUST[Math.floor(Math.random() * DUST.length)]).join('');
const say = document.createElement('b'), rest = document.createElement('span'); $('text').append(say, rest); let shown = '';
function words() {
  const s = opened || near(), c = opened ? 1 : clear(s);
  if (face === 'name') { const e = document.createElement('i'), y = between(f); e.textContent = c > .02 ? '' : mess(y, .8); dial(c > .02 ? mess(s.short, s.forming && !opened ? Math.min(c, .8) : c * c).replace(/&/g, '&amp;').replace(/</g, '&lt;') : e.outerHTML, Math.max(9, c > .02 ? s.short.length : y.length)) }
  if (opened) return;
  if (c > .02) { const q = s.forming ? Math.min(c, .8) : c; say.textContent = face === 'mhz' ? mess(s.title, q * q) : ''; rest.textContent = mess(s.year + '\n' + s.line, q * q); $('text').style.color = '' }
  else { const at = Math.floor((f - LOW) / (HIGH - LOW) * (STATEMENT.length - 12)), t = STATEMENT.slice(at, at + 13).join(' '); say.textContent = ''; rest.textContent = calm ? t : mess(t, .72); $('text').style.color = '#a3a3a3' }
}
function bar() {
  const s = near(), t = clear(s) > .8 || opened ? opened || s : null, k = [t?.id, t?.on, !!opened, stations.map(s => +s.on)].join(); if (k === shown) return; shown = k; const l = $('bar'); l.textContent = '';
  const add = (n, fn, c) => { const e = document.createElement('button'); e.textContent = n; e.onclick = fn; if (c) e.className = c; l.append(e); return e };
  if (t) { add(opened ? 'close' : 'open', () => { opened ? show(null) : show(t) }); if (t.sound) add(t.on ? 'let go' : 'keep on', () => { t.on = !t.on; startSound() }).setAttribute('aria-pressed', t.on) }
  for (const s of stations) if (s.on && s !== t) add(s.short, () => { if (opened) show(null); go(s.mhz) }, 'h');
}
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'), pos = $('pos'); let sliding = false;
pos.oninput = () => { sliding = true }; pos.onchange = () => { if (opened) { seek(opened, +pos.value); wanted = true; startSound() } sliding = false };
$('zero').onclick = () => { if (opened) { seek(opened, 0); wanted = true; startSound() } };
function time() { const s = opened, d = s && !s.game && s.sound && !s.missing ? s.dur || SIG[s.key]?.d : 0; $('seek').hidden = !d; if (!d) return; pos.max = Math.floor(d); if (!sliding) pos.value = place(s); const t = clock(+pos.value) + ' / ' + clock(d); if ($('at').textContent !== t) $('at').textContent = t; pos.setAttribute('aria-valuetext', t) }
function show(s, quiet) {
  opened = s; root.classList.toggle('open', !!s); for (const x of stations) { x.el.classList.toggle('now', x === s); const fr = x.el.querySelector('iframe'); if (fr) x === s ? fr.src || (fr.src = fr.dataset.src) : fr.removeAttribute('src') }
  if (s) { f = s.mhz; target = null; speed = 0; document.querySelector('main').scrollTop = 0 } if (!quiet) { const u = s ? '#' + s.id : ' '; try { s ? location.hash = s.id : history.replaceState(null, '', location.pathname + location.search) } catch {} }
}
document.querySelector('main').addEventListener('click', e => { const l = e.target.closest('[data-at]'); if (l && opened) { e.preventDefault(); seek(opened, +l.dataset.at); wanted = true; startSound() } });
const route = () => { const s = stations.find(s => '#' + s.id === location.hash); if ((s || null) !== opened) show(s || null, true) }; addEventListener('hashchange', route);

/* ---------- hands ---------- */
const pts = new Map(); let lastX = 0, lastT = 0, moved = 0, pinch = 0;
for (const el of [$('fft'), $('fall')]) {
  el.addEventListener('pointerdown', e => { if (e.button) return; if (!wideScreen.matches) menu(false); pts.set(e.pointerId, e.clientX); if (pts.size === 1) { held = true; target = null; speed = 0; moved = 0; lastX = e.clientX; lastT = e.timeStamp; touchAt = e.clientX - el.getBoundingClientRect().left } else { pinch = 0; moved = 99 } });
  el.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey) { ppm = clamp(ppm * Math.exp(-e.deltaY / 200), 45, 420); return } if (opened) show(null); target = null; f = clamp(f + (e.deltaY + e.deltaX) * (e.deltaMode ? 16 : 1) / 1400, LOW, HIGH); speed = 0; touched = performance.now() }, { passive: false });
}
addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e.clientX);
  if (pts.size > 1) { const v = [...pts.values()], d = Math.abs(v[0] - v[1]); if (pinch > 20 && d > 20) ppm = clamp(ppm * d / pinch, 45, 420); pinch = d; lastX = e.clientX; return }
  const d = e.clientX - lastX; moved += Math.abs(d); if (opened && moved > 8) show(null); f = clamp(f - d / ppm, LOW, HIGH); const dt = Math.max(1, e.timeStamp - lastT); speed = speed * .6 + -d / ppm / dt * .4; lastX = e.clientX; lastT = e.timeStamp; touchAt = e.clientX - $('fft').getBoundingClientRect().left;
});
const up = e => { if (!pts.delete(e.pointerId)) return; if (pts.size) { lastX = [...pts.values()][0]; return } held = false; touched = performance.now(); if (e.type === 'pointerup') { if (!power) startSound(); if (moved < 8 && !e.target.closest?.('#names a')) { speed = 0; const m = f + (e.clientX - $('fft').getBoundingClientRect().left - view / 2) / ppm, s = near(m); go(Math.abs(s.mhz - m) < .35 ? s.mhz : m) } if (e.timeStamp - lastT > 90) speed = 0 } };
addEventListener('pointerup', up); addEventListener('pointercancel', up);
$('fft').addEventListener('keydown', e => { const k = { ArrowLeft: -.1, ArrowRight: .1 }[e.key]; if (k) { e.preventDefault(); target = null; f = clamp(f + k, LOW, HIGH) } else if (e.key === 'ArrowUp') { e.preventDefault(); step(1) } else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1) } else if (e.key === 'Enter' && clear(near()) > .8) show(near()) });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (opened) show(null); else menu(false) } });
$('pw').onclick = () => { if (power) stopSound(); else { wanted = true; startSound() } };
$('nx').onclick = () => { if (opened) show(null); step(1); startSound() };
const wideScreen = matchMedia('(min-width:900px)'), menu = v => { root.classList.toggle('menu', v); $('mb').setAttribute('aria-expanded', v) };
$('mb').onclick = () => menu(!root.classList.contains('menu')); menu(wideScreen.matches);
for (const [n, k] of [['projects', 'project'], ['videos', 'video'], ['tracks', 'track'], ['games', 'game']]) {
  const h = document.createElement('h2'); h.textContent = n; $('list').append(h);
  for (const s of stations.filter(s => s.kind === k && !s.of).sort((a, b) => b.el.dataset.last.localeCompare(a.el.dataset.last))) { list(s); stations.filter(x => x.of === s.id).forEach(list) }
}
function list(s) { const l = document.createElement('a'); l.href = '#' + s.id; if (s.of) l.className = 'sub'; const m = document.createElement('b'); m.textContent = s.mhz.toFixed(2).replace(/0$/, ''); l.append(m, s.title); l.onclick = e => { e.preventDefault(); if (!wideScreen.matches) menu(false); show(s); startSound() }; $('list').append(l) }

/* ---------- the clock ---------- */
let was = performance.now(), due = 0, slowT = 0; const PER = calm ? 400 : 50;
function frame(t) {
  const dt = Math.min(60, t - was); was = t;
  if (target !== null) { f += (target - f) * (1 - Math.exp(-dt / 130)); if (Math.abs(target - f) < .002) { f = target; target = null } }
  else if (!held && !opened) { if (Math.abs(speed) > .00004) { f = clamp(f + speed * dt, LOW, HIGH); speed *= Math.exp(-dt / 320); touched = t } else if (t - touched > 120 && touched) { const s = near(), d = s.mhz + s.drift - f; if (Math.abs(d) < REACH) f += d * (1 - Math.exp(-dt / 160)) } }
  due += dt; let n = 0; while (due > PER && n++ < 4) { due -= PER; emit() } if (due > 300) due = 0;
  draw(); if (t - slowT > 80) { slowT = t; words(); bar(); mix(); time(); const s = near(), v = f.toFixed(1); $('fft').setAttribute('aria-valuenow', v); $('fft').setAttribute('aria-valuetext', v + ' MHz' + (clear(s) > .8 ? ', ' + s.title : ', noise')) }
  requestAnimationFrame(frame);
}
ppm = clamp(innerWidth / 2.5, 145, 190); size(); for (let i = 0; i < (calm ? 60 : 300); i++) emit(); if (location.hash) route(); requestAnimationFrame(frame);
window.__radio = { stations, go, get f() { return f }, near, get sound() { return { state: ac?.state, hiss: hiss?.gain.value, on: stations.filter(s => s.gain?.gain.value > .01).map(s => s.id + ' ' + s.gain.gain.value.toFixed(2) + (s.a.paused ? ' PAUSED' : ' @' + s.a.currentTime.toFixed(0))) } } };
}

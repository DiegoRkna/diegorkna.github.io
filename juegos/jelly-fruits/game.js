'use strict';
/* =========================================================================
   JELLY FRUITS — juego de fusionar frutas (HTML5 Canvas, sin dependencias)
   Todo está en este archivo. Las constantes de arriba se pueden retocar.
   ========================================================================= */

const GAME_TITLE = ['Jelly', 'Fruits'];   // título del menú (dos líneas)

// ---- Mundo lógico (mitad de la resolución del mockup 1422x2208) ----------
const W = 711, H = 1104;
const L = 58, R = 653;          // paredes interiores del contenedor
const FLOOR = 888;              // suelo del contenedor
const WALL_TOP = 310;           // altura donde terminan las paredes
const DEAD_Y = 318;             // línea de "game over"
const DROP_Y = 272;             // altura desde la que se suelta la fruta
const GRAVITY = 2600;            // más alto = frutas más "pesadas"
const SEP_SPEED = 320;           // velocidad máx. que puede generar un solapamiento (evita que salgan volando)
const MAX_UP_SPEED = 450;        // velocidad máx. hacia arriba
const DROP_COOLDOWN = 0.55;
const OVER_TIME = 2.0;          // segundos por encima de la línea => game over

// De menor a mayor. Dos iguales se fusionan en la siguiente.
const FRUITS = [
  { key: 'blueberry',  r: 27,  color: '#8c8ff7' },
  { key: 'cherry',     r: 37,  color: '#f2568a' },
  { key: 'strawberry', r: 49,  color: '#ff6a6a' },
  { key: 'orange',     r: 63,  color: '#ffc54a' },
  { key: 'apple',      r: 80,  color: '#a6ee86' },
  { key: 'peach',      r: 101, color: '#f0907c' },
  { key: 'watermelon', r: 128, color: '#ff7d9c' },
];
// Posición del cuerpo circular dentro de cada sprite (calculado de los PNG)
const META = {
  blueberry:  { cx: 284.7, cy: 386.0, r: 282.0 },
  cherry:     { cx: 284.3, cy: 295.7, r: 281.7 },
  strawberry: { cx: 273.3, cy: 404.0, r: 270.7 },
  orange:     { cx: 284.3, cy: 295.7, r: 281.7 },
  apple:      { cx: 284.3, cy: 411.7, r: 281.7 },
  peach:      { cx: 284.7, cy: 414.7, r: 282.0 },
  watermelon: { cx: 284.7, cy: 296.7, r: 282.0 },
};
const SPAWN_WEIGHTS = [35, 30, 22, 13];        // sólo salen las 4 primeras
const MERGE_POINTS = [0, 10, 30, 60, 100, 150, 210];
const WATERMELON_BONUS = 500;
const COMBO_WINDOW = 1.6;      // segundos para encadenar la siguiente fusión
const COMBO_MAX_MULT = 10;     // multiplicador máximo

// Estilo "gelatina" saturado para botones y paneles: [borde, relleno, sombra interior]
const JELLY = {
  red:   ['#d01f3c', '#ff5470', '#e8364f'],
  green: ['#139a43', '#3fe06f', '#22c257'],
  blue:  ['#1f4fd8', '#4f9bff', '#3479f0'],
  gold:  ['#e69a00', '#ffd21f', '#ffb800'],
  pink:  ['#c8177a', '#ff4fb0', '#ec2f98'],
};
const COL = {
  red: '#bd4040', redLight: '#ffbfbf',
  green: '#4e805d', greenLight: '#c9ffba',
  blue: '#3b5590', blueLight: '#d3e8fe',
  gold: '#f1bc2e', goldLight: '#ffefbe',
};
const FONT = 'Fredoka, "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';

// ---- Utilidades -----------------------------------------------------------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
function randomTier() {
  const total = SPAWN_WEIGHTS.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < SPAWN_WEIGHTS.length; i++) { if ((r -= SPAWN_WEIGHTS[i]) < 0) return i; }
  return 0;
}
function loadBest(key = 'jellyfruits_best') { try { return +localStorage.getItem(key) || 0; } catch (e) { return 0; } }
function saveBest(v, key = 'jellyfruits_best') { try { localStorage.setItem(key, String(v)); } catch (e) {} }

// ---- Modos de juego ----------------------------------------------------------
// Infinito: el de siempre. Contrarreloj: 90 s, los combos y las frutas grandes dan tiempo.
// Misiones: reglas normales, pero con objetivos encadenados que dan puntos extra.
const MODES = [
  { id: 'endless',  name: 'ENDLESS',     style: 'green', key: 'jellyfruits_best',          desc: 'Merge fruits as long as you can!' },
  { id: 'time',     name: 'TIME ATTACK', style: 'gold',  key: 'jellyfruits_best_time',     desc: '90 seconds. Combos give extra time!' },
  { id: 'missions', name: 'MISSIONS',    style: 'pink',  key: 'jellyfruits_best_missions', desc: 'Clear goals to earn bonus points!' },
];
const TIME_LIMIT = 90;
let modeIdx = 0;
try { modeIdx = Math.max(0, MODES.findIndex(m => m.id === localStorage.getItem('jellyfruits_mode'))); } catch (e) {}
const curMode = () => MODES[modeIdx];

// ---- Canvas / escalado -----------------------------------------------------
const canvas = document.getElementById('game');
let ctx = canvas.getContext('2d');   // `let`: se cambia temporalmente para dibujar en capas
let dpr = 1, viewScale = 1, offX = 0, offY = 0, cssW = 0, cssH = 0;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  // nunca 0: dentro de un iframe oculto mediría 0 y dibujar un canvas vacío rompería el bucle
  cssW = Math.max(1, window.innerWidth); cssH = Math.max(1, window.innerHeight);
  canvas.width = Math.max(1, Math.round(cssW * dpr)); canvas.height = Math.max(1, Math.round(cssH * dpr));
  viewScale = Math.min(cssW / W, cssH / H);
  offX = (cssW - W * viewScale) / 2; offY = (cssH - H * viewScale) / 2;
}
window.addEventListener('resize', resize);
resize();

// ---- Carga de imágenes -----------------------------------------------------
const IMG = {};
function loadImage(name, src) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => { IMG[name] = im; res(); };
    im.onerror = () => { console.warn('No se pudo cargar', src); res(); };
    im.src = src;
  });
}
const ASSETS = [
  ...FRUITS.map(f => [f.key, `assets/${f.key}.png`]),
  ['blueberry_ne', 'assets/blueberry_ne.png'], ['apple_ne', 'assets/apple_ne.png'],
  // versiones sin ojos (_ne) y sin boca (_nm) rellenadas con la propia piel del dibujo
  ...['cherry', 'strawberry', 'orange', 'peach', 'watermelon'].flatMap(k => [[k + '_ne', `assets/${k}_ne.png`], [k + '_nm', `assets/${k}_nm.png`]]),
  ['star', 'assets/staricon.png'], ['dots', 'assets/throwfruitcircles.png'],
];

// ---- Sonido (sintetizado con WebAudio, no necesita archivos) --------------
const Sound = {
  ctx: null, on: true,
  // Los navegadores sólo dejan arrancar el audio dentro de un gesto del jugador
  // (en táctil: al LEVANTAR el dedo). Se llama desde varios eventos por seguridad.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} // iOS: sonar con el modo silencio
      this.ctx = new AC();
    }
    const c = this.ctx;
    if (c.state !== 'running' && !document.hidden) {
      c.resume().catch(() => {});
      // iOS antiguo: reproducir un buffer vacío dentro del gesto "despierta" el audio
      try { const b = c.createBuffer(1, 1, 22050), src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start(0); } catch (e) {}
    }
    Music.start();
  },
  // Todos los efectos pasan por aquí: el regulador del menú controla también su volumen
  out() {
    const c = this.ctx;
    if (!this.master) { this.master = c.createGain(); this.master.connect(c.destination); }
    this.master.gain.value = Music.level * 1.5;
    return this.master;
  },
  tone(f0, f1, dur, type = 'sine', vol = 0.2, delay = 0) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out());
    o.start(t); o.stop(t + dur + 0.02);
  },
  drop() { this.tone(420, 200, 0.12, 'sine', 0.18); },
  // Grititos de criatura: sólo a veces al soltar una fruta (azar + pausa mínima entre voces)
  lastVoice: -9,
  // Al formarse una fruta grande (melocotón / sandía) siempre dice algo
  bigVoice(tier) {
    if (!this.on || !this.ctx) return;
    this.lastVoice = this.ctx.currentTime;
    this.voice(tier);
  },
  maybeVoice(tier) {
    if (!this.on || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastVoice < 0.9 || Math.random() > 0.55) return;
    this.lastVoice = now;
    this.voice(tier);
  },
  voice(tier) {
    const c = this.ctx, t0 = c.currentTime + 0.03;
    // Cuanto más grande la fruta, más grave (sin dejar de ser mona)
    const big = tier >= 4, huge = tier >= 6;
    const base = 600 * Math.pow(2, -tier * 2.3 / 12) * (huge ? 0.72 : 1) * rand(0.96, 1.04);
    const small = [
      [[0, 0.2, [1, 1.32]]],                        // "wii!"
      [[0, 0.24, [1.05, 1.38, 1.15]]],              // "yaay"
      [[0, 0.09, [1, 1.08]], [0.12, 0.15, [1.18, 1.45]]], // "u-wii"
      [[0, 0.08, [1.2, 1.25]], [0.1, 0.08, [1.25, 1.3]], [0.2, 0.12, [1.3, 1.1]]], // "pi-pi-pu"
      [[0, 0.055, [1.42, 1.36]], [0.075, 0.055, [1.36, 1.3]], [0.15, 0.055, [1.3, 1.22]], [0.225, 0.07, [1.22, 1.12]]], // risilla "ji-ji-ji-ji"
      [[0, 0.07, [1.25, 1.32]], [0.1, 0.09, [1.32, 1.18]]],                    // "jeje"
      [[0, 0.1, [0.95, 1.15]], [0.12, 0.19, [1.45, 1.62, 1.3]]],              // "wo-hoo!"
      [[0, 0.09, [1.1, 1.3]], [0.11, 0.2, [1.45, 1.25, 1.52]]],              // "yu-huu"
      [[0, 0.13, [0.9, 1.28]]],                                              // "oh!"
      [[0, 0.07, [1.15, 1.2]], [0.09, 0.15, [1.3, 1.62]]],                    // "yi-pii!"
      [[0, 0.16, [0.98, 1.12, 1.02]]],                                       // "mmh!" contento
      [[0, 0.05, [1.5, 1.45]], [0.065, 0.05, [1.45, 1.4]], [0.13, 0.1, [1.35, 1.55]]], // "kikiki!"
    ];
    const bigS = [
      [[0, 0.1, [1.05, 0.98]], [0.15, 0.22, [1.2, 1.0, 0.92]]],             // "do-DON"
      [[0, 0.11, [0.9, 1.15]], [0.13, 0.24, [1.3, 0.95, 1.05]]],             // "bo-yoon"
      [[0, 0.09, [1.1, 1.02]], [0.14, 0.12, [1.12, 0.98]]],                  // "ho-ho"
      [[0, 0.26, [0.95, 1.08, 0.92]]],                                       // "buuun"
      [[0, 0.08, [1.0, 1.04]], [0.11, 0.08, [1.08, 1.1]], [0.22, 0.2, [1.3, 1.0]]], // "do-do-DON"
      [[0, 0.12, [0.9, 1.25]], [0.16, 0.16, [1.25, 1.15]]],                   // "oo-hoo"
    ];
    const shapes = huge ? [bigS[0], bigS[4], bigS[1], bigS[0]] : big ? bigS : tier === 3 ? [...small, bigS[1], bigS[2]] : small;
    const out = this.out();
    const vol = big ? 0.11 : 0.085, atk = big ? 0.012 : 0.025;
    const cut = big ? 950 : 1500, vib = big ? 7 : 14, harm = big ? 0.3 : 0.18;
    for (const [off, dur, curve] of shapes[(Math.random() * shapes.length) | 0]) {
      const t = t0 + off;
      const o = c.createOscillator(), o2 = c.createOscillator(), lfo = c.createOscillator();
      const lg = c.createGain(), g = c.createGain(), g2 = c.createGain(), lp = c.createBiquadFilter();
      o.type = 'sine'; o2.type = 'triangle';
      curve.forEach((m, i) => {
        const tt = t + dur * i / (curve.length - 1);
        if (i === 0) { o.frequency.setValueAtTime(base * m, tt); o2.frequency.setValueAtTime(base * m * 2, tt); }
        else { o.frequency.exponentialRampToValueAtTime(base * m, tt); o2.frequency.exponentialRampToValueAtTime(base * m * 2, tt); }
      });
      lfo.frequency.value = vib; lg.gain.value = base * 0.025;
      lfo.connect(lg); lg.connect(o.frequency);
      lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.7;
      g2.gain.value = harm;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + atk);
      g.gain.setValueAtTime(vol, t + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
      o.connect(g); o2.connect(g2).connect(g); g.connect(lp).connect(out);
      [o, o2, lfo].forEach(n => { n.start(t); n.stop(t + dur + 0.06); });
    }
  },
  merge(tier) { const b = 300 + tier * 70; this.tone(b, b * 2.2, 0.13, 'sine', 0.22); this.tone(b * 1.5, b * 3, 0.1, 'triangle', 0.08, 0.05); },
  big() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f * 1.02, 0.25, 'triangle', 0.15, i * 0.08)); },
  // Ruido filtrado (barridos "fiuuu" y platillos), con un buffer de ruido reutilizable
  noise(dur, f0, f1, vol, delay = 0, q = 1.2) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    if (!this.noiseBuf) {
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; src.loop = true;
    bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.out());
    src.start(t); src.stop(t + dur + 0.05);
  },
  // destellos agudos tipo "tilín"
  sparkle(n, delay = 0) { for (let i = 0; i < n; i++) { const f = rand(1900, 3400); this.tone(f, f * 1.08, 0.09, 'sine', 0.04, delay + i * 0.045); } },
  // Cada fusión encadenada sube un escalón de una escala brillante: se nota que va a más
  comboUp(m) {
    const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = 523 * Math.pow(2, steps[Math.min(m - 1, steps.length - 1)] / 12);
    this.tone(f, f * 1.01, 0.2, 'triangle', 0.14, 0.03);
    this.tone(f * 2, f * 2.02, 0.14, 'sine', 0.07, 0.06);
    if (m >= 3) this.sparkle(Math.min(m, 7), 0.08);
    if (m >= 5) { this.noise(0.35, 600, 5000, 0.05, 0.02); this.tone(f / 2, f, 0.3, 'sawtooth', 0.025, 0.02); }
  },
  // Al cobrar el combo: fanfarria que crece con el multiplicador (más notas, más alta, platillo)
  combo(m) {
    const key = 523 * Math.pow(2, Math.min(m - 2, 8) / 12);
    const arp = [0, 4, 7, 12, 16, 19, 24].slice(0, 3 + Math.min(m, 4));
    arp.forEach((st, i) => { const f = key * Math.pow(2, st / 12); this.tone(f, f, 0.16, 'triangle', 0.13, i * 0.055); this.tone(f * 2, f * 2, 0.1, 'sine', 0.04, i * 0.055); });
    const end = arp.length * 0.055;
    [0, 4, 7, 12].forEach(st => { const f = key * Math.pow(2, st / 12); this.tone(f, f * 1.003, 0.6, 'triangle', 0.08, end); this.tone(f, f, 0.45, 'square', 0.018, end); });
    this.tone(key / 4, key / 8, 0.4, 'sine', 0.3, end);            // golpe grave
    if (m >= 3) this.noise(0.6, 7000, 3000, 0.07, end, 0.6);       // platillo
    if (m >= 4) this.sparkle(10, end + 0.05);
    if (m >= 5) { this.noise(0.4, 300, 4000, 0.06, 0); setTimeout(() => this.voice(1), (end + 0.15) * 1000); }
  },
  click() { this.tone(600, 900, 0.07, 'square', 0.06); },
  tick(last) { this.tone(last ? 1500 : 1100, last ? 1500 : 1100, 0.06, 'square', 0.05); },
  timeGain() { this.tone(880, 1320, 0.14, 'triangle', 0.11); this.sparkle(3, 0.05); },
  mission() {
    [0, 4, 7, 12, 16].forEach((st, i) => { const f = 659 * Math.pow(2, st / 12); this.tone(f, f, 0.18, 'triangle', 0.13, i * 0.07); });
    [0, 7, 12].forEach(st => { const f = 659 * Math.pow(2, st / 12); this.tone(f, f, 0.6, 'triangle', 0.07, 0.38); });
    this.sparkle(8, 0.35); this.noise(0.5, 6000, 2500, 0.06, 0.38, 0.6);
  },
  pop() { this.tone(rand(500, 800), 200, 0.08, 'sine', 0.12); },
  over() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, f * 0.97, 0.3, 'triangle', 0.14, i * 0.16)); },
};

// ---- Música de fondo: 5 canciones lounge "cozy" con groove (todo sintetizado) -------------
// Piano eléctrico FM con acordes jazz, pad cálido que ondula (efecto cinta), bajo con
// notas de paso, lead de sintes con vibrato y glide, batería suave con swing y reverb.

// Acordes: [bajo, ...voicing]  (MIDI)
const CHORD_DEF = {
  Dm9:   [38, 53, 57, 60, 64],
  G13:   [43, 53, 57, 59, 64],
  Cmaj9: [36, 52, 55, 59, 62],
  Am9:   [45, 55, 59, 60, 64],
  Fmaj9: [41, 52, 57, 60, 67],
  E7s9:  [40, 56, 62, 67, 68],
  Em9:   [40, 55, 59, 62, 66],
  Cmaj7: [36, 52, 55, 59, 64],
  B7:    [47, 54, 57, 59, 63],
  Am7:   [45, 55, 60, 64, 67],
  D9:    [38, 54, 57, 60, 64],
  Gmaj7: [43, 54, 57, 59, 62],
  Bbmaj7:[46, 53, 57, 58, 62],
  Gm9:   [43, 53, 57, 58, 62],
  C9:    [36, 52, 58, 62, 64],
};
const SCALE_C = [0, 2, 4, 5, 7, 9, 11];
const SCALE_EM = [4, 6, 7, 9, 11, 0, 2];

// Cada canción: tempo, swing, acordes (16 compases), patrones y timbre.
// LEAD: [semicorchea 0-15, nota MIDI, duración] por compás; si falta, se genera con `seed`.
const SONGS = [
  {
    name: 'Jelly Lounge', bpm: 126, swing: 0.16, wow: 9,
    chords: ['Dm9', 'G13', 'Cmaj9', 'Am9', 'Dm9', 'G13', 'Cmaj9', 'E7s9', 'Fmaj9', 'E7s9', 'Am9', 'Am9', 'Fmaj9', 'G13', 'Cmaj9', 'E7s9'],
    lead: [
      [[2, 69, 2], [4, 72, 2], [7, 76, 3], [12, 74, 2], [14, 72, 2]],
      [[0, 71, 4], [6, 67, 2], [8, 69, 2], [10, 71, 4]],
      [[0, 72, 6], [8, 76, 2], [11, 79, 3], [14, 76, 2]],
      [[0, 74, 4], [4, 72, 2], [6, 71, 2], [8, 69, 6]],
      [[2, 69, 2], [4, 72, 2], [7, 77, 3], [12, 76, 2], [14, 74, 2]],
      [[0, 76, 3], [3, 74, 1], [4, 71, 4], [10, 67, 2], [12, 71, 4]],
      [[0, 72, 2], [2, 76, 2], [4, 79, 4], [10, 83, 2], [12, 81, 4]],
      [[0, 80, 4], [6, 76, 2], [8, 74, 2], [10, 71, 6]],
      [],
      [[8, 68, 2], [10, 71, 2], [12, 74, 2], [14, 76, 2]],
      [[0, 81, 6], [8, 79, 2], [10, 76, 2], [12, 72, 4]],
      [[0, 74, 3], [4, 76, 4], [10, 72, 2], [12, 69, 4]],
      [[0, 72, 2], [2, 76, 2], [4, 81, 4], [10, 79, 2], [12, 76, 4]],
      [[0, 74, 4], [6, 76, 2], [8, 79, 4], [12, 77, 4]],
      [[0, 76, 8], [10, 74, 2], [12, 72, 4]],
      [[0, 71, 4], [6, 68, 2], [8, 71, 2], [10, 74, 2], [12, 76, 4]],
    ],
    comp: [[[0, 3], [6, 2], [10, 5]], [[2, 2], [7, 3], [12, 4]]],
    bass: [[0, 0, 3], [3, 12, 1], [6, 7, 2], [10, 0, 2], [12, 12, 2], [14, 'A', 2]],
    drums: { kick: [0, 10], snare: [4, 12], ghost: [15], hat: 2 },
  },
  {
    name: 'Peach Fizz', bpm: 140, swing: 0.08, wow: 6, seed: 11, density: 0.62, scale: SCALE_C, leadCut: 1700,
    chords: ['Fmaj9', 'G13', 'Em9', 'Am9', 'Fmaj9', 'G13', 'Em9', 'Am9', 'Dm9', 'G13', 'Cmaj9', 'Cmaj9', 'Dm9', 'E7s9', 'Am9', 'G13'],
    comp: [[[0, 2], [3, 2], [8, 2], [11, 3]], [[2, 2], [6, 2], [10, 2], [14, 2]]],
    bass: [[0, 0, 2], [3, 0, 1], [4, 12, 2], [8, 0, 2], [10, 7, 2], [14, 'A', 2]],
    drums: { kick: [0, 4, 8, 12], snare: [4, 12], ghost: [7, 15], hat: 1 },
  },
  {
    name: 'Midnight Melon', bpm: 94, swing: 0.3, wow: 15, seed: 23, density: 0.38, scale: SCALE_C, leadCut: 1100,
    chords: ['Am9', 'Fmaj9', 'Cmaj9', 'E7s9', 'Am9', 'Fmaj9', 'Cmaj9', 'E7s9', 'Dm9', 'Am9', 'Bbmaj7', 'E7s9', 'Dm9', 'Am9', 'Fmaj9', 'E7s9'],
    comp: [[[0, 7], [10, 6]], [[2, 5], [8, 8]]],
    bass: [[0, 0, 6], [7, 7, 2], [10, 0, 4], [14, 'A', 2]],
    drums: { kick: [0, 7], snare: [8], ghost: [14], hat: 2 },
  },
  {
    name: 'Berry Casino', bpm: 116, swing: 0.2, wow: 12, seed: 37, density: 0.55, scale: SCALE_EM, leadCut: 1400,
    chords: ['Em9', 'Cmaj7', 'Am9', 'B7', 'Em9', 'Cmaj7', 'Am9', 'B7', 'Cmaj7', 'D9', 'Gmaj7', 'Em9', 'Am9', 'D9', 'Cmaj7', 'B7'],
    comp: [[[0, 3], [6, 2], [10, 4]], [[3, 3], [8, 2], [12, 4]]],
    bass: [[0, 0, 3], [4, 7, 2], [6, 12, 2], [8, 0, 2], [11, 10, 2], [14, 'A', 2]],
    drums: { kick: [0, 6, 10], snare: [4, 12], ghost: [15], hat: 2 },
  },
  {
    // City pop japonés: groove funky, acordes maj7/9 tipo "Just the Two of Us" y lead de guitarra con bends
    name: 'Citrus Rush', bpm: 122, swing: 0.1, wow: 8, leadCut: 2600,
    chords: ['Fmaj9', 'E7s9', 'Am9', 'Gm9', 'Fmaj9', 'E7s9', 'Am9', 'C9', 'Dm9', 'G13', 'Em9', 'Am9', 'Dm9', 'G13', 'Cmaj9', 'C9'],
    lead: [
      [[0, 76, 2], [2, 79, 1], [3, 81, 3, 'b'], [8, 79, 1], [9, 76, 1], [10, 74, 2], [12, 76, 4]],
      [[0, 80, 3], [3, 79, 1], [4, 76, 2], [6, 74, 2], [8, 71, 2], [10, 74, 2], [12, 76, 4, 'b']],
      [[0, 72, 1], [2, 76, 1], [3, 79, 2], [6, 81, 2, 'b'], [8, 84, 4], [13, 83, 1], [14, 81, 2]],
      [[0, 79, 3], [3, 77, 1], [4, 74, 2], [6, 70, 2], [8, 72, 2], [10, 74, 2], [12, 77, 4]],
      [[0, 76, 2], [2, 79, 1], [3, 81, 3, 'b'], [8, 84, 2], [10, 83, 1], [11, 81, 1], [12, 79, 4]],
      [[0, 80, 2], [2, 83, 2], [4, 86, 4, 'b'], [10, 83, 2], [12, 80, 4]],
      [[0, 81, 6], [8, 79, 2], [10, 76, 2], [12, 72, 4]],
      [[0, 70, 2], [2, 72, 2], [4, 76, 2], [6, 79, 2], [8, 82, 4, 'b'], [12, 81, 2], [14, 79, 2]],
      [[0, 77, 3], [3, 76, 1], [4, 77, 2], [6, 81, 2], [8, 84, 4], [12, 81, 4]],
      [[0, 83, 2], [2, 81, 1], [3, 79, 3], [8, 76, 2], [10, 74, 2], [12, 71, 4]],
      [[0, 74, 2], [2, 76, 2], [4, 79, 2], [6, 83, 4, 'b'], [12, 81, 2], [14, 79, 2]],
      [[0, 76, 6], [8, 72, 2], [10, 74, 2], [12, 76, 4]],
      [[0, 81, 2], [2, 84, 1], [3, 86, 3, 'b'], [8, 84, 1], [9, 81, 1], [10, 77, 2], [12, 81, 4]],
      [[0, 83, 2], [2, 86, 2], [4, 88, 4, 'b'], [10, 86, 2], [12, 83, 4]],
      [[0, 84, 8, 'b'], [10, 79, 2], [12, 76, 4]],
      [[0, 79, 2], [2, 82, 2], [4, 79, 2], [6, 76, 2], [8, 72, 2], [10, 76, 2], [12, 79, 2], [14, 82, 2]],
    ],
    comp: [[[0, 1], [3, 2], [6, 1], [10, 2], [14, 1]], [[2, 1], [6, 2], [9, 1], [12, 2]]],
    bass: [[0, 0, 2], [3, 12, 1], [5, 0, 1], [6, 7, 2], [8, 0, 1], [10, 12, 1], [11, 0, 1], [13, 7, 1], [14, 'A', 2]],
    drums: { kick: [0, 7, 10], snare: [4, 12], ghost: [15], hat: 1 },
  },
];

// Generador de melodías con motivos repetidos (A A' B A / B B' A final), ajustadas a cada acorde.
function generateLead(song) {
  let seed = song.seed >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const motif = () => {
    const notes = [], arch = rnd() < 0.5 ? 1 : -1;   // la frase sube y luego baja (o al revés)
    for (let b = 0; b < 2; b++) {
      let s = rnd() < 0.5 ? 0 : 2;
      while (s < 16) {
        if (rnd() < song.density) {
          const len = Math.min(pick([2, 2, 2, 3, 4, 1, 6]), 16 - s);
          const bias = (b === 0 ? arch : -arch) * 1.2;
          notes.push({ b, s, len, d: Math.round((rnd() * 2 - 1) * 2 + bias) });
          s += len + (rnd() < 0.3 ? 2 : 0);
        } else s += 2;
      }
    }
    return notes;
  };
  const vary = (m, k) => m.filter((n, i) => !(k && i === m.length - 1 && rnd() < 0.5))
    .map(n => ({ ...n, d: k && rnd() < 0.35 ? n.d + pick([-1, 1]) : n.d }));
  const A = motif(), B = motif();
  const plan = [A, vary(A, 1), B, vary(A, 2), vary(B, 1), vary(B, 2), vary(A, 3), null];
  const bars = Array.from({ length: 16 }, () => []);
  const scalePitches = [], lo = 64, hi = 86;
  for (let m = lo; m <= hi; m++) if (song.scale.includes(m % 12)) scalePitches.push(m);
  const nearest = (list, target) => list.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  let prev = 70 + Math.floor(rnd() * 8);
  plan.forEach((unit, u) => {
    if (!unit) { // cierre: nota larga en un tono del acorde
      const ch = CHORD_DEF[song.chords[14]];
      const tones = []; for (let m = lo; m <= hi; m++) if (ch.slice(1).some(n => n % 12 === m % 12)) tones.push(m);
      bars[14].push([0, nearest(tones, prev), 8]); bars[15].push([4, nearest(tones, prev - 3), 4]);
      return;
    }
    for (const n of unit) {
      const bar = u * 2 + n.b;
      const ch = CHORD_DEF[song.chords[bar]];
      let target = prev + n.d * 2;
      if (target > hi - 2) target -= 5; if (target < lo + 2) target += 5;
      let pitch;
      if (n.s % 4 === 0) {
        const tones = []; for (let m = lo; m <= hi; m++) if (ch.slice(1).some(c => c % 12 === m % 12)) tones.push(m);
        pitch = nearest(tones, target);
      } else pitch = nearest(scalePitches, target);
      if (pitch === prev && rnd() < 0.75) {   // evitar machacar la misma nota
        const i = scalePitches.indexOf(nearest(scalePitches, pitch));
        pitch = scalePitches[clamp(i + (n.d >= 0 ? 1 : -1), 0, scalePitches.length - 1)];
      }
      bars[bar].push([n.s, pitch, n.len]);
      prev = pitch;
    }
  });
  bars[8] = bars[8].filter(([s]) => s >= 8);  // respiro al empezar la parte B
  return bars;
}
SONGS.forEach(s => { if (!s.lead) s.lead = generateLead(s); });

const Music = {
  on: (() => { try { return localStorage.getItem('jellyfruits_music') !== 'off'; } catch (e) { return true; } })(),
  songIdx: (() => { try { const v = parseInt(localStorage.getItem('jellyfruits_song'), 10); return isNaN(v) ? 0 : clamp(v, 0, SONGS.length - 1); } catch (e) { return 0; } })(),
  VOLUME_MAX: 0.55,  // ganancia con el regulador al 100%
  level: (() => { try { const v = parseFloat(localStorage.getItem('jellyfruits_musicvol')); return isNaN(v) ? 0.55 : clamp(v, 0, 1); } catch (e) { return 0.55; } })(),
  song() { return SONGS[this.songIdx]; },
  gain() { return this.on ? this.level * this.VOLUME_MAX : 0; },
  setLevel(v) {
    this.level = clamp(v, 0, 1);
    try { localStorage.setItem('jellyfruits_musicvol', this.level.toFixed(2)); } catch (e) {}
    if (this.bus) this.bus.gain.setTargetAtTime(this.gain(), this.c.currentTime, 0.05);
  },
  toggle() {
    this.on = !this.on;
    try { localStorage.setItem('jellyfruits_music', this.on ? 'on' : 'off'); } catch (e) {}
    if (this.bus) this.bus.gain.setTargetAtTime(this.gain(), this.c.currentTime, 0.15);
  },
  // Pasa a la siguiente canción (1 → 2 → ... → 5 → 1) con un pequeño fundido
  nextSong() {
    this.songIdx = (this.songIdx + 1) % SONGS.length;
    try { localStorage.setItem('jellyfruits_song', String(this.songIdx)); } catch (e) {}
    this.lastLead = 0;
    if (!this.c) return;
    const now = this.c.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(0, now, 0.03);
    this.bus.gain.setTargetAtTime(this.gain(), now + 0.25, 0.12);
    this.wow.gain.setTargetAtTime(this.song().wow, now, 0.1);
    this.step = 0; this.nextTime = now + 0.25;
  },

  // ---- Motor ---------------------------------------------------------------
  started: false, step: 0, nextTime: 0, timer: null,
  c: null, bus: null, dry: null, wow: null, noise: null, lastLead: 0,

  // Construye la cadena de audio (también se usa para renderizar sin conexión)
  buildGraph(c, destination) {
    this.c = c;
    this.bus = c.createGain(); this.bus.gain.value = this.gain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    this.dry = c.createGain();
    const rev = c.createConvolver(), len = Math.floor(c.sampleRate * 2.2);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    rev.buffer = ir;
    const send = c.createGain(); send.gain.value = 0.3;
    this.dry.connect(lp); this.dry.connect(send).connect(rev).connect(lp);
    lp.connect(comp).connect(this.bus).connect(destination);
    const wow = c.createOscillator(); wow.frequency.value = 0.23;
    this.wow = c.createGain(); this.wow.gain.value = this.song().wow; wow.connect(this.wow); wow.start();
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
  },
  start() {
    const c = Sound.ctx;
    if (!c || this.started) return;
    this.started = true;
    this.buildGraph(c, c.destination);
    this.step = 0; this.nextTime = c.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 40);
  },
  schedule() {
    const c = this.c; if (!c) return;
    const song = this.song(), dt = 60 / song.bpm / 4;   // semicorchea
    if (this.nextTime < c.currentTime - 0.5) this.nextTime = c.currentTime + 0.05;
    while (this.nextTime < c.currentTime + 0.2) {
      if (this.on) this.playStep(song, this.step, this.nextTime + (this.step % 2 ? dt * song.swing : 0), dt);
      this.step = (this.step + 1) % (song.chords.length * 16);
      this.nextTime += dt;
    }
  },
  playStep(song, step, t, dt) {
    const bar = Math.floor(step / 16), s = step % 16;
    const ch = CHORD_DEF[song.chords[bar]];
    const nextRoot = CHORD_DEF[song.chords[(bar + 1) % song.chords.length]][0];
    if (s === 0) ch.slice(1).forEach(n => this.pad(n, t, dt * 16));
    for (const [st, len] of song.comp[bar % 2]) if (st === s) ch.slice(1).forEach((n, i) => this.ep(n, t + i * 0.008, dt * len, 0.07));
    for (const [st, iv, len] of song.bass) if (st === s) {
      let n = iv === 'A' ? nextRoot + (nextRoot > ch[0] ? -1 : 1) : ch[0] + iv;
      while (n > 52) n -= 12;
      this.bass(n, t, dt * len);
    }
    for (const [st, n, len, bend] of song.lead[bar]) if (st === s) this.lead(n, t, dt * len, song.leadCut || 1300, bend === 'b');
    const dr = song.drums;
    if (dr.kick.includes(s)) this.kick(t, 0.55);
    if (dr.snare.includes(s)) this.snare(t, 0.16);
    if (dr.ghost.includes(s) && bar % 2 === 1) this.snare(t, 0.06);
    if (s % dr.hat === 0) this.hat(t, s % 4 === 2 ? 0.06 : dr.hat === 1 && s % 2 ? 0.025 : 0.035);
  },
  freq: m => 440 * Math.pow(2, (m - 69) / 12),
  env(g, t, vol, atk, dur, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setTargetAtTime(vol * 0.55, t + atk, dur * 0.5 + 0.05);
    g.gain.setTargetAtTime(0.0001, t + dur, rel);
  },
  // Piano eléctrico (FM, tipo Rhodes)
  ep(m, t, dur, vol) {
    const c = this.c, f = this.freq(m);
    const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = f; mod.frequency.value = f;
    mg.gain.setValueAtTime(f * 1.4, t); mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.5);
    mod.connect(mg).connect(car.frequency);
    this.env(g, t, vol, 0.006, dur, 0.12);
    car.connect(g).connect(this.dry);
    car.start(t); mod.start(t); car.stop(t + dur + 0.7); mod.stop(t + dur + 0.7);
  },
  // Pad cálido con dos sierras desafinadas
  pad(m, t, dur) {
    const c = this.c, lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.022, t + 0.35);
    g.gain.setTargetAtTime(0.0001, t + dur - 0.1, 0.25);
    [-8, 8].forEach(det => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = this.freq(m); o.detune.value = det;
      this.wow.connect(o.detune);
      o.connect(lp); o.start(t); o.stop(t + dur + 1.2);
    });
    lp.connect(g).connect(this.dry);
  },
  bass(m, t, dur) {
    const c = this.c, f = this.freq(m);
    const o = c.createOscillator(), sub = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f; sub.type = 'sine'; sub.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(380, t + 0.15);
    this.env(g, t, 0.32, 0.005, dur * 0.9, 0.05);
    o.connect(lp); sub.connect(lp); lp.connect(g).connect(this.dry);
    o.start(t); sub.start(t); o.stop(t + dur + 0.4); sub.stop(t + dur + 0.4);
  },
  // Lead ondulante con glide y vibrato retardado
  lead(m, t, dur, cutoff, bend = false) {
    const c = this.c, f = this.freq(m), from = bend ? f * Math.pow(2, -2 / 12) : (this.lastLead || f);
    this.lastLead = f;
    const lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.Q.value = 2.5;
    lp.frequency.setValueAtTime(cutoff * 2.3, t); lp.frequency.exponentialRampToValueAtTime(cutoff, t + 0.3);
    const vib = c.createOscillator(), vg = c.createGain();
    vib.frequency.value = 5.3; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(14, t + Math.min(0.35, dur));
    vib.connect(vg);
    [-6, 6].forEach((det, i) => {
      const o = c.createOscillator(); o.type = i ? 'triangle' : 'sawtooth';
      o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(f, t + (bend ? 0.11 : 0.045));
      o.detune.value = det; vg.connect(o.detune); this.wow.connect(o.detune);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.4);
    });
    vib.start(t); vib.stop(t + dur + 0.4);
    this.env(g, t, 0.06, 0.02, dur, 0.09);
    lp.connect(g).connect(this.dry);
  },
  noiseHit(t, vol, type, fq, q, decay) {
    const c = this.c, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise; f.type = type; f.frequency.value = fq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f).connect(g).connect(this.dry); src.start(t, Math.random() * 0.5); src.stop(t + decay + 0.02);
  },
  hat(t, vol) { this.noiseHit(t, vol, 'highpass', 8000, 0.7, 0.035); },
  snare(t, vol) { this.noiseHit(t, vol, 'bandpass', 2200, 0.8, 0.17); },
  kick(t, vol) {
    const c = this.c, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g).connect(this.dry); o.start(t); o.stop(t + 0.3);
  },
};
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(ev =>
  window.addEventListener(ev, () => Sound.unlock(), { capture: true, passive: true }));
// Pausar el audio cuando la pestaña no se ve (itch.io, móvil...)
document.addEventListener('visibilitychange', () => {
  if (!Sound.ctx) return;
  if (document.hidden) Sound.ctx.suspend(); else Sound.ctx.resume();
});

// ---- Estado ----------------------------------------------------------------
let scene = 'loading';     // loading | menu | play
let game = null;
let best = loadBest(curMode().key);
function changeMode(d) {
  modeIdx = (modeIdx + d + MODES.length) % MODES.length;
  best = loadBest(curMode().key);
  try { localStorage.setItem('jellyfruits_mode', curMode().id); } catch (e) {}
  menu.modePop = 1;
}
let lastBg = 0;
let menuBg = 'bg1';
let time = 0;
const menu = { fruits: [], spawnT: 0 };
const keys = {};
let buttons = [];          // botones dibujados este frame (para clicks)
const pointer = { x: W / 2, y: 0, down: false, pressedBtn: null, startedOnBtn: false };

function pickBg() {
  let n; do { n = 1 + Math.floor(Math.random() * 5); } while (n === lastBg);
  lastBg = n; return 'bg' + n;
}

function newGame() {
  game = {
    fruits: [], spawnQueue: [], particles: [], popups: [],
    score: 0, shownScore: 0,
    aimX: W / 2, cur: randomTier(), next: randomTier(),
    cooldown: 0, curAppear: 1, nextAppear: 1,
    combo: 0, comboPts: 0, comboT: 0, comboPop: 0, banners: [],
    rings: [], confetti: [], flash: 0, scoreBump: 0,
    danger: 0, shake: 0,
    over: false, overT: 0, overQueue: null, popTimer: 0, panelT: 0, newBest: false,
    bg: pickBg(), acc: 0,
    mode: curMode().id, timeLeft: TIME_LIMIT, timeUp: false, timeAdds: [],
    mission: null, missionN: 0, missionPop: 0, hintT: 0,
  };
  if (game.mode === 'missions') game.mission = makeMission(0);
  scene = 'play';
}

// ---- Misiones: alternan "crea X frutas" y "haz un combo xN", cada vez más difíciles ----
function makeMission(n) {
  const reward = 150 * (n + 1);
  if (n % 2 === 0) {
    const tier = Math.min(2 + Math.floor(n / 2), FRUITS.length - 1);
    return { type: 'make', tier, count: tier <= 2 ? 3 : tier === 3 ? 2 : 1, have: 0, reward };
  }
  return { type: 'combo', mult: Math.min(3 + Math.floor(n / 2), 9), reward };
}
function completeMission() {
  const g = game, m = g.mission;
  g.score += m.reward; g.scoreBump = 1;
  g.banners.push({ word: 'MISSION CLEAR!', text: `+${m.reward}`, sub: '', life: 0, mult: 5, y: 400 });
  Sound.mission(); confetti(80); g.flash = Math.max(g.flash, 0.4);
  g.missionN++; g.mission = makeMission(g.missionN); g.missionPop = 1;
}
// Contrarreloj: sumar segundos con aviso
function addTime(s) {
  const g = game;
  if (g.mode !== 'time' || g.timeUp || g.over) return;
  g.timeLeft += s;
  g.timeAdds.push({ text: `+${s}s`, life: 0 });
  Sound.timeGain();
}

let fruitId = 0;
function makeFruit(tier, x, y, merged) {
  const r = FRUITS[tier].r;
  return {
    id: fruitId++, tier, x, y, px: x, py: y, vx: 0, vy: 0, a: 0, w: 0,
    tr: r, r: merged ? r * 0.6 : r, invM: 1 / (r * r * r),   // masa ∝ r³: cuanto más grande, mucho más pesada
    grow: merged ? 0 : 1, age: 0, overT: 0, dead: false,
    wob: 0, wobV: 0, wobA: 0, lvx: 0, lvy: 0, sur: 0,
  };
}

// ---- Físicas (position based dynamics + fricción con rotación) -----------
const SUBSTEPS = 8, ITERS = 3, FIXED = 1 / 60, MU = 0.35;

function physicsStep(h) {
  const fs = game.fruits;
  for (const f of fs) {
    f.vy += GRAVITY * h;
    f.px = f.x; f.py = f.y;
    f.x += f.vx * h; f.y += f.vy * h;
    f.sp = Math.hypot(f.vx, f.vy);
    f.a += f.w * h;
  }
  const contacts = [];
  for (let it = 0; it < ITERS; it++) {
    const last = it === ITERS - 1;
    for (let i = 0; i < fs.length; i++) {
      const A = fs[i]; if (A.dead) continue;
      for (let j = i + 1; j < fs.length; j++) {
        const B = fs[j]; if (B.dead) continue;
        const dx = B.x - A.x, dy = B.y - A.y, rs = A.r + B.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rs * rs) continue;
        if (A.tier === B.tier && !game.over) { mergeFruits(A, B); if (A.dead) break; continue; }
        const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d, ov = rs - d;
        const wa = A.invM / (A.invM + B.invM), wb = 1 - wa;
        A.x -= nx * ov * wa; A.y -= ny * ov * wa;
        B.x += nx * ov * wb; B.y += ny * ov * wb;
        if (last) contacts.push([A, B, nx, ny, ov]);
      }
    }
    for (const f of fs) {
      if (f.dead) continue;
      if (f.x - f.r < L) { const ov = L - (f.x - f.r); f.x = L + f.r; if (last) contacts.push([null, f, 1, 0, ov]); }
      if (f.x + f.r > R) { const ov = f.x + f.r - R; f.x = R - f.r; if (last) contacts.push([null, f, -1, 0, ov]); }
      if (f.y + f.r > FLOOR) { const ov = f.y + f.r - FLOOR; f.y = FLOOR - f.r; if (last) contacts.push([null, f, 0, -1, ov]); }
    }
  }
  const MAXV = 1800;
  for (const f of fs) {
    let vx = (f.x - f.px) / h, vy = (f.y - f.py) / h;
    // Las correcciones de solapamiento no pueden acelerar la fruta más de lo que iba
    // (salvo un empujón suave): así las fusiones no lanzan frutas por los aires.
    const sp = Math.hypot(vx, vy), lim = Math.max(f.sp, SEP_SPEED);
    if (sp > lim) { vx *= lim / sp; vy *= lim / sp; }
    f.vx = clamp(vx, -MAXV, MAXV);
    f.vy = clamp(vy, -MAX_UP_SPEED, MAXV);
  }
  // Fricción: hace que las frutas rueden
  for (const [A, B, nx, ny, ov] of contacts) {
    const tx = -ny, ty = nx;
    if (!A) { // pared/suelo estático; n apunta hacia la fruta
      const f = B; if (f.dead) continue;
      const vt = f.vx * tx + f.vy * ty - f.w * f.r;
      let jt = -vt / (3 * f.invM);
      const jn = (ov / h) / f.invM;
      jt = clamp(jt, -MU * jn, MU * jn);
      f.vx += jt * f.invM * tx; f.vy += jt * f.invM * ty;
      f.w += -2 * jt * f.invM / f.r;
    } else {
      if (A.dead || B.dead) continue;
      const vrel = (B.vx - A.vx) * tx + (B.vy - A.vy) * ty - B.w * B.r - A.w * A.r;
      const sumInv = A.invM + B.invM;
      let jt = -vrel / (3 * sumInv);
      const jn = (ov / h) / sumInv;
      jt = clamp(jt, -MU * jn, MU * jn);
      A.vx -= jt * A.invM * tx; A.vy -= jt * A.invM * ty;
      B.vx += jt * B.invM * tx; B.vy += jt * B.invM * ty;
      A.w += -2 * jt * A.invM / A.r;
      B.w += -2 * jt * B.invM / B.r;
    }
  }
  for (const f of fs) { f.w *= 0.999; f.vx *= 0.9995; if (f.vy < 0) f.vy *= 0.995; }
  if (game.spawnQueue.length || fs.some(f => f.dead)) {
    game.fruits = fs.filter(f => !f.dead).concat(game.spawnQueue);
    game.spawnQueue = [];
  }
}

function mergeFruits(A, B) {
  A.dead = B.dead = true;
  const x = (A.x + B.x) / 2, y = (A.y + B.y) / 2;
  const tier = A.tier;
  const color = FRUITS[tier].color;
  if (tier === FRUITS.length - 1) {
    addScore(WATERMELON_BONUS, x, y);
    burst(A.x, A.y, color, 30, 1.6); burst(B.x, B.y, color, 30, 1.6);
    game.shake = 18; game.flash = 1; Sound.big(); addTime(8);
    ring(x, y, 160, '#ffffff', 0.7); confetti(90);
    return;
  }
  const nf = makeFruit(tier + 1, x, y, true);
  nf.vx = (A.vx + B.vx) / 2; nf.vy = (A.vy + B.vy) / 2;
  nf.px = x - nf.vx / 480; nf.py = y - nf.vy / 480;
  nf.age = 0.4;
  game.spawnQueue.push(nf);
  nf.sur = 0.7;
  // las vecinas se asustan y tiemblan
  for (const o of game.fruits) {
    if (o.dead) continue;
    const d = Math.hypot(o.x - x, o.y - y);
    if (d < nf.tr * 2.4) { o.sur = 1; o.wobV += 1.4 * (1 - d / (nf.tr * 2.4)); o.wobA = Math.atan2(o.y - y, o.x - x); }
  }
  addScore(MERGE_POINTS[tier + 1], x, y);
  burst(x, y, FRUITS[tier + 1].color, Math.round((10 + tier * 3) * (1 + Math.min(game.combo, 8) * 0.12)), 1 + tier * 0.15);
  ring(x, y, nf.tr * 1.15, FRUITS[tier + 1].color);
  game.shake = Math.max(game.shake, 2.5 + tier * 1.3);
  if (tier + 1 === FRUITS.length - 1) { game.shake = 8; Sound.big(); } else Sound.merge(tier);
  if (tier + 1 >= 5) Sound.bigVoice(tier + 1);
  if (tier + 1 >= 4) addTime(tier + 1 - 2);   // manzana +2 s, melocotón +3 s, sandía +4 s
  const m = game.mission;
  if (m && m.type === 'make' && m.tier === tier + 1) { m.have++; game.missionPop = 1; if (m.have >= m.count) completeMission(); }
}

// Los puntos de cada fusión van a un "bote" de combo. Si encadenas fusiones antes de
// que se acabe el tiempo, el multiplicador sube. Al terminar el combo: bote × multiplicador.
function addScore(pts, x, y) {
  const g = game;
  g.combo++;
  g.comboPts += pts;
  g.comboT = COMBO_WINDOW;
  g.comboPop = 1;
  g.popups.push({ x, y, text: '+' + pts, life: 0, size: 32 + Math.min(g.combo, 8) * 3 });
  if (g.combo >= 2) Sound.comboUp(Math.min(g.combo, COMBO_MAX_MULT));
  if (g.mission && g.mission.type === 'combo' && g.combo >= g.mission.mult) completeMission();
}
function comboMult() { return Math.min(Math.max(game.combo, 1), COMBO_MAX_MULT); }
function bankCombo() {
  const g = game;
  if (g.comboPts > 0) {
    const mult = comboMult(), total = g.comboPts * mult;
    g.score += total;
    if (mult >= 2) {
      const word = mult >= 10 ? 'FRUITASTIC!' : mult >= 7 ? 'AMAZING!' : mult >= 5 ? 'AWESOME!' : mult >= 3 ? 'GREAT!' : 'NICE!';
      g.banners.push({ word, text: `COMBO x${mult}`, sub: `${g.comboPts} × ${mult} = +${total}`, life: 0, mult });
      Sound.combo(mult);
      g.scoreBump = 1;
      if (mult >= 3) confetti(Math.min(20 * mult, 170));
      if (mult >= 4) g.flash = Math.max(g.flash, 0.35 + mult * 0.05);
      g.shake = Math.max(g.shake, 4 + mult * 1.5);
      addTime(mult);
    }
  }
  g.combo = 0; g.comboPts = 0; g.comboT = 0;
}

function burst(x, y, color, n, power) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(120, 420) * power;
    game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 100, r: rand(4, 10) * Math.sqrt(power), color: Math.random() < 0.3 ? '#ffffff' : color, life: 0, max: rand(0.4, 0.8) });
  }
  // estrellitas que salen girando
  for (let i = 0; i < Math.min(2 + n / 6, 8); i++) {
    const a = rand(-Math.PI * 0.9, -Math.PI * 0.1), s = rand(200, 460) * power;
    game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rand(14, 24) * Math.sqrt(power), star: true, rot: rand(0, 6.28), spin: rand(-8, 8), life: 0, max: rand(0.6, 1.0) });
  }
}
// onda expansiva al fusionar
function ring(x, y, r, color, max = 0.45) { game.rings.push({ x, y, r, color, life: 0, max }); }
// confeti arcoíris que cae desde arriba
function confetti(n) {
  for (let i = 0; i < n; i++) game.confetti.push({ x: rand(0, W), y: rand(-260, -10), vx: rand(-60, 60), vy: rand(150, 380), w: rand(10, 18), h: rand(6, 10), rot: rand(0, 6.28), spin: rand(-9, 9), hue: rand(0, 360), sway: rand(0, 6.28), life: 0 });
}

// ---- Lógica de juego -------------------------------------------------------
function dropFruit() {
  if (!game || game.over || game.cooldown > 0) return;
  const r = FRUITS[game.cur].r;
  const x = clamp(game.aimX, L + r, R - r);
  const f = makeFruit(game.cur, x, DROP_Y, false);
  f.vy = 60;
  game.fruits.push(f);
  Sound.maybeVoice(game.cur);
  game.cur = game.next; game.next = randomTier();
  game.cooldown = DROP_COOLDOWN; game.curAppear = 0; game.nextAppear = 0;
  Sound.drop();
}

function triggerGameOver() {
  bankCombo();
  game.over = true;
  game.overQueue = game.fruits.slice().sort((a, b) => a.y - b.y);
  game.popTimer = 0.6;
  Sound.over();
  const md = MODES.find(m => m.id === game.mode) || MODES[0];
  if (game.score > best) { best = game.score; saveBest(best, md.key); game.newBest = true; }
}

function updatePlay(dt) {
  const g = game;
  // apuntar con teclado
  const ks = (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0);
  if (ks) g.aimX = clamp(g.aimX + ks * 520 * dt, L, R);

  if (!g.over) {
    g.cooldown -= dt;
    if (g.cooldown <= 0) g.curAppear = Math.min(1, g.curAppear + dt * 5);
    g.nextAppear = Math.min(1, g.nextAppear + dt * 4);
  }

  g.hintT += dt;
  if (g.mode === 'time' && !g.over) {
    const before = Math.ceil(g.timeLeft);
    g.timeLeft -= dt;
    if (g.timeLeft <= 10 && g.timeLeft > 0 && Math.ceil(g.timeLeft) < before) Sound.tick(g.timeLeft <= 3);
    if (g.timeLeft <= 0) { g.timeLeft = 0; g.timeUp = true; triggerGameOver(); }
  }
  for (const a of g.timeAdds) a.life += dt;
  g.timeAdds = g.timeAdds.filter(a => a.life < 1.1);
  g.missionPop = Math.max(0, g.missionPop - dt * 3);

  g.acc += dt;
  let steps = 0;
  while (g.acc >= FIXED && steps < 4) {
    for (let s = 0; s < SUBSTEPS; s++) physicsStep(FIXED / SUBSTEPS);
    g.acc -= FIXED; steps++;
  }
  if (steps === 4) g.acc = 0;

  let danger = false;
  for (const f of g.fruits) {
    f.age += dt;
    if (f.grow < 1) { f.grow = Math.min(1, f.grow + dt * 2.5); f.r = f.tr * (0.6 + 0.4 * Math.min(1, f.grow * 2)); }
    // gelatina: detectar impactos por el cambio brusco de velocidad
    const ix = f.vx - f.lvx, iy = f.vy - f.lvy - GRAVITY * dt;
    const imp = Math.hypot(ix, iy);
    if (imp > 260 && f.age > 0.05) {
      f.wobV += Math.min(imp, 1600) * 0.0014; f.wobA = Math.atan2(iy, ix);
      if (imp > 520) f.sur = 1;   // golpe fuerte: cara de sorpresa
      if (imp > 650 && g.particles.length < 260) for (let i = 0; i < 4; i++)   // polvito al chocar fuerte
        g.particles.push({ x: f.x + rand(-f.r, f.r) * 0.6, y: f.y + f.r * 0.8, vx: rand(-140, 140), vy: rand(-200, -60), r: rand(3, 6), color: '#ffffff', life: 0, max: rand(0.25, 0.45) });
    }
    f.sur = Math.max(0, f.sur - dt * 1.5);
    f.lvx = f.vx; f.lvy = f.vy;
    f.wobV += (-300 * f.wob - 6.5 * f.wobV) * dt;   // muelle blandito = gelatina
    f.wob = clamp(f.wob + f.wobV * dt, -0.22, 0.22);

    if (!g.over && f.age > 1.0) {
      const top = f.y - f.r;
      if (top < DEAD_Y + 70) danger = true;
      if (top < DEAD_Y) { f.overT += dt; if (f.overT > OVER_TIME) triggerGameOver(); }
      else f.overT = 0;
    }
  }
  g.danger = lerp(g.danger, danger ? 1 : 0, Math.min(1, dt * 6));

  if (g.over) {
    if (g.overQueue.length) {
      g.popTimer -= dt;
      while (g.popTimer <= 0 && g.overQueue.length) {
        const f = g.overQueue.shift();
        f.dead = true; burst(f.x, f.y, FRUITS[f.tier].color, 10, 0.9); Sound.pop();
        g.popTimer += 0.07;
      }
      g.fruits = g.fruits.filter(f => !f.dead);
    } else g.panelT = Math.min(1, g.panelT + dt * 3);
  }

  for (const p of g.particles) { p.life += dt; p.vy += (p.star ? 700 : 900) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.98; if (p.star) p.rot += p.spin * dt; }
  for (const r of g.rings) r.life += dt;
  g.rings = g.rings.filter(r => r.life < r.max);
  for (const c of g.confetti) { c.life += dt; c.vy = Math.min(c.vy + 300 * dt, 420); c.x += (c.vx + Math.sin(time * 4 + c.sway) * 70) * dt; c.y += c.vy * dt; c.rot += c.spin * dt; }
  g.confetti = g.confetti.filter(c => c.y < H + 40);
  g.flash = Math.max(0, g.flash - dt * 3);
  g.scoreBump = Math.max(0, g.scoreBump - dt * 3);
  g.particles = g.particles.filter(p => p.life < p.max);
  for (const p of g.popups) { p.life += dt; p.y -= 60 * dt; }
  g.popups = g.popups.filter(p => p.life < 0.9);

  g.shownScore = lerp(g.shownScore, g.score, Math.min(1, dt * 10));
  if (Math.abs(g.shownScore - g.score) < 0.5) g.shownScore = g.score;
  if (g.comboT > 0) { g.comboT -= dt; if (g.comboT <= 0) bankCombo(); }
  g.comboPop = Math.max(0, g.comboPop - dt * 4);
  for (const b of g.banners) b.life += dt;
  g.banners = g.banners.filter(b => b.life < 1.8);
  g.shake = Math.max(0, g.shake - dt * 40);
}

function updateMenu(dt) {
  menu.spawnT -= dt;
  if (menu.spawnT <= 0) {
    menu.spawnT = rand(0.35, 0.8);
    const t = Math.floor(Math.random() * FRUITS.length);
    menu.fruits.push({ t, x: rand(0, W), y: -150, vy: rand(70, 150), a: rand(0, 6.28), w: rand(-1, 1), s: rand(0.45, 0.8), seed: rand(0, 100) });
  }
  for (const f of menu.fruits) { f.y += f.vy * dt; f.a += f.w * dt; }
  menu.fruits = menu.fruits.filter(f => f.y < H + 200);
}

// ---- Dibujo ----------------------------------------------------------------
function roundRect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(str, x, y, size, fill, opts = {}) {
  ctx.font = `${opts.weight || 700} ${size}px ${FONT}`;
  ctx.textAlign = opts.align || 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (opts.stroke) { ctx.lineWidth = opts.strokeW || size * 0.2; ctx.strokeStyle = opts.stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = fill; ctx.fillText(str, x, y);
}

// ---- Caras animadas ---------------------------------------------------------
// Coordenadas en píxeles de cada sprite: ojos [x, y, rx, ry, color párpado, color pestaña, % cierre],
// cover = parche para tapar la boca original, om = boca abierta [x, y, rx, ry, color del dibujo],
// smallEyes = al sorprenderse los ojos se hacen pequeños y redondos [relleno, borde]
// donut = boca de labios gruesos (sandía) [x, y, rx, ry, color contorno, color labio]
const FACES = {
  blueberry:  { eyes: [[160, 383, 102, 120, '#989cff', '#53558c'], [412, 380, 102, 120, '#989cff', '#53558c']], smallEyes: ['#fffdc7', '#f3dc72'] },
  cherry:     { eyes: [[225, 318, 34, 34, '#fec6d7', '#b5607c'], [345, 315, 38, 38, '#fec6d7', '#b5607c']], cover: [292, 392, 52, 28, '#fec6d7'], om: [292, 398, 36, 44, '#d4688d'] },
  strawberry: { eyes: [[135, 395, 28, 60, '#dc626d', '#7b373d'], [397, 390, 28, 60, '#dc626d', '#7b373d']], cover: [258, 425, 42, 30, '#dc626d'], om: [262, 435, 30, 38, '#ffcc78'] },
  orange:     { eyes: [[115, 262, 36, 36, '#ffd07f', '#c9782a'], [430, 250, 36, 36, '#ffd07f', '#c9782a']], cover: [280, 283, 56, 34, '#ffdd96'], om: [278, 295, 40, 48, '#f99a3e'] },
  apple:      { eyes: [[153, 397, 70, 128, '#c2fa93', '#5f9a4a'], [415, 402, 70, 128, '#c2fa93', '#5f9a4a']], happyEyes: '#4cc08a', surpriseHappy: true },
  peach:      { eyes: [[118, 378, 35, 35, '#f39d89', '#b0574a'], [448, 378, 35, 35, '#f39d89', '#b0574a']], cover: [285, 390, 104, 54, '#ef9684'], om: [285, 398, 44, 52, '#c95f62'] },
  watermelon: { eyes: [[205, 245, 46, 46, '#ff7fa0', '#8c3a51', 0.62], [380, 245, 46, 46, '#ff7fa0', '#8c3a51', 0.62]],
                cover: [285, 345, 172, 74, '#ff8aab'], patches: [[160, 274, 20, 24, '#ff8aab']], donut: [288, 350, 126, 80, '#9b5373', '#ffa9c2', '#9b5373'] },
};
// Parpadeo sin estado: cada fruta (semilla) parpadea con su propio ritmo
function blinkAmount(seed) {
  const period = 2.6 + Math.abs(seed * 7.31) % 2.4;
  const ph = (time + Math.abs(seed) * 1.913) % period, d = 0.17;
  if (ph < d) return Math.sin(Math.PI * ph / d);
  if (Math.floor(Math.abs(seed)) % 3 === 0 && ph > d + 0.08 && ph < 2 * d + 0.08) return Math.sin(Math.PI * (ph - d - 0.08) / d); // doble parpadeo
  return 0;
}
function ellipsePath(x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }
// Menú: de vez en cuando cada fruta pone su cara de gameplay (sorpresa) un momento
function moodFor(seed) {
  const period = 4.5 + Math.abs(seed * 3.17) % 4, dur = 1.1;
  const tt = time + Math.abs(seed) * 2.7, ph = tt % period;
  if (ph > dur) return null;
  return Math.min(1, Math.sin(Math.PI * ph / dur) * 3);
}
// Pinta un trozo de otra versión del sprite (mismo encuadre) dentro de la zona recortada
function paintFrom(img, clipFn) {
  ctx.save(); ctx.beginPath(); clipFn(); ctx.clip(); ctx.drawImage(img, 0, 0); ctx.restore();
}
function drawFace(F, blink, surprise, key) {
  const noEyes = IMG[key + '_ne'], noMouth = IMG[key + '_nm'];
  if (surprise > 0.05) {
    const k = easeOutBack(Math.min(1, surprise * 2.5));
    if (F.cover && noMouth) paintFrom(noMouth, () => {
      const [x, y, rx, ry] = F.cover; ctx.ellipse(x, y, rx * 1.05, ry * 1.12, 0, 0, Math.PI * 2);
      if (F.patches) for (const [px, py, prx, pry] of F.patches) { ctx.moveTo(px + prx, py); ctx.ellipse(px, py, prx, pry, 0, 0, Math.PI * 2); }
    });
    if (F.om) {   // boca en "O" del mismo color que la boca dibujada
      const [x, y, rx, ry, c] = F.om;
      ctx.fillStyle = c; ellipsePath(x, y, rx * k, ry * k); ctx.fill();
    }
    if (F.donut) { // labios gruesos tipo donut con los colores del dibujo
      const [x, y, rx, ry, line, lip, hole] = F.donut;
      ctx.fillStyle = line; ellipsePath(x, y, rx * k, ry * k); ctx.fill();
      ctx.fillStyle = lip; ellipsePath(x, y, rx * 0.84 * k, ry * 0.78 * k); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ellipsePath(x - rx * 0.32 * k, y - ry * 0.52 * k, rx * 0.22 * k, ry * 0.08 * k); ctx.fill();
      ctx.fillStyle = line; ellipsePath(x, y + ry * 0.05 * k, rx * 0.5 * k, ry * 0.42 * k); ctx.fill();
      ctx.fillStyle = hole; ellipsePath(x, y + ry * 0.07 * k, rx * 0.42 * k, ry * 0.34 * k); ctx.fill();
      // los ojos de rana encima de los labios, como en el dibujo
      for (const [ex, ey, erx] of F.eyes) { ctx.fillStyle = line; ellipsePath(ex, ey, erx, erx); ctx.fill(); }
    }
    if (F.smallEyes) { // ojos pequeños y redonditos
      const [fill, rim] = F.smallEyes;
      for (const [x, y, rx, ry, lid] of F.eyes) {
        const r = Math.min(rx, ry) * 0.5 * (0.6 + 0.4 * k);
        ctx.fillStyle = rim; ellipsePath(x, y, r, r); ctx.fill();
        ctx.fillStyle = fill; ellipsePath(x, y, r * 0.74, r * 0.74); ctx.fill();
      }
    }
    if (F.surpriseHappy) { // ojitos felices: arquito hacia arriba
      ctx.strokeStyle = F.happyEyes; ctx.lineWidth = 30; ctx.lineCap = 'round';
      for (const [x, y] of F.eyes) {
        const w = 52 * (0.6 + 0.4 * k), h = 46 * (0.6 + 0.4 * k);
        ctx.beginPath(); ctx.moveTo(x - w, y + h * 0.5); ctx.quadraticCurveTo(x, y - h * 1.5, x + w, y + h * 0.5); ctx.stroke();
      }
    }
    return;   // sorprendida: sin parpadeo
  }
  if (blink < 0.02) return;
  for (const [x, y, rx, ry, lid, line, lm = 1] of F.eyes) {
    const ex = rx * 1.08, ey = ry * 1.08, h = 2 * ey * blink * lm;
    ctx.save(); ellipsePath(x, y, ex, ey); ctx.clip();
    ctx.beginPath(); ctx.rect(x - ex, y - ey, ex * 2, h); ctx.clip();
    if (noEyes) ctx.drawImage(noEyes, 0, 0); else { ctx.fillStyle = lid; ctx.fillRect(x - ex, y - ey, ex * 2, h); }
    ctx.restore();
    if (blink > 0.7) {
      const lw = Math.max(7, Math.min(rx, ry) * 0.3), ly = y - ey + h - lw * 0.4;
      ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - rx * 0.78, ly - ry * 0.08); ctx.quadraticCurveTo(x, ly + Math.min(ry, rx) * 0.45, x + rx * 0.78, ly - ry * 0.08); ctx.stroke();
    }
  }
}

// face: { seed, surprise, jelly }  — seed para el parpadeo; jelly = respiración gelatinosa
function drawFruit(tier, x, y, r, angle = 0, wob = 0, wobA = 0, scale = 1, face = null) {
  const key = FRUITS[tier].key, im = IMG[key], m = META[key];
  if (!im) return;
  const seed = face ? face.seed : tier * 3.7 + 1;
  ctx.save();
  ctx.translate(x, y);
  if (wob) { ctx.rotate(wobA); ctx.scale(1 - wob, 1 + wob); ctx.rotate(-wobA); }
  if (face && face.jelly) { const j = Math.sin(time * 3.2 + seed * 2.1) * 0.016; ctx.scale(1 + j, 1 - j); }
  ctx.rotate(angle);
  const s = (r / m.r) * scale;
  const blink = blinkAmount(seed);
  let sur = face && face.surprise || 0;
  if (face && face.moods) { const md = moodFor(seed); if (md) sur = Math.max(sur, md); }
  // sorprendida: versión del sprite sin ojos (dibujo de debajo recreado)
  const F = FACES[key], swapEyes = F && (F.smallEyes || F.surpriseHappy);   // solo arándano y manzana cambian los ojos
  const base = (sur > 0.05 && swapEyes && IMG[key + '_ne']) || im;
  ctx.drawImage(base, -m.cx * s, -m.cy * s, im.width * s, im.height * s);
  if ((blink > 0.02 || sur > 0.05) && FACES[key]) {
    ctx.translate(-m.cx * s, -m.cy * s); ctx.scale(s, s);
    drawFace(FACES[key], blink, sur, key);
  }
  ctx.restore();
}

// Fruta con contorno blanco tipo pegatina (silueta blanca dibujada alrededor)
const silhouettes = {};
function getSilhouette(key) {
  if (silhouettes[key]) return silhouettes[key];
  const im = IMG[key]; if (!im) return null;
  const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
  const c = cv.getContext('2d');
  c.drawImage(im, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
  return (silhouettes[key] = cv);
}
// imagen con contorno de color (silueta teñida repetida alrededor)
const tinted = {};
function drawOutlinedImage(key, x, y, w, h, outline, color) {
  const im = IMG[key]; if (!im) return;
  const id = key + color;
  if (!tinted[id]) {
    const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
    const c = cv.getContext('2d');
    c.drawImage(im, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, cv.width, cv.height);
    tinted[id] = cv;
  }
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2;
    ctx.drawImage(tinted[id], x + Math.cos(a) * outline, y + Math.sin(a) * outline, w, h);
  }
  ctx.drawImage(im, x, y, w, h);
}
function drawFruitSticker(tier, x, y, r, angle, outline) {
  const key = FRUITS[tier].key, im = IMG[key], m = META[key], sil = getSilhouette(key);
  if (!im || !sil) return;
  const s = r / m.r;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2;
    ctx.drawImage(sil, -m.cx * s + Math.cos(a) * outline, -m.cy * s + Math.sin(a) * outline, im.width * s, im.height * s);
  }
  ctx.restore();
  drawFruit(tier, x, y, r, angle);
}

// Pieza de gelatina (borde + relleno + brillo). La usan botones y paneles.
function jellyBox(x, y, w, h, style, radius) {
  const pal = JELLY[style];
  const rr = radius || h * 0.34;
  ctx.fillStyle = 'rgba(0,0,0,0.14)'; roundRect(x, y + 6, w, h, rr); ctx.fill();
  ctx.fillStyle = pal[0]; roundRect(x, y, w, h, rr); ctx.fill();
  const pad = Math.min(w, h) * 0.14;
  const iw = w - pad * 2, ih = h - pad * 2, ir = Math.max(4, rr - pad);
  ctx.fillStyle = pal[2]; roundRect(x + pad, y + pad, iw, ih, ir); ctx.fill();
  ctx.fillStyle = pal[1]; roundRect(x + pad, y + pad, iw, ih - Math.min(ih * 0.12, 14), ir); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  const hh = Math.min(ih * 0.22, 26);
  roundRect(x + pad + ir * 0.6, y + pad + Math.min(ih * 0.1, 10), iw - ir * 1.2, hh, hh / 2); ctx.fill();
}

// Caja gelatina arcoíris (combos grandes): los colores recorren la caja sin parar
function rainbowBox(x, y, w, h) {
  const rr = h * 0.34, hue = (time * 200) % 360;
  const grad = (l, s) => { const g = ctx.createLinearGradient(x, y, x + w, y + h); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(hue + i * 55) % 360},${s}%,${l}%)`); return g; };
  ctx.fillStyle = 'rgba(0,0,0,0.14)'; roundRect(x, y + 6, w, h, rr); ctx.fill();
  ctx.fillStyle = grad(42, 85); roundRect(x, y, w, h, rr); ctx.fill();
  const pad = Math.min(w, h) * 0.14, iw = w - pad * 2, ih = h - pad * 2, ir = Math.max(4, rr - pad);
  ctx.fillStyle = grad(52, 95); roundRect(x + pad, y + pad, iw, ih, ir); ctx.fill();
  ctx.fillStyle = grad(64, 100); roundRect(x + pad, y + pad, iw, ih - Math.min(ih * 0.12, 14), ir); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  const hh = Math.min(ih * 0.22, 26);
  roundRect(x + pad + ir * 0.6, y + pad + Math.min(ih * 0.1, 10), iw - ir * 1.2, hh, hh / 2); ctx.fill();
}
const rainbowDark = (off = 0) => `hsl(${(time * 200 + off) % 360},75%,32%)`;

// Botón con estilo gelatina (igual en el menú y en la partida)
const hoverAnim = {};   // 0..1 por botón: el brillo entra y sale suave
function button(id, x, y, w, h, label, style, size, onClick) {
  const pressed = pointer.pressedBtn === id;
  const hover = pointer.x >= x && pointer.x <= x + w && pointer.y >= y && pointer.y <= y + h;
  const ha = hoverAnim[id] = lerp(hoverAnim[id] || 0, hover ? 1 : 0, 0.25);
  const sc = pressed ? 0.94 : 1 + 0.04 * ha;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-w / 2, -h / 2);
  if (ha > 0.02) {   // brillito detrás del botón + destellos alrededor
    const pulse = 0.75 + 0.25 * Math.sin(time * 6);
    ctx.save();
    ctx.globalAlpha = ha * (0.6 + 0.3 * pulse);
    const gp = Math.max(3, h * 0.065);   // grosor según el tamaño: los botones grandes brillan más
    ctx.shadowColor = JELLY[style][1]; ctx.shadowBlur = (gp * 3.5) * (1 + 0.4 * pulse);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; roundRect(-gp, -gp, w + gp * 2, h + gp * 2, h * 0.4); ctx.fill();
    ctx.shadowBlur = 0; ctx.globalAlpha = ha;
    for (let i = 0; i < 4; i++) {
      const a = time * 1.6 + i * Math.PI / 2, tw = 0.5 + 0.5 * Math.sin(time * 7 + i * 2.1);
      const sx = w / 2 + Math.cos(a) * (w / 2 + 10), sy = h / 2 + Math.sin(a) * (h / 2 + 8), r = (3 + 4 * tw) * ha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r); ctx.quadraticCurveTo(sx, sy, sx + r, sy); ctx.quadraticCurveTo(sx, sy, sx, sy + r);
      ctx.quadraticCurveTo(sx, sy, sx - r, sy); ctx.quadraticCurveTo(sx, sy, sx, sy - r); ctx.fill();
    }
    ctx.restore();
  }
  jellyBox(0, 0, w, h, style);
  text(label, w / 2, h / 2 + size * 0.02, size, '#ffffff', { stroke: JELLY[style][0], strokeW: size * 0.22 });
  ctx.restore();
  buttons.push({ id, x, y, w, h, onClick });
}

// ---- Fondo procedural: degradado + cuadrícula de cuadros deformada y animada --------
// Degradados (arriba, medio, abajo) sacados de los 5 fondos originales.
const BG_PALETTES = {
  bg1: ['#89d5c3', '#75c0b1', '#5ca69c'],
  bg2: ['#2ca7ab', '#2c8ca3', '#2f7199'],
  bg3: ['#d7a5a4', '#93b9c3', '#63b2dc'],
  bg4: ['#c3d3f2', '#cba3d7', '#d46cb6'],
  bg5: ['#35a3a4', '#3a8598', '#416289'],
};
const BG_CELL = 104;          // tamaño del cuadro (en unidades del juego)
const BG_WARP = 0.3;          // cuánto se deforma (proporción del cuadro)
const BG_DRIFT = 14;          // velocidad de desplazamiento diagonal
const BG_SQUARE_ALPHA = 0.14; // opacidad de los cuadros claros
const BG_SUB = 3;             // subdivisiones por lado (bordes curvos)
let bgLattice = new Float32Array(0);

function drawBackground(key) {
  const pal = BG_PALETTES[key] || BG_PALETTES.bg1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const gr = ctx.createLinearGradient(0, 0, 0, cssH);
  gr.addColorStop(0, pal[0]); gr.addColorStop(0.5, pal[1]); gr.addColorStop(1, pal[2]);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, cssW, cssH);

  const cell = Math.max(36, BG_CELL * viewScale);
  const t = time;
  const scroll = (t * BG_DRIFT * viewScale) % (2 * cell);   // periodo de 2 cuadros => loop sin saltos
  const cols = Math.ceil(cssW / cell) + 4, rows = Math.ceil(cssH / cell) + 4;
  const nx = cols * BG_SUB + 1, ny = rows * BG_SUB + 1;
  if (bgLattice.length < nx * ny * 2) bgLattice = new Float32Array(nx * ny * 2);
  const A = cell * BG_WARP, step = cell / BG_SUB;
  // Campo de deformación: suma de ondas lentas; depende de la posición en pantalla,
  // así que los cuadros se retuercen mientras lo atraviesan.
  for (let j = 0; j < ny; j++) {
    const by = j * step - 2 * cell + scroll;
    for (let i = 0; i < nx; i++) {
      const bx = i * step - 2 * cell + scroll;
      const u = bx / cell, v = by / cell;
      const k = (j * nx + i) * 2;
      bgLattice[k] = bx + A * Math.sin(v * 0.55 + t * 0.35) + A * 0.55 * Math.sin((u + v) * 0.42 - t * 0.27);
      bgLattice[k + 1] = by + A * Math.sin(u * 0.5 - t * 0.3) + A * 0.55 * Math.cos((u - v) * 0.47 + t * 0.22);
    }
  }
  const P = (i, j) => (j * nx + i) * 2;
  ctx.beginPath();
  for (let cj = 0; cj < rows; cj++) {
    for (let ci = 0; ci < cols; ci++) {
      if ((ci + cj) & 1) continue;
      const i0 = ci * BG_SUB, j0 = cj * BG_SUB;
      let k = P(i0, j0); ctx.moveTo(bgLattice[k], bgLattice[k + 1]);
      for (let s = 1; s <= BG_SUB; s++) { k = P(i0 + s, j0); ctx.lineTo(bgLattice[k], bgLattice[k + 1]); }
      for (let s = 1; s <= BG_SUB; s++) { k = P(i0 + BG_SUB, j0 + s); ctx.lineTo(bgLattice[k], bgLattice[k + 1]); }
      for (let s = BG_SUB - 1; s >= 0; s--) { k = P(i0 + s, j0 + BG_SUB); ctx.lineTo(bgLattice[k], bgLattice[k + 1]); }
      for (let s = BG_SUB - 1; s > 0; s--) { k = P(i0, j0 + s); ctx.lineTo(bgLattice[k], bgLattice[k + 1]); }
      ctx.closePath();
    }
  }
  ctx.fillStyle = `rgba(255,255,255,${BG_SQUARE_ALPHA})`;
  ctx.fill();
}

function setWorldTransform(shake = 0) {
  const sx = shake ? rand(-shake, shake) : 0, sy = shake ? rand(-shake, shake) : 0;
  ctx.setTransform(dpr * viewScale, 0, 0, dpr * viewScale, dpr * (offX + sx * viewScale), dpr * (offY + sy * viewScale));
}

function drawContainer() {
  ctx.fillStyle = '#ffffff';
  // paredes
  roundRect(0, WALL_TOP, L, FLOOR - WALL_TOP + 40, L / 2); ctx.fill();
  roundRect(R, WALL_TOP, W - R, FLOOR - WALL_TOP + 40, L / 2); ctx.fill();
  // suelo (dos piezas)
  roundRect(0, FLOOR, W / 2 - 1, 68, 16); ctx.fill();
  roundRect(W / 2 + 1, FLOOR, W / 2 - 1, 68, 16); ctx.fill();
  // ruedas de las esquinas
  for (const cx of [26, W - 26]) {
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx, FLOOR + 30, 42, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9c9c9'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, FLOOR + 30, 40, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, FLOOR + 30, 22, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawHUD() {
  const g = game;
  button('back', 14, 40, 140, 78, 'Back', 'red', 36, () => { scene = 'menu'; menuBg = pickBg(); });

  // puntos
  const sc = Math.round(g.shownScore).toString();
  ctx.font = `700 60px ${FONT}`; const w1 = ctx.measureText(sc).width;
  ctx.font = `700 30px ${FONT}`; const w2 = ctx.measureText(' pts').width;
  const x0 = 352 - (w1 + w2) / 2;
  const sb = 1 + g.scoreBump * 0.35;
  ctx.save(); ctx.translate(352, 75); ctx.scale(sb, sb); ctx.translate(-352, -75);
  const scFill = g.scoreBump > 0.05 ? '#ffd21f' : '#ffffff';
  text(sc, x0, 72, 60, scFill, { align: 'left', stroke: '#1f4fd8', strokeW: 12 });
  text(' pts', x0 + w1, 82, 30, '#ffffff', { align: 'left', stroke: '#1f4fd8', strokeW: 9 });
  ctx.restore();

  // combo activo: multiplicador + bote pendiente + tiempo restante
  if (g.combo >= 2 && g.comboT > 0) {
    const mult = comboMult();
    // x2 dorado, x3 rojo, x4 rosa, x5 o más: ¡arcoíris!
    const rainbow = mult >= 5;
    const style = mult >= 4 ? 'pink' : mult >= 3 ? 'red' : 'gold';
    const dark = rainbow ? rainbowDark() : JELLY[style][0];
    const pop = 1 + g.comboPop * (rainbow ? 0.4 : 0.25) + (rainbow ? Math.sin(time * 14) * 0.03 : 0);
    const bw = 210 + Math.min(mult, 10) * 4, bh = 60, bx = 352 - bw / 2, by = 104;
    ctx.save();
    ctx.translate(352, by + bh / 2); ctx.scale(pop, pop); ctx.rotate(Math.sin(time * 12) * 0.03 * Math.min(mult, 5)); ctx.translate(-352, -(by + bh / 2));
    if (rainbow) {   // halo de color detrás
      ctx.save(); ctx.shadowColor = `hsl(${(time * 200) % 360},100%,60%)`; ctx.shadowBlur = 30 + Math.sin(time * 10) * 10;
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; roundRect(bx - 5, by - 5, bw + 10, bh + 10, bh * 0.4); ctx.fill(); ctx.restore();
      rainbowBox(bx, by, bw, bh);
    } else jellyBox(bx, by, bw, bh, style);
    text(`COMBO x${mult}`, 352, by + bh / 2 + 1, 31, '#ffffff', { stroke: dark, strokeW: 8 });
    ctx.restore();
    // estrellitas que giran alrededor de la caja en los combos grandes
    if (rainbow && IMG.star) for (let i = 0; i < Math.min(mult - 2, 8); i++) {
      const a = time * 2.5 + i * Math.PI * 2 / Math.min(mult - 2, 8), sz = 22 + Math.sin(time * 8 + i) * 5;
      ctx.save(); ctx.translate(352 + Math.cos(a) * (bw / 2 + 22), by + bh / 2 + Math.sin(a) * (bh / 2 + 18)); ctx.rotate(a * 2);
      ctx.drawImage(IMG.star, -sz / 2, -sz / 2, sz, sz); ctx.restore();
    }
    // barra de tiempo
    const tw = 150, tx = 352 - tw / 2, ty = by + bh + 10, k = clamp(g.comboT / COMBO_WINDOW, 0, 1);
    ctx.fillStyle = 'rgba(20,40,90,0.35)'; roundRect(tx, ty, tw, 10, 5); ctx.fill();
    ctx.fillStyle = '#ffffff'; roundRect(tx, ty, Math.max(10, tw * k), 10, 5); ctx.fill();
    // bote pendiente, a la izquierda bajo el botón Back
    if (g.mode === 'endless') {
      text(`+${g.comboPts}`, 84, 150, 34, '#ffffff', { stroke: dark, strokeW: 9 });
      text(`× ${mult}`, 84, 188, 28, '#ffd21f', { stroke: dark, strokeW: 8 });
    } else {   // a la izquierda va el reloj / la misión: el bote pasa bajo la siguiente fruta
      text(`+${g.comboPts}`, 600, 192, 30, '#ffffff', { stroke: dark, strokeW: 8 });
      text(`× ${mult}`, 666, 192, 26, '#ffd21f', { stroke: dark, strokeW: 7 });
    }
  }

  drawModeCard();

  // combo cobrado
  for (const b of g.banners) {
    const t = b.life, a = t < 1.4 ? 1 : 1 - (t - 1.4) / 0.4;
    const big = b.mult >= 5, s = easeOutBack(Math.min(1, t * 3)) * (big ? 1.12 : 1);
    ctx.save(); ctx.globalAlpha = clamp(a, 0, 1);
    ctx.translate(W / 2, (b.y || 250) - t * 20); ctx.scale(s, s); ctx.rotate(-0.06 + (big ? Math.sin(time * 9) * 0.03 : 0));
    if (big) {   // cada letra de un color del arcoíris, botando
      ctx.font = `700 64px ${FONT}`;
      const fs = Math.min(64, 64 * 560 / ctx.measureText(b.word).width);   // que no se salga de la pantalla
      ctx.font = `700 ${fs}px ${FONT}`;
      const chars = [...b.word], ws = chars.map(c => ctx.measureText(c).width);
      let cx = -ws.reduce((p, q) => p + q, 0) / 2;
      chars.forEach((c, i) => {
        const hue = (time * 240 + i * 40) % 360;
        text(c, cx + ws[i] / 2, -54 + Math.sin(time * 12 + i * 0.7) * 6, fs, `hsl(${hue},100%,65%)`, { stroke: `hsl(${hue},80%,30%)`, strokeW: 14 });
        cx += ws[i];
      });
    } else text(b.word, 0, -48, 46, '#ffffff', { stroke: '#c8177a', strokeW: 12 });
    text(b.text, 0, 6, 54, '#ffd21f', { stroke: big ? rainbowDark() : '#c8177a', strokeW: 14 });
    text(b.sub, 0, 52, 28, '#ffffff', { stroke: '#1f4fd8', strokeW: 8 });
    ctx.restore();
  }

  // siguiente fruta
  // la fruta se ajusta al hueco interior de la caja (hojas y rabitos incluidos), sin salirse
  const nb = { x: 550, y: 26, w: 148, h: 142 }, npad = Math.min(nb.w, nb.h) * 0.14;
  jellyBox(nb.x, nb.y, nb.w, nb.h, 'blue', 40);
  const nf = fitFruit(g.next, nb.x + npad + 8, nb.y + npad + 8, nb.w - npad * 2 - 16, nb.h - npad * 2 - 16, [24, 28, 33, 38][g.next] || 38);
  drawFruit(g.next, nf.cx, nf.cy, nf.r, 0, 0, 0, easeOutBack(g.nextAppear), { seed: 57.1, jelly: true });
}

// Cuánto sobresale cada sprite por arriba (hojas, rabito), en radios: para encajarlo en un hueco
const FRUIT_TOP = [1.37, 1.05, 1.49, 1.05, 1.46, 1.47, 1.05];
// La fruta (su círculo) queda centrada en el hueco, y se reduce lo justo para que hojas y rabitos quepan
function fitFruit(tier, x, y, w, h, maxR) {
  const top = FRUIT_TOP[tier] * 1.03, side = 1.03;   // margen por el bamboleo de gelatina
  const r = Math.min(maxR, w / (2 * side), h / 2 / Math.max(top, side));
  return { r, cx: x + w / 2, cy: y + h / 2 };
}

// Tarjeta bajo el botón Back: reloj (contrarreloj) u objetivo (misiones)
function drawModeCard() {
  const g = game, x = 14, y = 128, w = 176, h = g.mode === 'missions' ? 84 : 70;
  if (g.mode === 'time') {
    const tl = Math.ceil(g.timeLeft), low = g.timeLeft <= 10 && !g.over;
    const s = low ? 1 + Math.max(0, Math.sin(time * Math.PI * 2)) * 0.08 : 1;
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(s, s); ctx.translate(-(x + w / 2), -(y + h / 2));
    jellyBox(x, y, w, h, low ? 'red' : 'blue');
    const str = `${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`;
    text(str, x + w / 2, y + h / 2 + 1, 38, '#ffffff', { stroke: JELLY[low ? 'red' : 'blue'][0], strokeW: 9 });
    ctx.restore();
    for (const a of g.timeAdds) {
      ctx.save(); ctx.globalAlpha = 1 - a.life / 1.1;
      const sc = easeOutBack(Math.min(1, a.life * 5));
      ctx.translate(x + w + 34, y + h / 2 - a.life * 40); ctx.scale(sc, sc);
      text(a.text, 0, 0, 32, '#ffd21f', { stroke: '#e69a00', strokeW: 8 });
      ctx.restore();
    }
  } else if (g.mode === 'missions' && g.mission) {
    const m = g.mission, s = 1 + g.missionPop * 0.15;
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(s, s); ctx.translate(-(x + w / 2), -(y + h / 2));
    jellyBox(x, y, w, h, 'pink');
    text(`MISSION ${g.missionN + 1}`, x + w / 2, y + 25, 19, '#ffffff', { stroke: JELLY.pink[0], strokeW: 5 });
    if (m.type === 'make') {
      const ol = 3, mf = fitFruit(m.tier, x + 24 + ol, y + 34 + ol, 56 - ol * 2, 40 - ol * 2, 20);
      drawFruitSticker(m.tier, mf.cx, mf.cy, mf.r, 0, ol);   // con reborde blanco para que destaque
      text(`${m.have}/${m.count}`, x + 116, y + 53, 30, '#ffffff', { stroke: JELLY.pink[0], strokeW: 7 });
    } else text(`COMBO x${m.mult}`, x + w / 2, y + 53, 28, '#ffffff', { stroke: JELLY.pink[0], strokeW: 7 });
    ctx.restore();
  }
  // pista al empezar
  if (g.hintT < 4.5) {
    ctx.save(); ctx.globalAlpha = clamp(Math.min(g.hintT * 3, (4.5 - g.hintT) * 2), 0, 1);
    const md = MODES.find(mm => mm.id === g.mode) || MODES[0];
    text(md.name, W / 2, 560, 46, '#ffffff', { stroke: JELLY[md.style][0], strokeW: 12 });
    text(md.desc, W / 2, 612, 26, '#ffffff', { stroke: 'rgba(30,60,90,0.5)', strokeW: 7, weight: 600 });
    text('Move & click / tap to drop', W / 2, 652, 24, '#ffffff', { stroke: 'rgba(30,60,90,0.5)', strokeW: 6, weight: 600 });
    ctx.restore();
  }
}

function drawPlay() {
  const g = game;
  drawBackground(g.bg);
  setWorldTransform(g.shake);
  drawContainer();

  // línea de peligro
  if (g.danger > 0.02) {
    ctx.save();
    ctx.globalAlpha = g.danger * (0.55 + 0.45 * Math.sin(time * 10));
    ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 6; ctx.setLineDash([18, 14]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L, DEAD_Y); ctx.lineTo(R, DEAD_Y); ctx.stroke();
    ctx.restore();
  }

  // fruta en la mano + guía
  if (!g.over && g.cooldown <= 0) {
    const r = FRUITS[g.cur].r, x = clamp(g.aimX, L + r, R - r);
    ctx.save();
    ctx.globalAlpha = 0.22; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.setLineDash([4, 12]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, DROP_Y + r + 95); ctx.lineTo(x, FLOOR); ctx.stroke();
    ctx.restore();
    if (IMG.dots) ctx.drawImage(IMG.dots, x - 8.5, DROP_Y + r + 12, 17, 73);
    drawFruit(g.cur, x, DROP_Y, r, 0, 0, 0, easeOutBack(g.curAppear), { seed: 91.3, jelly: true });
  }

  for (const f of g.fruits) {
    const pop = f.grow < 1 ? 0.5 + 0.5 * easeOutBack(f.grow) : 1;
    drawFruit(f.tier, f.x, f.y, f.tr, f.a, f.wob, f.wobA, pop, { seed: f.id + 0.5, surprise: f.sur, jelly: true });
  }

  for (const r of g.rings) {
    const k = r.life / r.max, e = 1 - Math.pow(1 - k, 3);
    ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 14 * (1 - k) + 2;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (0.6 + e * 0.9), 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = (1 - k) * 0.6; ctx.strokeStyle = r.color; ctx.lineWidth = 6 * (1 - k) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (0.5 + e * 1.15), 0, Math.PI * 2); ctx.stroke();
  }
  for (const p of g.particles) {
    const k = p.life / p.max;
    ctx.globalAlpha = 1 - k;
    if (p.star) {
      if (!IMG.star) continue;
      const sz = p.r * 2 * (k < 0.15 ? k / 0.15 : 1);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.drawImage(IMG.star, -sz / 2, -sz / 2, sz, sz); ctx.restore();
      continue;
    }
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - 0.5 * k), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const p of g.popups) {
    const k = p.life / 0.9, s = easeOutBack(Math.min(1, p.life * 5));
    ctx.save(); ctx.globalAlpha = 1 - k * k; ctx.translate(p.x, p.y); ctx.scale(s, s);
    text(p.text, 0, 0, p.size || 34, g.combo >= 5 ? `hsl(${(time * 240) % 360},100%,75%)` : '#ffffff', { stroke: JELLY.blue[0], strokeW: 7 });
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const c of g.confetti) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.scale(1, Math.cos(time * 6 + c.sway));
    ctx.fillStyle = `hsl(${c.hue},90%,62%)`; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
  }

  setWorldTransform(0);
  drawHUD();
  // efectos de pantalla completa: destello blanco y borde arcoíris en los combos grandes
  const fever = g.combo >= 5 && g.comboT > 0 ? 1 : 0;
  g.fever = lerp(g.fever || 0, fever, 0.08);
  if (g.fever > 0.02 || g.flash > 0.01) {
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (g.fever > 0.02) {
      const th = Math.min(cssW, cssH) * 0.09, hue = (time * 200) % 360;
      ctx.globalAlpha = g.fever * (0.45 + 0.15 * Math.sin(time * 10));
      const edges = [[0, 0, cssW, th, 0, 0, 0, th], [0, cssH - th, cssW, th, 0, cssH, 0, cssH - th], [0, 0, th, cssH, 0, 0, th, 0], [cssW - th, 0, th, cssH, cssW, 0, cssW - th, 0]];
      edges.forEach(([x, y, w, h, x0, y0, x1, y1], i) => {
        const gr = ctx.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0, `hsl(${(hue + i * 90) % 360},100%,62%)`); gr.addColorStop(1, `hsla(${(hue + i * 90) % 360},100%,62%,0)`);
        ctx.fillStyle = gr; ctx.fillRect(x, y, w, h);
      });
    }
    if (g.flash > 0.01) { ctx.globalAlpha = g.flash * 0.45; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cssW, cssH); }
    ctx.restore();
  }
  if (g.over && g.panelT > 0) drawGameOver();
}

function drawGameOver() {
  const g = game, t = easeOutBack(g.panelT);
  ctx.fillStyle = `rgba(20,30,60,${0.45 * g.panelT})`;
  ctx.fillRect(-500, -500, W + 1000, H + 1000);
  ctx.save();
  ctx.translate(W / 2, 560); ctx.scale(t, t); ctx.translate(-W / 2, -560);
  const px = 100, py = 330, pw = 511, ph = 460;
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; roundRect(px, py + 10, pw, ph, 60); ctx.fill();
  ctx.fillStyle = JELLY.blue[0]; roundRect(px, py, pw, ph, 60); ctx.fill();
  ctx.fillStyle = COL.blueLight; roundRect(px + 26, py + 26, pw - 52, ph - 52, 42); ctx.fill();
  text(g.timeUp ? "TIME'S UP!" : 'GAME OVER', W / 2, py + 90, 58, '#ffffff', { stroke: JELLY.blue[0], strokeW: 14 });
  text(String(g.score), W / 2, py + 185, 84, COL.blue);
  text(g.mode === 'missions' ? `pts · ${g.missionN} mission${g.missionN === 1 ? '' : 's'}` : 'pts', W / 2, py + 240, 30, COL.blue, { weight: 600 });
  const bestStr = (g.newBest ? 'NEW BEST! ' : 'Best: ') + best;
  ctx.font = `700 30px ${FONT}`;
  const bw = ctx.measureText(bestStr).width, bx = W / 2 - (bw + 46) / 2;
  if (IMG.star) ctx.drawImage(IMG.star, bx, py + 273, 36, 35);
  text(bestStr, bx + 46, py + 291, 30, g.newBest ? COL.red : COL.blue, { align: 'left' });
  ctx.restore();
  if (g.panelT >= 1) {
    button('retry', 140, py + 335, 205, 92, 'Retry', 'green', 40, () => newGame());
    button('menu', 366, py + 335, 205, 92, 'Menu', 'red', 40, () => { scene = 'menu'; menuBg = pickBg(); });
  }
}

// ---- Logo del menú: lettering irregular tipo pegatina ----------------------
const TITLE_STYLE = [
  { size: 128, y: 205, dx: -18 },  // línea 1
  { size: 158, y: 352, dx: -28 },  // línea 2
];
// Una fruta por letra: [relleno, sombra] (versiones saturadas de cada fruta)
const TITLE_COLORS = [
  ['#7a6cff', '#5247d6'],  // arándano
  ['#ff3f8e', '#d0216a'],  // cereza
  ['#ff4d4d', '#d42b2b'],  // fresa
  ['#ffb21f', '#e08600'],  // naranja
  ['#5fd84a', '#37a82b'],  // manzana
  ['#ff7a54', '#d95434'],  // melocotón
  ['#ff5c8a', '#d63866'],  // sandía
];
// [rotación en grados, desplazamiento vertical, escala] por letra: le da el aire "hecho a mano"
const TITLE_JITTER = [[-7, 6, 1.02], [5, -6, 0.96], [-3, 4, 1.04], [8, -3, 0.98], [-5, 7, 1.0], [6, -5, 1.03], [-4, 2, 0.97]];

function drawTitle() {
  // 1) calcular la posición de cada letra
  const glyphs = [];
  let lineEnds = [];
  GAME_TITLE.forEach((line, li) => {
    const st = TITLE_STYLE[li] || TITLE_STYLE[1];
    ctx.font = `700 ${st.size}px ${FONT}`;
    const chars = [...line];
    const widths = chars.map(c => ctx.measureText(c).width * 0.92);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = W / 2 - total / 2 + st.dx;
    chars.forEach((ch, i) => {
      const j = TITLE_JITTER[(i + li * 3) % TITLE_JITTER.length];
      const k = glyphs.length;
      glyphs.push({
        ch, st, w: widths[i], col: TITLE_COLORS[k % TITLE_COLORS.length],
        x: x + widths[i] / 2,
        y: st.y + j[1] + Math.sin(time * 2.6 + k * 0.8) * 4,
        rot: (j[0] + Math.sin(time * 2 + k) * 1.5) * Math.PI / 180,
        sc: j[2],
      });
      x += widths[i];
    });
    lineEnds.push({ x0: W / 2 - total / 2 + st.dx, x1: x, st });
  });

  const each = fn => glyphs.forEach(g => {
    ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.rot); ctx.scale(g.sc, g.sc);
    ctx.font = `700 ${g.st.size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    fn(g); ctx.restore();
  });

  // sonrisa que sale de la última letra de la línea 2 (como un chorrito de zumo)
  const l2 = lineEnds[1];
  // la sonrisa bota con su propio ritmo (desfasada de las letras)
  const smileBob = Math.sin(time * 2.6 + 2.2) * 7;
  const smile = () => {
    const s = l2.st.size, y = l2.st.y + smileBob;
    ctx.beginPath();
    ctx.moveTo(l2.x0 + (l2.x1 - l2.x0) * 0.58, y + s * 0.36);
    ctx.bezierCurveTo(l2.x0 + (l2.x1 - l2.x0) * 0.74, y + s * 0.62, l2.x1 + s * 0.2, y + s * 0.52, l2.x1 + s * 0.17, y - s * 0.02);
  };
  const smileEnd = () => ({ x: l2.x1 + s2(0.15), y: l2.st.y + smileBob - s2(0.2) });
  const s2 = f => l2.st.size * f;

  // 2) sombra
  ctx.save(); ctx.translate(0, 9); ctx.globalAlpha = 0.22;
  each(g => { ctx.lineWidth = 34; ctx.strokeStyle = '#1d2f55'; ctx.strokeText(g.ch, 0, 0); });
  ctx.lineCap = 'round'; ctx.strokeStyle = '#1d2f55'; ctx.lineWidth = 50; smile(); ctx.stroke();
  ctx.restore();
  // 3) contorno blanco común (efecto pegatina)
  each(g => { ctx.lineWidth = 30; ctx.strokeStyle = '#ffffff'; ctx.strokeText(g.ch, 0, 0); });
  ctx.lineCap = 'round'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 46; smile(); ctx.stroke();
  { // relleno blanco entre la base de las letras y la sonrisa (si no, al botar se ve el fondo)
    const sz = l2.st.size, baseY = l2.st.y + sz * 0.12;
    ctx.fillStyle = '#ffffff'; smile();
    ctx.lineTo(l2.x1 + sz * 0.17, baseY); ctx.lineTo(l2.x0 + (l2.x1 - l2.x0) * 0.58, baseY); ctx.closePath(); ctx.fill();
  }
  const e = smileEnd();
  // 4) relleno con un poco de volumen
  const smileCol = TITLE_COLORS[4][0];
  ctx.strokeStyle = smileCol; ctx.lineWidth = 22; smile(); ctx.stroke();
  // fruta en la punta de la sonrisa (en vez del punto)
  drawFruitSticker(6, e.x, e.y, s2(0.13), -0.2 + Math.sin(time * 2.2) * 0.15, 7);
  each(g => {
    // en la "i" se recorta el punto (lo sustituye una fruta)
    if (g.ch === 'i') { ctx.beginPath(); ctx.rect(-g.w * 2, -g.st.size * 0.222, g.w * 4, g.st.size * 2); ctx.clip(); }
    ctx.fillStyle = g.col[1]; ctx.fillText(g.ch, 0, 4);
    ctx.fillStyle = g.col[0]; ctx.fillText(g.ch, 0, 0);
  });
  // 5) frutas integradas: punto de la "i" y una fruta sobre la primera línea
  glyphs.forEach(g => {
    if (g.ch !== 'i') return;
    // misma transformación que la letra: la fruta va pegada al sitio del punto
    const d = g.st.size * 0.36 * g.sc;
    const px = g.x + Math.sin(g.rot) * d, py = g.y - Math.cos(g.rot) * d;
    drawFruitSticker(1, px, py, g.st.size * 0.15, Math.sin(time * 2) * 0.2, 8);
  });
  const g0 = glyphs[GAME_TITLE[0].length - 1];
  if (g0) drawFruitSticker(4, g0.x + g0.st.size * 0.42, g0.y - g0.st.size * 0.30, g0.st.size * 0.24, 0.35 + Math.sin(time * 2.4) * 0.12, 7);
}

let menuLayer = null;
function drawMenu() {
  drawBackground(menuBg);
  setWorldTransform(0);
  // Las frutas del fondo se dibujan opacas en una capa y la capa entera va al 90 %:
  // así párpados y bocas no transparentan el dibujo original (sin cambios de color raros)
  const main = ctx, tr = main.getTransform();
  if (!menuLayer || menuLayer.width !== canvas.width || menuLayer.height !== canvas.height) {
    menuLayer = document.createElement('canvas'); menuLayer.width = canvas.width; menuLayer.height = canvas.height;
  }
  const lc = menuLayer.getContext('2d');
  lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, menuLayer.width, menuLayer.height); lc.setTransform(tr);
  ctx = lc;
  for (const f of menu.fruits) drawFruit(f.t, f.x, f.y, FRUITS[f.t].r * f.s, f.a, 0, 0, 1, { seed: f.seed, jelly: true, moods: true });
  ctx = main;
  main.save(); main.setTransform(1, 0, 0, 1, 0, 0); main.globalAlpha = 0.9; main.drawImage(menuLayer, 0, 0); main.restore();

  drawTitle();

  // botón jugar
  const pulse = 1 + Math.sin(time * 4) * 0.025;
  ctx.save(); ctx.translate(W / 2, 560); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -560);
  button('play', W / 2 - 170, 495, 340, 130, 'PLAY', 'green', 64, () => newGame());
  ctx.restore();

  // selector de modo
  {
    const md = curMode(), my = 642, mh = 62;
    menu.modePop = Math.max(0, (menu.modePop || 0) - 0.08);
    button('modeL', W / 2 - 250, my, 72, mh, '‹', 'blue', 50, () => changeMode(-1));
    button('modeR', W / 2 + 178, my, 72, mh, '›', 'blue', 50, () => changeMode(1));
    const s = 1 + menu.modePop * 0.12;
    ctx.save(); ctx.translate(W / 2, my + mh / 2); ctx.scale(s, s); ctx.translate(-W / 2, -(my + mh / 2));
    jellyBox(W / 2 - 165, my, 330, mh, md.style);
    text(md.name, W / 2, my + mh / 2 + 1, 34, '#ffffff', { stroke: JELLY[md.style][0], strokeW: 9 });
    ctx.restore();
  }
  // récord del modo elegido
  { // estrella + texto centrados como grupo, con hueco entre ellos (el texto cambia de ancho)
    const label = 'Best: ' + best, sw = 40, gap = 14;
    ctx.font = `700 32px ${FONT}`;
    const tw = ctx.measureText(label).width + 10, x0 = W / 2 - (sw + gap + tw) / 2;
    drawOutlinedImage('star', x0, 720, sw, 39, 5, JELLY.blue[0]);
    text(label, x0 + sw + gap, 740, 32, '#ffffff', { stroke: JELLY.blue[0], strokeW: 9, align: 'left' });
  }
  text(curMode().desc, W / 2, 784, 26, '#ffffff', { stroke: 'rgba(30,60,90,0.45)', strokeW: 7, weight: 600 });

  // cadena de evolución
  const px = 24, py = 806, pw = W - 48, ph = 166;
  ctx.fillStyle = 'rgba(0,0,0,0.16)'; roundRect(px, py + 6, pw, ph, 46); ctx.fill();
  ctx.fillStyle = '#ffffff'; roundRect(px, py, pw, ph, 46); ctx.fill();
  ctx.fillStyle = '#2b2f6b'; roundRect(px + 10, py + 10, pw - 20, ph - 20, 37); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.07)'; roundRect(px + 22, py + 18, pw - 44, ph * 0.3, 24); ctx.fill();
  const sizes = FRUITS.map((f, i) => 17 + i * 5.5);
  const totalW = sizes.reduce((a, r) => a + r * 2, 0);
  const gap = (pw - 60 - totalW) / (FRUITS.length - 1);
  let fx = px + 30;
  FRUITS.forEach((f, i) => {
    const r = sizes[i];
    drawFruit(i, fx + r, py + ph / 2 + 10 + Math.sin(time * 3 + i) * 3, r, 0, 0, 0, 1, { seed: i * 2.3 + 0.7, jelly: true, moods: true });
    if (i < FRUITS.length - 1) text('›', fx + r * 2 + gap / 2, py + ph / 2 + 6, 32, '#ffffff');
    fx += r * 2 + gap;
  });

  button('sound', W / 2 - 205, 984, 195, 60, Sound.on ? 'Sound: ON' : 'Sound: OFF', 'blue', 26, () => { Sound.on = !Sound.on; });
  button('music', W / 2 + 10, 984, 195, 60, Music.on ? 'Music: ON' : 'Music: OFF', 'pink', 26, () => Music.toggle());
  volSlider = null;
  if (Music.on) {
    const song = Music.song();
    button('song', 28, 1044, 262, 52, `${Music.songIdx + 1}. ${song.name}`, 'gold', 22, () => Music.nextSong());
  }
  if (Music.on || Sound.on) drawVolumeSlider(360, 1070, 230);   // volumen general (música + efectos)
}

// Regulador de volumen de la música (estilo gelatina rosa)
let volSlider = null;
function drawVolumeSlider(x, cy, w) {
  const pal = JELLY.pink, v = Music.level, kx = x + w * v;
  volSlider = { x: x - 20, y: cy - 30, w: w + 40, h: 60, x0: x, x1: x + w };
  ctx.fillStyle = 'rgba(0,0,0,0.14)'; roundRect(x - 4, cy - 10, w + 8, 26, 13); ctx.fill();
  ctx.fillStyle = pal[0]; roundRect(x - 4, cy - 13, w + 8, 26, 13); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; roundRect(x, cy - 9, w, 18, 9); ctx.fill();
  if (v > 0.01) { ctx.fillStyle = pal[1]; roundRect(x, cy - 9, Math.max(18, w * v), 18, 9); ctx.fill(); }
  const kr = pointer.dragVol ? 25 : 22;
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.beginPath(); ctx.arc(kx, cy + 4, kr, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pal[0]; ctx.beginPath(); ctx.arc(kx, cy, kr, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(kx, cy, kr - 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,79,176,0.35)'; ctx.beginPath(); ctx.arc(kx, cy + 3, kr - 11, 0, Math.PI * 2); ctx.fill();
  text(Math.round(v * 100) + '%', x + w + 48, cy + 1, 26, '#ffffff', { stroke: pal[0], strokeW: 7 });
}

function drawLoading(p) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#2f7f86'; ctx.fillRect(0, 0, cssW, cssH);
  setWorldTransform(0);
  text('Loading...', W / 2, H / 2 - 40, 48, '#ffffff');
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; roundRect(W / 2 - 160, H / 2 + 10, 320, 24, 12); ctx.fill();
  ctx.fillStyle = '#ffffff'; roundRect(W / 2 - 160, H / 2 + 10, 320 * p, 24, 12); ctx.fill();
}

// ---- Entrada ---------------------------------------------------------------
function toWorld(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left - offX) / viewScale, y: (e.clientY - rect.top - offY) / viewScale };
}
function btnAt(x, y) { for (let i = buttons.length - 1; i >= 0; i--) { const b = buttons[i]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b; } return null; }

canvas.addEventListener('pointerdown', e => {
  const p = toWorld(e); pointer.x = p.x; pointer.y = p.y; pointer.down = true;
  const vs = scene === 'menu' ? volSlider : null;
  if (vs && p.x >= vs.x && p.x <= vs.x + vs.w && p.y >= vs.y && p.y <= vs.y + vs.h) {
    pointer.dragVol = true; pointer.startedOnBtn = true; pointer.pressedBtn = null;
    Music.setLevel((p.x - vs.x0) / (vs.x1 - vs.x0));
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault(); return;
  }
  const b = btnAt(p.x, p.y);
  pointer.pressedBtn = b ? b.id : null; pointer.startedOnBtn = !!b;
  if (scene === 'play' && !b) game.aimX = clamp(p.x, L, R);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  e.preventDefault();
});
canvas.addEventListener('pointermove', e => {
  const p = toWorld(e); pointer.x = p.x; pointer.y = p.y;
  if (pointer.dragVol && volSlider) { Music.setLevel((p.x - volSlider.x0) / (volSlider.x1 - volSlider.x0)); return; }
  if (scene === 'play' && !pointer.startedOnBtn) game.aimX = clamp(p.x, L, R);
});
canvas.addEventListener('pointerup', e => {
  const p = toWorld(e); pointer.x = p.x; pointer.y = p.y;
  if (pointer.dragVol) { pointer.dragVol = false; pointer.startedOnBtn = false; Sound.click(); return; }
  const b = btnAt(p.x, p.y);
  if (pointer.pressedBtn && b && b.id === pointer.pressedBtn) { b.onClick(); Sound.click(); }
  else if (scene === 'play' && !pointer.startedOnBtn) dropFruit();
  pointer.down = false; pointer.pressedBtn = null; pointer.startedOnBtn = false;
  if (e.pointerType !== 'mouse') { pointer.x = -999; pointer.y = -999; }
});
canvas.addEventListener('pointercancel', () => { pointer.dragVol = false; pointer.down = false; pointer.pressedBtn = null; pointer.startedOnBtn = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', e => {
  Sound.unlock();
  keys[e.code] = true;
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (scene === 'menu' && (e.code === 'Enter' || e.code === 'Space')) newGame();
  else if (scene === 'menu' && (e.code === 'ArrowLeft' || e.code === 'KeyA')) { changeMode(-1); Sound.click(); }
  else if (scene === 'menu' && (e.code === 'ArrowRight' || e.code === 'KeyD')) { changeMode(1); Sound.click(); }
  else if (scene === 'play') {
    if (game.over) {
      if (game.panelT >= 1 && (e.code === 'Enter' || e.code === 'Space')) newGame();
      else if (e.code === 'Escape') { scene = 'menu'; menuBg = pickBg(); }
    } else if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'Enter') dropFruit();
    else if (e.code === 'Escape') { scene = 'menu'; menuBg = pickBg(); }
  }
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// ---- Bucle principal -------------------------------------------------------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now; time += dt;
  buttons = [];
  if (scene === 'menu') { updateMenu(dt); drawMenu(); }
  else if (scene === 'play') { updatePlay(dt); drawPlay(); }
  requestAnimationFrame(frame);
}

(async function boot() {
  let done = 0;
  const loadingLoop = () => { if (scene === 'loading') { drawLoading(done / ASSETS.length); requestAnimationFrame(loadingLoop); } };
  loadingLoop();
  const fontReady = (document.fonts && document.fonts.load)
    ? Promise.race([document.fonts.load(`700 40px Fredoka`), new Promise(r => setTimeout(r, 2000))]).catch(() => {})
    : Promise.resolve();
  await Promise.all([fontReady, ...ASSETS.map(([n, s]) => loadImage(n, s).then(() => done++))]);
  menuBg = pickBg();
  scene = 'menu';
  lastT = performance.now();
  requestAnimationFrame(frame);
})();

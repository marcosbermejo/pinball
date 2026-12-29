// Origen — etapa 0: una cadena de ARN en la sopa primitiva.
//          etapa 1: la protocélula (una burbuja de grasa con tus cadenas dentro).
import { fmt } from './format.js';
import { startRun, bookHtml } from './book.js';
import { PILLS } from './lessons.js';

const TAU = Math.PI * 2;
const cv = document.getElementById('c');
const g = cv.getContext('2d');
const ui = document.getElementById('ui');
const caption = document.getElementById('caption');
const modalEl = document.getElementById('modal');
const modalBox = document.getElementById('modal-box');
let W = 0, H = 0;

const LET = [
  { ch: 'A', col: '#ff8fc8' },
  { ch: 'U', col: '#ffd76b' },
  { ch: 'G', col: '#6fe0ff' },
  { ch: 'C', col: '#8dffb0' },
];
const SEG = 17;
const rand = (a, b) => a + Math.random() * (b - a);
const now = () => performance.now();

function glowSprite(col, r, letter) {
  const c = document.createElement('canvas');
  const s = r * 6;
  c.width = c.height = s;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, col);
  gr.addColorStop(0.25, col + 'aa');
  gr.addColorStop(1, col + '00');
  x.fillStyle = gr;
  x.fillRect(0, 0, s, s);
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.arc(s / 2, s / 2, r * 0.55, 0, TAU);
  x.fill();
  if (letter) {
    x.fillStyle = col;
    x.font = `900 ${r * 1.1}px ui-rounded, system-ui`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(letter, s / 2, s / 2 + 1);
  }
  return c;
}
const SPR = LET.map((l) => glowSprite(l.col, 7, l.ch));
const SPR_SMALL = LET.map((l) => glowSprite(l.col, 5, ''));

// ---------- Estado ----------
const S = {
  stage: 0,
  time: 0,
  paused: true,
  over: false,
  strands: [],
  cells: [],
  soup: [],
  flyers: [],
  lipids: [],
  bursts: [],
  soupMax: 45,
  regen: 1.2,
  regenAcc: 0,
  grab: 1,
  auto: 0,
  autoMult: 1,
  copyAt: 0,
  bank: 0, // links guardados que no caben en ninguna cadena (etapa 1)
  fat: 0,
  fatPending: 0,
  fatOn: false,
  fatAuto: 0,
  ringR: 0,
  up: {},
  total: 0,
  clicks: 0,
  bubble: 0,
  done: false, // la burbuja de la etapa 0 se ha cerrado
  rate: 0,
  rateWin: { t: 0, from: 0 },
  divisions: 0,
  fork: null, // 'fuente' | 'grasa'
  forkTime: 0,
  vent: 1, // potencia de la fuente (1 = normal, 0 = apagada)
  lastCanvasClick: 0,
};
const life = startRun();
life.step('🧬', 'Una cadena de ARN', 0);

function makeStrand(x, y, ks, mult = 1, hue = null) {
  const beads = ks.map((_, i) => ({ x: x - i * SEG, y }));
  return { beads, ks: [...ks], ang: rand(0, TAU), turn: 0, acc: rand(0, 1), mult, hue, pulse: 0, id: Math.random(), cell: null, seg: SEG, parasite: false };
}
const allStrands = () => (S.stage === 0 ? S.strands : S.cells.flatMap((c) => c.strands));
const links = () => allStrands().reduce((a, s) => a + s.ks.length, 0) + S.bank;
const center = () => ({ x: W / 2, y: 150 + (H - 150 - 110) / 2 + S.near * H * 0.04 });

// ---------- Evoluciones ----------
// Los links que atrapas llenan la barra de la próxima evolución. Al llenarse, el juego se para y eliges.
// Lo que no eliges vuelve a la bolsa y puede salir más adelante (las decisiones de destino van aparte).
const EVOS = [
  // Etapa 0
  {
    id: 'plegar', icon: '🌀', name: 'Plegarse', essential: true,
    text: 'La cadena se dobla, sus links se emparejan y forma una hélice que atrapa links ella sola.',
    req: () => S.stage === 0,
    buy: () => { S.auto = 0.45; say('Se ha doblado sobre sí misma', 'A con U, G con C… y ahora atrapa links sola'); life.step('🌀', 'Se pliega', S.time); unlockPill('ribozimas'); },
  },
  {
    id: 'copiar', icon: '👯', name: 'Copiarse', essential: true,
    text: 'Al llegar a 30 links, la cadena se partirá en dos. Cada copia atrapa links por su cuenta.',
    req: () => S.stage === 0 && S.up.plegar,
    buy: () => { S.copyAt = 30; say('Ha aprendido a copiarse', 'cada copia atrapa links por su cuenta'); life.step('👯', 'Se copia', S.time); unlockPill('copia'); },
  },
  {
    id: 'bucles', icon: '🪝', name: 'Bucles pegajosos', text: 'Cada clic atrapa 2 links.',
    req: () => S.up.plegar,
    buy: () => { S.grab = Math.max(S.grab, 2); },
  },
  {
    id: 'brazos', icon: '🦑', name: 'Brazos largos', text: 'Cada clic atrapa 4 links.',
    req: () => S.up.bucles && S.stage === 0,
    buy: () => { S.grab = Math.max(S.grab, 4); },
  },
  {
    id: 'rapido', icon: '⚡', name: 'Pliegue perfecto', text: 'Tus copias atrapan links el doble de rápido.',
    req: () => S.stage === 0 && S.up.copiar,
    buy: () => { S.autoMult *= 2; },
  },
  {
    id: 'fuente', icon: '🔥', name: 'Acercarse a la fuente', text: 'Bajas junto a la chimenea caliente. El calor lo acelera todo: el doble de rápido.',
    req: () => S.stage === 0 && S.up.copiar && S.strands.length >= 3,
    buy: () => { S.autoMult *= 2; S.regen *= 2; S.soupMax = 70; S.nearTarget = 1; say('Bajando hacia la fuente', 'el calor lo acelera todo'); unlockPill('fuente'); life.step('🔥', 'Se acerca a la fuente', S.time); },
  },
  {
    id: 'grasa', icon: '🧲', name: 'Pegarse a la grasa', text: 'Atrapas grasa sin tener que tocarla.',
    req: () => S.fatOn,
    buy: () => { S.fatAuto = 0.7; },
  },
  {
    id: 'iman', icon: '🧈', name: 'Atraer la grasa', text: 'Sube el doble de grasa, y más deprisa.',
    req: () => S.fatOn,
    buy: () => { S.fatBoost = 2; },
  },
  // Etapa 1
  {
    id: 'poros', icon: '🕳️', name: 'Poros', essential: true,
    text: 'Agujeritos en la membrana: los links entran solos mucho más rápido.',
    req: () => S.stage === 1,
    buy: () => { say('Ahora la comida entra sola', 'por los poros de la membrana'); life.step('🕳️', 'Abre poros', S.time); unlockPill('membrana'); },
  },
  {
    id: 'canales', icon: '🚪', name: 'Canales', text: 'Los poros se ensanchan: entran el doble de links.',
    req: () => S.stage === 1 && S.up.poros,
    buy: () => {},
  },
  {
    id: 'abrazo', icon: '🤲', name: 'Abrazo de membrana', text: 'Cada clic en una protocélula mete 10 links y algo más de grasa.',
    req: () => S.stage === 1 && S.up.poros,
    buy: () => { S.grab = 10; S.clickFat = 0.8; },
  },
  {
    id: 'elastica', icon: '🎈', name: 'Membrana elástica', text: 'Te divides con 20 de grasa en lugar de 30.',
    req: () => S.stage === 1 && S.divisions >= 1,
    buy: () => { S.divCost = 20; },
  },
  {
    id: 'rescate', icon: '🛟', name: '¡Aprender a fabricar grasa!', essential: true, only: true,
    text: 'Última oportunidad: si aprendes a fabricar tu propia grasa, sobrevivirás sin la fuente.',
    req: () => S.fork === 'fuente' && S.rescueOffered,
    buy: () => {
      S.rescued = true;
      S.fork = 'grasa';
      S.forkTime = S.time;
      life.step('🛟', 'Aprende a fabricar grasa a tiempo', S.time);
      say('¡Justo a tiempo!', 'ya no dependes de la fuente');
    },
  },
];
const EVO = Object.fromEntries(EVOS.map((e) => [e.id, e]));
// Cuántos links hacen falta para cada evolución, y cuántas opciones se ofrecen (1, luego 2, 2… y más tarde 3).
const EVO_AT = [10, 40, 110, 260, 550, 1050, 1900, 3200, 5200, 8000, 12000, 17500, 25000, 35000, 48000, 65000, 88000];
const evoNeed = (n) => EVO_AT[n] ?? Math.round(EVO_AT[EVO_AT.length - 1] * 1.3 ** (n - EVO_AT.length + 1));
const evoChoices = (n) => (n === 0 ? 1 : n < 6 ? 2 : 3);
S.evoN = 0;
S.evoFrom = 0;
S.evoAt = evoNeed(0);
S.forced = null;
S.fatBoost = 1;
S.clickFat = 0.35;
S.divCost = 30;
S.near = 0;
S.nearTarget = 0;

function evoOptions() {
  if (S.forced) return S.forced.map((id) => EVO[id]).filter((e) => e && !S.up[e.id] && e.req());
  const pool = EVOS.filter((e) => !S.up[e.id] && !e.only && e.req());
  const ess = pool.filter((e) => e.essential);
  const rest = pool.filter((e) => !e.essential).sort(() => Math.random() - 0.5);
  return [...ess, ...rest].slice(0, evoChoices(S.evoN));
}
function nextEvo() {
  S.evoN++;
  S.evoFrom = S.total;
  S.evoAt = Math.max(S.total + 5, evoNeed(S.evoN));
}
function showEvolution() {
  if (modalOpen()) return;
  const opts = evoOptions();
  S.forced = null;
  if (!opts.length) { nextEvo(); return; }
  S.paused = true;
  S.lastNovelty = S.time;
  const one = opts.length === 1;
  modalBox.className = 'evo';
  modalBox.innerHTML = `<div class="m-kicker">Evolución ${S.evoN + 1}</div>
    <h1>${one ? 'Un paso más' : 'Elige un camino'}</h1>
    <p class="muted">${one ? 'Tu ser ha atrapado suficientes links para cambiar.' : 'Elige una. La otra puede volver a aparecer más adelante.'}</p>
    <div class="choices n${opts.length}">${opts.map((e) => `<button class="choice" data-e="${e.id}">
      <div class="ic">${e.icon}</div><div class="t">${e.name}</div><div class="d">${e.text}</div></button>`).join('')}</div>
    <div class="m-actions"><button class="m-btn primary" id="evo-go" disabled>${one ? 'Continuar' : 'Elige una opción'}</button></div>`;
  modalEl.classList.remove('hidden');
  // Dos pasos para no elegir sin querer: primero marcas una opción, luego «Continuar».
  // Y durante el primer medio segundo, los clics no cuentan (por si venías clicando).
  const opened = now();
  let chosen = null;
  const go = modalBox.querySelector('#evo-go');
  modalBox.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => {
    if (now() - opened < 500) return;
    chosen = b.dataset.e;
    modalBox.querySelectorAll('[data-e]').forEach((x) => x.classList.toggle('sel', x === b));
    go.disabled = false;
    go.textContent = 'Continuar';
  }));
  go.onclick = () => { if (chosen && now() - opened > 500) pickEvo(chosen); };
}
function pickEvo(id) {
  const e = EVO[id];
  S.up[id] = true;
  e.buy();
  nextEvo();
  closeModal();
}

// ---------- Grasa (etapa 0): un anillo alrededor de tus cadenas ----------
const RING = 80;
function ringSlot(i) {
  const c = center();
  const a = (i / RING) * TAU - Math.PI / 2;
  return { x: c.x + Math.cos(a) * S.ringR, y: c.y + Math.sin(a) * S.ringR, a };
}
function catchFat(L, dur) {
  L.taken = true;
  if (S.stage === 0) {
    S.flyers.push({ x: L.x, y: L.y, fat: true, slot: S.fat + S.fatPending++, t: 0, dur });
  } else {
    const cell = nextCell();
    if (cell) S.flyers.push({ x: L.x, y: L.y, fat: true, cell, t: 0, dur });
  }
}

// ---------- Cadenas ----------
const folded = (s) => S.up.plegar && s.beads.length >= 4 && !s.parasite;
function visibleTail(s) {
  if (!s.beads.length) return null;
  return folded(s) ? s.beads[Math.ceil(s.beads.length / 2) - 1] : s.beads[s.beads.length - 1];
}

// Atrapar links de la sopa (etapa 0).
function grab(strand, count, fromClick) {
  let got = 0;
  for (let i = 0; i < count; i++) {
    const tail = visibleTail(strand);
    let best = -1, bd = Infinity;
    S.soup.forEach((p, j) => {
      if (p.taken) return;
      const d = Math.hypot(p.x - tail.x, p.y - tail.y);
      if (d < bd) { bd = d; best = j; }
    });
    if (best < 0) {
      if (S.vent < 0.05) break; // fuente apagada: no sube nada
      S.flyers.push({ x: rand(W * 0.15, W * 0.85), y: H + 10, k: Math.floor(rand(0, 4)), s: strand, t: 0, dur: fromClick ? 0.45 : 0.9 });
      got++;
      continue;
    }
    const p = S.soup[best];
    p.taken = true;
    S.flyers.push({ x: p.x, y: p.y, k: p.k, s: strand, t: 0, dur: fromClick ? 0.28 : 0.6 });
    got++;
  }
  return got;
}

function attach(f) {
  const s = f.s;
  S.total++;
  if (!s || !allStrands().includes(s)) { S.bank++; return; }
  if (S.stage === 1 && s.ks.length >= S.copyAt) {
    // La cadena ya está completa: se copia si cabe, si no el link se guarda.
    if (s.cell && s.cell.strands.filter((x) => !x.parasite).length < 5) split(s);
    else { S.bank++; return; }
  }
  if (S.stage === 0 && S.copyAt && s.ks.length >= S.copyAt && S.strands.length >= 20) { S.bank++; return; } // sin sitio: a la reserva
  if (S.stage === 0 && !S.copyAt && s.ks.length >= 70) {
    // Sin saber copiarse, no puede alargarse más: el link se guarda.
    S.bank++;
    if (!S.seenTooLong) { S.seenTooLong = true; say('La cadena no puede crecer más', 'para seguir, tendrá que aprender a copiarse'); }
    return;
  }
  const tail = s.beads[s.beads.length - 1];
  s.ks.push(f.k);
  s.beads.push({ x: tail.x - Math.cos(s.ang) * s.seg, y: tail.y - Math.sin(s.ang) * s.seg });
  s.pulse = 1;
  if (S.stage === 0 && S.copyAt && s.ks.length >= S.copyAt && S.strands.length < 20) split(s);
}

// Copiarse: la cadena se parte en dos. A veces la copia sale con errores.
function split(s) {
  if (s.ks.length < 2) return;
  const half = Math.floor(s.ks.length / 2);
  const ks = s.ks.splice(half);
  const bs = s.beads.splice(half);
  let mult = s.mult;
  let hue = s.hue;
  let surprise = null;
  const r = Math.random();
  if (S.stage === 0 && r < 0.05 && !s.golden) { surprise = 'oro'; mult = 4; hue = '#ffd36b'; }
  else if (S.stage === 0 && r < 0.1) { surprise = 'rota'; hue = '#6b7280'; }
  const c = makeStrand(bs[0].x, bs[0].y, ks, mult, hue);
  c.golden = surprise === 'oro' || (s.golden && surprise !== 'rota');
  if (surprise === 'rota') c.defect = 6;
  c.beads = bs;
  c.seg = s.seg;
  c.cell = s.cell;
  c.ang = s.ang + Math.PI + rand(-0.6, 0.6);
  if (s.cell) s.cell.strands.push(c);
  else S.strands.push(c);
  burst(bs[0].x, bs[0].y, '#ffffff', 8);
  if (S.stage === 0) {
    pop(bs[0].x, bs[0].y - 20, surprise === 'oro' ? '✨ ¡copia dorada!' : surprise === 'rota' ? '💔 copia defectuosa' : '¡copia!', true);
    if (surprise === 'oro') {
      say('¡Una copia ha salido mejor que la original!', 'es dorada: atrapa links cuatro veces más rápido');
      life.step('✨', 'Mutación afortunada', S.time);
      unlockPill('errores');
    } else if (surprise === 'rota' && !S.seenDefect) {
      S.seenDefect = true;
      say('Una copia ha salido defectuosa', 'no funciona: se deshará en unos segundos');
      unlockPill('errores');
    }
    if (S.strands.length === 2) say('Ya sois dos', '');
  }
}

// ---------- Etapa 1: protocélulas ----------
const DIV = 30; // grasa para dividirse
function cellBaseR() {
  const n = Math.max(1, S.cells.length);
  const m = Math.min(W, H);
  return m * (n === 1 ? 0.2 : n === 2 ? 0.16 : n <= 4 ? 0.13 : 0.105);
}
function makeCell(x, y) {
  return { x, y, r: cellBaseR(), size: 0, strands: [], div: 0, axis: rand(0, Math.PI), acc: 0, parT: rand(20, 35), dying: 0, id: Math.random(), pulse: 0 };
}
function nearestCell(x, y) {
  let best = null, bd = Infinity;
  for (const c of S.cells) {
    if (c.dying) continue;
    const d = Math.hypot(c.x - x, c.y - y) - c.r;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
// La protocélula que se dividirá la próxima vez (va por turnos).
S.nextIdx = 0;
S.fatPool = 0;
function nextCell() {
  const alive = S.cells.filter((k) => !k.dying);
  if (!alive.length) return null;
  return alive[S.nextIdx % alive.length];
}
const parasitesOf = (c) => c.strands.filter((s) => s.parasite).length;
function inflow(c) {
  let r = S.up.poros ? 3 : 0.9;
  if (S.up.canales) r *= 2;
  if (S.fork === 'fuente') r *= 3;
  r *= 1 + 0.5 * c.strands.filter((x) => x.golden).length;
  r *= Math.max(0, 1 - 0.2 * parasitesOf(c));
  return r * (S.rescued ? Math.max(S.vent, 0.5) : S.vent);
}
// Mete un link en una protocélula: cruza la membrana y va a una de sus cadenas.
function feed(c, fromClick) {
  const own = c.strands.filter((s) => !s.parasite);
  // Los parásitos también se llevan su parte.
  const pool = Math.random() < 0.2 * parasitesOf(c) ? c.strands.filter((s) => s.parasite) : own;
  const s = pool[Math.floor(Math.random() * pool.length)] || own[0];
  const a = rand(0, TAU);
  const d = c.r + (fromClick ? rand(60, 140) : 30);
  S.flyers.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, k: Math.floor(rand(0, 4)), s, t: 0, dur: fromClick ? 0.35 : 0.8 });
}

function startStage1() {
  S.stage = 1;
  S.fat = 0;
  S.fatPending = 0;
  S.copyAt = 14;
  S.cells = [];
  const c = makeCell(center().x, center().y);
  S.cells.push(c);
  // Dentro caben pocas cadenas: las más largas entran, el resto se guarda como links.
  const keep = [...S.strands].sort((a, b) => b.ks.length - a.ks.length).slice(0, 4);
  for (const s of S.strands) if (!keep.includes(s)) S.bank += s.ks.length;
  for (const s of keep) {
    while (s.ks.length > S.copyAt) { s.ks.pop(); s.beads.pop(); S.bank++; }
    s.cell = c;
    s.seg = 11;
    s.beads.forEach((b, i) => { b.x = c.x + rand(-30, 30) - i * s.seg; b.y = c.y + rand(-30, 30); });
    c.strands.push(s);
  }
  S.strands = [];
  S.lipids = [];
  S.forced = ['poros'];
  S.evoFrom = S.total;
  S.evoAt = S.total + 60;
  life.step('🫧', 'Protocélula', S.time);
  unlockPill('szostak');
  say('Tu casa', 'la comida entra con dificultad… y tienes que crecer');
}

function divide(c) {
  const ang = c.axis;
  const off = c.r * 0.6;
  const n = makeCell(c.x + Math.cos(ang) * off, c.y + Math.sin(ang) * off);
  c.x -= Math.cos(ang) * off;
  c.y -= Math.sin(ang) * off;
  // Reparto de cadenas (y parásitos) entre las dos.
  const own = c.strands.filter((s) => !s.parasite);
  if (own.length === 1) split(own[0]);
  const list = [...c.strands];
  c.strands = [];
  list.forEach((s, i) => {
    const to = i % 2 ? n : c;
    s.cell = to;
    to.strands.push(s);
  });
  if (!c.strands.some((s) => !s.parasite)) { const s = n.strands.find((x) => !x.parasite); if (s) { n.strands.splice(n.strands.indexOf(s), 1); s.cell = c; c.strands.push(s); } }
  if (!n.strands.some((s) => !s.parasite)) { const s = c.strands.find((x) => !x.parasite && c.strands.filter((y) => !y.parasite).length > 1); if (s) { c.strands.splice(c.strands.indexOf(s), 1); s.cell = n; n.strands.push(s); } }
  c.div = 0;
  S.nextIdx++;
  c.axis = rand(0, Math.PI);
  S.cells.push(n);
  S.divisions++;
  burst(c.x, c.y, '#ffe9a8', 26);
  if (S.divisions === 1) {
    say('¡Te has dividido!', 'cada mitad se lleva parte de tus cadenas');
    life.step('➗', 'Primera división', S.time);
    unlockPill('division');
  }
}

function spawnParasite(c) {
  const ks = Array.from({ length: Math.floor(rand(3, 6)) }, () => Math.floor(rand(0, 4)));
  const p = makeStrand(c.x + rand(-20, 20), c.y + rand(-20, 20), ks);
  p.parasite = true;
  p.cell = c;
  p.seg = 9;
  p.repT = rand(14, 22);
  c.strands.push(p);
  if (!S.seenParasite) {
    S.seenParasite = true;
    life.step('🦠', 'Aparecen parásitos', S.time);
    unlockPill('parasitos');
    openModal(
      `<div class="m-ic">🦠</div><h1>Algo se ha colado</h1>
       <p>Una cadena extraña, roja y con pinchos, ha entrado en una de tus protocélulas.</p>
       <p>Se copia usando <b>tus</b> links y no hace nada útil: es un <b>parásito</b>.</p>
       <p><b>Tócalo para romperlo.</b></p>`,
      [['Entendido', () => {}, true]],
      'parasite',
    );
  }
}

// ---------- Ventanas (con director: nunca una encima de otra) ----------
const queue = [];
const modalOpen = () => !modalEl.classList.contains('hidden');
S.lastNovelty = 0;
function present(fn) {
  if (modalOpen()) queue.push(fn);
  else fn();
}
function openModal(html, buttons, cls = '') {
  if (modalOpen()) { queue.push(() => openModal(html, buttons, cls)); return; }
  S.paused = true;
  S.lastNovelty = S.time;
  modalBox.className = cls;
  modalBox.innerHTML = html + '<div class="m-actions"></div>';
  const box = modalBox.querySelector('.m-actions');
  for (const [label, fn, primary] of buttons) {
    const b = document.createElement('button');
    b.className = primary ? 'm-btn primary' : 'm-btn';
    b.textContent = label;
    b.onclick = () => { closeModal(); fn(); };
    box.append(b);
  }
  modalEl.classList.remove('hidden');
}
function closeModal() {
  modalEl.classList.add('hidden');
  if (!S.over) S.paused = false;
  S.lastNovelty = S.time;
  // Lo siguiente, con un respiro.
  if (queue.length) setTimeout(() => { if (!modalOpen() && queue.length) queue.shift()(); }, 1200);
}

function intro() {
  openModal(
    `<div class="m-intro"><p class="m-big">Hace 4.000 millones de años…</p>
     <p>en el fondo del mar, junto a una fuente caliente.</p>
     <p class="m-you">Eres una simple cadena de ARN.</p></div>`,
    [['Empezar', () => { say('Haz clic', 'para atrapar links'); setTimeout(() => unlockPill('arn'), 12000); }, true]],
    'intro',
  );
}

function bubbleDone() {
  if (S.stage !== 0 || S.over) return;
  openModal(
    `<div class="m-ic">🫧</div><h1>Una burbuja</h1>
     <p>Tus cadenas han quedado encerradas en una burbuja de grasa: una <b>protocélula</b>.</p>
     <p>Dentro están protegidas… pero la comida entra con dificultad.</p>
     <div class="roles"><div>🧬 <b>Links</b>: tus cadenas los usan para copiarse y para mejorar. Los parásitos te los roban.</div>
     <div>🧈 <b>Grasa</b>: es tu cuerpo. Te hace crecer y dividirte.</div></div>`,
    [['Continuar', startStage1, true]],
  );
}

function forkChoice() {
  if (modalOpen()) { queue.push(forkChoice); return; }
  S.paused = true;
  S.lastNovelty = S.time;
  modalBox.className = 'fork';
  modalBox.innerHTML = `<h1>¿Cómo vas a vivir?</h1>
    <p>Tus protocélulas se multiplican. Es hora de elegir un camino.</p>
    <div class="choices">
      <button class="choice" data-c="fuente"><div class="ic">🔥</div><div class="t">Vivir pegada a la fuente</div>
        <div class="d">Te quedas junto al calor. Todo va el triple de rápido… mientras dure la fuente.</div></button>
      <button class="choice" data-c="grasa"><div class="ic">🧈</div><div class="t">Fabricar tu propia grasa</div>
        <div class="d">Una de tus cadenas aprende a fabricar grasa. Creces y te divides sin depender de lo que flota.</div></button>
    </div>`;
  modalEl.classList.remove('hidden');
  modalBox.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { closeModal(); choose(b.dataset.c); }));
}
function choose(c) {
  S.fork = c;
  S.forkTime = S.time;
  if (c === 'fuente') {
    life.step('🔥', 'Elige vivir pegada a la fuente', S.time);
    say('Junto al calor', 'todo va el triple de rápido');
  } else {
    life.step('🧈', 'Elige fabricar su propia grasa', S.time);
    say('Fabricas tu propia grasa', 'ya no dependes de lo que flota');
  }
}

function extinction(cause, what, tip) {
  S.over = true;
  life.end('extincion', cause, S.time);
  queue.length = 0;
  modalEl.classList.add('hidden');
  openModal(
    `<div class="m-ic">✝</div><h1 class="bad">Te has extinguido</h1>
     <div class="why"><p><b>Qué pasó:</b> ${what}</p><p><b>Pista:</b> ${tip}</p></div>
     <p class="muted">No has superado la selección natural. Ha quedado escrito en el Libro de la vida.</p>`,
    [['Ver el Libro de la vida', () => showBook(true)], ['Empezar de nuevo', () => location.reload(), true]],
  );
}

function toBeContinued() {
  S.over = true;
  queue.length = 0;
  modalEl.classList.add('hidden');
  const text = 'Superó la primera selección natural. Continuará…';
  life.end('continua', text, S.time);
  openModal(
    `<div class="m-ic">🌱</div><h1 class="good">Has sobrevivido</h1>
     <p>${S.rescued ? 'Aprendiste a fabricar tu propia grasa justo a tiempo' : 'Fabricar tu propia grasa te ha hecho independiente'}: tus protocélulas crecen y se dividen solas.</p>
     <p>Aquí acaba, de momento. Próximamente: <b>las primeras proteínas</b>.</p>`,
    [['Ver el Libro de la vida', () => showBook(true)], ['Empezar de nuevo', () => location.reload(), true]],
  );
}

function showBook(afterEnd) {
  S.paused = true;
  life.flush(S.time);
  modalBox.className = 'book';
  modalBox.innerHTML = `<h1>📖 Libro de la vida</h1><div class="runs">${bookHtml(life.run.date)}</div><div class="m-actions"></div>`;
  const b = document.createElement('button');
  b.className = 'm-btn primary';
  b.textContent = afterEnd ? 'Empezar de nuevo' : 'Volver';
  b.onclick = () => {
    if (afterEnd) return location.reload();
    closeModal();
  };
  modalBox.querySelector('.m-actions').append(b);
  modalEl.classList.remove('hidden');
}
document.getElementById('book-btn').addEventListener('click', () => showBook(false));

// Píldoras de información: se desbloquean con lo que va pasando. El «?» brilla cuando hay una nueva.
S.pills = [];
S.pillIdx = 0;
const learnBtn = document.getElementById('learn-btn');
function unlockPill(id) {
  if (!PILLS[id] || S.pills.includes(id)) return;
  S.pills.push(id);
  S.pillIdx = S.pills.length - 1;
  learnBtn.classList.add('new');
}
function showLesson() {
  if (!S.pills.length) unlockPill('arn');
  learnBtn.classList.remove('new');
  S.paused = true;
  const draw = () => {
    const P = PILLS[S.pills[S.pillIdx]];
    const many = S.pills.length > 1;
    modalBox.className = 'lesson';
    modalBox.innerHTML = `<div class="m-ic">${P.icon}</div><h1>${P.title}</h1><p>${P.text}</p>
      ${many ? `<div class="pill-nav"><button data-d="-1" ${S.pillIdx === 0 ? 'disabled' : ''}>‹</button><span>${S.pillIdx + 1} / ${S.pills.length}</span><button data-d="1" ${S.pillIdx === S.pills.length - 1 ? 'disabled' : ''}>›</button></div>` : ''}
      <div class="m-actions"></div>`;
    modalBox.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { S.pillIdx += Number(b.dataset.d); draw(); }));
    const b = document.createElement('button');
    b.className = 'm-btn primary';
    b.textContent = 'Volver al juego';
    b.onclick = closeModal;
    modalBox.querySelector('.m-actions').append(b);
  };
  draw();
  modalEl.classList.remove('hidden');
}
document.getElementById('learn-btn').addEventListener('click', showLesson);

// ---------- Clic ----------
cv.addEventListener('pointerdown', (e) => {
  if (S.paused) return;
  S.lastCanvasClick = now();
  const x = e.clientX, y = e.clientY;
  // ¿Una chispa?
  const sp = S.sparks.find((k) => Math.hypot(k.x - x, k.y - y) < 38);
  if (sp) { catchSpark(sp, x, y); return; }
  // ¿Grasa?
  if (S.fatOn) {
    const L = S.lipids.find((l) => !l.taken && Math.hypot(l.x - x, l.y - y) < 34);
    if (L) { catchFat(L, 0.5); pop(x, y - 10, '+1 grasa'); return; }
  }
  if (S.stage === 0) {
    if (S.done) return;
    let best = null, bd = Infinity;
    for (const s of S.strands) for (const b of s.beads) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) return;
    S.clicks++;
    best.pulse = 1;
    const got = grab(best, S.grab, true);
    if (got) pop(x, y - 10, `+${got}`);
    return;
  }
  // Etapa 1: ¿un parásito?
  for (const c of S.cells) for (const s of c.strands) {
    if (!s.parasite) continue;
    if (s.beads.some((b) => Math.hypot(b.x - x, b.y - y) < 20)) {
      c.strands.splice(c.strands.indexOf(s), 1);
      for (const b of s.beads) burst(b.x, b.y, '#b3a1c9', 3);
      pop(x, y - 10, '¡parásito roto!');
      return;
    }
  }
  // ¿Una protocélula?
  const c = S.cells.find((k) => !k.dying && Math.hypot(k.x - x, k.y - y) < k.r + 10);
  if (!c || S.vent < 0.05) return;
  S.clicks++;
  c.pulse = 1;
  for (let i = 0; i < S.grab; i++) feed(c, true);
  S.fatPool += S.clickFat; // al abrazar el agua también atrapa algo de grasa
  pop(x, y - 10, `+${S.grab}`);
});

// ---------- Chispas: algo brillante sube de la fuente de vez en cuando ----------
S.sparks = [];
S.sparkT = 35;
function catchSpark(sp, x, y) {
  S.sparks.splice(S.sparks.indexOf(sp), 1);
  const n = Math.max(40, Math.round(S.rate * 25));
  S.bank += n;
  S.total += n;
  let txt = `¡Chispa! +${fmt(n)} links`;
  if (S.stage === 1) {
    S.fatPool += 10;
    txt += ' · +10 grasa';
  }
  burst(sp.x, sp.y, '#fff3b0', 30);
  pop(x, y - 14, txt);
  if (!S.seenSparkCatch) { S.seenSparkCatch = true; life.step('✨', 'Atrapa una chispa', S.time); }
}
function updateSparks(dt) {
  if (S.up.plegar && !S.over && S.vent > 0.2) {
    S.sparkT -= dt;
    if (S.sparkT <= 0) {
      S.sparkT = rand(45, 75);
      S.sparks.push({ x: W / 2 + rand(-120, 120), y: H + 10, vy: -rand(38, 50), ph: rand(0, TAU), life: 11 });
      if (!S.seenSpark) { S.seenSpark = true; say('Algo brilla junto a la fuente', 'atrápalo antes de que se escape'); }
    }
  }
  for (const k of S.sparks) { k.ph += dt; k.life -= dt; k.y += k.vy * dt; k.x += Math.sin(k.ph * 1.3) * 30 * dt; }
  S.sparks = S.sparks.filter((k) => k.life > 0 && k.y > -40);
}
function drawSparks() {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const k of S.sparks) {
    const pulse = 1 + 0.25 * Math.sin(k.ph * 8);
    const r = 16 * pulse;
    const grd = g.createRadialGradient(k.x, k.y, 0, k.x, k.y, r * 2.4);
    grd.addColorStop(0, 'rgba(255, 250, 220, 1)');
    grd.addColorStop(0.3, 'rgba(255, 220, 120, .7)');
    grd.addColorStop(1, 'rgba(255, 200, 80, 0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(k.x, k.y, r * 2.4, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255, 255, 240, .9)';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + k.ph;
      g.moveTo(k.x + Math.cos(a) * 4, k.y + Math.sin(a) * 4);
      g.lineTo(k.x + Math.cos(a) * r * 1.3, k.y + Math.sin(a) * r * 1.3);
    }
    g.stroke();
  }
  g.restore();
}

// ---------- Efectos ----------
function burst(x, y, col, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), v = rand(30, 110);
    S.bursts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 0.8), col });
  }
}
function pop(x, y, text, small) {
  const el = document.createElement('div');
  el.className = 'pop' + (small ? ' small' : '');
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  ui.append(el);
  setTimeout(() => el.remove(), 900);
}
let captionTimer = 0;
function say(text, sub) {
  caption.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
  caption.classList.add('on');
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => caption.classList.remove('on'), 4500);
}

// ---------- Interfaz junto a tu ser ----------
const counter = document.createElement('div');
counter.className = 'counter';
ui.append(counter);

// Zona que ocupa tu ser (para colocar el contador justo debajo).
function body() {
  const c = center();
  if (S.stage === 0) return { x: c.x, y: c.y, rx: S.ringR || Math.min(W, H) * 0.25, bottom: c.y + (S.ringR || 200) };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const k of S.cells) { x0 = Math.min(x0, k.x - k.r); x1 = Math.max(x1, k.x + k.r); y0 = Math.min(y0, k.y - k.r); y1 = Math.max(y1, k.y + k.r); }
  if (!S.cells.length) return { x: c.x, y: c.y, rx: 100, bottom: c.y + 100 };
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0) / 2, bottom: y1 };
}

function paintUi() {
  const bd = body();
  const stats = [`<span><b>${fmt(links())}</b> links</span>`];
  if (S.stage === 0) {
    if (S.fatOn) stats.push(`<span><b>${S.fat}</b> grasa</span>`);
    if (S.strands.length > 1) {
      const gold = S.strands.filter((x) => x.golden).length;
      stats.push(`<span><b>${S.strands.length}</b> copias${gold ? ` <em>(${gold} doradas)</em>` : ''}</span>`);
    }
  } else {
    stats.push(`<span><b>${Math.floor(S.fatPool)}</b> grasa</span>`);
    stats.push(`<span><b>${S.cells.length}</b> ${S.cells.length === 1 ? 'protocélula' : 'protocélulas'}</span>`);
  }
  const rate = S.rate >= 0.1 ? `<div class="rate">+${S.rate < 100 ? S.rate.toFixed(1).replace('.', ',') : fmt(S.rate)} links/s</div>` : '';
  const k = Math.max(0, Math.min(1, (S.total - S.evoFrom) / Math.max(1, S.evoAt - S.evoFrom)));
  const evo = S.over || (S.stage === 0 && S.done) ? '' : `<div class="evo"><div class="bar"><i style="width:${(k * 100).toFixed(1)}%"></i></div>
    <span>Próxima evolución · ${fmt(S.total - S.evoFrom)}/${fmt(S.evoAt - S.evoFrom)} links</span></div>`;
  const goal = goalText();
  counter.innerHTML = `<div class="stats">${stats.join('<i>·</i>')}</div>${rate}${evo}${goal ? `<div class="goal">${goal}</div>` : ''}`;
  // Arriba, en el centro: así no tapa ni a tu ser ni la fuente.
  counter.style.left = `${W / 2}px`;
  counter.style.top = '12px';
}

// El objetivo de cada momento, siempre visible bajo el contador.
function goalText() {
  if (S.over) return '';
  if (S.stage === 0) {
    if (S.fatOn && !S.done) return `🧈 Rodéate de grasa: ${S.fat}/${RING}`;
    return '';
  }
  const p = S.cells.reduce((a, c) => a + parasitesOf(c), 0);
  if (p) return `🦠 Toca los parásitos para romperlos (${p})`;
  if (S.rescueOffered && S.fork === 'fuente') return '🛟 ¡Llena la barra antes de que se apague la fuente!';
  if (S.fork === 'grasa') return '🧈 Fabricas tu propia grasa: creces sola';
  if (S.fork === 'fuente') return '🔥 Vives pegada a la fuente';
  return `🧈 ${S.divCost} de grasa para dividirte (${Math.floor(S.fatPool)}/${S.divCost}) · protocélulas ${S.cells.length}/3`;
}

// ---------- Simulación ----------
function spawnLetter(fromVent) {
  const x = fromVent ? rand(W * 0.1, W * 0.9) : rand(0, W);
  const y = fromVent ? H + 10 : rand(0, H);
  S.soup.push({ x, y, vx: rand(-15, 15), vy: fromVent ? rand(-60, -25) : rand(-8, 8), k: Math.floor(rand(0, 4)), ph: rand(0, TAU) });
}

function moveStrand(s, c, R, speed, dt, others) {
  const h = s.beads[0];
  s.turn += rand(-1, 1) * dt * 2;
  s.turn *= 0.98;
  s.ang += s.turn * dt;
  const dist = Math.hypot(c.x - h.x, c.y - h.y);
  let steer = dist > R ? 2.5 : 0;
  if (S.stage === 0) {
    // Cerca de un borde, gira antes de llegar.
    const edge = Math.min(h.x - 30, W - 30 - h.x, h.y - 150, H - 110 - h.y);
    if (edge < 140) steer = Math.max(steer, 5 * (1 - Math.max(0, edge) / 140) + 1.5);
    // Si el grueso de la cadena se ha alejado del centro, vuelve.
    const half = s.beads.slice(0, Math.ceil(s.beads.length / 2));
    const mx = half.reduce((a, b) => a + b.x, 0) / half.length;
    const my = half.reduce((a, b) => a + b.y, 0) / half.length;
    const far = Math.hypot(mx - c.x, my - c.y);
    if (far > R * 0.55) steer = Math.max(steer, 2);
    // Mientras está descolocada, nada más deprisa para volver.
    speed *= 1 + Math.min(1.5, Math.max(0, far - R * 0.4) / R);
  }
  if (steer) {
    let d = Math.atan2(c.y - h.y, c.x - h.x) - s.ang;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    s.ang += d * Math.min(1, dt * steer);
  }
  for (const o of others) {
    if (o === s) continue;
    const oh = o.beads[0];
    const d = Math.hypot(oh.x - h.x, oh.y - h.y);
    if (d < 34 && d > 0.1) { h.x -= ((oh.x - h.x) / d) * 18 * dt; h.y -= ((oh.y - h.y) / d) * 18 * dt; }
  }
  h.x += Math.cos(s.ang) * speed * dt;
  h.y += Math.sin(s.ang) * speed * dt;
  if (S.stage === 0) {
    const vis = folded(s) ? Math.ceil(s.beads.length / 2) : s.beads.length;
    const want = Math.max(7, Math.min(SEG, (R * 1.6) / Math.max(1, vis - 1)));
    s.seg += (want - s.seg) * Math.min(1, dt * 2);
  }
  // En la etapa 1, la cabeza no sale de su protocélula.
  if (S.stage === 1 && dist > R * 1.4) { h.x += (c.x - h.x) * 0.1; h.y += (c.y - h.y) * 0.1; }
  for (let i = 1; i < s.beads.length; i++) {
    const a = s.beads[i - 1], b = s.beads[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    b.x = a.x + (dx / d) * s.seg;
    b.y = a.y + (dy / d) * s.seg;
  }
  if (S.stage === 0) keepOnScreen(s, c, R, dt);
  s.pulse = Math.max(0, s.pulse - dt * 3);
}

// Que ninguna parte de la cadena se salga de la pantalla: lo que se aleja demasiado
// se curva suavemente hacia el centro, y nunca pasa de los bordes.
function keepOnScreen(s, c, R, dt) {
  const x0 = 30, x1 = W - 30, y0 = 150, y1 = H - 110;
  const soft = 90; // a menos de esto de un borde, empieza a empujar hacia dentro
  for (let i = 0; i < s.beads.length; i++) {
    const b = s.beads[i];
    const push = (dist) => (dist < soft ? ((soft - dist) / soft) ** 2 * 260 * dt : 0);
    b.x += push(b.x - x0) - push(x1 - b.x);
    b.y += push(b.y - y0) - push(y1 - b.y);
    // Último recurso, con margen: nunca fuera de la pantalla.
    b.x = Math.max(x0 - 20, Math.min(x1 + 20, b.x));
    b.y = Math.max(y0 - 40, Math.min(y1 + 40, b.y));
  }
}

function update(dt) {
  S.time += dt;
  updateSparks(dt);
  S.near += (S.nearTarget - S.near) * Math.min(1, dt * 0.5);
  // ¿Toca evolucionar?
  const holdEvo = S.over || (S.stage === 0 && S.done);
  if (!holdEvo && S.total >= S.evoAt && !modalOpen() && S.time - S.lastNovelty > 1.2) present(showEvolution);
  const c = center();

  // La fuente: si elegiste vivir pegada a ella… se apaga.
  if (S.fork === 'fuente') {
    const t = S.time - S.forkTime;
    if (t > 30 && !S.warn1) {
      S.warn1 = true;
      say('La fuente calienta menos que antes…', '');
      // Última oportunidad: la próxima evolución será el rescate, y llega pronto si te das prisa.
      S.rescueOffered = true;
      S.forced = ['rescate'];
      S.evoFrom = S.total;
      S.evoAt = S.total + Math.max(150, Math.round(S.rate * 14));
    }
    if (t > 50 && !S.warn2) { S.warn2 = true; say('La fuente se está apagando', ''); }
    if (t > 60) S.vent = Math.max(0, S.vent - dt / 8);
  }

  // Sopa de links.
  if (S.vent > 0.05 && S.soup.filter((p) => !p.taken).length < S.soupMax) {
    S.regenAcc += S.regen * S.vent * dt;
    while (S.regenAcc >= 1) { S.regenAcc--; spawnLetter(true); }
  }
  for (const p of S.soup) {
    p.ph += dt;
    p.vx += Math.sin(p.ph * 0.7) * 6 * dt;
    p.vy += Math.cos(p.ph * 0.5) * 4 * dt;
    p.vx *= 0.995; p.vy *= 0.99;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < -20) p.x = W + 20;
    if (p.x > W + 20) p.x = -20;
    if (p.y < -20) p.y = H + 20;
  }
  S.soup = S.soup.filter((p) => !p.taken);

  // Grasa flotando.
  if (!S.fatOn && S.up.copiar && S.strands.length >= 6) {
    S.fatOn = true;
    say('¿Qué son esas cosas amarillas que flotan?', 'tócalas');
    unlockPill('grasa');
  }
  const fatRate = (S.stage === 1 ? 2 : 2.2) * S.fatBoost * (S.fork === 'fuente' ? 2 : 1) * S.vent;
  if (S.fatOn && (S.stage === 1 || !S.done) && S.lipids.filter((l) => !l.taken).length < 12 && Math.random() < dt * fatRate) {
    S.lipids.push({ x: rand(0, W), y: H + 20, vx: rand(-10, 10), vy: -rand(38, 62) * (S.fatBoost > 1 ? 1.3 : 1), a: rand(0, TAU), va: rand(-1, 1) });
  }
  for (const l of S.lipids) { l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.va * dt; }
  S.lipids = S.lipids.filter((l) => !l.taken && l.y > -40);
  if (S.fatAuto && S.fatOn && Math.random() < S.fatAuto * dt) {
    const L = S.lipids.find((l) => !l.taken && l.y < H - 40);
    if (L) catchFat(L, 1.1);
  }

  if (S.stage === 0) {
    const R = Math.min(Math.min(W, H) * (S.done ? 0.12 : 0.22 + Math.min(0.12, S.strands.length * 0.01)), (H - 330) / 2);
    const wantRing = Math.min(R + Math.min(W, H) * 0.08, (H - 270) / 2);
    S.ringR = S.ringR ? S.ringR + (wantRing - S.ringR) * Math.min(1, dt * (S.done ? 1.2 : 0.5)) : wantRing;
    for (const s of [...S.strands]) {
      if (s.defect) {
        s.defect -= dt;
        if (s.defect <= 0 && S.strands.length > 1) {
          for (const b of s.beads) burst(b.x, b.y, '#6b7280', 2);
          S.strands.splice(S.strands.indexOf(s), 1);
          continue;
        }
      }
      moveStrand(s, c, R, S.done ? 10 : 16, dt, S.strands);
      if (S.auto && !S.done && !s.defect) {
        s.acc += S.auto * S.autoMult * s.mult * dt;
        while (s.acc >= 1) { s.acc--; grab(s, 1, false); }
      }
    }
    if (S.done) {
      S.bubble = Math.min(1, S.bubble + dt * 0.35);
      if (S.bubble >= 1 && !S.bubbleShown) { S.bubbleShown = true; setTimeout(bubbleDone, 600); }
    }
  } else {
    updateCells(dt);
  }

  // Lo que vuela: links hacia su cadena, grasa hacia el anillo o la protocélula.
  for (const f of S.flyers) {
    f.t += dt;
    let target;
    if (f.fat && S.stage === 0) target = ringSlot(f.slot);
    else if (f.fat) target = f.cell ? { x: f.cell.x, y: f.cell.y - f.cell.r } : center();
    else target = (f.s && visibleTail(f.s)) || center();
    const k = Math.min(1, f.t / f.dur);
    f.x += (target.x - f.x) * Math.min(1, k * 0.5 + dt * 8);
    f.y += (target.y - f.y) * Math.min(1, k * 0.5 + dt * 8);
    if (k >= 1) {
      f.done = true;
      if (f.fat && S.stage === 0) {
        S.fat++;
        S.fatPending--;
        burst(f.x, f.y, '#ffe9a8', 4);
        if (S.fat === 1) say('La grasa se queda alrededor', 'si la rodeas del todo…');
        if (S.fat >= RING && !S.done) { S.done = true; life.step('🫧', 'Burbuja de grasa', S.time); say('Una burbuja', ''); }
      } else if (f.fat) {
        S.fatPool++;
        if (f.cell && S.cells.includes(f.cell)) { f.cell.pulse = 1; burst(f.x, f.y, '#ffe9a8', 4); }
      } else attach(f);
    }
  }
  S.flyers = S.flyers.filter((f) => !f.done);

  for (const b of S.bursts) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.94; b.vy *= 0.94; b.life -= dt; }
  S.bursts = S.bursts.filter((b) => b.life > 0);

  const w = S.rateWin;
  w.t += dt;
  if (w.t >= 1.5) { S.rate = (S.total - w.from) / w.t; w.t = 0; w.from = S.total; }
  S.flushT = (S.flushT || 0) + dt;
  if (S.flushT > 5) { S.flushT = 0; life.flush(S.time); }
}

function updateCells(dt) {
  const n = S.cells.length;
  const c0 = center();
  const L = Math.min(W, H) * (n <= 2 ? 0.2 : 0.3);
  S.cells.forEach((k, i) => {
    // Colocación: en círculo alrededor del centro.
    const a = (i / Math.max(1, n)) * TAU - Math.PI / 2;
    const tx = n === 1 ? c0.x : c0.x + Math.cos(a) * L;
    const ty = n === 1 ? c0.y : c0.y + Math.sin(a) * L * 0.85;
    k.x += (tx - k.x) * Math.min(1, dt * 1.2);
    k.y += (ty - k.y) * Math.min(1, dt * 1.2);
    const grow = k === nextCell() ? Math.min(1, S.fatPool / S.divCost) : 0;
    const want = cellBaseR() * (1 + 0.45 * grow);
    k.r += (want - k.r) * Math.min(1, dt * 2);
    k.pulse = Math.max(0, k.pulse - dt * 2.5);

    if (k.dying) {
      k.dying += dt;
      return;
    }
    // Entrada de links por la membrana.
    k.acc += inflow(k) * dt;
    while (k.acc >= 1) { k.acc--; feed(k, false); }
    // Con la grasa propia, crece sola.
    if (S.fork === 'grasa') S.fatPool += dt * 0.9;
    // Dividirse: cuando el fondo común de grasa llega, se divide la que toca.
    if (k === nextCell() && S.fatPool >= S.divCost && !S.cells.some((x) => x.div) && n < 8) {
      S.fatPool -= S.divCost;
      k.div = 0.001;
    }
    if (k.div) {
      k.div += dt / 1.6;
      if (k.div >= 1) divide(k);
    }
    // Los parásitos solo se multiplican solos más adelante (a partir de 3 divisiones).
    if (S.divisions >= 3) {
      for (const s of k.strands.filter((x) => x.parasite)) {
        s.repT -= dt;
        if (s.repT <= 0 && parasitesOf(k) < 8) { s.repT = rand(16, 24); spawnParasite(k); }
      }
    }
    if (parasitesOf(k) >= 3 && !k.danger) {
      k.danger = true;
      if (!S.seenDanger) { S.seenDanger = true; say('¡Una protocélula está en peligro!', 'si junta 5 parásitos, morirá'); }
    }
    if (parasitesOf(k) < 3) k.danger = false;
    if (parasitesOf(k) >= 5) {
      k.dying = 0.001;
      k.cause = 'parasitos';
      say('Una protocélula ha muerto', 'los parásitos se la han comido por dentro');
    }
    // Sin fuente, se apagan.
    if (S.vent < 0.05 && S.fork === 'fuente') {
      k.starve = (k.starve || 0) + dt;
      if (k.starve > 3 + i * 2.5) { k.dying = 0.001; k.cause = 'fuente'; }
    }
    for (const s of k.strands) moveStrand(s, k, k.r * 0.45, s.parasite ? 22 : 12, dt, k.strands);
  });
  // Que no se monten unas encima de otras.
  for (let i = 0; i < S.cells.length; i++) {
    for (let j = i + 1; j < S.cells.length; j++) {
      const a = S.cells[i], c = S.cells[j];
      const dx = c.x - a.x, dy = c.y - a.y;
      const d = Math.hypot(dx, dy) || 0.1;
      const min = (a.r + c.r) * (a.div || c.div ? 0.8 : 1.05);
      if (d < min) {
        const push = ((min - d) / d) * 0.5 * Math.min(1, dt * 6);
        a.x -= dx * push; a.y -= dy * push;
        c.x += dx * push; c.y += dy * push;
      }
    }
  }
  // Aparición de parásitos: el primero al poco de la primera división; luego, alguno suelto.
  if (S.divisions >= 1 && S.fork !== 'grasa' && !S.over) {
    if (S.parT === undefined) S.parT = 8;
    S.parT -= dt;
    if (S.parT <= 0 && !S.seenParasite && (modalOpen() || S.time - S.lastNovelty < 15)) S.parT = 2; // el primero, cuando haya calma
    if (S.parT <= 0) {
      S.parT = rand(40, 65) / (S.divisions >= 3 ? 1.6 : 1);
      const alive = S.cells.filter((x) => !x.dying);
      if (alive.length) spawnParasite(alive[Math.floor(Math.random() * alive.length)]);
    }
  }
  // Quitar las que ya han muerto.
  for (const k of S.cells.filter((x) => x.dying > 1.2)) {
    for (const s of k.strands) for (const b of s.beads) burst(b.x, b.y, '#7a8aa0', 1);
    S.cells.splice(S.cells.indexOf(k), 1);
  }
  if (!S.over && S.cells.length === 0) {
    if (S.fork === 'fuente') {
      extinction(
        'Dependía del calor de la fuente, y la fuente se apagó.',
        'elegiste vivir pegada a la fuente. Todo iba el triple de rápido… pero las fuentes hidrotermales no son eternas. Cuando se apagó, tus protocélulas no sabían vivir sin ella.',
        'no dependas de una sola cosa. Y si ves que algo se acaba, busca una salida a tiempo.',
      );
    } else {
      extinction(
        'Los parásitos invadieron todas sus protocélulas.',
        'los parásitos se fueron copiando a tu costa hasta llenar todas tus protocélulas.',
        'rómpelos en cuanto aparezcan, antes de que se multipliquen.',
      );
    }
    return;
  }
  // La primera decisión.
  if (!S.fork && !S.forkAsked && S.cells.length >= 3 && !S.over && !modalOpen() && S.time - S.lastNovelty > 6) {
    S.forkAsked = true;
    forkChoice();
  }
  // El camino bueno, de momento, termina aquí.
  if (S.fork === 'grasa' && !S.over && (S.time - S.forkTime > 50 || S.cells.length >= 8)) toBeContinued();
}

// ---------- Dibujo ----------
function draw() {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#04101d');
  bg.addColorStop(0.65, '#072235');
  bg.addColorStop(1, '#0c2c3a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const heat = (S.up.fuente ? 1 : 0.55) * (S.fork === 'fuente' ? 1.5 : 1) * S.vent;
  if (heat > 0.01) {
    const vent = g.createRadialGradient(W / 2, H + 40, 10, W / 2, H + 40, H * 0.75);
    vent.addColorStop(0, `rgba(255, 140, 70, ${Math.min(0.8, 0.55 * heat)})`);
    vent.addColorStop(0.3, `rgba(255, 90, 60, ${Math.min(0.3, 0.18 * heat)})`);
    vent.addColorStop(1, 'rgba(255, 90, 60, 0)');
    g.fillStyle = vent;
    g.fillRect(0, 0, W, H);
  }
  drawChimney();
  g.fillStyle = `rgba(200, 235, 255, ${0.12 * Math.max(0.2, S.vent)})`;
  for (let i = 0; i < 30; i++) {
    const x = W / 2 + Math.sin(i * 12.9) * W * 0.25 + Math.sin(S.time * 0.8 + i) * 10;
    const y = H - ((S.time * (20 + (i % 7) * 6) + i * 97) % (H + 40));
    g.beginPath();
    g.arc(x, y, 1.5 + (i % 3), 0, TAU);
    g.fill();
  }

  g.globalCompositeOperation = 'lighter';
  for (const p of S.soup) {
    const sp = SPR_SMALL[p.k];
    g.globalAlpha = 0.85;
    g.drawImage(sp, p.x - sp.width / 2, p.y - sp.height / 2);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  for (const l of S.lipids) drawLipid(l.x, l.y, l.a, 1);
  drawSparks();

  if (S.stage === 0) {
    if (S.bubble > 0) {
      const c = center();
      g.save();
      g.beginPath();
      g.arc(c.x, c.y, S.ringR - 6, 0, TAU);
      g.clip();
      for (const s of S.strands) drawStrand(s);
      g.restore();
    } else for (const s of S.strands) drawStrand(s);
  } else {
    for (const k of S.cells) drawCellBack(k);
    for (const k of S.cells) {
      g.globalAlpha = k.dying ? Math.max(0, 1 - k.dying) : 1;
      for (const s of k.strands) drawStrand(s);
      g.globalAlpha = 1;
    }
    for (const k of S.cells) drawCellFront(k);
  }

  g.globalCompositeOperation = 'lighter';
  for (const f of S.flyers) {
    if (f.fat) { g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(f.x, f.y, 6, 0, TAU); g.fill(); continue; }
    const sp = SPR[f.k];
    const sc = S.stage === 1 ? 0.7 : 1;
    g.drawImage(sp, f.x - (sp.width * sc) / 2, f.y - (sp.height * sc) / 2, sp.width * sc, sp.height * sc);
  }
  for (const b of S.bursts) {
    g.globalAlpha = Math.max(0, b.life);
    g.fillStyle = b.col;
    g.beginPath();
    g.arc(b.x, b.y, 2.5, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  if (S.stage === 0) {
    for (let i = 0; i < S.fat; i++) {
      const p = ringSlot(i);
      drawLipid(p.x + Math.cos(S.time + i) * 1.5, p.y + Math.sin(S.time * 1.3 + i) * 1.5, p.a + Math.PI / 2, 0.85, true);
    }
    if (S.bubble > 0) {
      const c = center();
      const R = S.ringR + 4;
      g.save();
      g.globalAlpha = Math.min(1, S.bubble * 2);
      const bub = g.createRadialGradient(c.x - R * 0.3, c.y - R * 0.35, R * 0.1, c.x, c.y, R);
      bub.addColorStop(0, 'rgba(255, 245, 210, .16)');
      bub.addColorStop(0.85, 'rgba(255, 220, 140, .06)');
      bub.addColorStop(1, 'rgba(255, 220, 140, .35)');
      g.fillStyle = bub;
      g.strokeStyle = 'rgba(255, 225, 150, .8)';
      g.lineWidth = 5;
      g.shadowColor = '#ffd27a';
      g.shadowBlur = 24;
      blobPath(c.x, c.y, R, 0);
      g.fill();
      g.stroke();
      g.restore();
    }
  }
}

// La fuente hidrotermal: una chimenea de roca en el fondo, con humo caliente.
// Al acercarte (mejora) se ve más grande y más cerca.
function drawChimney() {
  const sc = 0.75 + 0.45 * S.near;
  const bx = W / 2;
  const by = H + 30;
  const w = 230 * sc;
  const h = 150 * sc;
  const top = by - h;
  const heat = Math.max(0.05, S.vent);
  // Humo caliente que sube.
  g.save();
  for (let i = 0; i < 9; i++) {
    const t = (S.time * 0.25 + i / 9) % 1;
    const y = top - t * H * 0.45;
    const x = bx + Math.sin(S.time * 0.7 + i * 1.7) * 18 * t + (i % 3 - 1) * 10;
    const r = (14 + t * 60) * sc;
    g.globalAlpha = (1 - t) * 0.16 * heat;
    g.fillStyle = i % 2 ? '#3a3f47' : '#4a4038';
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  g.restore();
  // La roca.
  g.save();
  const rock = g.createLinearGradient(0, top, 0, by);
  rock.addColorStop(0, '#2a2420');
  rock.addColorStop(1, '#120f0e');
  g.fillStyle = rock;
  g.beginPath();
  g.moveTo(bx - w, by);
  g.lineTo(bx - w * 0.62, by - h * 0.35);
  g.lineTo(bx - w * 0.5, by - h * 0.42);
  g.lineTo(bx - w * 0.3, by - h * 0.78);
  g.lineTo(bx - w * 0.16, top);
  g.lineTo(bx + w * 0.14, top + 4);
  g.lineTo(bx + w * 0.28, by - h * 0.74);
  g.lineTo(bx + w * 0.48, by - h * 0.46);
  g.lineTo(bx + w * 0.66, by - h * 0.3);
  g.lineTo(bx + w, by);
  g.closePath();
  g.fill();
  // Borde iluminado por el calor.
  g.strokeStyle = `rgba(255, 130, 70, ${0.35 * heat})`;
  g.lineWidth = 2;
  g.stroke();
  // Boca de la chimenea, incandescente.
  const glow = g.createRadialGradient(bx, top + 4, 2, bx, top + 4, 40 * sc);
  glow.addColorStop(0, `rgba(255, 210, 140, ${0.95 * heat})`);
  glow.addColorStop(0.4, `rgba(255, 120, 60, ${0.6 * heat})`);
  glow.addColorStop(1, 'rgba(255, 80, 40, 0)');
  g.fillStyle = glow;
  g.beginPath();
  g.ellipse(bx, top + 4, 40 * sc, 16 * sc, 0, 0, TAU);
  g.fill();
  g.restore();
}

function drawLipid(x, y, a, sc, inward) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(sc, sc);
  g.shadowColor = '#ffe9a8';
  g.shadowBlur = 12;
  g.fillStyle = '#ffe9a8';
  g.beginPath();
  g.arc(0, inward ? -6 : 0, 6.5, 0, TAU);
  g.fill();
  g.strokeStyle = '#ffd27a';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  const y0 = inward ? -1 : 5;
  for (const o of [-2.8, 2.8]) {
    g.beginPath();
    g.moveTo(o, y0);
    g.quadraticCurveTo(o + Math.sin(S.time * 3.5 + o + x * 0.01) * 3, y0 + 8, o, y0 + 15);
    g.stroke();
  }
  g.restore();
}

function blobPath(x, y, r, seed, squeeze = 0, axis = 0) {
  g.beginPath();
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * TAU;
    let w = 1 + 0.035 * Math.sin(a * 4 + S.time * 1.4 + seed * 7) + 0.02 * Math.sin(a * 7 - S.time * 1.1);
    // Al dividirse se estrangula por la mitad (forma de cacahuete).
    if (squeeze) {
      const rel = a - axis;
      w *= 1 + squeeze * 0.55 * Math.cos(rel) ** 2 - squeeze * 0.45 * Math.sin(rel) ** 2;
    }
    const px = x + Math.cos(a) * r * w, py = y + Math.sin(a) * r * w;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.closePath();
}

function drawCellBack(k) {
  const alpha = k.dying ? Math.max(0, 1 - k.dying) : 1;
  const r = k.r * (1 + k.pulse * 0.04);
  const sq = k.div ? Math.sin(Math.min(1, k.div) * Math.PI * 0.5) : 0;
  g.save();
  g.globalAlpha = alpha;
  const grd = g.createRadialGradient(k.x - r * 0.35, k.y - r * 0.4, r * 0.1, k.x, k.y, r * 1.1);
  const starving = S.vent < 0.3 && S.fork === 'fuente';
  grd.addColorStop(0, starving ? 'rgba(200, 200, 210, .12)' : 'rgba(255, 245, 215, .16)');
  grd.addColorStop(1, starving ? 'rgba(120, 130, 150, .06)' : 'rgba(255, 215, 140, .08)');
  g.fillStyle = grd;
  blobPath(k.x, k.y, r, k.id, sq, k.axis);
  g.fill();
  g.restore();
}

function drawCellFront(k) {
  const alpha = k.dying ? Math.max(0, 1 - k.dying) : 1;
  const r = k.r * (1 + k.pulse * 0.04);
  const sq = k.div ? Math.sin(Math.min(1, k.div) * Math.PI * 0.5) : 0;
  const starving = S.vent < 0.3 && S.fork === 'fuente';
  g.save();
  g.globalAlpha = alpha;
  const danger = k.danger && Math.sin(S.time * 8) > -0.2;
  g.strokeStyle = starving ? 'rgba(170, 175, 190, .7)' : danger ? 'rgba(255, 90, 120, .9)' : 'rgba(255, 225, 150, .85)';
  g.lineWidth = 6;
  g.shadowColor = starving ? '#8890a0' : danger ? '#ff3d6a' : '#ffd27a';
  g.shadowBlur = 18;
  blobPath(k.x, k.y, r, k.id, sq, k.axis);
  g.stroke();
  // Las cabecitas de grasa de la membrana.
  g.shadowBlur = 0;
  g.fillStyle = starving ? 'rgba(200, 205, 215, .8)' : 'rgba(255, 240, 200, .9)';
  const np = S.up.poros ? (S.up.canales ? 8 : 5) : 0;
  const pores = Array.from({ length: np }, (_, i) => ((i / np) * TAU + k.id * 3) % TAU);
  const nearPore = (a) => pores.some((p) => Math.abs(Math.atan2(Math.sin(a - p), Math.cos(a - p))) < 0.09 * (130 / r));
  const count = Math.floor((TAU * r) / 13);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + S.time * 0.05;
    if (nearPore(a % TAU)) continue;
    const w = 1 + 0.035 * Math.sin(a * 4 + S.time * 1.4 + k.id * 7) + 0.02 * Math.sin(a * 7 - S.time * 1.1);
    let ww = w;
    if (sq) { const rel = a - k.axis; ww *= 1 + sq * 0.55 * Math.cos(rel) ** 2 - sq * 0.45 * Math.sin(rel) ** 2; }
    g.beginPath();
    g.arc(k.x + Math.cos(a) * r * ww, k.y + Math.sin(a) * r * ww, 2.6, 0, TAU);
    g.fill();
  }
  // Poros: dos proteínas que dejan un canal abierto en la membrana.
  for (const a of pores) {
    const w = 1 + 0.035 * Math.sin(a * 4 + S.time * 1.4 + k.id * 7) + 0.02 * Math.sin(a * 7 - S.time * 1.1);
    const px = k.x + Math.cos(a) * r * w, py = k.y + Math.sin(a) * r * w;
    const tx = -Math.sin(a), ty = Math.cos(a);
    const gap = S.up.canales ? 7 : 5;
    g.shadowColor = '#8fe9ff';
    g.shadowBlur = 10;
    g.fillStyle = 'rgba(160, 235, 255, .85)';
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.ellipse(px + tx * gap * sd, py + ty * gap * sd, 3, 6.5, a, 0, TAU);
      g.fill();
    }
    g.shadowBlur = 0;
  }
  g.restore();
}

function drawStrand(s) {
  if (folded(s)) return drawHelix(s);
  const bs = s.beads;
  if (!bs.length) return;
  const wig = (i) => Math.sin(S.time * (s.parasite ? 6 : 3) + i * 0.7 + s.id * 10) * 2.2;
  const col = s.parasite ? '#ff3d6a' : s.hue;
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.shadowColor = s.parasite ? '#ff6b8a' : col || '#9fe7ff';
  g.shadowBlur = (s.parasite ? 8 : 14) + s.pulse * 16;
  g.strokeStyle = col ? col + 'cc' : 'rgba(190, 240, 255, .85)';
  g.lineWidth = (s.parasite ? 3 : 4) + s.pulse * 2;
  g.beginPath();
  bs.forEach((b, i) => {
    const n = bs[Math.min(bs.length - 1, i + 1)];
    const ang = Math.atan2(n.y - b.y, n.x - b.x) + Math.PI / 2;
    const x = b.x + Math.cos(ang) * wig(i), y = b.y + Math.sin(ang) * wig(i);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  });
  g.stroke();
  g.restore();
  if (s.parasite) {
    for (const [i, b] of bs.entries()) {
      // Pinchos.
      g.strokeStyle = '#ff3d6a';
      g.lineWidth = 1.6;
      g.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + S.time * 2 + i;
        g.moveTo(b.x + Math.cos(a) * 3.5, b.y + Math.sin(a) * 3.5);
        g.lineTo(b.x + Math.cos(a) * 7.5, b.y + Math.sin(a) * 7.5);
      }
      g.stroke();
      g.fillStyle = '#3a0814';
      g.beginPath();
      g.arc(b.x, b.y, 4, 0, TAU);
      g.fill();
      g.strokeStyle = '#ff6b8a';
      g.lineWidth = 1.2;
      g.stroke();
    }
    return;
  }
  g.globalCompositeOperation = 'lighter';
  const scl = s.seg / SEG;
  bs.forEach((b, i) => {
    const sp = SPR[s.ks[i]];
    const sc = 1 + (i === bs.length - 1 ? s.pulse * 0.5 : 0);
    const w = sp.width * 0.62 * sc * scl;
    g.drawImage(sp, b.x - w / 2, b.y - w / 2, w, w);
  });
  g.globalCompositeOperation = 'source-over';
}

function drawHelix(s) {
  const n = s.beads.length;
  const m = Math.ceil(n / 2);
  const sp = s.beads.slice(0, m);
  const scl = s.seg / SEG;
  const amp = 9 * scl;
  const A = [], B = [];
  for (let j = 0; j < m; j++) {
    const P = sp[j];
    const Q = sp[Math.min(m - 1, j + 1)];
    const R0 = sp[Math.max(0, j - 1)];
    let tx = Q.x - R0.x, ty = Q.y - R0.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const th = j * 0.8 + S.time * 1.6 + s.id * 10;
    const o = Math.sin(th) * amp;
    A.push({ x: P.x - ty * o, y: P.y + tx * o, d: Math.cos(th) });
    B.push({ x: P.x + ty * o, y: P.y - tx * o });
  }
  const col = s.hue || '#9fe7ff';
  g.save();
  g.lineCap = 'round';
  g.lineWidth = 3 * scl;
  const ga = g.globalAlpha;
  for (let j = 0; j < m; j++) {
    const k1 = s.ks[j];
    const k2 = s.ks[n - 1 - j] ?? (k1 ^ 1);
    const mx = (A[j].x + B[j].x) / 2, my = (A[j].y + B[j].y) / 2;
    g.globalAlpha = ga * (0.55 + 0.35 * Math.abs(A[j].d));
    g.strokeStyle = LET[k1].col;
    g.beginPath(); g.moveTo(A[j].x, A[j].y); g.lineTo(mx, my); g.stroke();
    g.strokeStyle = LET[k2].col;
    g.beginPath(); g.moveTo(mx, my); g.lineTo(B[j].x, B[j].y); g.stroke();
  }
  g.globalAlpha = ga;
  g.shadowColor = col;
  g.shadowBlur = 12 + s.pulse * 16;
  g.strokeStyle = s.hue ? s.hue + 'dd' : 'rgba(200, 245, 255, .9)';
  g.lineWidth = (3.5 + s.pulse * 2) * Math.max(0.7, scl);
  g.lineJoin = 'round';
  for (const strand of [A, B]) {
    g.beginPath();
    strand.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.stroke();
  }
  g.beginPath();
  g.arc((A[0].x + B[0].x) / 2, (A[0].y + B[0].y) / 2, amp * 0.9, 0, TAU);
  g.stroke();
  g.restore();
  g.globalCompositeOperation = 'lighter';
  const tip = A[m - 1];
  const spr = SPR[s.ks[m - 1]];
  const w = spr.width * 0.62 * (1 + s.pulse * 0.6) * scl;
  g.drawImage(spr, tip.x - w / 2, tip.y - w / 2, w, w);
  g.globalCompositeOperation = 'source-over';
}

// ---------- Bucle ----------
function resize() {
  const dpr = Math.min(devicePixelRatio, 2);
  W = innerWidth;
  H = innerHeight;
  cv.width = W * dpr;
  cv.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();
S.strands.push(makeStrand(W / 2 + 15, H * 0.5, [0, 2, 1]));
for (let i = 0; i < 30; i++) spawnLetter(false);
intro();
addEventListener('beforeunload', () => life.flush(S.time));
window.origen = S;
// Para pruebas: borrar el Libro de la vida (y que esta partida no se vuelva a apuntar).
window.__resetBook = () => { life.flush = () => {}; try { localStorage.removeItem('origen-libro-v1'); } catch { /* nada */ } };

// Avance rápido para pruebas (no se usa al jugar): __ff(segundos, jugar, 'grasa' | 'fuente').
window.__ff = (sec, autoplay, fork = 'grasa', rescue = false) => {
  if (!modalEl.classList.contains('hidden') && !S.over) {
    if (S.stage === 0 && !S.done) closeModal();
  }
  for (let t = 0; t < sec; t += 1 / 30) {
    if (S.over) break;
    if (autoplay) {
      if (S.bubbleShown && S.stage === 0) { closeModal(); startStage1(); }
      if (!S.fork && S.stage === 1 && S.cells.length >= 3 && S.paused && modalBox.className === 'fork') { closeModal(); choose(fork); }
      if (S.paused && modalBox.className === 'parasite') closeModal();
      if (S.paused && modalBox.className === 'evo') { const b = modalBox.querySelector('[data-e]'); if (b) pickEvo(b.dataset.e); }
      if (S.paused && !S.over && modalOpen() && !['fork', 'intro', 'evo'].includes(modalBox.className) && S.stage === 1) closeModal();
      if (S.sparks.length && Math.random() < 0.05) catchSpark(S.sparks[0], 0, 0);
      if (S.stage === 0 && Math.random() < 0.15 && S.strands.length) { const s = S.strands[Math.floor(Math.random() * S.strands.length)]; grab(s, S.grab, true); }
      if (S.stage === 1 && Math.random() < 0.15 && S.cells.length) { const k = S.cells[Math.floor(Math.random() * S.cells.length)]; for (let i = 0; i < S.grab; i++) feed(k, true); }
      if (S.stage === 1 && Math.random() < 0.05) for (const k of S.cells) { const p = k.strands.find((x) => x.parasite); if (p) { k.strands.splice(k.strands.indexOf(p), 1); break; } }
      if (S.fatOn && Math.random() < 0.06) { const L = S.lipids.find((l) => !l.taken); if (L) catchFat(L, 0.5); }
      if (!rescue && S.forced && S.forced[0] === 'rescate') S.forced = ['nada'];
    }
    if (!S.paused) update(1 / 30);
  }
  return { time: Math.round(S.time), etapa: S.stage, links: links(), evo: S.evoN, cadenas: allStrands().length, celulas: S.cells.length, divisiones: S.divisions, fork: S.fork, over: S.over, up: Object.keys(S.up).join(',') };
};

let last = now();
let uiAcc = 0;
function loop(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!S.paused) update(dt);
  draw();
  uiAcc += dt;
  if (uiAcc > 1 / 30) { uiAcc = 0; paintUi(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

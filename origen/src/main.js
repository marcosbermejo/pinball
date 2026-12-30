// Origen — etapa 0: una cadena de ARN en la sopa primitiva.
//          etapa 1: la protocélula (una burbuja de grasa con tus cadenas dentro).
//          etapa 2: tu mejor protocélula fabrica proteínas → ADN (LUCA) o solo ARN (virus).
import { fmt } from './format.js';
import { startRun, bookHtml } from './book.js';
import { PILLS } from './lessons.js';

import { World } from './render3d.js';

const TAU = Math.PI * 2;
const cv = document.getElementById('c');
const ui = document.getElementById('ui');
const caption = document.getElementById('caption');
const modalEl = document.getElementById('modal');
const modalBox = document.getElementById('modal-box');
const rand = (a, b) => a + Math.random() * (b - a);
const now = () => performance.now();
const world = new World(cv);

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
  fx: [], // avisos para el motor 3D (copias, divisiones, parásitos rotos…)
  shape: null, // forma del plegado: 'muelle' | 'trenzada' | 'ramificada'
  // Etapa 2
  aminos: [], // aminoácidos flotando
  amino: 0, // aminoácidos que tienes
  prot: 0, // proteínas fabricadas
  prots: [], // proteínas: { job, broken }
  invaders: [], // parásitos que llegan de fuera
  err: 0, // errores al copiarte (0..1)
  dna: null, // 'adn' | 'arn'
  trans: null, // la cámara va hacia tu mejor protocélula
  ending: null, // { type: 'luca' | 'virus', t }
};
const life = startRun();
life.step('🧬', 'Una cadena de ARN', 0);

function makeStrand(ks, mult = 1) {
  return { ks: [...ks], acc: rand(0, 1), mult, pulse: 0, id: Math.random(), cell: null, parasite: false, golden: false, defect: 0 };
}
const allStrands = () => (S.stage === 0 ? S.strands : S.cells.flatMap((c) => c.strands));
const links = () => allStrands().reduce((a, s) => a + s.ks.length, 0) + S.bank;

// ---------- Evoluciones ----------
// Los links que atrapas llenan la barra de la próxima evolución. Al llenarse, el juego se para y eliges.
// Lo que no eliges vuelve a la bolsa y puede salir más adelante (las decisiones de destino van aparte).
const EVOS = [
  // Etapa 0
  {
    id: 'plegar', icon: '🌀', name: 'Plegarse', essential: true,
    text: 'La cadena se dobla, sus links se emparejan y forma una hélice que atrapa links ella sola.',
    req: () => S.stage === 0,
    buy: () => { S.auto = 0.45; say('Se ha doblado sobre sí misma', 'A con U, G con C… y ahora atrapa links sola'); life.step('🌀', 'Se pliega', S.time); unlockPill('ribozimas'); S.needShape = true; },
  },
  {
    id: 'copiar', icon: '👯', name: 'Copiarse', essential: true,
    text: 'Al llegar a 30 links, la cadena se partirá en dos. Cada copia atrapa links por su cuenta.',
    req: () => S.stage === 0 && S.up.plegar,
    buy: () => { S.copyAt = S.shape === 'muelle' ? 22 : 30; say('Ha aprendido a copiarse', 'cada copia atrapa links por su cuenta'); life.step('👯', 'Se copia', S.time); unlockPill('copia'); },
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
  // Etapa 2: cada evolución es un tipo de proteína con un trabajo que se ve
  {
    id: 'ribosoma', icon: '🧩', name: 'Protorribosoma', essential: true,
    text: 'Una de tus cadenas aprende a unir aminoácidos: fabrica proteínas que pescan más aminoácidos.',
    req: () => S.stage === 2 && !S.dna,
    buy: () => { S.ribo = true; S.jobs = ['pesca']; life.step('🧩', 'Fabrica su primera proteína', S.time); unlockPill('ribosoma'); },
  },
  {
    id: 'defensa', icon: '🛡️', name: 'Proteínas defensoras', text: 'Persiguen a los parásitos y los rompen.',
    req: () => S.stage === 2 && S.ribo && !S.dna,
    buy: () => addJob('defensa'),
  },
  {
    id: 'enzimas', icon: '⚗️', name: 'Enzimas', text: 'Fabrican aminoácidos dentro de ti.',
    req: () => S.stage === 2 && S.ribo && !S.dna,
    buy: () => { addJob('enzima'); unlockPill('enzimas'); },
  },
  {
    id: 'pared', icon: '🧱', name: 'Pared de proteínas', text: 'Se clavan en tu pared: los parásitos rebotan.',
    req: () => S.stage === 2 && S.ribo && !S.dna,
    buy: () => addJob('pared'),
  },
  {
    id: 'ribo2', icon: '⚡', name: 'Ribosoma rápido', text: 'Fabrica proteínas el doble de rápido.',
    req: () => S.stage === 2 && S.ribo && !S.dna,
    buy: () => { S.riboMult = (S.riboMult || 1) * 2; },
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
const SHAPE_AT = 30; // largo de tu cadena antes de preguntar cómo se pliega (antes de que se parta en copias)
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
// Lo que llena la barra: links (etapas 0 y 1) o aminoácidos (etapa 2).
const prog = () => (S.stage === 2 ? S.aTot : S.total);
const A_STEPS = [8, 60, 80, 95, 110, 125, 140, 155, 170]; // aminoácidos por evolución en la etapa 2
function nextEvo() {
  S.evoN++;
  S.evoFrom = prog();
  if (S.stage === 2) { S.e2 = (S.e2 || 0) + 1; S.evoAt = S.aTot + A_STEPS[Math.min(S.e2, A_STEPS.length - 1)]; return; }
  S.evoAt = S.total + Math.max(5, Math.min(evoNeed(S.evoN) - S.total, Math.max(60, S.rate * 22)));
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

// ---------- Grasa (etapa 0): una cáscara alrededor de tus cadenas ----------
const RING = 80;
function catchFat(L, dur) {
  L.taken = true;
  const from = { x: L.x, y: L.y, z: L.z };
  if (S.stage === 0) S.flyers.push({ fat: true, slot: S.fat + S.fatPending++, from, t: 0, dur });
  else {
    const cell = nextCell();
    if (cell) S.flyers.push({ fat: true, cell, from, t: 0, dur });
  }
}

// ---------- Cadenas ----------
// Atrapar links (etapa 0): vuelan desde la sopa hacia la punta de la cadena.
function grab(strand, count, fromClick) {
  if (S.vent < 0.05) return 0; // fuente apagada: no sube nada
  for (let i = 0; i < count; i++) S.flyers.push({ k: Math.floor(rand(0, 4)), s: strand, t: 0, dur: fromClick ? 0.45 : 0.9 });
  return count;
}

function attach(f) {
  const s = f.s;
  S.total++;
  if (!s || !allStrands().includes(s)) { S.bank++; return; }
  if (S.stage >= 1 && s.ks.length >= S.copyAt) {
    // La cadena ya está completa: se copia si cabe, si no el link se guarda.
    if (s.cell && s.cell.strands.filter((x) => !x.parasite).length < (S.stage === 2 ? 8 : 5)) split(s);
    else { S.bank++; return; }
  }
  if (S.stage === 0 && S.copyAt && s.ks.length >= S.copyAt && S.strands.length >= 20) { S.bank++; return; } // sin sitio: a la reserva
  if (S.stage === 0 && s.ks.length >= 200) { S.bank++; return; } // en pantalla no se alarga más, pero el link cuenta igual
  s.ks.push(f.k);
  s.pulse = 1;
  if (S.stage === 0 && S.copyAt && s.ks.length >= S.copyAt && S.strands.length < 20) split(s);
}

// Copiarse: la cadena se parte en dos. A veces la copia sale con errores.
function split(s) {
  if (s.ks.length < 2) return;
  const half = Math.floor(s.ks.length / 2);
  const ks = s.ks.splice(half);
  let mult = s.mult;
  let surprise = null;
  const r = Math.random();
  // La trenzada es más resistente: le salen la mitad de copias defectuosas.
  const brokenBand = S.shape === 'trenzada' ? 0.075 : 0.1;
  if (S.stage === 0 && r < 0.05 && !s.golden) { surprise = 'oro'; mult = 4; }
  else if (S.stage === 0 && r < brokenBand) surprise = 'rota';
  const c = makeStrand(ks, mult);
  c.golden = surprise === 'oro' || (s.golden && surprise !== 'rota');
  if (surprise === 'rota') c.defect = 6;
  c.cell = s.cell;
  if (s.cell) s.cell.strands.push(c);
  else S.strands.push(c);
  S.fx.push({ type: 'split', s: c, surprise });
  if (S.stage === 0) {
    const at = world.screenOf(s);
    pop(at.x, at.y - 40, surprise === 'oro' ? '✨ ¡copia dorada!' : surprise === 'rota' ? '💔 copia defectuosa' : '¡copia!', true);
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
function makeCell() {
  return { strands: [], div: 0, axis: rand(-0.6, 0.6), acc: 0, dying: 0, id: Math.random(), pulse: 0 };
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
  S.flyers.push({ k: Math.floor(rand(0, 4)), s, cell: c, t: 0, dur: fromClick ? 0.45 : 0.9 });
}

function startStage1() {
  S.stage = 1;
  S.fat = 0;
  S.fatPending = 0;
  S.copyAt = S.shape === 'muelle' ? 11 : 14;
  S.cells = [];
  const c = makeCell();
  S.cells.push(c);
  // Dentro caben pocas cadenas: las más largas entran, el resto se guarda como links.
  const keep = [...S.strands].sort((a, b) => b.ks.length - a.ks.length).slice(0, 4);
  for (const s of S.strands) if (!keep.includes(s)) S.bank += s.ks.length;
  for (const s of keep) {
    while (s.ks.length > S.copyAt) { s.ks.pop(); S.bank++; }
    s.cell = c;
    c.strands.push(s);
  }
  S.strands = [];
  S.lipids = [];
  S.forced = ['poros'];
  S.evoFrom = S.total;
  S.evoAt = S.total + 60;
  life.step('🫧', 'Protocélula', S.time);
  unlockPill('szostak');
  say('Tu casa', `tus ${RING} de grasa son ahora su pared; para dividirte necesitarás grasa nueva`);
}

function divide(c) {
  const n = makeCell();
  n.from = c; // en pantalla, nace donde estaba su madre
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
  c.axis = rand(-0.6, 0.6);
  S.cells.push(n);
  S.divisions++;
  S.fx.push({ type: 'divide', c });
  if (S.divisions === 1) {
    say('¡Te has dividido!', 'cada mitad se lleva parte de tus cadenas');
    life.step('➗', 'Primera división', S.time);
    unlockPill('division');
  }
}

function spawnParasite(c) {
  const ks = Array.from({ length: Math.floor(rand(3, 6)) }, () => Math.floor(rand(0, 4)));
  const p = makeStrand(ks);
  p.parasite = true;
  p.cell = c;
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

function resumeIntro() {
  const where = S.virusPlay ? 'tu virus' : ['una cadena de ARN', 'tus protocélulas', 'tu protocélula con proteínas'][S.stage];
  openModal(
    `<div class="m-intro"><p class="m-big">Tu partida te espera</p><p>Seguías con ${where}.</p></div>`,
    [['Empezar de nuevo', newGame], ['Continuar', () => {}, true]],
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

// ---------- Decisión de destino: la forma del plegado ----------
const MORPH = 2.6; // segundos que dura el cambio de forma
// Iconos dibujados de cada forma (describen la forma, no el destino).
const SVG = (d) => `<svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SHAPE_ICON = {
  muelle: SVG('<path d="M14 8c10-4 22 2 20 6s-20 2-20 6 22 2 20 6-20 2-20 6 22 2 20 6-10 6-20 4"/>'),
  trenzada: SVG('<path d="M18 6c0 6 12 8 12 14s-12 8-12 14 12 8 12 8"/><path d="M30 6c0 6-12 8-12 14s12 8 12 14-12 8-12 8"/>'),
  ramificada: SVG('<circle cx="24" cy="26" r="3.5"/><path d="M24 22.5V12m0 0-5-5m5 5 5-5M21 28l-9 7m0 0-1 7m1-7-7-1M27 28l9 7m0 0 1 7m-1-7 7-1"/>'),
};
const SHAPES = [
  { id: 'muelle', icon: '➰', svg: 'muelle', name: 'Muelle', now: 'Se copia antes: más copias, más deprisa.',
    real: 'Una hélice larga y flexible que se enrolla sobre sí misma.', path: 'Camino de la información' },
  { id: 'trenzada', icon: '🧶', svg: 'trenzada', name: 'Trenzada', now: 'Más resistente: menos copias defectuosas, y los parásitos le hacen menos daño.',
    real: 'Se retuerce sobre sí misma, como el ADN cuando es muy largo: compacta y dura.', path: 'Camino de la resistencia' },
  { id: 'ramificada', icon: '✳️', svg: 'ramificada', name: 'Ramificada', now: 'Hace varios trabajos a la vez: atrapa más links, y algo de grasa sola.',
    real: 'Varios brazos desde un nudo, como el ARN de transferencia: cada brazo, un trabajo.', path: 'Camino de la autosuficiencia' },
];
function shapeChoice() {
  if (modalOpen()) { queue.push(shapeChoice); return; }
  S.paused = true;
  S.lastNovelty = S.time;
  modalBox.className = 'shape';
  modalBox.innerHTML = `<div class="m-kicker">Decisión de destino</div><h1>¿Cómo se pliega tu cadena?</h1>
    <p class="muted">Su forma decidirá qué puede hacer… y en qué ser se convertirá. Esta elección es para siempre.</p>
    <div class="choices n3">${SHAPES.map((x) => `<button class="choice" data-sh="${x.id}">
      <div class="ic shape-ic">${SHAPE_ICON[x.svg]}</div><div class="p">${x.path}</div><div class="t">${x.name}</div>
      <div class="d">${x.now}</div><div class="d real">${x.real}</div></button>`).join('')}</div>
    <div class="m-actions"><button class="m-btn primary" id="shape-go" disabled>Elige una forma</button></div>`;
  modalEl.classList.remove('hidden');
  const opened = now();
  let chosen = null;
  const go = modalBox.querySelector('#shape-go');
  modalBox.querySelectorAll('[data-sh]').forEach((b) => (b.onclick = () => {
    if (now() - opened < 500) return;
    chosen = b.dataset.sh;
    modalBox.querySelectorAll('[data-sh]').forEach((x) => x.classList.toggle('sel', x === b));
    go.disabled = false;
    go.textContent = 'Continuar';
  }));
  go.onclick = () => { if (chosen) { closeModal(); chooseShape(chosen); } };
}
function chooseShape(id) {
  const x = SHAPES.find((y) => y.id === id);
  S.shape = id;
  S.morphDur = MORPH;
  S.morph = MORPH; // tu ser cambia de forma (animación); los clics esperan a que acabe
  if (id === 'muelle' && S.copyAt) S.copyAt = 22;
  if (id === 'ramificada') { S.autoMult *= 1.5; S.fatAuto = Math.max(S.fatAuto, 0.25); }
  life.step(x.icon, `Se pliega en forma de ${x.name.toLowerCase()}`, S.time);
  say(`Forma: ${x.name.toLowerCase()}`, x.path.toLowerCase());
  unlockPill('formas');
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
    [['Ver el Libro de la vida', () => showBook(true)], ['Empezar de nuevo', newGame, true]],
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
    if (afterEnd) return newGame();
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
  if (S.paused || S.morph > 0 || S.trans || S.ending) return;
  S.lastCanvasClick = now();
  const x = e.clientX, y = e.clientY;
  const hit = world.pick(x, y, S);
  if (!hit) return;
  if (hit.type === 'spark') { catchSpark(hit.ref, x, y); return; }
  if (hit.type === 'fat') { catchFat(hit.ref, 0.5); pop(x, y - 10, '+1 grasa'); return; }
  if (hit.type === 'amino') { catchAmino(hit.ref, 0.5); pop(x, y - 10, '+1'); return; }
  if (hit.type === 'host') { if (infect(hit.ref)) pop(x, y - 10, '¡dentro!'); return; }
  if (hit.type === 'invader') { S.invaders.splice(S.invaders.indexOf(hit.ref), 1); S.fx.push({ type: 'kill', mesh: hit.pos }); pop(x, y - 10, '¡parásito roto!'); return; }
  if (hit.type === 'parasite') {
    const { cell, p } = hit.ref;
    if (cell.strands.includes(p)) {
      cell.strands.splice(cell.strands.indexOf(p), 1);
      S.fx.push({ type: 'kill', mesh: hit.pos });
      pop(x, y - 10, '¡parásito roto!');
    }
    return;
  }
  if (hit.type === 'being' && S.stage === 0) {
    if (S.done) return;
    S.clicks++;
    hit.ref.pulse = 1;
    const got = grab(hit.ref, S.grab, true);
    if (got) pop(x, y - 10, `+${got}`);
    return;
  }
  if (hit.type === 'cell') {
    const c = hit.ref;
    if (S.stage === 2) { c.pulse = 1; return; } // en la etapa 2 se juega con los aminoácidos
    if (c.dying || S.vent < 0.05) return;
    S.clicks++;
    c.pulse = 1;
    for (let i = 0; i < S.grab; i++) feed(c, true);
    if (S.stage === 1) S.fatPool += S.clickFat; // al abrazar el agua también atrapa algo de grasa
    pop(x, y - 10, `+${S.grab}`);
  }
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
  if (S.stage === 2) {
    S.amino += 12;
    S.aTot += 12;
    txt = `¡Chispa! +12 aminoácidos`;
  }
  S.fx.push({ type: 'spark', x: sp.x, y: sp.y, z: sp.z });
  pop(x, y - 14, txt);
  if (!S.seenSparkCatch) { S.seenSparkCatch = true; life.step('✨', 'Atrapa una chispa', S.time); }
}
function updateSparks(dt) {
  if (S.up.plegar && !S.over && S.vent > 0.2) {
    S.sparkT -= dt;
    if (S.sparkT <= 0) {
      S.sparkT = rand(45, 75);
      S.sparks.push({ x: rand(-2, 2), y: -5.5, z: -2.5, vy: rand(0.9, 1.25), ph: rand(0, TAU), life: 12 });
      if (!S.seenSpark) { S.seenSpark = true; say('Algo brilla junto a la fuente', 'atrápalo antes de que se escape'); }
    }
  }
  for (const k of S.sparks) { k.ph += dt; k.life -= dt; k.y += k.vy * dt; k.x += Math.sin(k.ph * 1.3) * 0.6 * dt; k.z += dt * 0.25; }
  S.sparks = S.sparks.filter((k) => k.life > 0 && k.y < 9);
}
// ---------- Efectos ----------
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
counter.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-part]');
  if (!b || !S.parts || S.parts[b.dataset.part] >= PARTS.find((p) => p.id === b.dataset.part).need) return;
  S.part = b.dataset.part;
});

function paintUi() {
  const stats = [`<span><b>${fmt(links())}</b> links</span>`];
  if (S.stage === 0) {
    if (S.fatOn) stats.push(`<span><b>${S.fat}</b> grasa</span>`);
    if (S.strands.length > 1) {
      const gold = S.strands.filter((x) => x.golden).length;
      stats.push(`<span><b>${S.strands.length}</b> copias${gold ? ` <em>(${gold} doradas)</em>` : ''}</span>`);
    }
  } else if (S.stage === 1) {
    stats.push(`<span><b>${Math.floor(S.fatPool)}</b> grasa</span>`);
    stats.push(`<span><b>${S.cells.length}</b> ${S.cells.length === 1 ? 'protocélula' : 'protocélulas'}</span>`);
  } else if (S.virusPlay) {
    stats.length = 0;
    stats.push(`<span><b>${S.virusPlay.caps}</b> ${S.virusPlay.caps === 1 ? 'cápsula' : 'cápsulas'}</span>`);
    stats.push(`<span><b>${S.virusPlay.infected}</b> células</span>`);
  } else {
    stats.length = 0; // en la etapa 2 los links ya no son lo importante
    stats.push(`<span><b>${Math.floor(S.amino)}</b> aminoácidos</span>`);
    if (S.ribo) {
      const br = brokenN();
      stats.push(`<span><b>${S.prots.length - br}</b> proteínas${br ? ` <em class="gray">(${br} rotas)</em>` : ''}</span>`);
    }
  }
  const rate = S.rate >= 0.1 && S.stage < 2 ? `<div class="rate">+${S.rate < 100 ? S.rate.toFixed(1).replace('.', ',') : fmt(S.rate)} links/s</div>` : '';
  let evo = '';
  if (S.virusPlay) {
    const left = Math.max(0, VIRUS_TIME - S.virusPlay.t);
    evo = `<div class="evo"><div class="bar"><i style="width:${((left / VIRUS_TIME) * 100).toFixed(1)}%"></i></div><span>Tiempo · ${Math.ceil(left)} s</span></div>`;
  } else if (S.stage === 2 && S.lucaPhase) {
    // Una sola meta: las tres partes de LUCA, y tú decides a cuál van tus proteínas.
    evo = `<div class="parts">${PARTS.map((p) => {
      const n = Math.min(p.need, S.parts[p.id]);
      const done = n >= p.need;
      return `<button data-part="${p.id}" class="${done ? 'done' : ''} ${S.part === p.id && !done ? 'on' : ''}">
        <b>${p.ic} ${p.name}</b><span class="bar"><i style="width:${((n / p.need) * 100).toFixed(0)}%"></i></span><small>${done ? '✓' : `${n}/${p.need}`}</small></button>`;
    }).join('')}</div>`;
  } else if (!(S.over || S.ending || (S.stage === 0 && S.done))) {
    const k = Math.max(0, Math.min(1, (prog() - S.evoFrom) / Math.max(1, S.evoAt - S.evoFrom)));
    const unit = S.stage === 2 ? 'aminoácidos' : 'links';
    evo = `<div class="evo"><div class="bar"><i style="width:${(k * 100).toFixed(1)}%"></i></div>
    <span>Próxima evolución · ${fmt(Math.min(prog(), S.evoAt) - S.evoFrom)}/${fmt(S.evoAt - S.evoFrom)} ${unit}</span></div>`;
  }
  const goal = goalText();
  counter.innerHTML = `<div class="stats">${stats.join('<i>·</i>')}</div>${rate}${evo}${goal ? `<div class="goal">${goal}</div>` : ''}`;
  // Arriba, en el centro: así no tapa ni a tu ser ni la fuente.
  counter.style.left = `${innerWidth / 2}px`;
  counter.style.top = '12px';
}

// El objetivo de cada momento, siempre visible bajo el contador.
function goalText() {
  if (S.over) return '';
  if (S.stage === 0) {
    if (S.fatOn && !S.done) return `🧈 Rodéate de grasa: ${S.fat}/${RING}`;
    return '';
  }
  if (S.ending) return '';
  const p = S.cells.reduce((a, c) => a + parasitesOf(c), 0);
  if (p) return `🦠 Toca los parásitos para romperlos (${p})`;
  if (S.stage === 2) {
    if (S.virusPlay) return S.virusPlay.caps ? '🦠 Clica una célula para colarte en ella' : '🦠 Tu cápsula se está copiando…';
    if (!S.ribo) return '🟢 Atrapa aminoácidos';
    if (S.lucaPhase) return '🧫 Construye LUCA: elige a dónde van tus proteínas';
    if (brokenN()) return `⚠️ ${Math.round(S.err * 100)}% de tus proteínas salen rotas`;
    return '';
  }
  if (S.s2Ready) return '✨ Una de tus protocélulas está cambiando: llena la barra';
  if (S.rescueOffered && S.fork === 'fuente') return '🛟 ¡Llena la barra antes de que se apague la fuente!';
  if (S.fork === 'grasa') return '🧈 Fabricas tu propia grasa: creces sola';
  if (S.fork === 'fuente') return '🔥 Vives pegada a la fuente';
  return `🧈 ${S.divCost} de grasa para dividirte (${Math.floor(S.fatPool)}/${S.divCost}) · protocélulas ${S.cells.length}/3`;
}

// ---------- Simulación ----------
function update(dt) {
  if (S.trans || S.ending) return; // la cámara o un final están contando algo
  S.time += dt;
  updateSparks(dt);
  S.near += (S.nearTarget - S.near) * Math.min(1, dt * 0.5);
  // ¿Toca evolucionar?
  const holdEvo = S.over || (S.stage === 0 && S.done);
  // Tras plegarse: ¿con qué forma? (decisión de destino)
  // Se pregunta cuando la cadena ya ha crecido un poco (no nada más plegarse).
  const shapeDue = S.needShape && !S.shape && ((S.strands[0]?.ks.length ?? 0) >= SHAPE_AT || S.total >= 100);
  if (shapeDue && !modalOpen() && S.time - S.lastNovelty > 2) { S.needShape = false; present(shapeChoice); }
  const evoOff = S.stage === 2 && (S.dna || S.virusPlay);
  if (!holdEvo && !evoOff && !shapeDue && prog() >= S.evoAt && !modalOpen() && S.time - S.lastNovelty > 1.2) {
    if (S.stage === 1 && S.s2Ready) beginTransition();
    // En la etapa 2, cuando la receta ya es larga y se equivoca, la barra trae la gran decisión.
    else if (S.stage === 2 && S.err >= 0.2 && (S.jobs || []).length >= 3) { S.evoFrom = S.aTot; present(dnaChoice); }
    else present(showEvolution);
  }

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

  // Grasa flotando.
  if (!S.fatOn && ((S.up.copiar && S.strands.length >= 6) || S.total >= 600)) {
    S.fatOn = true;
    say('¿Qué son esas cosas amarillas que flotan?', 'tócalas');
    unlockPill('grasa');
  }
  const fatRate = (S.stage === 1 ? 2 : 3.6) * S.fatBoost * (S.fork === 'fuente' ? 2 : 1) * S.vent;
  if (S.fatOn && (S.stage === 1 || !S.done) && S.lipids.filter((l) => !l.taken).length < 18 && Math.random() < dt * fatRate) {
    S.lipids.push({ x: rand(-9, 9), y: -8.5, z: rand(-3, 2), vx: rand(-0.15, 0.15), vy: rand(0.9, 1.5) * (S.fatBoost > 1 ? 1.3 : 1), a: rand(0, TAU), va: rand(-1, 1) });
  }
  for (const l of S.lipids) { l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.va * dt; }
  S.lipids = S.lipids.filter((l) => !l.taken && l.y < 9);
  // Tus copias también abrazan la grasa que pasa cerca: cuantas más copias, más grasa.
  const copyFat = S.stage === 0 && !S.done ? 0.03 * Math.max(0, S.strands.length - 1) : 0;
  if (S.fatOn && (S.fatAuto || copyFat) && Math.random() < (S.fatAuto + copyFat) * dt) {
    const L = S.lipids.find((l) => !l.taken && l.y > -6);
    if (L) catchFat(L, 1.1);
  }

  if (S.stage === 0) {
    for (const s of [...S.strands]) {
      s.pulse = Math.max(0, (s.pulse || 0) - dt * 3);
      if (s.defect) {
        s.defect -= dt;
        if (s.defect <= 0 && S.strands.length > 1) {
          S.strands.splice(S.strands.indexOf(s), 1);
          continue;
        }
      }
      if (S.auto && !S.done && !s.defect) {
        s.acc += S.auto * S.autoMult * s.mult * dt;
        while (s.acc >= 1) { s.acc--; grab(s, 1, false); }
      }
    }
    if (S.done) {
      S.bubble = Math.min(1, S.bubble + dt * 0.35);
      if (S.bubble >= 1 && !S.bubbleShown) { S.bubbleShown = true; setTimeout(bubbleDone, 600); }
    }
  } else if (S.stage === 1) {
    updateCells(dt);
  } else {
    updateStage2(dt);
  }

  // Lo que vuela: links hacia su cadena, grasa hacia el anillo o la protocélula.
  for (const f of S.flyers) {
    f.t += dt;
    if (f.t >= f.dur) {
      f.done = true;
      if (f.fat && S.stage === 0) {
        S.fat++;
        S.fatPending--;
        if (S.fat === 1) say('La grasa se queda alrededor', 'si la rodeas del todo…');
        if (S.fat >= RING && !S.done) { S.done = true; life.step('🫧', 'Burbuja de grasa', S.time); say('Una burbuja', ''); }
      } else if (f.amino) {
        S.amino++;
        S.aTot++;
        if (f.cell) f.cell.pulse = 1;
      } else if (f.virus) {
        if (f.host.state === 'going') f.host.state = 'inf';
      } else if (f.virusBack) {
        if (S.virusPlay) S.virusPlay.caps++;
      } else if (f.fat) {
        S.fatPool++;
        if (f.cell && S.cells.includes(f.cell)) f.cell.pulse = 1;
      } else attach(f);
    }
  }
  S.flyers = S.flyers.filter((f) => !f.done);

  const w = S.rateWin;
  w.t += dt;
  if (w.t >= 1.5) { S.rate = (S.total - w.from) / w.t; w.t = 0; w.from = S.total; }
  S.flushT = (S.flushT || 0) + dt;
  if (S.flushT > 5) { S.flushT = 0; life.flush(S.time); }
}

function updateCells(dt) {
  const n = S.cells.length;
  // La trenzada resiste mejor a los parásitos.
  const dangerAt = S.shape === 'trenzada' ? 4 : 3;
  const dieAt = S.shape === 'trenzada' ? 7 : 5;
  S.cells.forEach((k, i) => {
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
    if (parasitesOf(k) >= dangerAt && !k.danger) {
      k.danger = true;
      if (!S.seenDanger) { S.seenDanger = true; say('¡Una protocélula está en peligro!', `si junta ${dieAt} parásitos, morirá`); }
    }
    if (parasitesOf(k) < dangerAt) k.danger = false;
    if (parasitesOf(k) >= dieAt) {
      k.dying = 0.001;
      k.cause = 'parasitos';
      say('Una protocélula ha muerto', 'los parásitos se la han comido por dentro');
    }
    // Sin fuente, se apagan.
    if (S.vent < 0.05 && S.fork === 'fuente') {
      k.starve = (k.starve || 0) + dt;
      if (k.starve > 3 + i * 2.5) { k.dying = 0.001; k.cause = 'fuente'; }
    }
  });
  // Aparición de parásitos: el primero al poco de la primera división; luego, alguno suelto.
  if (S.divisions >= 1 && S.fork !== 'grasa' && !S.over) {
    if (S.parT === undefined) S.parT = 8;
    S.parT -= dt;
    if (S.parT <= 0 && !S.seenParasite && (modalOpen() || S.time - S.lastNovelty < 15)) S.parT = 2; // el primero, cuando haya calma
    if (S.parT <= 0) {
      S.parT = (rand(40, 65) / (S.divisions >= 3 ? 1.6 : 1)) * (S.shape === 'trenzada' ? 1.6 : 1);
      const alive = S.cells.filter((x) => !x.dying);
      if (alive.length) spawnParasite(alive[Math.floor(Math.random() * alive.length)]);
    }
  }
  // Quitar las que ya han muerto.
  for (const k of S.cells.filter((x) => x.dying > 1.2)) S.cells.splice(S.cells.indexOf(k), 1);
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
  // El camino bueno sigue: una de tus protocélulas está a punto de cambiar (al llenarse la barra).
  if (S.fork === 'grasa' && !S.over && !S.s2Ready && (S.time - S.forkTime > 30 || S.cells.length >= 6)) {
    S.s2Ready = true;
    say('Una de tus protocélulas está cambiando…', 'llena la barra');
  }
}

// ---------- Etapa 2: tu mejor protocélula fabrica proteínas ----------
// Un solo bucle que se ve: aminoácidos → el ribosoma los une → proteínas que nadan a su puesto y trabajan.
const TRANS = 2.4; // segundos de cámara hacia tu protocélula antes del aviso
const DNA_COST = 15; // proteínas que se convierten en la biblioteca de ADN
const PARTS = [
  { id: 'pared', ic: '🧱', name: 'Pared doble', need: 20 },
  { id: 'biblio', ic: '📚', name: 'Biblioteca', need: 20 },
  { id: 'ribo', ic: '🧩', name: '2.º ribosoma', need: 15 },
];
const VIRUS_TIME = 60;

// La que más se ha esforzado: más copias doradas y, si empatan, más links.
function bestCell() {
  const alive = S.cells.filter((c) => !c.dying);
  const score = (c) => c.strands.filter((x) => x.golden).length * 1000 + c.strands.reduce((a, x) => a + (x.parasite ? 0 : x.ks.length), 0);
  return alive.sort((a, b) => score(b) - score(a))[0] || S.cells[0];
}
function beginTransition() {
  S.trans = { t: 0, cell: bestCell(), shown: false };
  S.lastNovelty = S.time;
}
function transitionModal() {
  openModal(
    `<div class="m-ic">✨</div><h1>Esta protocélula ha evolucionado</h1>
     <p>Ahora puede usar <b>aminoácidos</b>: las bolitas verdes que flotan.</p>`,
    [['Continuar', startStage2, true]],
  );
}
function startStage2() {
  const hero = S.trans?.cell || bestCell();
  S.trans = null;
  S.stage = 2;
  S.cells = [hero];
  Object.assign(hero, { div: 0, danger: false, dying: 0, starve: 0 });
  hero.strands = hero.strands.filter((x) => !x.parasite);
  S.lipids = [];
  S.aminos = [];
  S.prots = [];
  S.invaders = [];
  S.jobs = [];
  S.aTot = 0;
  S.amino = 0;
  S.invT = 30;
  S.forced = ['ribosoma'];
  S.e2 = 0;
  S.evoFrom = 0;
  S.evoAt = A_STEPS[0];
  life.step('✨', 'Una protocélula aprende a usar aminoácidos', S.time);
  unlockPill('aminoacidos');
  say('Atrapa aminoácidos', 'las bolitas verdes');
}
function addJob(j) {
  if (!S.jobs.includes(j)) S.jobs.push(j);
}
const working = (job) => S.prots.filter((p) => p.job === job && !p.broken).length;
const brokenN = () => S.prots.filter((p) => p.broken).length;
function protErr() {
  if (S.dna === 'adn') return 0.01;
  const n = (S.jobs || []).length;
  const e = 0.04 + 0.08 * Math.max(0, n - 1) + ((S.riboMult || 1) > 1 ? 0.05 : 0) + Math.min(0.12, S.prot / 250);
  return Math.min(0.6, e * (S.shape === 'trenzada' ? 0.75 : 1));
}

function catchAmino(A, dur, from) {
  A.taken = true;
  S.flyers.push({ amino: true, cell: S.cells[0], from: from || { x: A.x, y: A.y, z: A.z }, t: 0, dur });
}
function partOf(id) { return S.parts && S.parts[id]; }
function partsDone() { return PARTS.every((p) => S.parts[p.id] >= p.need); }

function updateStage2(dt) {
  const c = S.cells[0];
  if (!c) return;
  c.pulse = Math.max(0, c.pulse - dt * 2.5);
  if (S.virusPlay) { updateVirus(dt); return; }
  if (S.ending) return;
  settleProteins();
  // Links: entran solos (ya no son lo importante), y tus cadenas se siguen copiando.
  c.acc += inflow(c) * dt;
  while (c.acc >= 1) { c.acc--; feed(c, false); }
  // Aminoácidos flotando.
  if (S.aminos.filter((a) => !a.taken).length < 16 && Math.random() < dt * 3) {
    S.aminos.push({ x: rand(-9, 9), y: -8.5, z: rand(-3, 2), vx: rand(-0.2, 0.2), vy: rand(0.9, 1.5), a: rand(0, TAU), va: rand(-1.5, 1.5) });
  }
  for (const a of S.aminos) { a.x += a.vx * dt; a.y += a.vy * dt; a.a += a.va * dt; }
  S.aminos = S.aminos.filter((a) => !a.taken && a.y < 9);
  // 🫴 Las pescadoras atrapan los aminoácidos que pasan (cuantas más, más).
  S.fishAcc = (S.fishAcc || 0) + dt * 0.12 * working('pesca') * (S.shape === 'ramificada' ? 1.3 : 1);
  while (S.fishAcc >= 1) {
    S.fishAcc--;
    const A = S.aminos.find((a) => !a.taken && a.y > -6);
    if (A) catchAmino(A, 1.0);
  }
  // ⚗️ Las enzimas fabrican aminoácidos dentro (con la biblioteca, el doble).
  S.enzAcc = (S.enzAcc || 0) + dt * 0.1 * working('enzima') * (S.parts && S.parts.biblio >= PARTS[1].need ? 2 : 1);
  while (S.enzAcc >= 1) {
    S.enzAcc--;
    S.amino++;
    S.aTot++;
    const e = S.prots.filter((p) => p.job === 'enzima' && !p.broken);
    S.fx.push({ type: 'make', p: e[Math.floor(Math.random() * e.length)] });
  }
  // 🧩 El ribosoma une dos aminoácidos y suelta una proteína.
  if (S.ribo && S.amino >= 2 && S.prots.length < 260) {
    const speed = 0.45 * (S.riboMult || 1) * (S.parts && S.parts.ribo >= PARTS[2].need ? 2 : 1);
    S.protAcc = (S.protAcc || 0) + dt * speed;
    while (S.protAcc >= 1 && S.amino >= 2) {
      S.protAcc--;
      S.amino -= 2;
      S.prot++;
      makeProtein();
    }
  }
  S.err = protErr();
  if (!S.errOn && brokenN() > 0) { S.errOn = true; unlockPill('catastrofe'); }
  // 🛡️ Las defensoras persiguen a los parásitos.
  const par = parasitesOf(c);
  if (par && working('defensa')) {
    S.defAcc = (S.defAcc || 0) + dt * 0.12 * working('defensa');
    if (S.defAcc >= 1) {
      S.defAcc = 0;
      const p = c.strands.find((x) => x.parasite);
      c.strands.splice(c.strands.indexOf(p), 1);
      S.fx.push({ type: 'kill', cellOf: c });
    }
  }
  // Los parásitos de dentro estropean lo que encuentran: proteínas (se vuelven grises) o partes de LUCA a medio hacer.
  if (par) {
    S.eatAcc = (S.eatAcc || 0) + dt * par / 3;
    while (S.eatAcc >= 1) {
      S.eatAcc--;
      if (S.lucaPhase) {
        const open = PARTS.filter((p) => S.parts[p.id] > 0 && S.parts[p.id] < p.need);
        const pt = open[Math.floor(Math.random() * open.length)];
        if (pt) { S.parts[pt.id]--; const v = S.prots.filter((p) => p.job === 'part:' + pt.id); if (v.length) S.prots.splice(S.prots.indexOf(v[v.length - 1]), 1); S.fx.push({ type: 'eat', cellOf: c }); }
      } else {
        const ok = S.prots.filter((p) => !p.broken && p.job !== 'defensa');
        const v = ok[Math.floor(Math.random() * ok.length)];
        if (v) { v.broken = true; v.bitten = true; S.fx.push({ type: 'eat', cellOf: c }); }
      }
    }
  }
  // Parásitos que llegan de fuera: con la pared de proteínas, rebotan.
  S.invT -= dt;
  if (S.invT <= 0) {
    const wave = S.lucaPhase ? 3 : 1;
    S.invT = S.lucaPhase ? 20 : rand(22, 34) * (S.shape === 'trenzada' ? 1.4 : 1);
    for (let i = 0; i < wave; i++) {
      const a = rand(0, TAU);
      S.invaders.push({ dir: { x: Math.cos(a), y: Math.sin(a) * 0.8, z: rand(-0.3, 0.3) }, t: -i * 0.8, dur: 4 });
    }
  }
  for (const v of S.invaders) {
    v.t += dt;
    if (v.t >= v.dur && !v.done) {
      v.done = true;
      const bounce = S.parts && S.parts.pared >= PARTS[0].need ? 1 : Math.min(0.92, working('pared') * 0.1);
      if (Math.random() < bounce) S.fx.push({ type: 'bounce', dir: v.dir });
      else if (parasitesOf(c) < 6) spawnParasite(c);
    }
  }
  S.invaders = S.invaders.filter((v) => !v.done);
  // Construir LUCA: cuando las tres partes están hechas.
  if (S.lucaPhase && partsDone() && !S.ending) {
    S.ending = { type: 'luca', t: 0 };
    life.step('🧫', 'Se convierte en LUCA', S.time);
  }
}

function makeProtein() {
  let job;
  if (S.lucaPhase) {
    const pt = PARTS.find((p) => p.id === S.part && S.parts[p.id] < p.need) || PARTS.find((p) => S.parts[p.id] < p.need);
    if (!pt) return;
    S.part = pt.id;
    S.parts[pt.id]++;
    job = 'part:' + pt.id;
    if (S.parts[pt.id] >= pt.need) partDone(pt);
  } else {
    job = S.jobs[(S.jobIdx = (S.jobIdx || 0) + 1) % S.jobs.length];
  }
  const broken = !S.lucaPhase && Math.random() < protErr();
  S.prots.push({ id: Math.random(), job, broken, born: S.time });
}
function partDone(pt) {
  S.fx.push({ type: 'part', id: pt.id });
  life.step(pt.ic, `Construye: ${pt.name.toLowerCase()}`, S.time);
  const next = PARTS.find((p) => S.parts[p.id] < p.need);
  if (next) S.part = next.id;
}

// Decisión de destino: ¿dónde guardas tus instrucciones?
const DNA = [
  { id: 'adn', ic: '🧬', name: 'Inventar el ADN', now: `${DNA_COST} de tus proteínas construyen una biblioteca estable: se acabaron las proteínas rotas, y podrás construir algo mucho más grande.`,
    real: 'Una cadena doble, como la de todos los seres vivos de hoy.' },
  { id: 'arn', ic: '⚡', name: 'Vivir ligera', now: 'Sueltas todo lo que te sobra y te quedas solo con ARN: pequeña y rápida. Ya no vivirás sola: vivirás colándote en otras células.',
    real: 'Como los virus de ARN de hoy (el de la gripe, por ejemplo).' },
];
function dnaChoice() {
  if (modalOpen()) { queue.push(dnaChoice); return; }
  S.paused = true;
  S.lastNovelty = S.time;
  modalBox.className = 'dna';
  const ok = S.prots.filter((p) => !p.broken).length >= DNA_COST;
  modalBox.innerHTML = `<div class="m-kicker">Decisión de destino</div><h1>¿Cómo vas a vivir?</h1>
    <p class="muted">Tu receta ya es larga y cada vez salen más proteínas rotas. Esta elección es para siempre.</p>
    <div class="choices n2">${DNA.map((x) => `<button class="choice" data-dn="${x.id}" ${x.id === 'adn' && !ok ? 'disabled' : ''}>
      <div class="ic">${x.ic}</div><div class="t">${x.name}</div>
      <div class="d">${x.now}</div><div class="d real">${x.real}</div></button>`).join('')}</div>
    <div class="m-actions"><button class="m-btn primary" id="dna-go" disabled>Elige una opción</button></div>`;
  modalEl.classList.remove('hidden');
  const opened = now();
  let chosen = null;
  const go = modalBox.querySelector('#dna-go');
  modalBox.querySelectorAll('[data-dn]').forEach((b) => (b.onclick = () => {
    if (now() - opened < 500 || b.disabled) return;
    chosen = b.dataset.dn;
    modalBox.querySelectorAll('[data-dn]').forEach((x) => x.classList.toggle('sel', x === b));
    go.disabled = false;
    go.textContent = 'Continuar';
  }));
  go.onclick = () => { if (chosen && now() - opened > 500) { closeModal(); chooseDna(chosen); } };
}
function chooseDna(id) {
  S.dna = id;
  if (id === 'adn') {
    // Unas proteínas nadan al centro y se convierten en la biblioteca; las rotas se reciclan en aminoácidos.
    const ok = S.prots.filter((p) => !p.broken).sort((a, b) => (a.job === 'pesca') - (b.job === 'pesca')).slice(0, DNA_COST);
    for (const p of ok) { p.job = 'lib'; p.leaveT = S.time + rand(0.8, 1.8); }
    for (const p of S.prots.filter((x) => x.broken)) { p.job = 'recycle'; p.leaveT = S.time + rand(0.5, 2.5); }
    S.libT = S.time;
    S.lucaPhase = true;
    S.parts = { pared: 0, biblio: 0, ribo: 0 };
    S.part = 'pared';
    S.invT = 14;
    life.step('🧬', 'Inventa el ADN', S.time);
    unlockPill('adn');
  } else {
    life.step('⚡', 'Elige vivir ligera, solo con ARN', S.time);
    S.ending = { type: 'virus', t: 0 }; // primero se transforma (animación), luego empieza el final jugable
  }
}
// Las proteínas que se fueron (a la biblioteca o recicladas) desaparecen al llegar.
function settleProteins() {
  for (const p of [...S.prots]) {
    if (!p.leaveT || S.time < p.leaveT) continue;
    S.prots.splice(S.prots.indexOf(p), 1);
    if (p.job === 'recycle') { S.amino++; S.aTot++; }
  }
}

// ---------- Final jugable del virus ----------
function startVirus() {
  S.ending = null;
  S.prots = [];
  S.invaders = [];
  const c = S.cells[0];
  c.strands = c.strands.filter((x) => !x.parasite).slice(0, 1);
  S.virusPlay = { t: 0, caps: 3, infected: 0, made: 0, regen: 0, hosts: Array.from({ length: 7 }, (_, i) => newHost(i)) };
  say('Clica una célula para colarte en ella', '');
}
function newHost(i) {
  const a = (i ?? Math.floor(rand(0, 7))) * (TAU / 7) + rand(-0.3, 0.3);
  return { id: Math.random(), x: Math.cos(a) * rand(6.5, 9), y: Math.sin(a) * rand(4.2, 5.6), z: rand(-2, 1), state: 'ok', inf: 0, r: rand(1, 1.4) };
}
function infect(h) {
  const V = S.virusPlay;
  if (!V || h.state !== 'ok' || V.caps < 1) return false;
  V.caps--;
  h.state = 'going';
  S.flyers.push({ virus: true, host: h, t: 0, dur: 0.6 });
  return true;
}
function updateVirus(dt) {
  const V = S.virusPlay;
  V.t += dt;
  for (const h of V.hosts) {
    if (h.state === 'inf') {
      h.inf += dt / 3.5; // usas su fábrica para copiarte
      if (h.inf >= 1) {
        h.state = 'gone';
        h.inf = 0;
        h.gone = 0;
        V.infected++;
        V.made += 4;
        for (let i = 0; i < 4; i++) S.flyers.push({ virusBack: true, from: { x: h.x, y: h.y, z: h.z }, t: -i * 0.12, dur: 0.9 });
        S.fx.push({ type: 'hostPop', h });
      }
    } else if (h.state === 'gone') {
      h.gone += dt;
      if (h.gone > 2.5) Object.assign(h, newHost(), { id: h.id });
    }
  }
  // Si te quedas sin cápsulas, la tuya se copia despacio (nunca te quedas atascada).
  if (V.caps < 1 && !V.hosts.some((h) => h.state === 'inf' || h.state === 'going')) {
    V.regen += dt;
    if (V.regen > 4) { V.regen = 0; V.caps++; }
  }
  if (V.t >= VIRUS_TIME && !S.over) virusEnd();
}
function virusEnd() {
  const V = S.virusPlay;
  S.over = true;
  queue.length = 0;
  modalEl.classList.add('hidden');
  clearSave();
  life.end('virus', `Se convirtió en un virus y se coló en ${V.infected} células.`, S.time);
  unlockPill('virus');
  openModal(
    `<div class="m-ic">🦠</div><h1>Eres un virus</h1>
     <p>No puedes vivir sola… pero te has colado en <b>${V.infected} células</b> y has salido de ellas <b>${V.made} veces</b>.</p>
     <p class="muted">Algunos científicos creen que los virus de ARN son restos de aquel mundo. No es una extinción: es otro destino.</p>`,
    [['Ver el Libro de la vida', () => showBook(true)], ['Empezar de nuevo', newGame, true]],
  );
}

function endingModal() {
  if (S.ending.type === 'virus') { startVirus(); return; }
  S.over = true;
  queue.length = 0;
  modalEl.classList.add('hidden');
  clearSave();
  life.end('luca', 'Se convirtió en LUCA, el antepasado común de todos los seres vivos.', S.time);
  unlockPill('luca');
  openModal(
    `<div class="m-ic">🧫</div><h1 class="good">¡Eres LUCA!</h1>
     <p>Guardas tus instrucciones en <b>ADN</b>, el <b>ARN</b> las lleva de un sitio a otro y las <b>proteínas</b> hacen el trabajo.</p>
     <p>Así es por dentro todo ser vivo: bacterias, setas, plantas, animales… tú. Eres <b>LUCA</b>, el antepasado común de todos ellos.</p>
     <p class="muted">Aquí acaba, de momento.</p>`,
    [['Ver el Libro de la vida', () => showBook(true)], ['Empezar de nuevo', newGame, true]],
  );
}

// ---------- Guardar la partida ----------
const SAVE = 'origen-partida-v1';
const SKIP = new Set(['flyers', 'lipids', 'aminos', 'sparks', 'fx', 'bursts', 'soup', 'trans', 'nextCellRef', 'rateWin', 'invaders']);
function saveGame() {
  if (S.over || S.trans || S.ending || S.morph > 0 || S.time < 3) return;
  const out = {};
  for (const [k, v] of Object.entries(S)) if (!SKIP.has(k)) out[k] = v;
  const strip = (x) => ({ ...x, cell: null });
  out.strands = S.strands.map(strip);
  out.cells = S.cells.map((c) => ({ ...c, from: null, strands: c.strands.map(strip) }));
  out.run = { n: life.run.n, date: life.run.date };
  try { localStorage.setItem(SAVE, JSON.stringify(out)); } catch { /* sin almacenamiento */ }
}
function loadGame() {
  try { return JSON.parse(localStorage.getItem(SAVE)); } catch { return null; }
}
function clearSave() {
  try { localStorage.removeItem(SAVE); } catch { /* nada */ }
}
function newGame() {
  clearSave();
  location.reload();
}
function restore(d) {
  const run = d.run;
  delete d.run;
  Object.assign(S, d, { flyers: [], lipids: [], aminos: [], sparks: [], fx: [], invaders: [], trans: null, paused: true, rateWin: { t: 0, from: d.total } });
  if (S.virusPlay) for (const h of S.virusPlay.hosts) if (h.state === 'going') h.state = 'ok';
  if (S.prots) for (const p of S.prots) if (p.leaveT) p.leaveT = 0;
  for (const c of S.cells) for (const x of c.strands) x.cell = c;
  // Lo que estaba en pantalla al guardar, que vuelva a salir.
  if (S.stage === 0 && S.bubbleShown) S.bubbleShown = false;
  if (S.stage === 1 && S.forkAsked && !S.fork) S.forkAsked = false;
  if (S.up.plegar && !S.shape) S.needShape = true;

  life.resume(run);
}

// ---------- Bucle ----------
const saved = loadGame();
if (saved && !saved.over) restore(saved);
else S.strands.push(makeStrand([0, 2, 1]));
if (saved && !saved.over) resumeIntro();
else intro();
addEventListener('beforeunload', () => life.flush(S.time));
window.origen = S;
window.__world = world;
// Para pruebas: borrar el Libro de la vida (y que esta partida no se vuelva a apuntar).
window.__resetBook = () => { life.flush = () => {}; try { localStorage.removeItem('origen-libro-v1'); } catch { /* nada */ } };

// Avance rápido para pruebas (no se usa al jugar): __ff(segundos, jugar, 'grasa' | 'fuente').
window.__ff = (sec, autoplay, fork = 'grasa', rescue = false, shape = 'muelle', dna = 'adn') => {
  if (!modalEl.classList.contains('hidden') && !S.over) {
    if (S.stage === 0 && !S.done) closeModal();
  }
  for (let t = 0; t < sec; t += 1 / 30) {
    if (S.over) break;
    if (S.ending) { if (autoplay) { S.ending.shown = true; endingModal(); if (S.over) break; } else break; }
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
      if (S.paused && modalBox.className === 'shape') { closeModal(); chooseShape(shape); }
      if (S.fatOn && Math.random() < 0.06) { const L = S.lipids.find((l) => !l.taken); if (L) catchFat(L, 0.5); }
      if (!rescue && S.forced && S.forced[0] === 'rescate') S.forced = ['nada'];
      if (S.trans) { S.trans = { ...S.trans, shown: true }; startStage2(); }
      if (S.paused && modalBox.className === '' && S.stage === 2) closeModal();
      if (S.paused && modalBox.className === 'dna') { closeModal(); chooseDna(dna); }
      if (S.stage === 2 && Math.random() < 0.05) { const A = S.aminos.find((a) => !a.taken); if (A) catchAmino(A, 0.5); }
      if (S.stage === 2 && Math.random() < 0.03) { const c = S.cells[0]; const p = c && c.strands.find((x) => x.parasite); if (p) c.strands.splice(c.strands.indexOf(p), 1); }
      if (S.stage === 2 && S.lucaPhase && Math.random() < 0.01) S.part = PARTS[Math.floor(Math.random() * 3)].id;
      if (S.virusPlay && Math.random() < 0.08) { const h = S.virusPlay.hosts.find((x) => x.state === 'ok'); if (h) infect(h); }
    }
    if (!S.paused) update(1 / 30);
  }
  return { time: Math.round(S.time), etapa: S.stage, links: links(), evo: S.evoN, cadenas: allStrands().length, celulas: S.cells.length, prot: S.prots ? S.prots.length : 0, rotas: S.prots ? brokenN() : 0, amino: Math.floor(S.amino), aTot: S.aTot, err: +S.err.toFixed(2), dna: S.dna, ending: S.ending?.type, partes: S.parts && JSON.stringify(S.parts), virus: S.virusPlay && S.virusPlay.infected, divisiones: S.divisions, fork: S.fork, over: S.over, up: Object.keys(S.up).join(',') };
};

let last = now();
let uiAcc = 0;
function loop(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (S.morph > 0) S.morph = Math.max(0, S.morph - dt);
  else if (S.trans) {
    S.trans.t += dt;
    if (S.trans.t > TRANS && !S.trans.shown) { S.trans.shown = true; transitionModal(); }
  } else if (S.ending) {
    S.ending.t += dt;
    if (S.ending.t > 5.5 && !S.ending.shown) { S.ending.shown = true; endingModal(); }
  } else if (!S.paused) update(dt);
  S.saveT = (S.saveT || 0) + dt;
  if (S.saveT > 5) { S.saveT = 0; saveGame(); }
  S.nextCellRef = S.stage === 1 ? nextCell() : null;
  world.frame(S, dt);
  uiAcc += dt;
  if (uiAcc > 1 / 30) { uiAcc = 0; paintUi(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

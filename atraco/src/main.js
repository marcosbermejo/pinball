import { Game, parseLevel, TPS, MAX_JUMPS } from './sim.js';
import { LEVELS } from './levels.js';
import { Renderer } from './render.js';

const $ = (id) => document.getElementById(id);
const level = parseLevel(LEVELS[0]);
const game = new Game(level);
const view = new Renderer($('view'), level);
window.atraco = { game, view };

let mode = 'intro'; // intro | play | select | paradox | timeout | won
let pendingJump = false;
let firstJumpDone = false;

$('level-num').textContent = `Nivel ${level.id}`;
$('level-name').textContent = level.name;
$('limit').textContent = `La seguridad llega a las ${fmt(level.limit)}`;

function fmt(ticks) {
  const s = Math.max(0, ticks) / TPS;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

// ---------- Teclado ----------
const DIR_KEYS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
const held = new Map();
let pressOrder = 0;
let shift = false;

let buffered = null; // pulsación corta que llega mientras andas
function wantDir() {
  let best = -1;
  let order = -1;
  for (const [code, o] of held) if (o > order) { order = o; best = DIR_KEYS[code]; }
  if (best < 0 && buffered && performance.now() < buffered.until) best = buffered.dir;
  return best;
}

addEventListener('keydown', (e) => {
  shift = e.shiftKey;
  if (e.code in DIR_KEYS || e.code === 'Space') e.preventDefault();
  if (e.code in DIR_KEYS && !e.repeat) {
    held.set(e.code, ++pressOrder);
    buffered = { dir: DIR_KEYS[e.code], until: performance.now() + 300 };
  }
  if (e.repeat) return;
  if (mode === 'intro' && (e.code === 'Space' || e.code === 'Enter')) return start();
  if (mode === 'won' && (e.code === 'Space' || e.code === 'Enter')) return restart();
  if (e.code === 'KeyR' && mode !== 'intro') return e.shiftKey ? restart() : retry();
  if (mode === 'play' && (e.code === 'Space' || e.code === 'Enter')) requestJump();
});
addEventListener('keyup', (e) => {
  shift = e.shiftKey;
  held.delete(e.code);
});
addEventListener('blur', () => { held.clear(); shift = false; });

// ---------- Flujo ----------
function start() {
  hidePanel();
  mode = 'play';
  toast('Ve a una de las placas', 2500);
}

function restart() {
  game.reset();
  pendingJump = false;
  hidePanel();
  mode = 'play';
  view.shake = 0;
}

// Repite esta vuelta: vuelves al inicio desde el mismo sitio que la vez anterior.
function retry() {
  hidePanel();
  pendingJump = false;
  view.shake = 0;
  const v = game.retry();
  if (!v) { mode = 'play'; return; }
  jumpFrom(v, false);
}

function requestJump() {
  if (game.jumpsLeft <= 0) return toast('No te quedan saltos. R para repetir esta vuelta.', 2500);
  if (game.player.moving) { pendingJump = true; return; }
  if (!game.canJump()) return;
  jumpFrom(game.snapshot(), true);
}

// Siempre se vuelve al principio del golpe, desde donde estás.
function jumpFrom(source, fresh) {
  game.commitJump(source, 0);
  held.clear();
  mode = 'play';
  const f = $('flash');
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
  if (!fresh) toast('Otra vez desde el principio', 1500);
  else if (!firstJumpDone) {
    firstJumpDone = true;
    toast(`Has vuelto al principio. Tu yo ${source.idx + 1} repetirá todo lo que hiciste: que no te vea.`, 5000);
  } else {
    toast(`Otra vuelta: ya hay ${game.versions.length} versiones de ti`, 2500);
  }
}

// ---------- Paneles ----------
function showPanel(html, buttons) {
  $('panel').innerHTML = html + '<div class="actions"></div>';
  const box = $('panel').querySelector('.actions');
  for (const [label, fn, primary] of buttons) {
    const b = document.createElement('button');
    b.textContent = label;
    if (primary) b.className = 'primary';
    b.onclick = fn;
    box.append(b);
  }
  $('overlay').classList.remove('hidden');
}
function hidePanel() {
  $('overlay').classList.add('hidden');
}

function versionName(id) {
  if (id === 'player') return 'tú';
  return `tu versión ${Number(id.slice(1)) + 1}`;
}

function showFail() {
  const p = game.paradox;
  const canRetry = game.versions.length > 0;
  let title = '¡Paradoja!';
  let text = '';
  if (p.kind === 'seen') {
    text = p.target === 'player'
      ? `<b>${cap(versionName(p.viewer))}</b> te ha visto. Pero la primera vez que viviste este momento no viste a nadie… así que esto no puede pasar.`
      : `<b>${cap(versionName(p.viewer))}</b> ha visto a <b>${versionName(p.target)}</b>. La historia ya no cuadra.`;
  } else if (p.kind === 'item') {
    text = `<b>${cap(versionName(p.viewer))}</b> fue a por el diamante… y ya no estaba. Alguien se le adelantó: tú.`;
  } else if (p.kind === 'blocked') {
    text = `<b>${cap(versionName(p.viewer))}</b> se ha encontrado el camino cerrado.`;
  } else {
    title = 'Llega la seguridad';
    text = 'Se acabó el tiempo. Tienes que salir con el diamante antes.';
  }
  mode = p.kind === 'timeout' ? 'timeout' : 'paradox';
  if (mode === 'paradox') view.shake = 1;
  setTimeout(() => {
    if (mode !== 'paradox' && mode !== 'timeout') return;
    showPanel(`<div class="kicker">Nivel ${level.id}</div><h1 class="bad">${title}</h1><p>${text}</p>`, [
      [canRetry ? 'Repetir esta vuelta (R)' : 'Reintentar (R)', retry, true],
      ['Reiniciar nivel (Mayús+R)', restart],
    ]);
  }, mode === 'paradox' ? 900 : 200);
}

function showWin() {
  mode = 'won';
  const used = MAX_JUMPS - game.jumpsLeft;
  showPanel(
    `<div class="kicker">Nivel ${level.id} · ${level.name}</div><h1 class="good">¡Golpe perfecto!</h1>
     <p>Saliste con el diamante a los <b>${fmt(game.exitTick)}</b> usando <b>${used}</b> ${used === 1 ? 'salto' : 'saltos'} en el tiempo, y la línea temporal cuadra.</p>
     <p>Próximamente: robos más complicados.</p>`,
    [['Jugar otra vez (Espacio)', restart, true]],
  );
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

function showIntro() {
  showPanel(
    `<div class="kicker">Nivel ${level.id}</div><h1>${level.name}</h1>
     <p>${level.intro}</p>
     <ul>
       <li><b>Espacio</b>: vuelves al <b>principio del golpe</b>, pero apareces donde estás.</li>
       <li>Tu yo anterior repetirá <b>exactamente</b> lo que hiciste.</li>
       <li>Regla de oro: la primera vez nunca te viste. Si tu yo del pasado <b>te ve o te choca</b>: paradoja.</li>
       <li>Coge el diamante y sal por donde entraste antes de que llegue la seguridad.</li>
     </ul>`,
    [['Empezar (Espacio)', start, true]],
  );
}

// ---------- HUD ----------
let toastTimer = 0;
function toast(text, ms) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms);
}

function paintHud(frame) {
  const clock = $('clock');
  clock.textContent = fmt(frame.t);
  clock.classList.toggle('low', level.limit - frame.t < 10 * TPS);

  const p = game.player;
  let obj;
  if (game.status === 'exiting' || game.status === 'won') obj = 'Comprobando que la línea temporal cuadra…';
  else if (p.carry) obj = '¡Sal por donde entraste!';
  else if (frame.doorOpen) obj = 'La cámara está abierta: coge el diamante';
  else obj = 'Pisad las dos placas a la vez para abrir la cámara';
  $('objective').textContent = obj;

  $('jumps').innerHTML = Array.from({ length: MAX_JUMPS }, (_, i) =>
    `<i class="${i < game.jumpsLeft ? '' : 'used'}"></i>`).join('');
  $('you-label').textContent = `Eres la versión ${game.versions.length + 1}`;

}

// ---------- Bucle ----------
let last = performance.now();
let acc = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'play') {
    const speed = game.status === 'exiting' ? 6 : shift ? 4 : 1;
    acc += dt * speed;
    let n = 0;
    while (acc >= 1 / TPS && n < 60) {
      acc -= 1 / TPS;
      n++;
      const idle = !game.player.moving;
      game.step(game.status === 'play' ? wantDir() : -1);
      if (idle && game.player.moving) buffered = null;
      if (pendingJump && !game.player.moving && game.status === 'play') {
        pendingJump = false;
        requestJump();
        break;
      }
      if (game.status !== 'play' && game.status !== 'exiting') break;
    }
    for (const ev of game.drain()) {
      if (ev.type === 'vault') toast('¡Clac! La cámara acorazada se abre', 2500);
      if (ev.type === 'diamond') toast('¡Tienes el diamante! Ahora, a la salida', 2500);
      if (ev.type === 'exit') toast('Fuera. Comprobando la línea temporal…', 3000);
      if (ev.type === 'fail') showFail();
      if (ev.type === 'won') showWin();
    }
  } else {
    acc = 0;
  }
  const frame = game.frame();
  view.render(frame, dt);
  paintHud(frame);
  requestAnimationFrame(loop);
}

addEventListener('resize', () => view.resize());
showIntro();
requestAnimationFrame(loop);

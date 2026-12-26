import './style.css';
import { LocalTable, RemoteTable, BALLS } from './game.js';
import { SplitRenderer, THEMES } from './render.js';
import { Net } from './net.js';
import { audio } from './audio.js';
import { t, fmt, esc, applyStatic, setLang, getLang, onLangChange, LANGS } from './i18n.js';
import { profile } from './profile.js';
import { AVATARS, DEFAULT_AVATAR } from './avatars.js';

const STEP = 1 / 480; // paso fijo de física
const SEND_INTERVAL = 1000 / 60; // snapshots a ~60 Hz

const $ = (id) => document.getElementById(id);
const hud = {
  lobby: $('lobby'),
  lobbyError: $('lobby-error'),
  codeInput: $('code-input'),
  searching: $('searching'),
  roomBar: $('room-bar'),
  roomCode: $('room-code'),
  spectators: $('spectators'),
  copyLink: $('copy-link'),
  leftCard: $('left-card'),
  rightCard: $('right-card'),
  leftAvatar: $('left-avatar'),
  rightAvatar: $('right-avatar'),
  leftMult: $('left-mult'),
  rightMult: $('right-mult'),
  calloutLeft: $('callout-left'),
  calloutRight: $('callout-right'),
  leftLabel: $('left-label'),
  leftScore: $('left-score'),
  rightLabel: $('right-label'),
  rightScore: $('right-score'),
  leftBalls: $('left-balls'),
  rightBalls: $('right-balls'),
  clock: $('clock'),
  countdown: $('countdown'),
  overlayLeft: $('overlay-left'),
  overlayRight: $('overlay-right'),
  modal: $('modal'),
  msg: $('message'),
  toast: $('toast'),
  net: $('net'),
  help: $('help'),
  me: $('me'),
  meName: $('me-name'),
  meAvatar: $('me-avatar'),
  profileAvatars: $('profile-avatars'),
  profile: $('profile'),
  profileName: $('profile-name'),
  profileLang: $('profile-lang'),
  profileError: $('profile-error'),
  profileStats: $('profile-stats'),
};

const show = (el, on) => el.classList.toggle('hidden', !on);
const shareUrl = (code) => `${location.origin}${location.pathname}?sala=${code}`;
// Nombre de un jugador de la sala (escapado: lo escribe el propio jugador).
const nameOf = (slot) => esc(net.room?.players[slot - 1]?.name || `J${slot}`);
const rivalSlot = () => (net.slot === 1 ? 2 : 1);

// ---------- Estado de la partida ----------
// Se monta al recibir "welcome": como jugador (tu mesa + la del rival) o como espectador (las dos).
const split = new SplitRenderer($('app'));
const game = {
  role: null,
  local: null, // LocalTable (solo jugador)
  remotes: {}, // slot -> RemoteTable (rival, o las dos mesas si eres espectador)
  views: [], // [{ table, state }] en orden izquierda, derecha
  // Partida según el servidor. Los instantes van en performance.now() de este navegador.
  match: { phase: 'waiting', round: 1, startAt: 0, endAt: 0, duration: 180_000, result: null },
};

function setupGame(role, slot) {
  if (game.role) {
    // Si cambiara el rol (raro), lo más limpio es empezar de cero.
    if (game.role !== role) location.reload();
    return;
  }
  game.role = role;
  if (role === 'player') {
    const rivalSlot = slot === 1 ? 2 : 1;
    const local = new LocalTable();
    game.local = local;
    game.remotes[rivalSlot] = new RemoteTable();
    split.createView(local.table, THEMES.blue);
    split.createView(game.remotes[rivalSlot].table, THEMES.red);
    game.views = [local, game.remotes[rivalSlot]];
    wireLocal(local);
    game.remotes[rivalSlot].onEvent = (key, points, vars) => callout('right', key, points, vars);
    show(hud.help, true);
  } else {
    game.remotes[1] = new RemoteTable();
    game.remotes[2] = new RemoteTable();
    split.createView(game.remotes[1].table, THEMES.blue);
    split.createView(game.remotes[2].table, THEMES.red);
    game.views = [game.remotes[1], game.remotes[2]];
    game.remotes[1].onEvent = (key, points, vars) => callout('left', key, points, vars);
    game.remotes[2].onEvent = (key, points, vars) => callout('right', key, points, vars);
    setMessage('msg.spectator');
  }
  paintLabels();
  for (const r of Object.values(game.remotes)) r.interpDelay = 30;
}

// Nombre y avatar de cada marcador.
function paintLabels() {
  if (!game.role) return;
  const players = net.room?.players || [];
  let left;
  let right;
  if (game.role === 'player') {
    left = { name: profile.data?.name || t('label.you'), avatar: profile.data?.avatar };
    right = players[rivalSlot() - 1] || { name: t('label.rival'), avatar: '' };
  } else {
    left = players[0] || { name: 'J1', avatar: '' };
    right = players[1] || { name: 'J2', avatar: '' };
  }
  hud.leftLabel.textContent = left.name;
  hud.rightLabel.textContent = right.name;
  hud.leftAvatar.textContent = left.avatar || DEFAULT_AVATAR;
  hud.rightAvatar.textContent = right.avatar || '❔';
  show(hud.leftCard, true);
  show(hud.rightCard, true);
}

// ---------- Avisos ----------
// El mensaje de abajo se guarda como clave para poder retraducirlo si cambias de idioma.
let messageKey = '';
function setMessage(key) {
  messageKey = key;
  hud.msg.textContent = key ? t(key) : '';
  show(hud.msg, !!key);
}

let toastTimer = null;
function toast(text, kind = '') {
  hud.toast.textContent = text;
  hud.toast.className = `half-left show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (hud.toast.className = 'half-left'), 2200);
}

// Aviso grande de un logro encima de una mesa ("¡PASARELA! +20.000").
const BIG = new Set(['ev.jackpot', 'ev.monster']);
function callout(side, key, points, vars) {
  const el = side === 'left' ? hud.calloutLeft : hud.calloutRight;
  el.innerHTML = `${t(key, vars)}${points ? `<small>+${fmt(points)}</small>` : ''}`;
  el.className = `callout half-${side}${BIG.has(key) ? ' big' : ''}`;
  void el.offsetWidth; // reinicia la animación aunque ya se estuviera viendo otro aviso
  el.classList.add('show');
}

const paintMult = (el, mult) => {
  const text = mult > 1 ? `×${mult}` : '';
  if (el.textContent !== text) el.textContent = text;
};

// Bolas que le quedan a un jugador: ●●○ (o "SIN BOLAS").
function renderBalls(el, left, out) {
  const key = out ? 'out' : String(left);
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.classList.toggle('out', !!out);
  if (out) el.textContent = t('balls.out');
  else {
    el.innerHTML = Array.from({ length: BALLS }, (_, i) => (i < left ? '●' : '<span class="gone">●</span>')).join('');
  }
}

function wireLocal(local) {
  local.onEvent = (key, points, vars) => callout('left', key, points, vars);
  local.onChange = () => {
    hud.leftScore.textContent = fmt(local.state.score);
    paintMult(hud.leftMult, local.state.rules.mult);
    renderBalls(hud.leftBalls, local.state.ballsLeft, local.state.out);
  };
  local.onMessage = setMessage;
  local.onToast = (key, kind) => toast(t(key), kind);
  // Pierdes una bola propia -> se la regalamos al rival (el WebSocket garantiza que llega).
  local.onBallLost = (left) => {
    const rivalAlive = net.connected && !net.rival?.out && game.match.phase === 'playing';
    if (rivalAlive) net.send({ k: 'gift' });
    const rest = left === 0 ? t('toast.lastBall') : t('toast.ballsLeft', { n: left });
    toast(t(rivalAlive ? 'toast.ballLostGift' : 'toast.ballLost', { rest }), 'lost');
  };
  local.onOut = () => {
    audio.play('out');
    toast(t('toast.out'), 'lost');
  };
  local.onSound = (name) => audio.play(name);
  local.onChange();
}

// ---------- Pantalla de inicio ----------
const net = new Net();

// error: código de error (se traduce con t('error.<código>')).
function showLobby(error = '') {
  net.leave();
  if (game.role) {
    // Salir de una partida: volvemos a la URL limpia y recargamos para empezar de cero.
    location.href = location.pathname + (error ? `?error=${encodeURIComponent(error)}` : '');
    return;
  }
  history.replaceState(null, '', location.pathname);
  hud.lobbyError.textContent = error ? t(`error.${error}`) : '';
  show(hud.lobby, true);
  show(hud.searching, false);
}

function startJoin(mode) {
  if (!profile.data) return; // aún cargando el perfil
  hud.lobbyError.textContent = '';
  net.token = profile.token;
  if (mode.type === 'quick') show(hud.searching, true);
  net.join(mode);
}

$('btn-quick').onclick = () => startJoin({ type: 'quick' });
$('btn-create').onclick = () => startJoin({ type: 'create' });
$('btn-cancel').onclick = () => showLobby();
$('join-form').onsubmit = (e) => {
  e.preventDefault();
  const code = hud.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) hud.lobbyError.textContent = t('lobby.enterCode');
  else startJoin({ type: 'code', code });
};
hud.codeInput.oninput = () => (hud.codeInput.value = hud.codeInput.value.toUpperCase());

async function copyLink(button) {
  try {
    await navigator.clipboard.writeText(shareUrl(net.code));
    const old = button.textContent;
    button.textContent = t('room.copied');
    setTimeout(() => (button.textContent = old), 1500);
  } catch {
    prompt(t('room.copyPrompt'), shareUrl(net.code));
  }
}
hud.copyLink.onclick = () => copyLink(hud.copyLink);
const paintRoomCode = () => {
  const reveal = hud.roomCode.classList.contains('revealed');
  hud.roomCode.textContent = reveal ? t('room.code', { code: net.code }) : t('room.showCode');
};
hud.roomCode.onclick = () => {
  hud.roomCode.classList.toggle('revealed');
  paintRoomCode();
  hud.roomCode.blur();
};
// Los botones que se crean dentro de los avisos (copiar enlace, volver al inicio).
document.addEventListener('click', (e) => {
  const action = e.target.dataset?.action;
  if (action === 'copy') copyLink(e.target);
  if (action === 'lobby') showLobby();
  if (action === 'rematch') {
    net.send({ k: 'rematch' });
    e.target.disabled = true;
    e.target.textContent = t('result.waiting');
  }
});

// ---------- Eventos de red ----------
net.on('queued', () => show(hud.searching, true));

net.on('welcome', (msg) => {
  show(hud.lobby, false);
  show(hud.searching, false);
  history.replaceState(null, '', `?sala=${msg.code}`);
  setupGame(msg.role, msg.slot);
  // Si recargaste la página, el servidor te devuelve cómo ibas en la ronda actual.
  if (game.local) {
    if (msg.round !== game.local.round) game.local.reset(msg.round);
    game.local.restore(msg.score, msg.balls);
    // Ya estamos en la ronda buena: que el primer estado de la sala no lo tome por una revancha.
    game.match.round = msg.round;
    for (const r of Object.values(game.remotes)) r.round = msg.round;
  }
  show(hud.roomBar, true);
  hud.roomCode.classList.remove('revealed');
  paintRoomCode();
});

net.on('error', (code) => {
  if (code === 'replaced') {
    showModal(t('error.replaced'));
    return;
  }
  if (code === 'auth') {
    // El servidor no reconoce tu perfil (p. ej. se borró la base de datos): empezamos uno nuevo.
    profile.forget();
    location.reload();
    return;
  }
  showLobby(['not-found', 'full', 'bad-request'].includes(code) ? code : 'connection');
});

net.on('status', (status) => {
  if (status === 'reconnecting' && game.role) {
    hud.net.innerHTML = t('net.lost');
  }
  if (status === 'connecting' && !game.role && net.mode?.type !== 'quick') show(hud.searching, true);
});

net.on('room', (room) => {
  hud.spectators.textContent = room.spectators;
  applyMatch(room);
  renderRoom(room);
  paintLabels();
});

let received = { 1: 0, 2: 0 };
net.on('message', (msg, recvTime) => {
  if (msg.k === 'snap') {
    const remote = game.role === 'spectator' ? game.remotes[msg.from] : game.remotes[net.slot === 1 ? 2 : 1];
    remote?.push(msg, recvTime);
    received[msg.from] = (received[msg.from] || 0) + 1;
  } else if (msg.k === 'gift') {
    game.local?.receiveGift();
  }
});

// ---------- Avisos de estado de la sala ----------
let graceTimer = null;

function showModal(html) {
  hud.modal.innerHTML = html;
  show(hud.modal, true);
}

// ---------- Partida: fases, reloj y resultado ----------
function applyMatch(room) {
  const m = room.match;
  const now = performance.now();
  const prev = game.match;
  // Revancha: empieza una ronda nueva, todo a cero.
  if (m.round !== prev.round) {
    game.local?.reset(m.round);
    for (const r of Object.values(game.remotes)) {
      r.reset();
      r.round = m.round;
      r.state.score = 0;
      r.state.ballsLeft = BALLS;
    }
  }
  if (prev.phase !== 'playing' && m.phase === 'playing') goFlash = now; // "¡YA!"
  if (prev.phase !== 'over' && m.phase === 'over' && m.result && game.role) {
    const w = m.result.winner;
    audio.play(w === 0 ? 'draw' : game.role === 'spectator' || w === net.slot ? 'win' : 'lose');
  }
  audio.playMusic(m.phase === 'countdown' || m.phase === 'playing' ? 'music-match' : 'music-menu');
  game.match = {
    phase: m.phase,
    round: m.round,
    startAt: now + m.startsIn,
    endAt: now + m.endsIn,
    duration: m.duration,
    result: m.result,
  };
  const local = game.local;
  if (local) {
    const started = local.phase !== 'playing' && m.phase === 'playing';
    local.phase = m.phase;
    if (started) {
      local.waitingLaunch = false; // vuelve a enseñar "Mantén ESPACIO…"
      setMessage('');
    }
    if (m.phase === 'over') {
      for (const side of ['left', 'right']) local.setFlipper(side, false);
      local.state.charging = false;
    }
  }
  if (m.phase === 'waiting' && local) setMessage('msg.waitRival');
  else if (m.phase === 'countdown' && local) setMessage('');
  else if (m.phase === 'over' && local) setMessage('');
}

let goFlash = -1e9;
let lastTick = null;
function updateClock(now) {
  const m = game.match;
  if (!game.role) return;
  show(hud.clock, true);
  if (m.phase === 'over' && hud.clock.dataset.round === String(m.round)) {
    hud.clock.classList.remove('low');
    show(hud.countdown, false);
    return; // partida terminada: el reloj se queda donde estaba
  }
  hud.clock.dataset.round = m.round;
  const ms = m.phase === 'waiting' ? m.duration : m.phase === 'over' ? 0 : m.phase === 'countdown' ? m.duration : m.endAt - now;
  const secs = Math.max(0, Math.ceil(ms / 1000));
  hud.clock.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  hud.clock.classList.toggle('low', m.phase === 'playing' && secs <= 30);

  let big = '';
  if (m.phase === 'countdown') big = String(Math.max(1, Math.ceil((m.startAt - now) / 1000)));
  else if (m.phase === 'playing' && now - goFlash < 800) big = t('countdown.go');
  if (hud.countdown.textContent !== big) {
    if (big && m.phase === 'countdown') audio.play('beep');
    hud.countdown.textContent = big;
  }
  // Últimos 10 segundos: tic-tac.
  if (m.phase === 'playing' && secs <= 10 && secs > 0 && secs !== lastTick) audio.play('tick');
  lastTick = secs;
  show(hud.countdown, !!big);
}

function resultHtml(room) {
  const { winner, reason, records } = room.match.result;
  const [p1, p2] = room.players;
  const player = game.role === 'player';
  const me = player ? room.players[net.slot - 1] : null;
  const rival = player ? room.players[rivalSlot() - 1] : null;

  let title;
  let cls = '';
  if (winner === 0) title = t('result.draw');
  else if (!player) title = t('result.wins', { name: nameOf(winner) });
  else if (winner === net.slot) [title, cls] = [t('result.won'), 'win'];
  else [title, cls] = [t('result.lost'), 'lose'];

  let why = t('result.time');
  if (reason === 'abandoned') why = t('result.abandoned', { name: nameOf(winner === 1 ? 2 : 1) });
  else if (reason === 'out') {
    const outs = room.players.filter((p) => p?.out);
    if (outs.length === 2) why = t('result.noBalls');
    else if (outs[0]) {
      const o = outs[0].slot;
      why = player && o === net.slot ? t('result.youOut') : t('result.out', { name: nameOf(o) });
    }
  }

  const scores = player
    ? `${t('result.you')} <b>${fmt(me.score)}</b> · ${nameOf(rivalSlot())} <b>${fmt(rival.score)}</b>`
    : `${nameOf(1)} <b>${fmt(p1.score)}</b> · ${nameOf(2)} <b>${fmt(p2.score)}</b>`;

  // Récord y racha (llegan un momento después: cuando el servidor los ha guardado).
  let record = '';
  const mine = player && records?.[net.slot];
  if (mine?.newBest) record += `<span class="record">${t('result.newBest')}</span>`;
  if (mine && winner === net.slot && mine.streak >= 2) record += `<span class="record">${t('result.streak', { n: mine.streak })}</span>`;

  let actions = `<button data-action="lobby">${t('result.lobby')}</button>`;
  let note = '';
  if (!room.ended) {
    if (player) {
      const btn = me.rematch
        ? `<button disabled>${t('result.waiting')}</button>`
        : `<button class="primary" data-action="rematch">${t('result.rematch')}</button>`;
      actions = btn + actions;
      if (rival.rematch && !me.rematch) note = `<small>${t('result.wantsRematch', { name: nameOf(rivalSlot()) })}</small>`;
      else if (!rival.online) note = `<small>${t('result.left', { name: nameOf(rivalSlot()) })}</small>`;
    } else if (room.players.some((p) => p.rematch)) note = `<small>${t('result.waitingRematch')}</small>`;
  }
  return `<h2 class="${cls}">${title}</h2><small>${why}</small><div class="scores">${scores}</div>${record}${note}<div class="actions">${actions}</div>`;
}

// Qué ve cada uno según el estado de la sala.
function renderRoom(room) {
  clearInterval(graceTimer);
  const at = performance.now(); // momento en que llegó este estado (para la cuenta atrás)
  const players = room.players;

  if (room.match.phase === 'over' && room.match.result) {
    showModal(resultHtml(room));
  } else if (room.ended) {
    const text = t('result.abandoned', { name: nameOf(room.ended.slot) });
    showModal(`${text}<button data-action="lobby">${t('result.lobby')}</button>`);
  } else show(hud.modal, false);

  // Texto del aviso para la mesa de un jugador (o su hueco si aún no ha llegado).
  const seatText = (p, isRival) => {
    if (!p) {
      return isRival
        ? `${t('seat.waitRival')}<small>${t('seat.share')}</small><button data-action="copy">${t('room.copy')}</button>`
        : t('seat.waitPlayer');
    }
    if (!p.online) {
      const left = Math.max(0, Math.ceil((p.graceMs - (performance.now() - at)) / 1000));
      return `${t('seat.disconnected', { name: nameOf(p.slot) })}<small>${t('seat.waitBack', { s: left })}</small>`;
    }
    if (p.out && room.match.phase === 'playing') {
      const other = p.slot === 1 ? 2 : 1;
      const score = fmt(p.score);
      const need = isRival ? t('seat.beat', { score }) : t('seat.needBeat', { name: nameOf(other), score });
      return `${t('seat.out', { name: nameOf(p.slot) })}<small>${need}</small>`;
    }
    return '';
  };
  // Tu propia mesa, cuando te quedas sin bolas.
  const ownText = () => {
    const me = players[net.slot - 1];
    if (!me?.out || room.match.phase !== 'playing') return '';
    return `${t('seat.youOut')}<small>${t('seat.youOutSub', { name: nameOf(rivalSlot()), score: fmt(me.score) })}</small>`;
  };

  const paint = () => {
    let left = '';
    let right = '';
    if (game.role === 'player') {
      left = ownText();
      right = seatText(net.rival, true);
    } else {
      left = seatText(players[0], false);
      right = seatText(players[1], false);
    }
    hud.overlayLeft.innerHTML = left;
    hud.overlayRight.innerHTML = right;
    const hide = !!room.ended || room.match.phase === 'over';
    show(hud.overlayLeft, !!left && !hide);
    show(hud.overlayRight, !!right && !hide);
  };
  paint();
  if (players.some((p) => p && !p.online)) graceTimer = setInterval(paint, 250);

  // Si un jugador no está conectado, vaciamos su mesa (no tiene sentido congelarla).
  for (const p of players) if (p && !p.online) game.remotes[p.slot]?.reset();
  // Marcadores cuando aún no llegan snapshots (p. ej. jugador desconectado).
  const scoreOf = (slot) => {
    const p = players[slot - 1];
    return p ? fmt(p.score) : '—';
  };
  const ballsOf = (el, slot) => {
    const p = players[slot - 1];
    if (p) renderBalls(el, p.balls, p.out);
    else el.textContent = '';
  };
  if (game.role === 'spectator') {
    hud.leftScore.textContent = scoreOf(1);
    hud.rightScore.textContent = scoreOf(2);
    ballsOf(hud.leftBalls, 1);
    ballsOf(hud.rightBalls, 2);
  } else if (game.role === 'player') {
    if (!net.rivalOnline) hud.rightScore.textContent = net.rival ? fmt(net.rival.score) : '—';
    ballsOf(hud.rightBalls, rivalSlot());
  }
}

// ---------- Entrada ----------
const keyMap = {
  KeyZ: 'left',
  ShiftLeft: 'left',
  ArrowLeft: 'left',
  Slash: 'right',
  ShiftRight: 'right',
  ArrowRight: 'right',
};

window.addEventListener('keydown', (e) => {
  const local = game.local;
  if (!local || e.target.tagName === 'INPUT') return;
  if (['Space', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (keyMap[e.code]) local.setFlipper(keyMap[e.code], true);
  if (e.code === 'Space' || e.code === 'ArrowDown') local.startCharge();
});

window.addEventListener('keyup', (e) => {
  const local = game.local;
  if (!local) return;
  if (keyMap[e.code]) local.setFlipper(keyMap[e.code], false);
  if (e.code === 'Space' || e.code === 'ArrowDown') local.releasePlunger();
});

// Si la ventana pierde el foco no llegan los keyup: soltamos todo.
window.addEventListener('blur', () => {
  if (!game.local) return;
  game.local.setFlipper('left', false);
  game.local.setFlipper('right', false);
  game.local.releasePlunger();
});

// ---------- Sonido ----------
const muteBtn = $('mute');
const paintMute = () => (muteBtn.textContent = audio.muted ? '🔇' : '🔊');
muteBtn.onclick = () => {
  audio.toggleMute();
  paintMute();
  muteBtn.blur();
};
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && e.target.tagName !== 'INPUT') {
    audio.toggleMute();
    paintMute();
  }
});
paintMute();
audio.playMusic('music-menu');

// ---------- Bucle ----------
let last = performance.now();
let lastSend = 0;
let acc = 0;

// Un "tick" de juego: física, envío de snapshot y (si la pestaña se ve) render.
function tick(now, render) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const local = game.local;

  if (local) {
    acc += dt;
    while (acc >= STEP) {
      local.update(STEP);
      acc -= STEP;
    }
    // Mandamos snapshots aunque el rival no esté: los usan los espectadores y el servidor
    // guarda tu puntuación por si recargas.
    if (net.open && net.ready && now - lastSend >= SEND_INTERVAL - 2) {
      net.send(local.snapshot(now));
      lastSend = now;
    }
  }

  for (const [slot, remote] of Object.entries(game.remotes)) {
    if (!remote.buffer.length) continue;
    // Colchón adaptativo: un intervalo de envío + el jitter que estamos viendo.
    const target = Math.min(150, SEND_INTERVAL + remote.jitter + 4);
    remote.interpDelay += (target - remote.interpDelay) * 0.02;
    remote.apply(now, remote.interpDelay);
    const leftSide = game.role === 'spectator' && Number(slot) === 1;
    (leftSide ? hud.leftScore : hud.rightScore).textContent = fmt(remote.state.score);
    paintMult(leftSide ? hud.leftMult : hud.rightMult, remote.state.rules.mult);
    const p = net.room?.players[slot - 1];
    renderBalls(leftSide ? hud.leftBalls : hud.rightBalls, remote.state.ballsLeft, p?.out);
  }
  updateClock(now);

  if (render && game.views.length) {
    split.views.forEach((view, i) => view.sync(game.views[i].state, dt));
    split.render();
  }
}

let lastFrameAt = 0;
function frame(now) {
  lastFrameAt = performance.now();
  tick(now, true);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Si el navegador deja de animar la página (pestaña oculta, ventana tapada o minimizada…),
// el worker toma el relevo para que la partida siga viva para el rival y los espectadores.
const ticker = new Worker(new URL('./ticker.js', import.meta.url));
ticker.onmessage = () => {
  const now = performance.now();
  if (now - lastFrameAt > 100) tick(now, false);
};

// Medidor de red, cada medio segundo.
let lastStats = performance.now();
setInterval(() => {
  const now = performance.now();
  const secs = (now - lastStats) / 1000;
  const hz = { 1: received[1] / secs, 2: received[2] / secs };
  received = { 1: 0, 2: 0 };
  lastStats = now;
  if (!game.role) return show(hud.net, false);
  show(hud.net, true);
  if (!net.open) return; // el aviso de "reconectando" ya está puesto

  if (game.role === 'spectator') {
    hud.net.innerHTML = `<b>${t('net.spectator')}</b> · ${nameOf(1)} ${hz[1].toFixed(0)} Hz · ${nameOf(2)} ${hz[2].toFixed(0)} Hz`;
    return;
  }
  const remote = game.remotes[rivalSlot()];
  if (!net.rivalOnline || net.rtt == null) {
    hud.net.innerHTML = `<b>J${net.slot}</b> · ${t('net.noRival')}`;
    return;
  }
  const delay = net.rtt / 2 + remote.interpDelay;
  const cls = delay < 80 ? 'good' : delay < 150 ? 'ok' : 'bad';
  hud.net.innerHTML =
    `<b>J${net.slot}</b> · ` +
    t('net.line', {
      rtt: net.rtt.toFixed(0),
      cls,
      delay: delay.toFixed(0),
      hz: hz[rivalSlot()].toFixed(0),
      jitter: remote.jitter.toFixed(0),
    });
}, 500);

// ---------- Perfil ----------
function paintStats() {
  const s = profile.data?.stats;
  if (!s) return;
  const rate = s.played ? `${Math.round((s.wins / s.played) * 100)} %` : '—';
  const items = [
    ['stats.played', fmt(s.played)],
    ['stats.wins', fmt(s.wins)],
    ['stats.losses', fmt(s.losses)],
    ['stats.draws', fmt(s.draws)],
    ['stats.winRate', rate],
    ['stats.best', fmt(s.best)],
    ['stats.streak', fmt(s.streak)],
    ['stats.bestStreak', fmt(s.bestStreak)],
  ];
  hud.profileStats.innerHTML = items.map(([k, v]) => `<div class="stat"><b>${v}</b><span>${t(k)}</span></div>`).join('');
}

function paintMe() {
  hud.meName.textContent = profile.data?.name || '';
  hud.meAvatar.textContent = profile.data?.avatar || '';
  show(hud.me, !!profile.data);
}

// Selector de avatar: se guarda al momento, sin pulsar "Guardar".
function paintAvatars() {
  const current = profile.data?.avatar || DEFAULT_AVATAR;
  hud.profileAvatars.innerHTML = AVATARS.map(
    (a) => `<button type="button" data-avatar="${a}" class="${a === current ? 'selected' : ''}">${a}</button>`,
  ).join('');
}
hud.profileAvatars.onclick = async (e) => {
  const avatar = e.target.closest('button')?.dataset.avatar;
  if (!avatar || avatar === profile.data?.avatar) return;
  const before = profile.data.avatar;
  profile.data.avatar = avatar; // se ve al instante; si falla, lo deshacemos
  paintAvatars();
  hud.profileError.className = '';
  hud.profileError.textContent = '';
  try {
    await profile.update({ avatar });
  } catch {
    profile.data.avatar = before;
    hud.profileError.textContent = t('save-error');
  }
  paintAvatars();
  paintMe();
  paintLabels();
};

hud.profileLang.innerHTML = LANGS.map((l) => `<option value="${l.code}">${l.name}</option>`).join('');

async function openProfile() {
  hud.profileName.value = profile.data?.name || '';
  hud.profileLang.value = getLang();
  hud.profileError.textContent = '';
  paintStats();
  paintAvatars();
  show(hud.profile, true);
  // Las estadísticas pueden haber cambiado desde que se cargó la página.
  try {
    await profile.load(getLang());
    paintStats();
  } catch {}
}
const closeProfile = () => show(hud.profile, false);

$('btn-profile').onclick = openProfile;
$('profile-close').onclick = closeProfile;
hud.profile.onclick = (e) => e.target === hud.profile && closeProfile();
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') closeProfile();
});

// Guardamos con el botón o con Enter, sin depender del envío del formulario.
$('profile-form').onsubmit = (e) => e.preventDefault();
$('profile-save').onclick = saveName;
hud.profileName.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  saveName();
});
async function saveName() {
  hud.profileError.className = '';
  try {
    await profile.update({ name: hud.profileName.value });
    hud.profileName.value = profile.data.name;
    hud.profileError.textContent = t('profile.saved');
    hud.profileError.className = 'ok';
    paintMe();
    paintLabels();
  } catch (err) {
    hud.profileError.textContent = t(err.message.startsWith('name-') ? err.message : 'save-error');
  }
}

hud.profileLang.onchange = async () => {
  setLang(hud.profileLang.value);
  try {
    await profile.update({ lang: hud.profileLang.value });
  } catch {}
};

// Al cambiar de idioma, volvemos a pintar todo lo que se genera desde el código.
onLangChange(() => {
  paintMe();
  paintStats();
  paintLabels();
  paintMute();
  if (net.code) paintRoomCode();
  if (messageKey) setMessage(messageKey);
  if (net.room) renderRoom(net.room);
  for (const el of [hud.leftBalls, hud.rightBalls]) delete el.dataset.key;
});

// ---------- Arranque ----------
applyStatic();
const params = new URLSearchParams(location.search);
const initialCode = (params.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
if (initialCode) show(hud.lobby, false);
else {
  const err = params.get('error');
  if (err) hud.lobbyError.textContent = t(`error.${err}`);
  if (err) history.replaceState(null, '', location.pathname);
}

// Primero el perfil (se crea solo la primera vez); después, si venías con ?sala=CÓDIGO
// (enlace compartido o recarga), entramos directamente.
async function boot() {
  for (;;) {
    try {
      await profile.load(getLang());
      break;
    } catch {
      hud.lobbyError.textContent = t('lobby.offline');
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  if (hud.lobbyError.textContent === t('lobby.offline')) hud.lobbyError.textContent = '';
  if (profile.data.lang !== getLang()) setLang(profile.data.lang);
  paintMe();
  if (initialCode) startJoin({ type: 'code', code: initialCode });
}
boot();

// Acceso para depurar desde la consola.
window.pinpals = { game, net, audio, profile, split };

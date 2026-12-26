import './style.css';
import { LocalTable, RemoteTable, BALLS } from './game.js';
import { SplitRenderer, THEMES } from './render.js';
import { Net } from './net.js';
import { audio } from './audio.js';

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
};

const fmt = (n) => n.toLocaleString('es-ES');
const show = (el, on) => el.classList.toggle('hidden', !on);
const shareUrl = (code) => `${location.origin}${location.pathname}?sala=${code}`;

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
    hud.leftLabel.textContent = `TÚ · J${slot}`;
    hud.rightLabel.textContent = `RIVAL · J${rivalSlot}`;
    show(hud.help, true);
  } else {
    game.remotes[1] = new RemoteTable();
    game.remotes[2] = new RemoteTable();
    split.createView(game.remotes[1].table, THEMES.blue);
    split.createView(game.remotes[2].table, THEMES.red);
    game.views = [game.remotes[1], game.remotes[2]];
    hud.leftLabel.textContent = 'J1';
    hud.rightLabel.textContent = 'J2';
    hud.msg.textContent = 'Modo espectador';
    show(hud.msg, true);
  }
  for (const r of Object.values(game.remotes)) r.interpDelay = 30;
}

// ---------- Avisos ----------
let toastTimer = null;
function toast(text, kind = '') {
  hud.toast.textContent = text;
  hud.toast.className = `half-left show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (hud.toast.className = 'half-left'), 2200);
}

// Bolas que le quedan a un jugador: ●●○ (o "SIN BOLAS").
function renderBalls(el, left, out) {
  const key = out ? 'out' : String(left);
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.classList.toggle('out', !!out);
  if (out) el.textContent = 'SIN BOLAS';
  else {
    el.innerHTML = Array.from({ length: BALLS }, (_, i) => (i < left ? '●' : '<span class="gone">●</span>')).join('');
  }
}

function wireLocal(local) {
  local.onChange = () => {
    hud.leftScore.textContent = fmt(local.state.score);
    renderBalls(hud.leftBalls, local.state.ballsLeft, local.state.out);
  };
  local.onMessage = (text) => {
    hud.msg.textContent = text;
    show(hud.msg, !!text);
  };
  local.onToast = toast;
  // Pierdes una bola propia -> se la regalamos al rival (el WebSocket garantiza que llega).
  local.onBallLost = (left) => {
    const rivalAlive = net.connected && !net.rival?.out && game.match.phase === 'playing';
    if (rivalAlive) net.send({ k: 'gift' });
    const rest = left === 0 ? 'Era tu última bola' : `Te quedan ${left}`;
    toast(rivalAlive ? `Bola perdida: el rival recibe una bola gratis · ${rest}` : `Bola perdida · ${rest}`, 'lost');
  };
  local.onOut = () => {
    audio.play('out');
    toast('Te has quedado sin bolas', 'lost');
  };
  local.onSound = (name) => audio.play(name);
  local.onChange();
}

// ---------- Pantalla de inicio ----------
const net = new Net();

function showLobby(error = '') {
  net.leave();
  if (game.role) {
    // Salir de una partida: volvemos a la URL limpia y recargamos para empezar de cero.
    location.href = location.pathname + (error ? `?error=${encodeURIComponent(error)}` : '');
    return;
  }
  history.replaceState(null, '', location.pathname);
  hud.lobbyError.textContent = error;
  show(hud.lobby, true);
  show(hud.searching, false);
}

function startJoin(mode) {
  hud.lobbyError.textContent = '';
  if (mode.type === 'quick') show(hud.searching, true);
  net.join(mode);
}

$('btn-quick').onclick = () => startJoin({ type: 'quick' });
$('btn-create').onclick = () => startJoin({ type: 'create' });
$('btn-cancel').onclick = () => showLobby();
$('join-form').onsubmit = (e) => {
  e.preventDefault();
  const code = hud.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) hud.lobbyError.textContent = 'Escribe el código de la sala';
  else startJoin({ type: 'code', code });
};
hud.codeInput.oninput = () => (hud.codeInput.value = hud.codeInput.value.toUpperCase());

async function copyLink(button) {
  try {
    await navigator.clipboard.writeText(shareUrl(net.code));
    const old = button.textContent;
    button.textContent = '¡Copiado!';
    setTimeout(() => (button.textContent = old), 1500);
  } catch {
    prompt('Copia este enlace:', shareUrl(net.code));
  }
}
hud.copyLink.onclick = () => copyLink(hud.copyLink);
hud.roomCode.onclick = () => {
  const reveal = !hud.roomCode.classList.contains('revealed');
  hud.roomCode.classList.toggle('revealed', reveal);
  hud.roomCode.textContent = reveal ? `Sala ${net.code}` : 'Ver código';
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
    e.target.textContent = 'Esperando al rival…';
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
  hud.roomCode.textContent = 'Ver código';
  hud.roomCode.classList.remove('revealed');
});

net.on('error', (code) => {
  const texts = {
    'not-found': 'Esa sala no existe o ya ha terminado.',
    full: 'La sala está llena.',
    'bad-request': 'No se ha podido entrar en la sala.',
  };
  if (code === 'replaced') {
    showModal('Has abierto esta partida en otra pestaña.<small>Sigue jugando desde allí.</small>');
    return;
  }
  showLobby(texts[code] || 'Error de conexión.');
});

net.on('status', (status) => {
  if (status === 'reconnecting' && game.role) {
    hud.net.innerHTML = '<b class="bad">Conexión perdida</b> · reconectando…';
  }
  if (status === 'connecting' && !game.role && net.mode?.type !== 'quick') show(hud.searching, true);
});

net.on('room', (room) => {
  hud.spectators.textContent = room.spectators;
  applyMatch(room);
  renderRoom(room);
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
      local.onMessage('');
    }
    if (m.phase === 'over') {
      for (const side of ['left', 'right']) local.setFlipper(side, false);
      local.state.charging = false;
    }
  }
  if (m.phase === 'waiting' && local) {
    hud.msg.textContent = 'La partida empieza cuando llegue tu rival';
    show(hud.msg, true);
  } else if (m.phase === 'countdown' && local) show(hud.msg, false);
  else if (m.phase === 'over') show(hud.msg, game.role === 'spectator');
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
  else if (m.phase === 'playing' && now - goFlash < 800) big = '¡YA!';
  if (hud.countdown.textContent !== big) {
    if (big && big !== '¡YA!') audio.play('beep');
    hud.countdown.textContent = big;
  }
  // Últimos 10 segundos: tic-tac.
  if (m.phase === 'playing' && secs <= 10 && secs > 0 && secs !== lastTick) audio.play('tick');
  lastTick = secs;
  show(hud.countdown, !!big);
}

function resultHtml(room) {
  const { winner, reason } = room.match.result;
  const [p1, p2] = room.players;
  const player = game.role === 'player';
  const me = player ? room.players[net.slot - 1] : null;
  const rival = player ? room.players[net.slot === 1 ? 1 : 0] : null;
  const name = (slot) => (player ? (slot === net.slot ? 'Tú' : 'El rival') : `J${slot}`);

  let title;
  let cls = '';
  if (winner === 0) title = 'Empate';
  else if (!player) title = `Gana J${winner}`;
  else if (winner === net.slot) [title, cls] = ['¡Has ganado!', 'win'];
  else [title, cls] = ['Has perdido', 'lose'];

  let why = 'Se acabó el tiempo';
  if (reason === 'abandoned') {
    const gone = winner === 1 ? 2 : 1;
    why = player ? 'El rival ha abandonado la partida' : `J${gone} ha abandonado la partida`;
  } else if (reason === 'out') {
    const outs = room.players.filter((p) => p?.out);
    if (outs.length === 2) why = 'Nadie tiene bolas';
    else if (outs[0]) {
      const o = outs[0].slot;
      why = player && o === net.slot ? 'Te has quedado sin bolas' : `${player ? 'El rival' : `J${o}`} se ha quedado sin bolas`;
    }
  }

  const scores = player
    ? `Tú <b>${fmt(me.score)}</b> · Rival <b>${fmt(rival.score)}</b>`
    : `J1 <b>${fmt(p1.score)}</b> · J2 <b>${fmt(p2.score)}</b>`;

  let actions = '<button data-action="lobby">Volver al inicio</button>';
  let note = '';
  if (!room.ended) {
    if (player) {
      const btn = me.rematch
        ? '<button disabled>Esperando al rival…</button>'
        : '<button class="primary" data-action="rematch">Revancha</button>';
      actions = btn + actions;
      if (rival.rematch && !me.rematch) note = '<small>El rival quiere la revancha</small>';
      else if (!rival.online) note = '<small>El rival se ha desconectado</small>';
    } else if (room.players.some((p) => p.rematch)) note = '<small>Esperando revancha…</small>';
  }
  return `<h2 class="${cls}">${title}</h2><small>${why}</small><div class="scores">${scores}</div>${note}<div class="actions">${actions}</div>`;
}

// Qué ve cada uno según el estado de la sala.
function renderRoom(room) {
  clearInterval(graceTimer);
  const at = performance.now(); // momento en que llegó este estado (para la cuenta atrás)
  const players = room.players;

  if (room.match.phase === 'over' && room.match.result) {
    showModal(resultHtml(room));
  } else if (room.ended) {
    const who = game.role === 'player' && room.ended.slot === net.slot ? 'Tu partida' : `J${room.ended.slot}`;
    const text =
      game.role === 'player' && room.ended.slot !== net.slot
        ? 'El rival ha abandonado la partida'
        : `${who} ha abandonado la partida`;
    showModal(`${text}<button data-action="lobby">Volver al inicio</button>`);
  } else show(hud.modal, false);

  // Texto del aviso para la mesa de un jugador (o su hueco si aún no ha llegado).
  const seatText = (p, isRival) => {
    if (!p) {
      return isRival
        ? `Esperando rival…<small>Comparte el enlace con tu rival</small><button data-action="copy">Copiar enlace</button>`
        : 'Esperando jugador…';
    }
    if (!p.online) {
      const left = Math.ceil((p.graceMs - (performance.now() - at)) / 1000);
      const who = isRival ? 'El rival' : `J${p.slot}`;
      return `${who} se ha desconectado<small>Esperando a que vuelva… ${Math.max(0, left)} s</small>`;
    }
    if (p.out && room.match.phase === 'playing') {
      const other = players[p.slot === 1 ? 1 : 0];
      const need = `<small>${isRival ? 'Supera' : `J${other.slot} necesita superar`} <b>${fmt(p.score)}</b> para ganar</small>`;
      return `${isRival ? 'El rival' : `J${p.slot}`} se ha quedado sin bolas${need}`;
    }
    return '';
  };
  // Tu propia mesa, cuando te quedas sin bolas.
  const ownText = () => {
    const me = players[net.slot - 1];
    if (!me?.out || room.match.phase !== 'playing') return '';
    return `Te has quedado sin bolas<small>El rival tiene que superar tus <b>${fmt(me.score)}</b> puntos</small>`;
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
    const rivalSlot = net.slot === 1 ? 2 : 1;
    if (!net.rivalOnline) hud.rightScore.textContent = net.rival ? fmt(net.rival.score) : '—';
    ballsOf(hud.rightBalls, rivalSlot);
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
    hud.net.innerHTML = `<b>Espectador</b> · J1 ${hz[1].toFixed(0)} Hz · J2 ${hz[2].toFixed(0)} Hz`;
    return;
  }
  const rivalSlot = net.slot === 1 ? 2 : 1;
  const remote = game.remotes[rivalSlot];
  if (!net.rivalOnline || net.rtt == null) {
    hud.net.innerHTML = `<b>J${net.slot}</b> · sin rival`;
    return;
  }
  const delay = net.rtt / 2 + remote.interpDelay;
  const cls = delay < 80 ? 'good' : delay < 150 ? 'ok' : 'bad';
  hud.net.innerHTML =
    `<b>J${net.slot}</b> · ping <b>${net.rtt.toFixed(0)} ms</b>` +
    ` · ves al rival con <b class="${cls}">~${delay.toFixed(0)} ms</b> de retraso` +
    ` · ${hz[rivalSlot].toFixed(0)} Hz · jitter ${remote.jitter.toFixed(0)} ms`;
}, 500);

// ---------- Arranque ----------
// Con ?sala=CÓDIGO en la URL entramos directamente (enlace compartido o recarga); si no, inicio.
const params = new URLSearchParams(location.search);
const initialCode = (params.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
if (initialCode) {
  show(hud.lobby, false);
  net.join({ type: 'code', code: initialCode });
} else {
  hud.lobbyError.textContent = params.get('error') || '';
  if (params.get('error')) history.replaceState(null, '', location.pathname);
}

// Acceso para depurar desde la consola.
window.pinpals = { game, net, audio };

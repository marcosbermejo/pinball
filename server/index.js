// Servidor de juego de Pinpals.
//
// El servidor no simula nada: cada jugador simula su mesa en su navegador y manda snapshots;
// aquí los reenviamos al rival y a los espectadores lo más rápido posible.
//
// Reglas de las salas:
//  - Se entra de tres formas: ?quick=1 (cola de partida rápida), ?create=1 (sala privada nueva)
//    o ?sala=CÓDIGO (unirse a una existente). Siempre con ?pid=ID del jugador.
//  - El primero en una sala es J1, el segundo J2; los demás entran como espectadores.
//  - Si un jugador se desconecta, su plaza queda reservada: solo él (mismo pid) puede volver y
//    recupera su puntuación. Si no vuelve a tiempo, la partida termina por abandono.
//
// Reglas de la partida (el servidor lleva el reloj y decide el resultado):
//  - Empieza con una cuenta atrás cuando están los dos jugadores. Dura MATCH_MS (3 min).
//  - Cada jugador tiene 3 bolas. Está eliminado cuando no le quedan bolas ni en la cola ni en
//    la mesa (una bola gratis en la mesa le mantiene vivo). Un eliminado no recibe bolas gratis.
//  - Si uno está eliminado y el otro le supera, gana el que sigue (en ese mismo instante).
//  - Si los dos están eliminados, o se acaba el tiempo, gana quien tenga más puntos.
//    A igualdad de puntos, empate.
//  - Si un jugador se desconecta durante la partida y no vuelve en PLAY_GRACE_MS, gana el otro.
//  - Al terminar, si los dos piden revancha, empieza otra ronda en la misma sala.
import http from 'node:http';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 8080;
const HEARTBEAT_MS = 5000; // detecta conexiones muertas (pestañas cerradas, wifi caída)
const GRACE_MS = Number(process.env.GRACE_MS) || 60_000; // plaza reservada fuera de la partida (esperando, resultado)
const PLAY_GRACE_MS = Number(process.env.PLAY_GRACE_MS) || 20_000; // plaza reservada en plena partida
const MATCH_MS = Number(process.env.MATCH_MS) || 180_000; // duración de la partida
const COUNTDOWN_MS = Number(process.env.COUNTDOWN_MS) || 3_000; // cuenta atrás antes de empezar
const BALLS = 3; // bolas propias de cada jugador
const MAX_SPECTATORS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L
const CODE_LENGTH = 5;

/**
 * @typedef {{ pid: string, slot: 1|2, ws: import('ws').WebSocket|null, score: number,
 *             balls: number, out: boolean, rematch: boolean,
 *             deadline: number|null, timer: NodeJS.Timeout|null }} Player
 * @typedef {{ phase: 'waiting'|'countdown'|'playing'|'over', round: number,
 *             startAt: number, endAt: number, timer: NodeJS.Timeout|null,
 *             result: null | { winner: 0|1|2, reason: 'time'|'out'|'abandoned' } }} Match
 * @typedef {{ code: string, players: Player[], spectators: Set<import('ws').WebSocket>,
 *             match: Match, ended: null | { reason: string, slot: number } }} Room
 */

/** @type {Map<string, Room>} */
const rooms = new Map();
/** Cola de partida rápida: como mucho hay un jugador esperando. */
let quickWaiting = null; // { ws, pid }

const server = http.createServer((req, res) => {
  // Render usa esta ruta como health check.
  let players = 0;
  let spectators = 0;
  for (const r of rooms.values()) {
    players += r.players.filter((p) => p.ws).length;
    spectators += r.spectators.size;
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(`pinpals ok · ${rooms.size} sala(s) · ${players} jugador(es) · ${spectators} espectador(es)\n`);
});

const wss = new WebSocketServer({ server, perMessageDeflate: false }); // sin compresión: menos latencia

const send = (ws, msg) => ws && ws.readyState === ws.OPEN && ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));

function newCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
}

function createRoom() {
  const room = {
    code: newCode(),
    players: [],
    spectators: new Set(),
    match: { phase: 'waiting', round: 1, startAt: 0, endAt: 0, timer: null, result: null },
    ended: null,
  };
  rooms.set(room.code, room);
  log(room, 'sala creada');
  return room;
}

const log = (room, text) => console.log(`[${room.code}] ${text}`);

// Estado público de la sala: lo reciben todos cada vez que cambia algo.
function roomState(room) {
  const now = Date.now();
  const m = room.match;
  return {
    k: 'room',
    code: room.code,
    players: [1, 2].map((slot) => {
      const p = room.players.find((x) => x.slot === slot);
      if (!p) return null;
      return {
        slot,
        online: !!p.ws,
        score: p.score,
        balls: p.balls,
        out: p.out,
        rematch: p.rematch,
        graceMs: p.deadline ? Math.max(0, p.deadline - now) : 0,
      };
    }),
    spectators: room.spectators.size,
    // Los tiempos van relativos a "ahora": así no dependemos de que los relojes coincidan.
    match: {
      phase: m.phase,
      round: m.round,
      startsIn: Math.max(0, m.startAt - now),
      endsIn: m.phase === 'over' ? 0 : Math.max(0, m.endAt - now),
      duration: MATCH_MS,
      result: m.result,
    },
    ended: room.ended,
  };
}

function broadcast(room, msg) {
  const data = JSON.stringify(msg);
  for (const p of room.players) send(p.ws, data);
  for (const ws of room.spectators) send(ws, data);
}

const broadcastState = (room) => broadcast(room, roomState(room));

// Borra la sala cuando ya no queda nadie conectado y no hay plazas reservadas.
function maybeDelete(room) {
  const someoneOnline = room.players.some((p) => p.ws) || room.spectators.size > 0;
  const reserved = room.players.some((p) => p.timer);
  if (!someoneOnline && (!reserved || room.ended)) {
    for (const p of room.players) clearTimeout(p.timer);
    clearTimeout(room.match.timer);
    rooms.delete(room.code);
    log(room, 'sala cerrada');
  }
}

function attachPlayer(room, player, ws) {
  if (player.ws && player.ws !== ws) {
    // El mismo jugador se ha conectado desde otra pestaña/conexión: gana la nueva.
    send(player.ws, { k: 'error', code: 'replaced' });
    player.ws.close(4001, 'replaced');
  }
  clearTimeout(player.timer);
  player.timer = null;
  player.deadline = null;
  player.ws = ws;
  ws.ctx = { room, player };
  send(ws, {
    k: 'welcome',
    role: 'player',
    slot: player.slot,
    code: room.code,
    round: room.match.round,
    score: player.score,
    balls: player.balls,
  });
  log(room, `J${player.slot} conectado`);
  // La partida empieza cuando están los dos por primera vez.
  if (room.match.phase === 'waiting' && room.players.length === 2 && room.players.every((p) => p.ws)) {
    startCountdown(room);
  } else broadcastState(room);
}

function attachSpectator(room, ws) {
  if (room.spectators.size >= MAX_SPECTATORS) {
    send(ws, { k: 'error', code: 'full' });
    ws.close(4000, 'full');
    return;
  }
  room.spectators.add(ws);
  ws.ctx = { room, spectator: true };
  send(ws, { k: 'welcome', role: 'spectator', code: room.code });
  broadcastState(room);
}

function joinRoom(room, pid, ws) {
  const existing = room.players.find((p) => p.pid === pid);
  if (existing) return attachPlayer(room, existing, ws); // vuelve un jugador (reconexión)
  if (room.ended || room.players.length >= 2) return attachSpectator(room, ws);
  const player = {
    pid,
    slot: room.players.length === 0 ? 1 : 2,
    ws: null,
    score: 0,
    balls: BALLS,
    out: false,
    rematch: false,
    deadline: null,
    timer: null,
  };
  room.players.push(player);
  attachPlayer(room, player, ws);
}

function playerLeft(room, player) {
  player.ws = null;
  log(room, `J${player.slot} desconectado`);
  if (!room.ended) {
    const inPlay = room.match.phase === 'countdown' || room.match.phase === 'playing';
    const grace = inPlay ? PLAY_GRACE_MS : GRACE_MS;
    player.deadline = Date.now() + grace;
    player.timer = setTimeout(() => {
      player.timer = null;
      player.deadline = null;
      if (!room.ended) {
        room.ended = { reason: 'abandoned', slot: player.slot };
        log(room, `J${player.slot} abandona`);
        const m = room.match;
        if (m.phase === 'countdown' || m.phase === 'playing') {
          // Abandonar en plena partida: gana el otro.
          finish(room, player.slot === 1 ? 2 : 1, 'abandoned');
        }
      }
      broadcastState(room);
      maybeDelete(room);
    }, grace);
  }
  broadcastState(room);
  maybeDelete(room);
}

// ---------- Partida ----------

function startCountdown(room) {
  const m = room.match;
  clearTimeout(m.timer);
  m.phase = 'countdown';
  m.result = null;
  m.startAt = Date.now() + COUNTDOWN_MS;
  m.endAt = m.startAt + MATCH_MS;
  m.timer = setTimeout(() => {
    m.phase = 'playing';
    m.timer = setTimeout(() => evaluate(room, true), MATCH_MS);
    log(room, `ronda ${m.round}: empieza`);
    broadcastState(room);
  }, COUNTDOWN_MS);
  broadcastState(room);
}

function finish(room, winner, reason) {
  const m = room.match;
  clearTimeout(m.timer);
  m.timer = null;
  m.phase = 'over';
  m.result = { winner, reason };
  for (const p of room.players) p.rematch = false;
  log(room, `ronda ${m.round}: ${winner ? `gana J${winner}` : 'empate'} (${reason})`);
}

const byScore = (a, b) => (a.score === b.score ? 0 : a.score > b.score ? a.slot : b.slot);

// Comprueba si la partida ha terminado. Se llama cada vez que cambia una puntuación o las bolas
// de alguien, y cuando se acaba el tiempo.
function evaluate(room, timeUp = false) {
  const m = room.match;
  if (m.phase !== 'playing' || room.players.length < 2) return;
  const [a, b] = room.players;
  let done = false;
  if (timeUp || Date.now() >= m.endAt) {
    finish(room, byScore(a, b), 'time');
    done = true;
  } else if (a.out && b.out) {
    finish(room, byScore(a, b), 'out');
    done = true;
  } else if (a.out !== b.out) {
    // Uno eliminado: el otro gana en cuanto le supera (si ya iba por delante, al instante).
    const [alive, dead] = a.out ? [b, a] : [a, b];
    if (alive.score > dead.score) {
      finish(room, alive.slot, 'out');
      done = true;
    }
  }
  if (done) broadcastState(room);
}

// Los dos han pedido revancha: nueva ronda en la misma sala.
function startRematch(room) {
  room.match.round++;
  for (const p of room.players) Object.assign(p, { score: 0, balls: BALLS, out: false, rematch: false });
  log(room, `revancha: ronda ${room.match.round}`);
  startCountdown(room);
}

function handleQuick(ws, pid) {
  const w = quickWaiting;
  if (w && w.ws.readyState === w.ws.OPEN && w.pid !== pid) {
    quickWaiting = null;
    const room = createRoom();
    joinRoom(room, w.pid, w.ws);
    joinRoom(room, pid, ws);
    return;
  }
  quickWaiting = { ws, pid };
  ws.ctx = { queued: true };
  send(ws, { k: 'queued' });
}

wss.on('connection', (ws, req) => {
  const params = new URL(req.url, 'http://x').searchParams;
  const pid = (params.get('pid') || '').slice(0, 64);
  if (!pid) {
    send(ws, { k: 'error', code: 'bad-request' });
    return ws.close(4002, 'pid requerido');
  }

  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  if (params.get('quick')) handleQuick(ws, pid);
  else if (params.get('create')) joinRoom(createRoom(), pid, ws);
  else {
    const code = (params.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = rooms.get(code);
    if (!room) {
      send(ws, { k: 'error', code: 'not-found' });
      return ws.close(4004, 'not-found');
    }
    joinRoom(room, pid, ws);
  }

  ws.on('message', (data) => {
    const ctx = ws.ctx;
    if (!ctx || !ctx.player || ctx.player.ws !== ws) return; // espectadores y conexiones viejas no hablan
    const { room, player } = ctx;
    const text = data.toString();
    const rival = room.players.find((p) => p !== player);
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    const m = room.match;
    if (msg.k === 'snap') {
      // Solo cuentan los snapshots de la ronda actual mientras se juega. Dentro de una ronda la
      // puntuación solo sube y las bolas solo bajan: así un snapshot viejo (p. ej. justo al
      // recargar la página) no puede deshacer nada.
      if (m.phase === 'playing' && msg.r === m.round) {
        if (typeof msg.s === 'number') player.score = Math.max(player.score, msg.s);
        if (typeof msg.n === 'number') {
          const balls = Math.min(player.balls, msg.n);
          const out = player.out || (balls === 0 && Array.isArray(msg.b) && msg.b.length === 0);
          const changed = balls !== player.balls || out !== player.out;
          player.balls = balls;
          player.out = out;
          if (changed) broadcastState(room);
        }
        evaluate(room);
      }
      // Añadimos quién lo manda, para que los espectadores sepan de qué mesa es.
      const tagged = `{"from":${player.slot},${text.slice(1)}`;
      if (rival) send(rival.ws, tagged);
      for (const s of room.spectators) send(s, tagged);
    } else if (msg.k === 'gift') {
      // Bola gratis: solo si se está jugando y el rival sigue vivo (a un eliminado no le resucita).
      if (rival && m.phase === 'playing' && !rival.out) send(rival.ws, text);
    } else if (msg.k === 'rematch') {
      if (m.phase !== 'over' || room.ended) return;
      player.rematch = true;
      if (room.players.length === 2 && room.players.every((p) => p.rematch)) startRematch(room);
      else broadcastState(room);
    } else if (rival && (msg.k === 'ping' || msg.k === 'pong')) {
      send(rival.ws, text);
    }
  });

  ws.on('close', () => {
    const ctx = ws.ctx;
    if (!ctx) return;
    if (ctx.queued && quickWaiting && quickWaiting.ws === ws) quickWaiting = null;
    if (ctx.spectator) {
      ctx.room.spectators.delete(ws);
      broadcastState(ctx.room);
      maybeDelete(ctx.room);
    }
    if (ctx.player && ctx.player.ws === ws) playerLeft(ctx.room, ctx.player);
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);

server.listen(PORT, () => console.log(`pinpals server escuchando en :${PORT}`));

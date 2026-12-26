// Servidor de juego de Pinpals.
//
// El servidor no simula nada: cada jugador simula su mesa en su navegador y manda snapshots;
// aquí los reenviamos al rival y a los espectadores lo más rápido posible.
//
// Reglas de las salas:
//  - Se entra de tres formas: ?quick=1 (cola de partida rápida), ?create=1 (sala privada nueva)
//    o ?sala=CÓDIGO (unirse a una existente). Siempre con ?token=… del perfil del jugador
//    (cuenta de invitado que se crea con POST /api/guest; ver la API más abajo).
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
import { createStore, publicProfile } from './store.js';
import { randomName, validateName, validLang, randomAvatar, validAvatar, DEFAULT_AVATAR } from './names.js';

const PORT = Number(process.env.PORT) || 8080;
const HEARTBEAT_MS = 5000; // detecta conexiones muertas (pestañas cerradas, wifi caída)
const GRACE_MS = Number(process.env.GRACE_MS) || 60_000; // plaza reservada fuera de la partida (esperando, resultado)
const PLAY_GRACE_MS = Number(process.env.PLAY_GRACE_MS) || 20_000; // plaza reservada en plena partida
const MATCH_MS = Number(process.env.MATCH_MS) || 180_000; // duración de la partida
const COUNTDOWN_MS = Number(process.env.COUNTDOWN_MS) || 3_000; // cuenta atrás antes de empezar
const BALLS = 3; // bolas propias de cada jugador
const GUESTS_PER_HOUR = Number(process.env.GUESTS_PER_HOUR) || 30; // cuentas nuevas por IP y hora

const store = createStore();
const MAX_SPECTATORS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L
const CODE_LENGTH = 5;

/**
 * @typedef {{ pid: string, name: string, slot: 1|2, ws: import('ws').WebSocket|null, score: number,
 *             balls: number, out: boolean, rematch: boolean,
 *             deadline: number|null, timer: NodeJS.Timeout|null }} Player
 * @typedef {{ phase: 'waiting'|'countdown'|'playing'|'over', round: number,
 *             startAt: number, endAt: number, timer: NodeJS.Timeout|null,
 *             result: null | { winner: 0|1|2, reason: 'time'|'out'|'abandoned',
 *                              records?: Record<number, { newBest: boolean, streak: number }> } }} Match
 * @typedef {{ code: string, players: Player[], spectators: Set<import('ws').WebSocket>,
 *             match: Match, ended: null | { reason: string, slot: number } }} Room
 */

/** @type {Map<string, Room>} */
const rooms = new Map();
/** Cola de partida rápida: como mucho hay un jugador esperando. */
let quickWaiting = null; // { ws, pid }

// ---------- API HTTP de perfiles ----------
//  POST  /api/guest  {lang}          -> crea una cuenta de invitado: { token, profile }
//  GET   /api/me     (Bearer token)  -> { profile }
//  PATCH /api/me     {name?, lang?, avatar?} -> { profile } | 400 { error }
// El juego está en otro dominio (Vercel), así que permitimos CORS. No usamos cookies: el token
// va en la cabecera Authorization, así que ninguna web ajena puede usarlo sin tenerlo.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '86400',
};

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 4096) throw new Error('too-big');
  }
  return data ? JSON.parse(data) : {};
}

// Límite de cuentas nuevas por IP, para que nadie llene la base de datos con un bucle.
const guestHits = new Map(); // ip -> [instantes]
function allowGuest(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  const hits = (guestHits.get(ip) || []).filter((t) => now - t < 3_600_000);
  if (hits.length >= GUESTS_PER_HOUR) return false;
  hits.push(now);
  guestHits.set(ip, hits);
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, hits] of guestHits) if (!hits.some((t) => now - t < 3_600_000)) guestHits.delete(ip);
}, 600_000).unref();

const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();

async function handleApi(req, res, path) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    return res.end();
  }
  if (path === '/api/guest' && req.method === 'POST') {
    if (!allowGuest(req)) return json(res, 429, { error: 'rate-limited' });
    const body = await readBody(req);
    const lang = validLang(body.lang) || 'en';
    const { user, token } = await store.create({ name: randomName(), lang, avatar: randomAvatar() });
    return json(res, 201, { token, profile: publicProfile(user) });
  }
  if (path === '/api/me') {
    const user = await store.byToken(bearer(req));
    if (!user) return json(res, 401, { error: 'auth' });
    if (req.method === 'GET') return json(res, 200, { profile: publicProfile(user) });
    if (req.method === 'PATCH') {
      const body = await readBody(req);
      const patch = {};
      if (body.name !== undefined) {
        const v = validateName(body.name);
        if (v.error) return json(res, 400, { error: v.error });
        patch.name = v.name;
      }
      if (body.lang !== undefined) {
        if (!validLang(body.lang)) return json(res, 400, { error: 'lang-invalid' });
        patch.lang = body.lang;
      }
      if (body.avatar !== undefined) {
        if (!validAvatar(body.avatar)) return json(res, 400, { error: 'avatar-invalid' });
        patch.avatar = body.avatar;
      }
      const updated = await store.update(user.id, patch);
      if (patch.name || patch.avatar) refreshPlayer(user.id, publicProfile(updated));
      return json(res, 200, { profile: publicProfile(updated) });
    }
  }
  json(res, 404, { error: 'not-found' });
}

const server = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path.startsWith('/api/')) {
    handleApi(req, res, path).catch((e) => {
      console.error('api:', e.message);
      if (!res.headersSent) json(res, e instanceof SyntaxError || e.message === 'too-big' ? 400 : 500, { error: 'server' });
    });
    return;
  }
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
        name: p.name,
        avatar: p.avatar,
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

function joinRoom(room, user, ws) {
  const pid = user.id;
  const existing = room.players.find((p) => p.pid === pid);
  if (existing) {
    existing.name = user.name;
    existing.avatar = user.avatar || DEFAULT_AVATAR;
    return attachPlayer(room, existing, ws); // vuelve un jugador (reconexión)
  }
  if (room.ended || room.players.length >= 2) return attachSpectator(room, ws);
  const player = {
    pid,
    name: user.name,
    avatar: user.avatar || DEFAULT_AVATAR,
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
  recordStats(room, m.round, m.result);
}

// Guarda el resultado en el perfil de cada jugador. Cuando termina, añadimos al resultado si
// alguien ha batido su récord o lleva racha, y lo volvemos a mandar.
async function recordStats(room, round, result) {
  if (room.players.length < 2) return;
  const records = {};
  await Promise.all(
    room.players.map(async (p) => {
      const outcome = result.winner === 0 ? 'draw' : result.winner === p.slot ? 'win' : 'loss';
      try {
        const r = await store.recordResult(p.pid, outcome, p.score);
        if (r) records[p.slot] = { newBest: r.newBest, streak: r.user.stats.streak };
      } catch (e) {
        console.error(`[${room.code}] no se pudieron guardar las estadísticas:`, e.message);
      }
    }),
  );
  if (room.match.round !== round || room.match.result !== result) return; // ya empezó otra ronda
  result.records = records;
  broadcastState(room);
}

// Alguien ha cambiado su nombre o avatar en el perfil: lo actualizamos en las salas donde esté.
function refreshPlayer(pid, prof) {
  for (const room of rooms.values()) {
    const p = room.players.find((x) => x.pid === pid);
    if (p) {
      p.name = prof.name;
      p.avatar = prof.avatar;
      broadcastState(room);
    }
  }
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

function handleQuick(ws, user) {
  const w = quickWaiting;
  if (w && w.ws.readyState === w.ws.OPEN && w.user.id !== user.id) {
    quickWaiting = null;
    const room = createRoom();
    joinRoom(room, w.user, w.ws);
    joinRoom(room, user, ws);
    return;
  }
  quickWaiting = { ws, user };
  ws.ctx = { queued: true };
  send(ws, { k: 'queued' });
}

// Quién es: buscamos su perfil por el token. Mientras tanto la conexión no tiene ctx y sus
// mensajes se ignoran (el cliente no manda nada hasta recibir "welcome").
async function enter(ws, params) {
  let user = null;
  try {
    user = await store.byToken((params.get('token') || '').slice(0, 128));
  } catch (e) {
    console.error('auth:', e.message);
  }
  if (ws.readyState !== ws.OPEN) return;
  if (!user) {
    send(ws, { k: 'error', code: 'auth' });
    return ws.close(4003, 'auth');
  }
  if (params.get('quick')) handleQuick(ws, user);
  else if (params.get('create')) joinRoom(createRoom(), user, ws);
  else {
    const code = (params.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = rooms.get(code);
    if (!room) {
      send(ws, { k: 'error', code: 'not-found' });
      return ws.close(4004, 'not-found');
    }
    joinRoom(room, user, ws);
  }
}

wss.on('connection', (ws, req) => {
  const params = new URL(req.url, 'http://x').searchParams;
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  enter(ws, params);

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

await store.init();
server.listen(PORT, () => console.log(`pinpals server escuchando en :${PORT}`));

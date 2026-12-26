// Servidor de juego de Pinpals.
//
// El servidor no simula nada: cada jugador simula su mesa en su navegador y manda snapshots;
// aquí los reenviamos al rival y a los espectadores lo más rápido posible.
//
// Reglas de las salas:
//  - Se entra de tres formas: ?quick=1 (cola de partida rápida), ?create=1 (sala privada nueva)
//    o ?sala=CÓDIGO (unirse a una existente). Siempre con ?pid=ID del jugador.
//  - El primero en una sala es J1, el segundo J2; los demás entran como espectadores.
//  - Si un jugador se desconecta, su plaza queda reservada GRACE_MS: solo él (mismo pid) puede
//    volver y recupera su puntuación. Si no vuelve a tiempo, la partida termina por abandono.
import http from 'node:http';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 8080;
const HEARTBEAT_MS = 5000; // detecta conexiones muertas (pestañas cerradas, wifi caída)
const GRACE_MS = Number(process.env.GRACE_MS) || 60_000; // tiempo que se guarda la plaza de un jugador desconectado
const MAX_SPECTATORS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L
const CODE_LENGTH = 5;

/**
 * @typedef {{ pid: string, slot: 1|2, ws: import('ws').WebSocket|null, score: number,
 *             deadline: number|null, timer: NodeJS.Timeout|null }} Player
 * @typedef {{ code: string, players: Player[], spectators: Set<import('ws').WebSocket>,
 *             ended: null | { reason: string, slot: number } }} Room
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
  const room = { code: newCode(), players: [], spectators: new Set(), ended: null };
  rooms.set(room.code, room);
  log(room, 'sala creada');
  return room;
}

const log = (room, text) => console.log(`[${room.code}] ${text}`);

// Estado público de la sala: lo reciben todos cada vez que cambia algo.
function roomState(room) {
  const now = Date.now();
  return {
    k: 'room',
    code: room.code,
    players: [1, 2].map((slot) => {
      const p = room.players.find((x) => x.slot === slot);
      if (!p) return null;
      return { slot, online: !!p.ws, score: p.score, graceMs: p.deadline ? Math.max(0, p.deadline - now) : 0 };
    }),
    spectators: room.spectators.size,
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
  send(ws, { k: 'welcome', role: 'player', slot: player.slot, code: room.code, score: player.score });
  log(room, `J${player.slot} conectado`);
  broadcastState(room);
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
  const player = { pid, slot: room.players.length === 0 ? 1 : 2, ws: null, score: 0, deadline: null, timer: null };
  room.players.push(player);
  attachPlayer(room, player, ws);
}

function playerLeft(room, player) {
  player.ws = null;
  log(room, `J${player.slot} desconectado`);
  if (!room.ended) {
    player.deadline = Date.now() + GRACE_MS;
    player.timer = setTimeout(() => {
      player.timer = null;
      player.deadline = null;
      if (!room.ended) {
        room.ended = { reason: 'abandoned', slot: player.slot };
        log(room, `J${player.slot} abandona`);
      }
      broadcastState(room);
      maybeDelete(room);
    }, GRACE_MS);
  }
  broadcastState(room);
  maybeDelete(room);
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
    if (msg.k === 'snap') {
      if (typeof msg.s === 'number') player.score = msg.s;
      // Añadimos quién lo manda, para que los espectadores sepan de qué mesa es.
      const tagged = `{"from":${player.slot},${text.slice(1)}`;
      if (rival) send(rival.ws, tagged);
      for (const s of room.spectators) send(s, tagged);
    } else if (rival && (msg.k === 'gift' || msg.k === 'ping' || msg.k === 'pong')) {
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

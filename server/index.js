// Servidor de juego de Pinpals: salas de 2 jugadores que se reenvían mensajes en tiempo real.
//
// El servidor no simula nada: cada jugador simula su mesa en su navegador y manda snapshots;
// aquí solo los reenviamos al rival lo más rápido posible. Así funciona en cualquier red
// (WebSocket va por el 443 como una web normal) y sabemos al instante quién entra y sale.
import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 8080;
const HEARTBEAT_MS = 5000; // detecta conexiones muertas (pestañas cerradas, wifi caída)

/** @type {Map<string, Array<import('ws').WebSocket | null>>} sala -> [J1, J2] */
const rooms = new Map();

const server = http.createServer((req, res) => {
  // Render usa esta ruta como health check.
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(`pinpals ok · ${rooms.size} sala(s)\n`);
});

const wss = new WebSocketServer({ server, perMessageDeflate: false }); // sin compresión: menos latencia

function roomName(url) {
  const name = new URL(url, 'http://x').searchParams.get('sala') || 'principal';
  return name.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32) || 'principal';
}

const send = (ws, msg) => ws && ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));

wss.on('connection', (ws, req) => {
  const name = roomName(req.url);
  if (!rooms.has(name)) rooms.set(name, [null, null]);
  const slots = rooms.get(name);

  const index = slots.indexOf(null);
  if (index === -1) {
    send(ws, { k: 'full' });
    ws.close(4000, 'sala llena');
    return;
  }
  slots[index] = ws;
  const slot = index + 1;
  const rival = () => slots[1 - index];
  console.log(`[${name}] entra J${slot}`);

  send(ws, { k: 'welcome', slot });
  const other = rival();
  if (other) {
    send(ws, { k: 'peer', present: true });
    send(other, { k: 'peer', present: true });
  }

  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  // Reenvío directo, sin parsear: todo lo que manda un jugador le llega al otro.
  ws.on('message', (data, isBinary) => {
    const o = rival();
    if (o && o.readyState === o.OPEN) o.send(data, { binary: isBinary });
  });

  ws.on('close', () => {
    if (slots[index] !== ws) return;
    slots[index] = null;
    console.log(`[${name}] sale J${slot}`);
    send(rival(), { k: 'peer', present: false });
    if (!slots[0] && !slots[1]) rooms.delete(name);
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

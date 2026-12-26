// Red: WebSocket contra nuestro servidor (carpeta server/).
// La URL del servidor se configura con VITE_SERVER_URL (en Vercel); en local usa el puerto 8080.
//
// Formas de entrar: partida rápida (cola), crear sala privada o unirse con un código.
// Cada pestaña tiene una identidad de jugador (pid) que sobrevive a recargas: con ella el servidor
// sabe que eres tú al reconectar y te devuelve tu plaza.

const RETRY_MS = 1500;
const FATAL = new Set(['not-found', 'replaced', 'bad-request', 'full']);

const PID_KEY = 'pinpals-pid';
export const playerId =
  sessionStorage.getItem(PID_KEY) ||
  (() => {
    const id = crypto.randomUUID();
    sessionStorage.setItem(PID_KEY, id);
    return id;
  })();

function serverBase() {
  const fromEnv = import.meta.env.VITE_SERVER_URL;
  return (fromEnv || `ws://${location.hostname}:8080`).replace(/\/$/, '');
}

export class Net {
  constructor() {
    this.ws = null;
    this.mode = null; // { type: 'quick' } | { type: 'create' } | { type: 'code', code }
    this.role = null; // 'player' | 'spectator'
    this.slot = null; // 1 o 2 si eres jugador
    this.code = null;
    this.room = null; // último estado de la sala que mandó el servidor
    this.rtt = null;
    this.handlers = {};
    this.pingTimer = null;
    this.stopped = false;
  }

  on(event, fn) {
    this.handlers[event] = fn;
  }

  emit(event, ...args) {
    this.handlers[event]?.(...args);
  }

  join(mode) {
    this.mode = mode;
    this.stopped = false;
    this.connect();
  }

  leave() {
    this.stopped = true;
    clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
  }

  connect() {
    const q = new URLSearchParams({ pid: playerId });
    if (this.mode.type === 'quick') q.set('quick', '1');
    else if (this.mode.type === 'create') q.set('create', '1');
    else q.set('sala', this.mode.code);

    this.ready = false; // hasta el "welcome" no mandamos snapshots
    this.emit('status', 'connecting');
    const ws = new WebSocket(`${serverBase()}/?${q}`);
    this.ws = ws;

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      switch (msg.k) {
        case 'welcome':
          this.role = msg.role;
          this.slot = msg.slot ?? null;
          this.code = msg.code;
          this.mode = { type: 'code', code: msg.code }; // si se corta, volvemos a esta sala
          this.ready = true;
          if (this.role === 'player') this.startPing();
          this.emit('welcome', msg);
          break;
        case 'room': {
          const wasOnline = this.rivalOnline;
          this.room = msg;
          if (wasOnline && !this.rivalOnline) this.rtt = null;
          this.emit('room', msg);
          break;
        }
        case 'queued':
          this.emit('queued');
          break;
        case 'error':
          if (FATAL.has(msg.code)) this.stopped = true;
          this.emit('error', msg.code);
          break;
        case 'ping':
          this.send({ k: 'pong', t: msg.t });
          break;
        case 'pong': {
          const rtt = performance.now() - msg.t;
          this.rtt = this.rtt == null ? rtt : this.rtt * 0.8 + rtt * 0.2;
          break;
        }
        default:
          this.emit('message', msg, performance.now());
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.rtt = null;
      clearInterval(this.pingTimer);
      if (this.stopped) return;
      this.emit('status', 'reconnecting');
      setTimeout(() => !this.stopped && this.connect(), RETRY_MS);
    };
  }

  // El ping va al rival y vuelve: mide el tiempo real de ida y vuelta entre los dos jugadores.
  startPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.rivalOnline && this.send({ k: 'ping', t: performance.now() }), 500);
  }

  send(msg) {
    if (this.open) this.ws.send(JSON.stringify(msg));
  }

  get open() {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  get rival() {
    if (!this.room || this.role !== 'player') return null;
    return this.room.players[this.slot === 1 ? 1 : 0];
  }

  get rivalOnline() {
    return !!this.rival?.online;
  }

  get connected() {
    return this.open && this.rivalOnline;
  }
}

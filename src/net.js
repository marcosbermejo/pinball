// Red: WebSocket contra nuestro servidor (carpeta server/), que reenvía los mensajes al rival.
// La URL del servidor se configura con VITE_SERVER_URL (en Vercel); en local usa el puerto 8080.
//
// Con ?sala=nombre se juega en otra sala (por defecto "principal").

const RETRY_MS = 2000;

const roomName =
  (new URLSearchParams(location.search).get('sala') || 'principal')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 32) || 'principal';

function serverUrl() {
  const fromEnv = import.meta.env.VITE_SERVER_URL;
  const base = fromEnv || `ws://${location.hostname}:8080`;
  return `${base.replace(/\/$/, '')}/?sala=${encodeURIComponent(roomName)}`;
}

export class Net {
  constructor() {
    this.ws = null;
    this.slot = null; // 1 o 2
    this.status = 'signaling'; // signaling | waiting | connected | full | error
    this.rtt = null;
    this.peerPresent = false;
    this.handlers = { status: () => {}, message: () => {} };
    this.pingTimer = null;
  }

  on(event, fn) {
    this.handlers[event] = fn;
  }

  setStatus(status, detail) {
    this.status = status;
    this.handlers.status(status, detail);
  }

  start() {
    this.connect();
  }

  connect() {
    this.setStatus('signaling');
    const ws = new WebSocket(serverUrl());
    this.ws = ws;
    let opened = false;

    ws.onopen = () => {
      opened = true;
    };

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      switch (msg.k) {
        case 'welcome':
          this.slot = msg.slot;
          this.setStatus('waiting');
          break;
        case 'peer':
          this.peerPresent = msg.present;
          this.rtt = null;
          if (msg.present) {
            this.setStatus('connected');
            this.startPing();
          } else {
            clearInterval(this.pingTimer);
            this.setStatus('waiting');
          }
          break;
        case 'full':
          this.setStatus('full');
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
          this.handlers.message(msg, performance.now());
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.peerPresent = false;
      this.rtt = null;
      clearInterval(this.pingTimer);
      const wasFull = this.status === 'full';
      if (!wasFull) this.setStatus(opened ? 'signaling' : 'error');
      setTimeout(() => this.connect(), wasFull ? RETRY_MS * 2 : RETRY_MS);
    };
  }

  // El ping va al rival y vuelve: mide el tiempo real de ida y vuelta entre los dos jugadores.
  startPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.send({ k: 'ping', t: performance.now() }), 500);
  }

  send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  get connected() {
    return this.peerPresent && !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }
}

// Red P2P (WebRTC) con PeerJS. El servidor público de PeerJS solo sirve para que los
// dos navegadores se encuentren; después los datos van directos de uno a otro.
//
// Una única sala con dos plazas fijas: el primero que llega ocupa "p1" y espera;
// el segundo ocupa "p2" y se conecta a "p1". Si las dos están ocupadas, la sala está llena.
import Peer from 'peerjs';

// Sala por defecto. Con ?sala=nombre se usa otra (útil si un "fantasma" bloquea la principal).
const roomName = (new URLSearchParams(location.search).get('sala') || 'principal')
  .toLowerCase()
  .replace(/[^a-z0-9-]/g, '')
  .slice(0, 32);
const ROOM = `pinpals-v1-7k2q9x-${roomName || 'principal'}`;
const slotId = (n) => `${ROOM}-p${n}`;
const RETRY_MS = 2000;
const DIAL_TIMEOUT_MS = 15000; // pasar por un TURN puede tardar varios segundos

// Servidores ICE. STUN sirve para descubrir la IP pública; TURN reenvía el tráfico cuando
// la red impide la conexión directa. Se puede configurar un TURN propio en Vercel con
// VITE_TURN_URLS (separadas por comas), VITE_TURN_USERNAME y VITE_TURN_CREDENTIAL.
const env = import.meta.env;
const customTurn = env.VITE_TURN_URLS
  ? [
      {
        urls: env.VITE_TURN_URLS.split(',').map((u) => u.trim()),
        username: env.VITE_TURN_USERNAME,
        credential: env.VITE_TURN_CREDENTIAL,
      },
    ]
  : [];
const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  ...customTurn,
  // TURN público de PeerJS como último recurso (suele estar saturado).
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];
export const HAS_CUSTOM_TURN = customTurn.length > 0;

export class Net {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.slot = null; // 1 o 2
    this.status = 'signaling'; // signaling | waiting | dialing | connected | full | error
    this.rtt = null;
    this.ice = ''; // estado ICE del intento actual
    this.attempts = 0; // intentos de conexión de J2
    this.route = ''; // 'directa' | 'vía TURN' una vez conectados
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
    this.claim(1);
  }

  // Intenta registrarse con el id de la plaza n en el servidor de señalización.
  claim(n) {
    this.setStatus('signaling');
    const peer = new Peer(slotId(n), { debug: 1, config: { iceServers: ICE_SERVERS } });
    let opened = false;

    peer.on('open', () => {
      opened = true;
      this.peer = peer;
      this.slot = n;
      if (n === 1) {
        this.setStatus('waiting');
        peer.on('connection', (conn) => this.accept(conn));
      } else {
        this.dial();
      }
    });

    peer.on('error', (err) => {
      if (!opened && err.type === 'unavailable-id') {
        peer.destroy();
        if (n === 1) this.claim(2);
        else {
          this.setStatus('full');
          setTimeout(() => this.claim(1), RETRY_MS * 2);
        }
        return;
      }
      if (err.type === 'peer-unavailable') {
        // Somos p2 y p1 ya no existe: seguimos intentando hasta que alguien ocupe p1.
        this.conn = null;
        this.setStatus('waiting');
        setTimeout(() => this.dial(), RETRY_MS);
        return;
      }
      console.warn('[net]', err.type, err);
      if (!opened) {
        this.setStatus('error', err.type);
        peer.destroy();
        setTimeout(() => this.claim(1), RETRY_MS * 2);
      }
    });

    // Si se cae la conexión con el servidor de señalización, la conexión P2P sigue viva;
    // reconectamos para poder aceptar/rehacer conexiones más tarde.
    peer.on('disconnected', () => {
      if (!peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), RETRY_MS);
    });
  }

  // p2 -> p1. Canal no fiable y sin orden: un snapshot perdido o tardío no bloquea al siguiente.
  dial() {
    if (!this.peer || this.peer.destroyed || this.conn) return;
    this.attempts++;
    this.ice = '';
    this.setStatus('dialing');
    const conn = this.peer.connect(slotId(1), { reliable: false, serialization: 'json' });
    this.bind(conn);
    // Si p1 es un "fantasma" o la red bloquea la conexión, nunca abre: reintentamos.
    setTimeout(() => {
      if (this.conn === conn && !conn.open) {
        console.warn('[net] la conexión no abrió a tiempo; ICE =', this.ice || 'sin datos');
        this.conn = null;
        conn.close();
        this.dial();
      }
    }, DIAL_TIMEOUT_MS);
  }

  accept(conn) {
    if (this.conn && this.conn.open) {
      conn.on('open', () => conn.close()); // la sala solo admite dos jugadores
      return;
    }
    this.bind(conn);
  }

  bind(conn) {
    this.conn = conn;
    conn.on('open', () => {
      this.attempts = 0;
      this.setStatus('connected');
      this.startPing();
      this.detectRoute(conn);
    });
    conn.on('data', (msg) => this.receive(msg));
    const lost = () => {
      if (this.conn !== conn) return;
      this.conn = null;
      this.rtt = null;
      clearInterval(this.pingTimer);
      this.setStatus('waiting');
      if (this.slot === 2) setTimeout(() => this.dial(), RETRY_MS);
    };
    conn.on('close', lost);
    conn.on('error', lost);
    // WebRTC tarda en notar que el otro cerró la pestaña; vigilamos el estado ICE.
    const watchIce = () => {
      const pc = conn.peerConnection;
      if (!pc) return setTimeout(watchIce, 200);
      pc.addEventListener('iceconnectionstatechange', () => {
        if (this.conn === conn) {
          this.ice = pc.iceConnectionState;
          if (this.status !== 'connected') this.setStatus(this.status);
        }
        if (['disconnected', 'failed', 'closed'].includes(pc.iceConnectionState)) {
          conn.close();
          lost();
        }
      });
    };
    watchIce();
  }

  // ¿Vamos directos o reenviados por un servidor TURN?
  async detectRoute(conn) {
    try {
      const stats = await conn.peerConnection.getStats();
      let pairId = null;
      stats.forEach((r) => {
        if (r.type === 'transport' && r.selectedCandidatePairId) pairId = r.selectedCandidatePairId;
      });
      stats.forEach((r) => {
        if (!pairId && r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pairId = r.id;
      });
      const pair = pairId && stats.get(pairId);
      const local = pair && stats.get(pair.localCandidateId);
      const remote = pair && stats.get(pair.remoteCandidateId);
      const relay = [local, remote].some((c) => c && c.candidateType === 'relay');
      this.route = pair ? (relay ? 'vía TURN' : 'directa') : '';
    } catch {
      this.route = '';
    }
  }

  startPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.send({ k: 'ping', t: performance.now() }), 500);
  }

  receive(msg) {
    if (msg.k === 'ping') return this.send({ k: 'pong', t: msg.t });
    if (msg.k === 'pong') {
      const rtt = performance.now() - msg.t;
      this.rtt = this.rtt == null ? rtt : this.rtt * 0.8 + rtt * 0.2;
      return;
    }
    this.handlers.message(msg, performance.now());
  }

  send(msg) {
    if (this.conn && this.conn.open) this.conn.send(msg);
  }

  get connected() {
    return !!(this.conn && this.conn.open);
  }
}

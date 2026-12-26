// Lógica de una mesa. Hay dos tipos:
//  - LocalTable: la del jugador. Simula la física en este navegador (0 ms de lag).
//  - RemoteTable: la del rival. No simula nada; reproduce los snapshots que llegan por red.
//
// Regla PVP: cuando pierdes una bola tuya, al rival le llega una bola gratis (dorada).
// Si el rival pierde esa bola gratis, no vuelve: simplemente desaparece.
// Cada jugador tiene BALLS bolas propias; está eliminado cuando no le queda ninguna, ni en la
// cola ni en la mesa (una bola gratis en juego le mantiene vivo).
import { Ball } from './physics.js';
import { buildTable, ballStart, inPlungerLane, TABLE } from './table.js';

const lerp = (a, b, t) => a + (b - a) * t;
export const BALLS = 3;

// ¿Hay alguna bola parada en el fondo del lanzador? Entonces no cabe otra.
const laneBlocked = (balls) => balls.some((b) => b.x > TABLE.laneX && b.y < 12);

export class LocalTable {
  constructor() {
    this.table = buildTable();
    this.world = this.table.world;
    this.plungerSeg = this.world.segments.find((s) => s.id === 'plunger');
    this.kickers = this.world.segments.filter((s) => s.kick || s.oneWay);
    this.state = { balls: this.world.balls, score: 0, ballsLeft: BALLS, out: false, plungerCharge: 0, charging: false };
    this.queue = []; // bolas propias esperando a que el lanzador quede libre
    this.round = 1;
    // Fase de la partida (la decide el servidor). Solo se puede lanzar en 'playing';
    // en 'over' la mesa se congela.
    this.phase = 'waiting';
    this.onChange = () => {};
    this.onMessage = () => {};
    this.onToast = () => {};
    this.onBallLost = () => {}; // se perdió una bola propia: hay que regalársela al rival
    this.onOut = () => {}; // te has quedado sin bolas
    this.onSound = () => {}; // nombre de un efecto de sonido (ver audio.js)

    this.world.on((type, obj) => {
      obj.hits = (obj.hits || 0) + 1;
      if (type === 'bumper') this.addScore(obj.points);
      if (type === 'slingshot') this.addScore(10);
      this.onSound(type); // 'bumper' | 'slingshot' | 'gate'
    });
    this.queueBall('own');
  }

  // Nueva ronda (revancha): mesa limpia, 3 bolas y marcador a cero.
  reset(round) {
    this.round = round;
    this.world.balls.length = 0;
    this.queue = [];
    Object.assign(this.state, { score: 0, ballsLeft: BALLS, out: false, plungerCharge: 0, charging: false });
    this.queueBall('own');
    this.onChange();
  }

  // Al volver tras recargar la página, el servidor nos dice cómo íbamos.
  restore(score, ballsLeft) {
    const st = this.state;
    if (score > st.score) st.score = score;
    if (ballsLeft < st.ballsLeft) {
      st.ballsLeft = ballsLeft;
      if (ballsLeft === 0) {
        this.world.balls.length = 0;
        this.queue = [];
        this.checkOut();
      }
    }
    this.onChange();
  }

  checkOut() {
    const st = this.state;
    if (st.out || st.ballsLeft > 0 || this.world.balls.length || this.queue.length) return;
    st.out = true;
    st.charging = false;
    this.onMessage('');
    this.onOut();
  }

  addScore(points) {
    this.state.score += points;
    this.onChange();
  }

  queueBall(kind) {
    this.queue.push(kind);
    this.feedLane();
  }

  // Si el lanzador está libre, coloca la siguiente bola de la cola.
  feedLane() {
    if (!this.queue.length || laneBlocked(this.world.balls)) return;
    this.queue.shift();
    const s = ballStart();
    this.world.balls.push(new Ball(s.x, s.y, TABLE.ballRadius));
    this.onMessage('Mantén ESPACIO para cargar el lanzador');
  }

  // Llega una bola regalada por el rival: cae directamente en la parte alta de la mesa,
  // con un pequeño empujón aleatorio para que no sea siempre igual.
  receiveGift() {
    if (this.state.out || this.phase !== 'playing') return; // a un eliminado no le resucita
    this.onSound('gift');
    const ball = new Ball(-2 + (Math.random() * 2 - 1) * 10, 92, TABLE.ballRadius, { gift: true });
    ball.vx = (Math.random() * 2 - 1) * 20;
    ball.vy = -10;
    this.world.balls.push(ball);
    this.onToast('¡El rival ha perdido una bola: bola gratis en juego!', 'gift');
  }

  drain(ball) {
    const balls = this.world.balls;
    balls.splice(balls.indexOf(ball), 1);
    if (ball.gift) {
      this.onSound('gift-lost');
      this.onToast('Bola gratis perdida', 'lost');
    } else {
      // Bola propia: va al rival y, si te quedan, te sale otra.
      this.state.ballsLeft--;
      this.onSound('drain');
      this.onBallLost(this.state.ballsLeft);
      if (this.state.ballsLeft > 0) this.queueBall('own');
    }
    this.checkOut();
    this.onChange();
  }

  laneBall() {
    return this.world.balls.find((b) => inPlungerLane(b));
  }

  setFlipper(side, on) {
    const f = this.table.flippers[side];
    if (on && !f.active && this.phase !== 'over') this.onSound('flipper');
    f.active = on;
  }

  startCharge() {
    if (this.phase === 'playing' && this.laneBall()) this.state.charging = true;
  }

  releasePlunger() {
    const st = this.state;
    if (!st.charging) return;
    st.charging = false;
    const b = this.laneBall();
    if (b) {
      // El émbolo vuelve de golpe a su sitio: subimos la bola encima de él para que
      // no quede por debajo del segmento (si no, la colisión la empuja hacia abajo).
      b.y = Math.max(b.y, ballStart().y);
      b.vy = 150 + 110 * st.plungerCharge;
      this.onSound('launch');
      this.onMessage('');
    }
    st.plungerCharge = 0;
  }

  update(dt) {
    if (this.phase === 'over') return; // partida terminada: mesa congelada
    const st = this.state;
    if (st.charging) st.plungerCharge = Math.min(1, st.plungerCharge + dt * 1.4);
    this.plungerSeg.ay = this.plungerSeg.by = TABLE.plungerY - st.plungerCharge * 4;

    this.world.step(dt);

    for (const b of [...this.world.balls]) if (b.y < -4) this.drain(b);
    this.feedLane();

    // Si una bola vuelve a quedarse parada en el lanzador, recuérdale al jugador cómo lanzar.
    const waiting = this.world.balls.find((b) => inPlungerLane(b) && Math.abs(b.vy) < 1);
    if (waiting && !this.waitingLaunch && !st.charging && this.phase === 'playing') {
      this.onMessage(waiting.gift ? '¡Bola gratis! Mantén ESPACIO para lanzarla' : 'Mantén ESPACIO para cargar el lanzador');
    }
    this.waitingLaunch = !!waiting;
  }

  // Estado mínimo para pintar la mesa en el otro navegador.
  snapshot(t) {
    const f = this.table.flippers;
    const r = (v) => Math.round(v * 1000) / 1000;
    return {
      k: 'snap',
      t: r(t),
      r: this.round,
      n: this.state.ballsLeft,
      b: this.world.balls.map((b) => [b.id, r(b.x), r(b.y), b.gift ? 1 : 0]),
      f: [r(f.left.angle), r(f.right.angle)],
      p: r(this.state.plungerCharge),
      s: this.state.score,
      h: [...this.world.bumpers, ...this.kickers].map((o) => o.hits || 0),
    };
  }
}

export class RemoteTable {
  constructor() {
    this.table = buildTable();
    this.world = this.table.world;
    this.kickers = this.world.segments.filter((s) => s.kick || s.oneWay);
    this.state = { balls: [], score: 0, ballsLeft: BALLS, plungerCharge: 0 };
    this.round = 1;
    this.buffer = []; // snapshots ordenados por tiempo del emisor
    this.offsets = []; // (llegada - envío) recientes, para estimar el desfase de relojes
    this.lastHits = null;
  }

  reset() {
    this.buffer = [];
    this.offsets = [];
    this.state.balls = [];
    this.lastHits = null;
  }

  push(snap, recvTime) {
    if (snap.r !== undefined && snap.r !== this.round) return; // de otra ronda
    const last = this.buffer[this.buffer.length - 1];
    if (last && snap.t <= last.t) return; // descartamos los atrasados
    this.buffer.push(snap);
    if (this.buffer.length > 60) this.buffer.shift();
    this.offsets.push(recvTime - snap.t);
    if (this.offsets.length > 120) this.offsets.shift();
  }

  // El paquete que llegó "más rápido" marca el desfase base; el resto es jitter.
  get offset() {
    return this.offsets.length ? Math.min(...this.offsets) : 0;
  }

  get jitter() {
    if (this.offsets.length < 2) return 0;
    const sorted = [...this.offsets].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * 0.95)] - sorted[0];
  }

  // Pinta el estado del rival en (ahora - delay), interpolando entre dos snapshots.
  apply(now, delay) {
    const buf = this.buffer;
    if (!buf.length) return;
    const rt = now - this.offset - delay;
    let a = buf[0];
    let b = buf[buf.length - 1];
    for (let i = buf.length - 1; i > 0; i--) {
      if (buf[i - 1].t <= rt) {
        a = buf[i - 1];
        b = buf[i];
        break;
      }
    }
    const t = b.t === a.t ? 1 : Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t)));

    // Bolas: emparejamos por id; una bola nueva aparece sin interpolar.
    const prev = new Map(a.b.map((x) => [x[0], x]));
    const old = new Map(this.state.balls.map((x) => [x.id, x]));
    this.state.balls = b.b.map(([id, x, y, gift]) => {
      const ball = old.get(id) || { id, r: TABLE.ballRadius, gift: !!gift };
      const p = prev.get(id);
      if (p && Math.hypot(x - p[1], y - p[2]) < 15) {
        ball.x = lerp(p[1], x, t);
        ball.y = lerp(p[2], y, t);
      } else {
        ball.x = x;
        ball.y = y;
      }
      return ball;
    });

    this.table.flippers.left.angle = lerp(a.f[0], b.f[0], t);
    this.table.flippers.right.angle = lerp(a.f[1], b.f[1], t);
    this.state.plungerCharge = lerp(a.p, b.p, t);
    this.state.score = b.s;
    if (typeof b.n === 'number') this.state.ballsLeft = b.n;

    // Destellos: si sube el contador de impactos, encendemos ese elemento.
    const objs = [...this.world.bumpers, ...this.kickers];
    if (this.lastHits) objs.forEach((o, i) => b.h[i] > this.lastHits[i] && (o.flash = 1));
    this.lastHits = b.h;
  }
}

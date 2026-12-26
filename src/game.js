// Lógica de una mesa. Hay dos tipos:
//  - LocalTable: la del jugador. Simula la física en este navegador (0 ms de lag).
//  - RemoteTable: la del rival. No simula nada; reproduce los snapshots que llegan por red.
import { Ball } from './physics.js';
import { buildTable, ballStart, inPlungerLane, TABLE } from './table.js';

const lerp = (a, b, t) => a + (b - a) * t;

export class LocalTable {
  constructor() {
    this.table = buildTable();
    this.world = this.table.world;
    this.plungerSeg = this.world.segments.find((s) => s.id === 'plunger');
    this.kickers = this.world.segments.filter((s) => s.kick);
    this.state = { ball: null, score: 0, drains: 0, plungerCharge: 0, charging: false };
    this.onChange = () => {};
    this.onMessage = () => {};

    this.world.on((type, obj) => {
      obj.hits = (obj.hits || 0) + 1;
      if (type === 'bumper') this.addScore(obj.points);
      if (type === 'slingshot') this.addScore(10);
    });
    this.spawnBall();
  }

  addScore(points) {
    this.state.score += points;
    this.onChange();
  }

  spawnBall() {
    const s = ballStart();
    this.state.ball = new Ball(s.x, s.y, TABLE.ballRadius);
    this.world.ball = this.state.ball;
    this.onMessage('Mantén ESPACIO para cargar el lanzador');
  }

  // De momento las bolas son ilimitadas: al perderla sale otra en el lanzador.
  drain() {
    this.state.drains++;
    this.spawnBall();
    this.onChange();
  }

  setFlipper(side, on) {
    this.table.flippers[side].active = on;
  }

  startCharge() {
    const b = this.state.ball;
    if (b && inPlungerLane(b)) this.state.charging = true;
  }

  releasePlunger() {
    const st = this.state;
    if (!st.charging) return;
    st.charging = false;
    const b = st.ball;
    if (b && inPlungerLane(b)) {
      // El émbolo vuelve de golpe a su sitio: subimos la bola encima de él para que
      // no quede por debajo del segmento (si no, la colisión la empuja hacia abajo).
      b.y = Math.max(b.y, ballStart().y);
      b.vy = 150 + 110 * st.plungerCharge;
      this.onMessage('');
    }
    st.plungerCharge = 0;
  }

  update(dt) {
    const st = this.state;
    if (st.charging) st.plungerCharge = Math.min(1, st.plungerCharge + dt * 1.4);
    this.plungerSeg.ay = this.plungerSeg.by = TABLE.plungerY - st.plungerCharge * 4;

    this.world.step(dt);

    const b = st.ball;
    if (b && b.y < -4) this.drain();
    else if (b && !st.charging && inPlungerLane(b) && Math.abs(b.vy) < 1 && !this.waitingLaunch) {
      this.onMessage('Mantén ESPACIO para cargar el lanzador');
    }
    this.waitingLaunch = !!(b && inPlungerLane(b) && Math.abs(b.vy) < 1);
  }

  // Estado mínimo para pintar la mesa en el otro navegador.
  snapshot(t) {
    const b = this.state.ball;
    const f = this.table.flippers;
    const r = (v) => Math.round(v * 1000) / 1000;
    return {
      k: 'snap',
      t: r(t),
      b: b ? [r(b.x), r(b.y)] : null,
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
    this.kickers = this.world.segments.filter((s) => s.kick);
    this.state = { ball: null, score: 0, plungerCharge: 0 };
    this.buffer = []; // snapshots ordenados por tiempo del emisor
    this.offsets = []; // (llegada - envío) recientes, para estimar el desfase de relojes
    this.lastHits = null;
  }

  reset() {
    this.buffer = [];
    this.offsets = [];
    this.state.ball = null;
  }

  push(snap, recvTime) {
    const last = this.buffer[this.buffer.length - 1];
    if (last && snap.t <= last.t) return; // canal sin orden: descartamos los atrasados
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

    const st = this.state;
    if (a.b && b.b && Math.hypot(b.b[0] - a.b[0], b.b[1] - a.b[1]) < 15) {
      st.ball = st.ball || { r: TABLE.ballRadius };
      st.ball.x = lerp(a.b[0], b.b[0], t);
      st.ball.y = lerp(a.b[1], b.b[1], t);
    } else {
      const src = t < 0.5 ? a : b; // bola nueva o teletransporte: sin interpolar
      if (src.b) {
        st.ball = st.ball || { r: TABLE.ballRadius };
        st.ball.x = src.b[0];
        st.ball.y = src.b[1];
      } else st.ball = null;
    }
    this.table.flippers.left.angle = lerp(a.f[0], b.f[0], t);
    this.table.flippers.right.angle = lerp(a.f[1], b.f[1], t);
    st.plungerCharge = lerp(a.p, b.p, t);
    st.score = b.s;

    // Destellos: si sube el contador de impactos, encendemos ese elemento.
    const objs = [...this.world.bumpers, ...this.kickers];
    if (this.lastHits) objs.forEach((o, i) => b.h[i] > this.lastHits[i] && (o.flash = 1));
    this.lastHits = b.h;
  }
}

// Lógica de una mesa. Hay dos tipos:
//  - LocalTable: la del jugador. Simula la física en este navegador (0 ms de lag).
//  - RemoteTable: la del rival. No simula nada; reproduce los snapshots que llegan por red.
//
// Regla PVP: cuando pierdes una bola tuya, al rival le llega una bola gratis (dorada).
// Si el rival pierde esa bola gratis, no vuelve: simplemente desaparece.
// Cada jugador tiene BALLS bolas propias; está eliminado cuando no le queda ninguna, ni en la
// cola ni en la mesa (una bola gratis en juego le mantiene vivo).
import { Ball } from './physics.js';
import { buildTable, ballStart, inPlungerLane, smoothPath, TABLE } from './table.js';

const lerp = (a, b, t) => a + (b - a) * t;
export const BALLS = 3;

// Puntos base de cada cosa (se multiplican por el multiplicador, de ×1 a ×5).
export const POINTS = {
  bumper: 1_000,
  slingshot: 250,
  lane: 2_500,
  laneRepeat: 500,
  lanesDone: 25_000,
  drop: 5_000,
  dropsDone: 50_000,
  ramp: 20_000, // ×N si encadenas pasarelas (combo)
  jackpot: 250_000,
  eat: 15_000,
  monster: 150_000, // el monstruo se ha comido 3 bolas
};
export const MAX_MULT = 5;
const COMBO_WINDOW = 5; // segundos para encadenar otra pasarela
const DROPS_RESET = 1.5; // segundos hasta que vuelven a subir las dianas

const inRect = (b, r) => Math.abs(b.x - r.x) <= r.w / 2 && Math.abs(b.y - r.y) <= r.h / 2;
const freshRules = () => ({ mult: 1, lanes: [false, false, false], jackpot: false, eats: 0 });

// Recorrido de la pasarela con su longitud acumulada, para mover la bola a velocidad constante.
function buildPath(points) {
  let total = 0;
  const pts = points.map(([x, y, z], i) => {
    if (i) total += Math.hypot(x - points[i - 1][0], y - points[i - 1][1], z - points[i - 1][2]);
    return { x, y, z, d: total };
  });
  return { pts, length: total };
}
function pointAt(path, d) {
  const { pts } = path;
  for (let i = 1; i < pts.length; i++) {
    if (d <= pts[i].d || i === pts.length - 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const t = Math.max(0, Math.min(1, (d - a.d) / (b.d - a.d || 1)));
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), dx: b.x - a.x, dy: b.y - a.y };
    }
  }
  return pts[0];
}

// ¿Hay alguna bola parada en el fondo del lanzador? Entonces no cabe otra.
const laneBlocked = (balls) => balls.some((b) => b.x > TABLE.laneX && b.y < 12);

export class LocalTable {
  constructor() {
    this.table = buildTable();
    this.world = this.table.world;
    this.plungerSeg = this.world.segments.find((s) => s.id === 'plunger');
    this.kickers = this.world.segments.filter((s) => s.kick || s.oneWay);
    this.state = {
      balls: this.world.balls,
      score: 0,
      ballsLeft: BALLS,
      out: false,
      plungerCharge: 0,
      charging: false,
      rules: freshRules(),
    };
    this.queue = []; // bolas propias esperando a que el lanzador quede libre
    this.rampPath = buildPath(smoothPath(this.table.ramp.path));
    this.time = 0; // segundos de simulación (para combos y temporizadores)
    this.combo = { n: 0, until: 0 };
    this.dropsResetAt = 0;
    this.events = []; // logros desde el último snapshot (para que el rival vea los avisos)
    this.round = 1;
    // Fase de la partida (la decide el servidor). Solo se puede lanzar en 'playing';
    // en 'over' la mesa se congela.
    this.phase = 'waiting';
    this.onChange = () => {};
    // Los avisos van como claves de texto (ver src/locales/): la mesa no sabe de idiomas.
    this.onMessage = () => {};
    this.onToast = () => {};
    this.onBallLost = () => {}; // se perdió una bola propia: hay que regalársela al rival
    this.onOut = () => {}; // te has quedado sin bolas
    this.onSound = () => {}; // nombre de un efecto de sonido (ver audio.js)
    this.onEvent = () => {}; // logro: (clave de texto, puntos, variables)

    this.world.on((type, obj) => {
      obj.hits = (obj.hits || 0) + 1;
      if (type === 'bumper') this.award(POINTS.bumper);
      if (type === 'slingshot') this.award(POINTS.slingshot);
      if (type === 'drop') this.hitDrop();
      this.onSound(type); // 'bumper' | 'slingshot' | 'gate' | 'drop'
    });
    this.queueBall('own');
  }

  // Nueva ronda (revancha): mesa limpia, 3 bolas y marcador a cero.
  reset(round) {
    this.round = round;
    this.world.balls.length = 0;
    this.queue = [];
    Object.assign(this.state, { score: 0, ballsLeft: BALLS, out: false, plungerCharge: 0, charging: false });
    this.state.rules = freshRules();
    this.combo = { n: 0, until: 0 };
    this.dropsResetAt = 0;
    for (const d of this.table.drops) d.down = false;
    this.events = [];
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

  // Suma puntos (por el multiplicador). Si hay clave, es un logro: aviso en pantalla.
  award(base, key, vars = {}) {
    const points = base * this.state.rules.mult;
    this.state.score += points;
    if (key) {
      this.onEvent(key, points, vars);
      this.events.push([key, points, vars.n ?? 0]);
    }
    this.onChange();
  }

  // ---------- Reglas de la mesa ----------
  hitDrop() {
    this.award(POINTS.drop);
    const drops = this.table.drops;
    if (drops.every((d) => d.down) && !this.dropsResetAt) {
      this.award(POINTS.dropsDone, 'ev.drops');
      this.state.rules.jackpot = true;
      this.dropsResetAt = this.time + DROPS_RESET;
      this.onSound('jackpot-lit');
    }
  }

  // Cambio de carril: al pulsar un flipper, las luces de los carriles se desplazan.
  shiftLanes(dir) {
    const l = this.state.rules.lanes;
    if (dir < 0) l.push(l.shift());
    else l.unshift(l.pop());
  }

  checkLanes(b) {
    const i = this.table.lanes.findIndex((r) => inRect(b, r));
    if (i === b.lane) return;
    b.lane = i;
    if (i < 0) return;
    const rules = this.state.rules;
    if (rules.lanes[i]) return this.award(POINTS.laneRepeat);
    rules.lanes[i] = true;
    this.onSound('rollover');
    this.award(POINTS.lane);
    if (rules.lanes.every(Boolean)) {
      this.award(POINTS.lanesDone);
      rules.lanes = [false, false, false];
      if (rules.mult < MAX_MULT) {
        rules.mult++;
        this.onSound('mult');
        this.onEvent('ev.mult', 0, { n: rules.mult });
        this.events.push(['ev.mult', 0, rules.mult]);
      }
    }
  }

  checkRamp(b) {
    const ramp = this.table.ramp;
    if (b.vy < ramp.minSpeed || !inRect(b, ramp.mouth)) return;
    b.held = { kind: 'ramp', d: 0 };
    this.onSound('ramp');
    const c = this.combo;
    c.n = this.time < c.until ? c.n + 1 : 1;
    c.until = this.time + COMBO_WINDOW;
    if (c.n > 1) this.award(POINTS.ramp * c.n, 'ev.combo', { n: c.n });
    else this.award(POINTS.ramp, 'ev.ramp');
    if (this.state.rules.jackpot) {
      this.state.rules.jackpot = false;
      this.onSound('jackpot');
      this.award(POINTS.jackpot, 'ev.jackpot');
    }
  }

  checkSaucer(b) {
    const s = this.table.saucer;
    if ((b.saucerFree || 0) > this.time || Math.hypot(b.x - s.x, b.y - s.y) > s.r) return;
    b.held = { kind: 'saucer', until: this.time + s.hold };
    b.x = s.x;
    b.y = s.y;
    b.vx = b.vy = 0;
    b.z = -0.9;
    this.onSound('monster');
    const rules = this.state.rules;
    rules.eats++;
    if (rules.eats >= 3) {
      rules.eats = 0;
      this.award(POINTS.monster, 'ev.monster');
    } else this.award(POINTS.eat, 'ev.eat', { n: rules.eats });
  }

  // Mueve las bolas que no lleva la física: subiendo por la pasarela o dentro del monstruo.
  moveHeld(b, dt) {
    const h = b.held;
    if (h.kind === 'ramp') {
      h.d += this.table.ramp.speed * dt;
      const p = pointAt(this.rampPath, h.d);
      b.x = p.x;
      b.y = p.y;
      b.z = p.z;
      if (h.d >= this.rampPath.length) {
        // Sale por el final, en la dirección del último tramo.
        const len = Math.hypot(p.dx, p.dy) || 1;
        b.vx = (p.dx / len) * 30;
        b.vy = (p.dy / len) * 30;
        b.z = 0;
        b.held = null;
      }
    } else if (h.kind === 'saucer' && this.time >= h.until) {
      const [vx, vy] = this.table.saucer.eject;
      b.vx = vx + (Math.random() * 2 - 1) * 4;
      b.vy = vy + (Math.random() * 2 - 1) * 4;
      b.z = 0;
      b.held = null;
      b.saucerFree = this.time + 0.6;
    }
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
    this.onMessage('msg.launch');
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
    this.onToast('toast.giftIn', 'gift');
  }

  drain(ball) {
    const balls = this.world.balls;
    balls.splice(balls.indexOf(ball), 1);
    if (ball.gift) {
      this.onSound('gift-lost');
      this.onToast('toast.giftLost', 'lost');
    } else {
      // Bola propia: va al rival y, si te quedan, te sale otra. El multiplicador vuelve a ×1.
      this.state.ballsLeft--;
      this.state.rules.mult = 1;
      this.combo.n = 0;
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
    if (on && !f.active && this.phase !== 'over') {
      this.onSound('flipper');
      if (this.phase === 'playing') this.shiftLanes(side === 'left' ? -1 : 1);
    }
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

    this.time += dt;
    this.world.step(dt);
    for (const b of this.world.balls) {
      if (b.held) this.moveHeld(b, dt);
      else {
        this.checkLanes(b);
        this.checkRamp(b);
        if (!b.held) this.checkSaucer(b);
      }
    }
    if (this.dropsResetAt && this.time >= this.dropsResetAt) {
      this.dropsResetAt = 0;
      for (const d of this.table.drops) d.down = false;
    }

    for (const b of [...this.world.balls]) if (b.y < -4) this.drain(b);
    this.feedLane();

    // Si una bola vuelve a quedarse parada en el lanzador, recuérdale al jugador cómo lanzar.
    const waiting = this.world.balls.find((b) => inPlungerLane(b) && Math.abs(b.vy) < 1);
    if (waiting && !this.waitingLaunch && !st.charging && this.phase === 'playing') {
      this.onMessage(waiting.gift ? 'msg.launchGift' : 'msg.launch');
    }
    this.waitingLaunch = !!waiting;
  }

  // Estado mínimo para pintar la mesa en el otro navegador.
  snapshot(t) {
    const f = this.table.flippers;
    const r = (v) => Math.round(v * 1000) / 1000;
    const rules = this.state.rules;
    const mask = (arr, on) => arr.reduce((m, x, i) => m | (on(x) ? 1 << i : 0), 0);
    const ev = this.events;
    this.events = [];
    return {
      k: 'snap',
      t: r(t),
      r: this.round,
      n: this.state.ballsLeft,
      b: this.world.balls.map((b) => [b.id, r(b.x), r(b.y), b.gift ? 1 : 0, r(b.z || 0)]),
      // Reglas: multiplicador, carriles encendidos, dianas abatidas, jackpot, bolas comidas.
      e: [rules.mult, mask(rules.lanes, Boolean), mask(this.table.drops, (d) => d.down), rules.jackpot ? 1 : 0, rules.eats],
      ...(ev.length ? { ev } : {}),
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
    this.state = { balls: [], score: 0, ballsLeft: BALLS, plungerCharge: 0, rules: freshRules() };
    this.round = 1;
    this.onEvent = () => {}; // logros del rival (para enseñar sus avisos)
    this.buffer = []; // snapshots ordenados por tiempo del emisor
    this.offsets = []; // (llegada - envío) recientes, para estimar el desfase de relojes
    this.lastHits = null;
  }

  reset() {
    this.buffer = [];
    this.offsets = [];
    this.state.balls = [];
    this.state.rules = freshRules();
    for (const d of this.table.drops) d.down = false;
    this.lastHits = null;
  }

  push(snap, recvTime) {
    if (snap.r !== undefined && snap.r !== this.round) return; // de otra ronda
    const last = this.buffer[this.buffer.length - 1];
    if (last && snap.t <= last.t) return; // descartamos los atrasados
    for (const [key, points, n] of snap.ev || []) this.onEvent(key, points, { n });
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
    this.state.balls = b.b.map(([id, x, y, gift, z = 0]) => {
      const ball = old.get(id) || { id, r: TABLE.ballRadius, gift: !!gift };
      const p = prev.get(id);
      if (p && Math.hypot(x - p[1], y - p[2]) < 15) {
        ball.x = lerp(p[1], x, t);
        ball.y = lerp(p[2], y, t);
        ball.z = lerp(p[4] || 0, z, t);
      } else {
        ball.x = x;
        ball.y = y;
        ball.z = z;
      }
      return ball;
    });
    if (b.e) {
      const [mult, lanes, drops, jackpot, eats] = b.e;
      const rules = this.state.rules;
      rules.mult = mult;
      rules.lanes = [0, 1, 2].map((i) => !!(lanes & (1 << i)));
      rules.jackpot = !!jackpot;
      rules.eats = eats;
      this.table.drops.forEach((d, i) => (d.down = !!(drops & (1 << i))));
    }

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

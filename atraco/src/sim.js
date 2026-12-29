// Lógica pura del juego: tiempo, versiones de ti mismo y paradojas.
// Sin Three.js ni DOM, para poder probarla en Node.

export const TPS = 60; // ticks por segundo
export const STEP = 12; // ticks para cruzar una casilla
export const RANGE = 6.5; // alcance de la vista (casillas)
export const HALF_FOV = (40 * Math.PI) / 180;
const COS_FOV = Math.cos(HALF_FOV);
export const TOUCH = 1.0; // a menos de esto, te chocas con tu otro yo
export const MAX_JUMPS = 3;

// 0 norte, 1 este, 2 sur, 3 oeste (y crece hacia el sur)
export const DIR = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const SOLID = new Set(['#', 'P', 'C']);
const OPAQUE = new Set(['#', 'P']); // las vitrinas (C) son de cristal: no te esconden

export function parseLevel(def) {
  const rows = def.map.map((r) => (Array.isArray(r) ? r.join('') : r));
  const h = rows.length;
  const w = rows[0].length;
  rows.forEach((r, i) => {
    if (r.length !== w) throw new Error(`Fila ${i} mide ${r.length}, no ${w}`);
  });
  const L = { ...def, w, h, rows, plates: [], limit: Math.round(def.limit * TPS) };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = rows[y][x];
      if (c === 'S') L.start = { x, y };
      if (c === 'A' || c === 'B') L.plates.push({ x, y, id: c });
      if (c === 'V') L.door = { x, y };
      if (c === 'D') L.diamond = { x, y };
    }
  }
  L.exit = L.start;
  L.cell = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? '#' : rows[y][x]);
  return L;
}

export function solidAt(L, x, y, doorOpen) {
  const c = L.cell(x, y);
  if (c === 'V') return !doorOpen;
  return SOLID.has(c);
}

export function opaqueAt(L, x, y, doorOpen) {
  const c = L.cell(x, y);
  if (c === 'V') return !doorOpen;
  return OPAQUE.has(c);
}

export function lineClear(L, x0, y0, x1, y1, doorOpen) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.ceil(d / 0.1);
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = y0 + ((y1 - y0) * i) / n;
    if (opaqueAt(L, Math.round(x), Math.round(y), doorOpen)) return false;
  }
  return true;
}

// ¿Ve "a" (con su dirección) a "b"?
export function canSee(L, a, b, doorOpen) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d < TOUCH) return true;
  if (d > RANGE) return false;
  const [fx, fy] = DIR[a.dir];
  if ((dx * fx + dy * fy) / d < COS_FOV) return false;
  return lineClear(L, a.x, a.y, b.x, b.y, doorOpen);
}

// Distancia hasta la primera pared en una dirección (para dibujar el cono).
export function castRay(L, x, y, ang, doorOpen) {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  let d = 0;
  while (d < RANGE) {
    const nd = Math.min(RANGE, d + 0.1);
    if (opaqueAt(L, Math.round(x + dx * nd), Math.round(y + dy * nd), doorOpen)) break;
    d = nd;
  }
  return d;
}

const onTile = (e, t) => Math.round(e.x) === t.x && Math.round(e.y) === t.y;

function posAt(v, t) {
  const i = t - v.start;
  return { x: v.xs[i], y: v.ys[i], dir: v.ds[i] };
}
const presentAt = (v, t) => t >= v.start && t <= v.end;
const carryAt = (v, t) => v.carryStart || v.events.some((e) => e <= t);

export class Game {
  constructor(level) {
    this.level = level;
    this.reset();
  }

  reset() {
    const s = this.level.start;
    this.versions = [];
    this.jumpsLeft = MAX_JUMPS;
    this.t = 0;
    this.status = 'play'; // play | exiting | won | paradox | timeout
    this.paradox = null;
    this.player = this.spawn(s.x, s.y, 0, 0, false);
    this.emitted = [];
    this.rebuild();
  }

  spawn(x, y, dir, tick, carry) {
    return {
      x, y, fx: x, fy: y, tx: x, ty: y, prog: 0, moving: false, dir,
      start: tick, carry, carryStart: carry, xs: [], ys: [], ds: [], events: [],
    };
  }

  emit(type, data) {
    this.emitted.push({ type, ...data });
  }

  drain() {
    const out = this.emitted;
    this.emitted = [];
    return out;
  }

  doorOpenAt(t) {
    return t >= this.vaultOpenTick;
  }

  // Primer tick en el que todas las placas están pisadas a la vez.
  computeVault(versions, extra) {
    const L = this.level;
    for (let t = 0; t <= L.limit; t++) {
      let all = true;
      for (const p of L.plates) {
        let on = versions.some((v) => presentAt(v, t) && onTile(posAt(v, t), p));
        if (!on && extra && t >= extra.start && t < extra.start + extra.xs.length) {
          const i = t - extra.start;
          on = onTile({ x: extra.xs[i], y: extra.ys[i] }, p);
        }
        if (!on) { all = false; break; }
      }
      if (all) return t;
    }
    return Infinity;
  }

  // Recalcula todo lo que depende de las versiones grabadas.
  rebuild() {
    const L = this.level;
    this.ghostOcc = L.plates.map(() => new Uint8Array(L.limit + 2));
    this.evAt = new Map();
    for (const v of this.versions) {
      for (let t = v.start; t <= v.end; t++) {
        const p = posAt(v, t);
        L.plates.forEach((pl, i) => { if (onTile(p, pl)) this.ghostOcc[i][t] = 1; });
      }
      for (const e of v.events) {
        if (!this.evAt.has(e)) this.evAt.set(e, []);
        this.evAt.get(e).push(v);
      }
    }
    this.vaultOpenTick = this.computeVault(this.versions, this.player);
    let taken = Infinity;
    for (const v of this.versions) for (const e of v.events) if (e < this.t) taken = Math.min(taken, e);
    for (const e of this.player.events) taken = Math.min(taken, e);
    this.diamondTakenTick = taken;
    this.maxGhostEnd = this.versions.reduce((m, v) => Math.max(m, v.end), -1);
  }

  movePlayer(want, t) {
    const p = this.player;
    const doorOpen = this.doorOpenAt(t);
    if (!p.moving && want >= 0) {
      const free = (x, y) => !solidAt(this.level, x, y, doorOpen);
      const [wx, wy] = DIR[want];
      let move = free(p.x + wx, p.y + wy) ? want : -1;
      if (move < 0) {
        // Ayuda en las esquinas: si justo al lado hay hueco en esa dirección,
        // te desplazas una casilla hacia él (para no fallar las puertas).
        const sides = [(want + 1) % 4, (want + 3) % 4].filter((s) => {
          const [sx, sy] = DIR[s];
          return free(p.x + sx, p.y + sy) && free(p.x + sx + wx, p.y + sy + wy);
        });
        if (sides.length === 1) move = sides[0];
      }
      p.dir = move >= 0 ? move : want;
      if (move >= 0) {
        const [mx, my] = DIR[move];
        Object.assign(p, { moving: true, prog: 0, fx: p.x, fy: p.y, tx: p.x + mx, ty: p.y + my });
      }
    }
    if (p.moving) {
      p.prog++;
      const k = p.prog / STEP;
      p.x = p.fx + (p.tx - p.fx) * k;
      p.y = p.fy + (p.ty - p.fy) * k;
      if (p.prog >= STEP) {
        p.moving = false;
        p.x = p.tx;
        p.y = p.ty;
      }
    }
    p.xs.push(p.x);
    p.ys.push(p.y);
    p.ds.push(p.dir);
  }

  fail(kind, data = {}) {
    this.status = kind === 'timeout' ? 'timeout' : 'paradox';
    this.paradox = { kind, t: this.t - 1, ...data };
    this.emit('fail', this.paradox);
  }

  // Entidades presentes en t, de la más antigua a la más nueva.
  entitiesAt(t, versions, withPlayer) {
    const out = [];
    for (const v of versions) {
      if (presentAt(v, t)) out.push({ id: 'v' + v.idx, vi: v.idx, ...posAt(v, t), carry: carryAt(v, t), v });
    }
    if (withPlayer) {
      const p = this.player;
      out.push({ id: 'player', vi: versions.length, x: p.x, y: p.y, dir: p.dir, carry: p.carry });
    }
    return out;
  }

  step(want) {
    const L = this.level;
    const t = this.t;
    const playing = this.status === 'play';
    if (playing) this.movePlayer(want, t);
    this.t = t + 1;
    const p = playing ? this.player : null;

    // Placas y cámara acorazada.
    let all = L.plates.length > 0;
    L.plates.forEach((pl, i) => {
      if (!(this.ghostOcc[i][t] || (p && onTile(p, pl)))) all = false;
    });
    if (all && t < this.vaultOpenTick) {
      this.vaultOpenTick = t;
      this.emit('vault');
    }
    const doorOpen = this.doorOpenAt(t);

    // Lo que hicieron tus versiones anteriores tiene que seguir siendo posible.
    for (const v of this.evAt.get(t) || []) {
      if (this.diamondTakenTick < t) return this.fail('item', { viewer: 'v' + v.idx });
      this.diamondTakenTick = Math.min(this.diamondTakenTick, t);
    }
    const ents = this.entitiesAt(t, this.versions, !!p);
    for (const e of ents) {
      if (e.v && solidAt(L, Math.round(e.x), Math.round(e.y), doorOpen)) {
        return this.fail('blocked', { viewer: e.id });
      }
    }

    // Coger el diamante.
    if (p && !p.carry && onTile(p, L.diamond) && this.diamondTakenTick > t) {
      p.carry = true;
      p.events.push(t);
      this.diamondTakenTick = t;
      this.emit('diamond');
    }

    // Paradoja: una versión anterior ve (o toca) a una posterior.
    for (let i = 0; i < ents.length; i++) {
      for (let j = i + 1; j < ents.length; j++) {
        if (canSee(L, ents[i], ents[j], doorOpen)) {
          return this.fail('seen', { viewer: ents[i].id, target: ents[j].id });
        }
      }
    }

    if (p && !p.moving && p.carry && onTile(p, L.exit)) {
      this.status = 'exiting';
      this.exitTick = t;
      this.emit('exit');
    }
    if (this.status === 'exiting' && t >= this.maxGhostEnd) {
      this.status = 'won';
      this.emit('won');
    }
    if (this.status === 'play' && t >= L.limit) this.fail('timeout');
  }

  // ---------- Saltos en el tiempo ----------

  canJump() {
    const p = this.player;
    return this.status === 'play' && this.jumpsLeft > 0 && !p.moving && this.t - 1 > p.start;
  }

  // Convierte la partida actual en una versión (sin tocar el estado).
  snapshot() {
    const p = this.player;
    return {
      idx: this.versions.length,
      start: p.start,
      end: this.t - 1,
      xs: Float32Array.from(p.xs),
      ys: Float32Array.from(p.ys),
      ds: Uint8Array.from(p.ds),
      events: [...p.events],
      carryStart: p.carryStart,
      carryEnd: p.carry,
      jx: p.x,
      jy: p.y,
      jdir: p.dir,
    };
  }

  commitJump(source, target) {
    this.versions.push(source);
    this.jumpsLeft--;
    this.player = this.spawn(source.jx, source.jy, source.jdir, target, source.carryEnd);
    this.t = target;
    this.status = 'play';
    this.paradox = null;
    this.rebuild();
    this.emit('jump', { version: source.idx });
  }

  // Deshace el último salto: devuelve la versión para volver a elegir destino.
  retry() {
    if (this.versions.length === 0) {
      this.reset();
      return null;
    }
    const v = this.versions.pop();
    this.jumpsLeft++;
    this.status = 'select';
    this.paradox = null;
    return v;
  }

  // Seguir siendo esa versión sin saltar.
  resumeFrom(v) {
    const p = this.spawn(v.jx, v.jy, v.jdir, v.start, v.carryStart);
    Object.assign(p, {
      carry: v.carryEnd,
      xs: Array.from(v.xs),
      ys: Array.from(v.ys),
      ds: Array.from(v.ds),
      events: [...v.events],
    });
    this.player = p;
    this.t = v.end + 1;
    this.status = 'play';
    this.rebuild();
  }

  // ---------- Lo que se dibuja ----------

  trailOf(v, t) {
    const pts = [];
    for (let k = 1; k <= 16; k++) {
      const tt = t + k * 7;
      if (tt > v.end) break;
      const q = posAt(v, tt);
      pts.push([q.x, q.y]);
    }
    return pts;
  }

  frame() {
    const tf = Math.max(this.t - 1, this.player.start);
    const withPlayer = this.status === 'play' || this.status === 'paradox' || this.status === 'timeout';
    const ents = this.entitiesAt(tf, this.versions, withPlayer);
    for (const e of ents) if (e.v) { e.trail = this.trailOf(e.v, tf); e.jump = [e.v.jx, e.v.jy]; }
    const doorOpen = this.doorOpenAt(tf);
    return {
      t: tf,
      doorOpen,
      plates: this.level.plates.map((pl, i) => !!this.ghostOcc[i][tf] || (withPlayer && onTile(this.player, pl))),
      diamond: this.diamondTakenTick > tf,
      entities: ents,
      paradox: this.paradox,
    };
  }

  previewFrame(tt, source) {
    const vs = [...this.versions, source];
    const vault = this.computeVault(vs);
    const doorOpen = tt >= vault;
    const ents = this.entitiesAt(tt, vs, false);
    for (const e of ents) { e.trail = this.trailOf(e.v, tt); e.jump = [e.v.jx, e.v.jy]; }
    const arrival = { id: 'arrival', vi: vs.length, x: source.jx, y: source.jy, dir: source.jdir, carry: source.carryEnd };
    const seer = ents.find((e) => canSee(this.level, e, arrival, doorOpen));
    return {
      t: tt,
      doorOpen,
      plates: this.level.plates.map((pl) => ents.some((e) => onTile(e, pl))),
      diamond: !vs.some((v) => v.events.some((e) => e <= tt)),
      entities: [...ents, arrival],
      arrivalSeenBy: seer ? seer.id : null,
      paradox: seer ? { kind: 'seen', viewer: seer.id, target: 'arrival' } : null,
    };
  }
}

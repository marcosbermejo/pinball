// Física 2D sobre el plano de la mesa.
// Coordenadas: x hacia la derecha, y hacia arriba de la mesa (alejándose del jugador).
// La "inclinación" de la mesa se modela como una gravedad constante hacia -y.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function closestOnSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return { x: ax + dx * t, y: ay + dy * t, t };
}

let nextBallId = 1;

export class Ball {
  constructor(x, y, r = 1.1, opts = {}) {
    this.id = nextBallId++;
    this.gift = !!opts.gift; // bola regalada por el rival: si se pierde, desaparece
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.r = r;
  }
}

// Segmento estático (pared). `radius` le da grosor; `kick` lo convierte en slingshot.
// `oneWay`: solo bloquea a las bolas que llegan por su lado izquierdo (según el sentido a->b);
// por el otro lado se atraviesa (la compuerta del lanzador).
export class Segment {
  constructor(ax, ay, bx, by, opts = {}) {
    this.ax = ax;
    this.ay = ay;
    this.bx = bx;
    this.by = by;
    this.radius = opts.radius ?? 0.25;
    this.restitution = opts.restitution ?? 0.45;
    this.kick = opts.kick ?? 0;
    this.visible = opts.visible ?? true;
    this.id = opts.id;
    this.flash = 0;
    this.oneWay = !!opts.oneWay;
    this.down = false; // diana abatida: no choca
    if (this.oneWay) {
      const len = Math.hypot(bx - ax, by - ay);
      this.nx = -(by - ay) / len; // normal hacia el lado que bloquea
      this.ny = (bx - ax) / len;
      this.passing = false;
    }
  }
}

// Bumper circular que dispara la bola al tocarlo.
export class Bumper {
  constructor(x, y, radius, opts = {}) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.kick = opts.kick ?? 48;
    this.restitution = opts.restitution ?? 0.6;
    this.points = opts.points ?? 100;
    this.flash = 0;
  }
}

// Flipper: cápsula que se estrecha, gira alrededor de un pivote.
export class Flipper {
  constructor(px, py, { length, rest, up, baseRadius = 1.35, tipRadius = 0.7, speed = 24 }) {
    this.px = px;
    this.py = py;
    this.length = length;
    this.rest = rest;
    this.up = up;
    this.baseRadius = baseRadius;
    this.tipRadius = tipRadius;
    this.speed = speed;
    this.angle = rest;
    this.omega = 0;
    this.active = false;
  }

  update(dt) {
    const target = this.active ? this.up : this.rest;
    const move = clamp(target - this.angle, -this.speed * dt, this.speed * dt);
    this.angle += move;
    this.omega = move / dt;
  }

  get tipX() {
    return this.px + Math.cos(this.angle) * this.length;
  }
  get tipY() {
    return this.py + Math.sin(this.angle) * this.length;
  }
}

export class World {
  constructor({ gravity = 140, maxSpeed = 280 } = {}) {
    this.gravity = gravity;
    this.maxSpeed = maxSpeed;
    this.segments = [];
    this.bumpers = [];
    this.flippers = [];
    this.balls = [];
    this.listeners = [];
  }

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, data) {
    for (const fn of this.listeners) fn(type, data);
  }

  step(dt) {
    for (const f of this.flippers) f.update(dt);
    // Las bolas no chocan entre sí (de momento): cada una se mueve por separado.
    // Una bola "fuera de la física" (en la pasarela o dentro del monstruo) la mueve la mesa.
    for (const b of this.balls) if (!b.held) this.stepBall(b, dt);
  }

  stepBall(b, dt) {
    b.vy -= this.gravity * dt;
    // Pequeño rozamiento de rodadura.
    const damp = 1 - 0.12 * dt;
    b.vx *= damp;
    b.vy *= damp;

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    for (const s of this.segments) this.collideSegment(b, s);
    for (const bp of this.bumpers) this.collideBumper(b, bp);
    for (const f of this.flippers) this.collideFlipper(b, f);

    const sp = Math.hypot(b.vx, b.vy);
    if (sp > this.maxSpeed) {
      b.vx *= this.maxSpeed / sp;
      b.vy *= this.maxSpeed / sp;
    }
  }

  // Resuelve un contacto genérico: empuja la bola fuera y refleja la velocidad relativa.
  resolve(b, nx, ny, depth, restitution, wvx = 0, wvy = 0) {
    b.x += nx * depth;
    b.y += ny * depth;
    const rvx = b.vx - wvx;
    const rvy = b.vy - wvy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    b.vx -= (1 + restitution) * vn * nx;
    b.vy -= (1 + restitution) * vn * ny;
    return -vn;
  }

  collideSegment(b, s) {
    if (s.down) return;
    const c = closestOnSegment(b.x, b.y, s.ax, s.ay, s.bx, s.by);
    const dx = b.x - c.x;
    const dy = b.y - c.y;
    const dist = Math.hypot(dx, dy);
    const minDist = b.r + s.radius;
    if (dist >= minDist || dist === 0) {
      if (s.oneWay) s.passing = false;
      return;
    }
    const nx = dx / dist;
    const ny = dy / dist;
    if (s.oneWay && nx * s.nx + ny * s.ny <= 0) {
      // La bola la está atravesando por el lado permitido: se abre la compuerta.
      s.flash = 1;
      if (!s.passing) this.emit('gate', s);
      s.passing = true;
      return;
    }
    const impact = this.resolve(b, nx, ny, minDist - dist, s.restitution);
    if (s.id === 'drop' && impact > 4) {
      s.down = true;
      s.flash = 1;
      this.emit('drop', s);
    }
    if (s.kick && impact > 6) {
      b.vx += nx * s.kick;
      b.vy += ny * s.kick;
      s.flash = 1;
      this.emit('slingshot', s);
    }
  }

  collideBumper(b, bp) {
    const dx = b.x - bp.x;
    const dy = b.y - bp.y;
    const dist = Math.hypot(dx, dy);
    const minDist = b.r + bp.radius;
    if (dist >= minDist || dist === 0) return;
    const nx = dx / dist;
    const ny = dy / dist;
    const impact = this.resolve(b, nx, ny, minDist - dist, bp.restitution);
    if (impact > 0) {
      b.vx += nx * bp.kick;
      b.vy += ny * bp.kick;
      bp.flash = 1;
      this.emit('bumper', bp);
    }
  }

  collideFlipper(b, f) {
    const tx = f.tipX;
    const ty = f.tipY;
    const c = closestOnSegment(b.x, b.y, f.px, f.py, tx, ty);
    const radius = f.baseRadius + (f.tipRadius - f.baseRadius) * c.t;
    const dx = b.x - c.x;
    const dy = b.y - c.y;
    const dist = Math.hypot(dx, dy);
    const minDist = b.r + radius;
    if (dist >= minDist || dist === 0) return;
    const nx = dx / dist;
    const ny = dy / dist;
    // Velocidad del punto de contacto del flipper: ω × r
    const cx = c.x + nx * radius - f.px;
    const cy = c.y + ny * radius - f.py;
    const wvx = -f.omega * cy;
    const wvy = f.omega * cx;
    this.resolve(b, nx, ny, minDist - dist, 0.25, wvx, wvy);
  }
}

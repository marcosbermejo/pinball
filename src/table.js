// Definición de la mesa: toda la geometría en unidades de mesa (~1 unidad ≈ 1 cm).
// El área de juego va de x=-25 a x=21; el pasillo del lanzador de x=21 a x=25.
import { Segment, Bumper, Flipper, World } from './physics.js';

export const TABLE = {
  minX: -25,
  maxX: 25,
  minY: 0,
  maxY: 100,
  laneX: 21, // pared interior del pasillo del lanzador
  wallHeight: 2.6,
  ballRadius: 1.1,
  plungerY: 1.5, // superficie del émbolo en reposo
};

const deg = (d) => (d * Math.PI) / 180;

export function buildTable() {
  const world = new World();
  const T = TABLE;
  const add = (ax, ay, bx, by, opts) => {
    const s = new Segment(ax, ay, bx, by, opts);
    world.segments.push(s);
    return s;
  };

  // Paredes exteriores
  add(-25, 26, -25, 75); // izquierda
  add(25, 0, 25, 75); // derecha (exterior del pasillo)

  // Arco superior: semicircunferencia de centro (0,75) y radio 25
  const steps = 28;
  for (let i = 0; i < steps; i++) {
    const a0 = (Math.PI * i) / steps;
    const a1 = (Math.PI * (i + 1)) / steps;
    add(25 * Math.cos(a0), 75 + 25 * Math.sin(a0), 25 * Math.cos(a1), 75 + 25 * Math.sin(a1));
  }

  // Pasillo del lanzador
  add(T.laneX, 0, T.laneX, 68);
  add(T.laneX, T.plungerY, 25, T.plungerY, { restitution: 0.1, id: 'plunger', visible: false });
  // Compuerta de un solo sentido en la salida del pasillo: la bola sale, pero no vuelve a entrar.
  // Inclinada hacia el área de juego, para que una bola que cae encima ruede fuera del pasillo.
  add(T.laneX, 68, 25, 74, { oneWay: true, id: 'gate', visible: false, restitution: 0.3, radius: 0.2 });

  // Guías hacia los flippers
  add(-25, 26, -10.34, 14.88); // tangente a la base del flipper: sin hueco donde se quede parada
  add(21, 26, 6.34, 14.88);

  // Slingshots (cara diagonal con patada)
  const slingL = add(-25, 36, -15, 17.7, { kick: 30, restitution: 0.5, visible: false });
  const slingR = add(21, 36, 11, 17.7, { kick: 30, restitution: 0.5, visible: false });

  // Pop bumpers
  world.bumpers.push(new Bumper(-12, 64, 3));
  world.bumpers.push(new Bumper(6, 64, 3));
  world.bumpers.push(new Bumper(-3, 53, 3));

  // Flippers
  const left = new Flipper(-11, 14, { length: 7.8, rest: deg(-30), up: deg(32) });
  const right = new Flipper(7, 14, { length: 7.8, rest: deg(210), up: deg(148) });
  world.flippers.push(left, right);

  return {
    world,
    flippers: { left, right },
    slingshots: [
      { segment: slingL, points: [[-25, 36], [-25, 26], [-15, 17.7]] },
      { segment: slingR, points: [[21, 36], [21, 26], [11, 17.7]] },
    ],
  };
}

export function ballStart() {
  return { x: 23, y: TABLE.plungerY + 0.25 + TABLE.ballRadius + 0.01 };
}

export function inPlungerLane(ball) {
  return ball.x > TABLE.laneX && ball.y < 8;
}

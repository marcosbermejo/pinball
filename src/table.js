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
  add(-25, 18, -25, 75); // izquierda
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

  // Guías hacia los flippers. Todo el conjunto inferior (guías, gomas y flippers) va pegado
  // al fondo de la mesa: Y0 es la altura de los pivotes de los flippers.
  const Y0 = 6;
  const dy = Y0 - 14; // la geometría se diseñó con los pivotes en y=14
  add(-25, 26 + dy, -10.34, 14.88 + dy); // tangente a la base del flipper: sin hueco donde se quede parada
  add(21, 26 + dy, 6.34, 14.88 + dy);

  // Slingshots (cara diagonal con patada)
  const slingL = add(-25, 36 + dy, -15, 17.7 + dy, { kick: 30, restitution: 0.5, visible: false });
  const slingR = add(21, 36 + dy, 11, 17.7 + dy, { kick: 30, restitution: 0.5, visible: false });

  // Pop bumpers
  world.bumpers.push(new Bumper(-12, 64, 3));
  world.bumpers.push(new Bumper(6, 64, 3));
  world.bumpers.push(new Bumper(-3, 53, 3));

  // Carriles superiores: tres pasillos separados por postes. Pasar por uno lo enciende;
  // con los tres encendidos sube el multiplicador. Los flippers mueven las luces de carril.
  for (const x of [-10, -3, 4, 11]) add(x, 80, x, 86, { radius: 0.5, restitution: 0.4, id: 'post' });
  const lanes = [-6.5, 0.5, 7.5].map((x) => ({ x, y: 83, w: 2.6, h: 2.2 }));

  // Dianas abatibles: tres en la pared izquierda. Al darles caen; con las tres abajo, bonus y
  // se enciende el jackpot de la pasarela.
  const drops = [42, 46.5, 51].map((y) =>
    add(-22.6, y - 1.6, -22.6, y + 1.6, { radius: 0.45, restitution: 0.35, id: 'drop' }),
  );

  // Pasarela (rampa): una boca en el lado derecho. Si la bola entra con fuerza, sube a la
  // pasarela y recorre el camino elevado hasta dejarla junto al flipper izquierdo. Si entra
  // floja, choca con el fondo de la boca y vuelve.
  add(10.2, 45, 10.2, 51.5, { radius: 0.35, id: 'ramp-wall' });
  add(15.8, 45, 15.8, 51.5, { radius: 0.35, id: 'ramp-wall' });
  add(10.2, 51.5, 15.8, 51.5, { radius: 0.35, restitution: 0.3, visible: false, id: 'ramp-back' });
  const ramp = {
    mouth: { x: 13, y: 48, w: 4.4, h: 3 }, // zona de entrada
    minSpeed: 55, // velocidad hacia arriba necesaria para subir
    // Recorrido elevado: [x, y, altura]
    path: [
      [13, 49, 0],
      [13.5, 60, 3.5],
      [14, 72, 6],
      [10, 82, 7],
      [0, 89, 7.5],
      [-10, 87, 7.5],
      [-16.5, 80, 7],
      [-17.5, 68, 6],
      [-18, 48, 4.5],
      [-17.5, 28, 2.5],
      [-15, 17, 0.8],
      [-13.5, 13, 0],
    ],
    speed: 95, // unidades por segundo sobre la pasarela
  };

  // El monstruo: un agujero que se traga la bola, la retiene un momento y la escupe.
  const saucer = { x: -21, y: 63, r: 1.5, hold: 1.1, eject: [26, -18] };

  // Flippers
  const left = new Flipper(-11, Y0, { length: 7.8, rest: deg(-30), up: deg(32) });
  const right = new Flipper(7, Y0, { length: 7.8, rest: deg(210), up: deg(148) });
  world.flippers.push(left, right);

  return {
    world,
    lanes,
    drops,
    ramp,
    saucer,
    flippers: { left, right },
    slingshots: [
      { segment: slingL, points: [[-25, 36 + dy], [-25, 26 + dy], [-15, 17.7 + dy]] },
      { segment: slingR, points: [[21, 36 + dy], [21, 26 + dy], [11, 17.7 + dy]] },
    ],
  };
}

export function ballStart() {
  return { x: 23, y: TABLE.plungerY + 0.25 + TABLE.ballRadius + 0.01 };
}

export function inPlungerLane(ball) {
  return ball.x > TABLE.laneX && ball.y < 8;
}

// Suaviza el recorrido de la pasarela (Catmull-Rom): la física y el dibujo usan los mismos puntos.
export function smoothPath(points, sub = 10) {
  const out = [];
  const P = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    for (let k = 0; k < sub; k++) {
      const t = k / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
              (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3),
        ),
      );
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

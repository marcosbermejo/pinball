// Comprueba que el nivel 1 tiene solución y que las paradojas saltan.
import { Game, parseLevel, STEP, TPS } from '../src/sim.js';
import { LEVELS } from '../src/levels.js';

const U = 0, R = 1, D = 2, L = 3;
const level = parseLevel(LEVELS[0]);

function walk(g, dir, tiles) {
  for (let i = 0; i < tiles * STEP; i++) g.step(dir);
}
function waitUntil(g, sec) {
  while (g.t < sec * TPS && (g.status === 'play' || g.status === 'exiting')) g.step(-1);
}
function check(name, ok) {
  console.log(`${ok ? 'OK ' : 'FALLO'} ${name}`);
  if (!ok) process.exitCode = 1;
}

// Solución: tu yo 1 pisa A; tu yo 2 vuelve atrás, sale por abajo y pisa B.
{
  const g = new Game(level);
  walk(g, U, 7);
  walk(g, L, 8);
  waitUntil(g, 20);
  check('versión 1 en la placa A', g.player.x === 3 && g.player.y === 7);
  g.commitJump(g.snapshot(), 0);
  walk(g, D, 5);
  walk(g, R, 16);
  walk(g, U, 5);
  check('cámara abierta', g.vaultOpenTick < Infinity);
  walk(g, L, 8);
  walk(g, U, 5);
  check('diamante cogido', g.player.carry);
  walk(g, D, 12);
  check('saliendo', g.status === 'exiting' || g.status === 'won');
  waitUntil(g, 60);
  check('nivel superado', g.status === 'won');
  console.log('   estado final:', g.status, g.paradox);
}

// Paradoja: si tu yo 2 se queda en la placa A, tu yo 1 lo encuentra.
{
  const g = new Game(level);
  walk(g, U, 7);
  walk(g, L, 8);
  waitUntil(g, 10);
  g.commitJump(g.snapshot(), 0);
  waitUntil(g, 5);
  check('paradoja por quedarse quieto', g.status === 'paradox' && g.paradox.kind === 'seen');
}

// Sin segundo yo la cámara no se abre.
{
  const g = new Game(level);
  walk(g, U, 7);
  walk(g, L, 8);
  check('solo no se abre', g.vaultOpenTick === Infinity);
}

// Ayuda en las esquinas: una casilla por debajo de la puerta, empujar a la izquierda te mete por ella.
{
  const g = new Game(level);
  walk(g, U, 6); // (11,8)
  walk(g, L, 4); // (7,8)
  check('debajo de la puerta', g.player.x === 7 && g.player.y === 8);
  walk(g, L, 3); // sube a (7,7), luego (6,7) y (5,7)
  check('entra por la puerta', g.player.x === 5 && g.player.y === 7);
}

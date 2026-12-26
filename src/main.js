import './style.css';
import { LocalTable, RemoteTable } from './game.js';
import { SplitRenderer, THEMES } from './render.js';
import { Net } from './net.js';

const STEP = 1 / 480; // paso fijo de física
const SEND_INTERVAL = 1000 / 60; // snapshots a ~60 Hz

const local = new LocalTable();
const remote = new RemoteTable();

const split = new SplitRenderer(document.getElementById('app'));
const localView = split.createView(local.table, THEMES.blue);
const remoteView = split.createView(remote.table, THEMES.red);

const $ = (id) => document.getElementById(id);
const hud = {
  myScore: $('my-score'),
  mySlot: $('my-slot'),
  rivalScore: $('rival-score'),
  rivalSlot: $('rival-slot'),
  msg: $('message'),
  overlay: $('remote-overlay'),
  net: $('net'),
  toast: $('toast'),
};

// Aviso temporal en la mitad del jugador (bola regalada, bola perdida…).
let toastTimer = null;
function toast(text, kind = '') {
  hud.toast.textContent = text;
  hud.toast.className = `half-left show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (hud.toast.className = 'half-left'), 2200);
}

const fmt = (n) => n.toLocaleString('es-ES');

local.onChange = () => (hud.myScore.textContent = fmt(local.state.score));
local.onMessage = (text) => {
  hud.msg.textContent = text;
  hud.msg.classList.toggle('hidden', !text);
};
local.onToast = toast;
local.onMessage('Mantén ESPACIO para cargar el lanzador');

// ---------- Red ----------
const net = new Net();
function statusText(status) {
  switch (status) {
    case 'signaling':
      return 'Contactando con el servidor…';
    case 'waiting':
      return 'Esperando rival…';
    case 'full':
      return 'Sala llena. Reintentando…<small>Prueba con otro ?sala=</small>';
    case 'error':
      return 'No se puede contactar con el servidor<small>Reintentando…</small>';
    default:
      return '';
  }
}

net.on('status', (status) => {
  hud.overlay.innerHTML = statusText(status);
  hud.overlay.classList.toggle('hidden', status === 'connected');
  if (net.slot) {
    hud.mySlot.textContent = `TÚ · J${net.slot}`;
    hud.rivalSlot.textContent = `RIVAL · J${net.slot === 1 ? 2 : 1}`;
  }
  if (status !== 'connected') {
    remote.reset();
    hud.rivalScore.textContent = '—';
  }
});

// Pierdes una bola propia -> se la regalamos al rival (el WebSocket garantiza que llega).
local.onBallLost = () => {
  if (net.connected) {
    net.send({ k: 'gift' });
    toast('Has perdido la bola: el rival recibe una bola gratis', 'lost');
  } else toast('Bola perdida', 'lost');
};

let received = 0;
net.on('message', (msg, recvTime) => {
  if (msg.k === 'snap') {
    remote.push(msg, recvTime);
    received++;
  } else if (msg.k === 'gift') {
    local.receiveGift();
  }
});
net.start();

// ---------- Entrada ----------
const keyMap = {
  KeyZ: 'left',
  ShiftLeft: 'left',
  ArrowLeft: 'left',
  Slash: 'right',
  ShiftRight: 'right',
  ArrowRight: 'right',
};

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (keyMap[e.code]) local.setFlipper(keyMap[e.code], true);
  if (e.code === 'Space' || e.code === 'ArrowDown') local.startCharge();
});

window.addEventListener('keyup', (e) => {
  if (keyMap[e.code]) local.setFlipper(keyMap[e.code], false);
  if (e.code === 'Space' || e.code === 'ArrowDown') local.releasePlunger();
});

// Si la ventana pierde el foco no llegan los keyup: soltamos todo.
window.addEventListener('blur', () => {
  local.setFlipper('left', false);
  local.setFlipper('right', false);
  local.releasePlunger();
});

// ---------- Bucle ----------
let interpDelay = 30; // ms de colchón para interpolar la mesa del rival
let last = performance.now();
let lastSend = 0;
let acc = 0;

// Un "tick" de juego: física, envío de snapshot y (si la pestaña se ve) render.
function tick(now, render) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= STEP) {
    local.update(STEP);
    acc -= STEP;
  }

  if (net.connected && now - lastSend >= SEND_INTERVAL - 2) {
    net.send(local.snapshot(now));
    lastSend = now;
  }

  if (net.connected) {
    // Colchón adaptativo: un intervalo de envío + el jitter que estamos viendo.
    const target = Math.min(150, SEND_INTERVAL + remote.jitter + 4);
    interpDelay += (target - interpDelay) * 0.02;
    remote.apply(now, interpDelay);
    hud.rivalScore.textContent = remote.buffer.length ? fmt(remote.state.score) : '—';
  }

  if (render) {
    localView.sync(local.state, dt);
    remoteView.sync(remote.state, dt);
    split.render();
  }
}

function frame(now) {
  if (!document.hidden) tick(now, true);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Con la pestaña oculta rAF se para: el worker mantiene viva la partida para el rival.
const ticker = new Worker(new URL('./ticker.js', import.meta.url));
ticker.onmessage = () => {
  if (document.hidden) tick(performance.now(), false);
};

// Medidor de red, cada medio segundo.
let lastStats = performance.now();
setInterval(() => {
  const now = performance.now();
  const hz = (received * 1000) / (now - lastStats);
  received = 0;
  lastStats = now;
  if (!net.connected || net.rtt == null) {
    const step = { signaling: 'conectando al servidor', waiting: 'esperando rival', full: 'sala llena', error: 'sin servidor' };
    hud.net.innerHTML = `<b>${net.slot ? `J${net.slot}` : '—'}</b> · sin rival · ${step[net.status] ?? net.status}`;
    return;
  }
  const delay = net.rtt / 2 + interpDelay;
  const cls = delay < 80 ? 'good' : delay < 150 ? 'ok' : 'bad';
  hud.net.innerHTML =
    `<b>J${net.slot}</b> · ping <b>${net.rtt.toFixed(0)} ms</b>` +
    ` · ves al rival con <b class="${cls}">~${delay.toFixed(0)} ms</b> de retraso` +
    ` · ${hz.toFixed(0)} Hz · jitter ${remote.jitter.toFixed(0)} ms`;
}, 500);

// Acceso para depurar desde la consola.
window.pinpals = { local, remote, net };

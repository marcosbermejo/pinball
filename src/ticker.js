// Reloj en un Web Worker: los navegadores no congelan sus timers cuando la pestaña
// está en segundo plano (requestAnimationFrame sí se detiene).
setInterval(() => postMessage(0), 1000 / 60);

// El Libro de la vida: un histórico de tus partidas.
// Cada partida guarda sus pasos (lo que conseguiste y lo que elegiste) y cómo acabó.
import { clock } from './format.js';

const KEY = 'origen-libro-v1';

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
}
function save(book) {
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
  } catch {
    /* sin almacenamiento: el libro dura lo que la pestaña */
  }
}

export function startRun() {
  const book = load();
  const run = { n: book.length + 1, date: Date.now(), time: 0, steps: [], end: null };
  book.push(run);
  save(book);
  return {
    run,
    step(icon, text, t) {
      if (run.steps.some((s) => s.text === text)) return;
      run.steps.push({ icon, text, t: Math.round(t) });
      this.flush(t);
    },
    end(type, text, t) {
      if (run.end) return;
      run.end = { type, text };
      this.flush(t);
    },
    // Seguir una partida guardada: se apunta en la suya, no en una nueva.
    resume(prev) {
      const all = load().filter((r) => !(r.n === run.n && r.date === run.date));
      const old = prev && all.find((r) => r.n === prev.n && r.date === prev.date);
      if (!old) return;
      save(all);
      Object.assign(run, old);
    },
    flush(t) {
      run.time = Math.round(t);
      const all = load();
      const i = all.findIndex((r) => r.n === run.n && r.date === run.date);
      if (i >= 0) all[i] = run;
      else all.push(run);
      save(all);
    },
  };
}

export function bookHtml(currentDate) {
  // Las partidas en las que no llegaste a jugar no se muestran.
  const book = load().filter((r) => r.date === currentDate || r.time >= 5 || r.steps.length > 1).reverse();
  if (!book.length) return '<p class="muted">Todavía no hay nada escrito.</p>';
  return book.map((r) => {
    const date = new Date(r.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const live = r.date === currentDate;
    let end;
    if (r.end?.type === 'extincion') end = `<div class="end bad">✝ Extinción. ${r.end.text}</div>`;
    else if (r.end?.type === 'continua') end = `<div class="end good">⏳ ${r.end.text}</div>`;
    else if (r.end?.type === 'luca') end = `<div class="end good">🧫 ${r.end.text}</div>`;
    else if (r.end?.type === 'virus') end = `<div class="end virus">🦠 ${r.end.text}</div>`;
    else end = `<div class="end">${live ? '● En curso' : 'Abandonada'}</div>`;
    const steps = r.steps.map((s) => `<span class="st" title="${clock(s.t)}">${s.icon} ${s.text}</span>`).join('<span class="ar">→</span>');
    return `<div class="run ${live ? 'live' : ''}"><div class="rh"><b>Partida ${r.n}</b><span>${date} · ${clock(r.time)}</span></div>
      <div class="steps">${steps}</div>${end}</div>`;
  }).join('');
}

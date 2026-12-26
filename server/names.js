// Nombres de jugador: los aleatorios para invitados y la validación de los que elige cada uno.

const WORDS = {
  // Adjetivos sin género para que siempre concuerden ("Bola Veloz", "Rebote Veloz").
  es: {
    nouns: ['Flipper', 'Bumper', 'Rebote', 'Rayo', 'Cometa', 'Turbo', 'Neón', 'Combo', 'Jackpot', 'Bola', 'Tilt', 'Spinner'],
    adjs: ['Veloz', 'Feroz', 'Audaz', 'Letal', 'Brutal', 'Bestial', 'Infernal', 'Estelar', 'Salvaje', 'Fugaz', 'Voraz', 'Épico'],
    order: (n, a) => `${n} ${a}`,
  },
  en: {
    nouns: ['Flipper', 'Bumper', 'Comet', 'Bolt', 'Spinner', 'Jackpot', 'Tilt', 'Combo', 'Rebound', 'Plunger', 'Orbit', 'Pinball'],
    adjs: ['Swift', 'Wild', 'Mighty', 'Neon', 'Turbo', 'Cosmic', 'Electric', 'Lucky', 'Rapid', 'Savage', 'Golden', 'Atomic'],
    order: (n, a) => `${a} ${n}`,
  },
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function randomName(lang) {
  const w = WORDS[lang] || WORDS.en;
  return `${w.order(pick(w.nouns), pick(w.adjs))} ${100 + Math.floor(Math.random() * 900)}`;
}

// Filtro básico de insultos (castellano e inglés). No es perfecto: es para frenar lo obvio en
// un juego que se va a ver en directo.
const BANNED = [
  'puta', 'puto', 'mierda', 'cono', 'polla', 'cabron', 'gilipollas', 'maricon', 'zorra', 'follar', 'joder',
  'verga', 'pendejo', 'hijoputa', 'subnormal', 'nazi', 'hitler',
  'fuck', 'shit', 'bitch', 'cunt', 'cock', 'pussy', 'nigger', 'nigga', 'faggot', 'whore', 'slut', 'retard', 'rape',
];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

function normalize(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // sin acentos: "coño" -> "cono"
    .replace(/[013457@$]/g, (c) => LEET[c])
    .replace(/[^a-z]/g, ''); // sin espacios ni símbolos: "p u t a" -> "puta"
}

export const NAME_MIN = 3;
export const NAME_MAX = 20;

// Devuelve { name } si vale, o { error } con un código que el cliente traduce.
export function validateName(raw) {
  if (typeof raw !== 'string') return { error: 'name-invalid' };
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) return { error: 'name-length' };
  if (!/^[\p{L}\p{N} _.\-]+$/u.test(name)) return { error: 'name-chars' };
  const flat = normalize(name);
  if (BANNED.some((w) => flat.includes(w))) return { error: 'name-banned' };
  return { name };
}

export const LANGS = ['es', 'en'];
export const validLang = (lang) => (LANGS.includes(lang) ? lang : null);

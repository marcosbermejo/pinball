// Nombres de jugador: los aleatorios para invitados y la validación de los que elige cada uno.

// Nombre de invitado: "Guest" y un número de 5 cifras (en todos los idiomas). No es único:
// el jugador se identifica por su cuenta, no por el nombre.
export function randomName() {
  return `Guest ${10000 + Math.floor(Math.random() * 90000)}`;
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

// Avatares: de momento, un emoji de esta lista (más adelante habrá ilustraciones).
// El servidor solo acepta los de la lista; el cliente tiene la misma (src/avatars.js).
export const AVATARS = [
  '🎱', '🦊', '🐸', '🐼', '🐯', '🦁', '🐵', '🐲', '👾', '🤖', '👽', '🦄',
  '🐧', '🦉', '🐺', '🐻', '🐨', '🐰', '🐱', '🐶', '🦖', '🐝', '🦈', '🐙',
];
export const DEFAULT_AVATAR = AVATARS[0];
export const randomAvatar = () => AVATARS[1 + Math.floor(Math.random() * (AVATARS.length - 1))];
export const validAvatar = (a) => (AVATARS.includes(a) ? a : null);

// Perfil del jugador: una cuenta de invitado que se crea sola la primera vez, sin pedir nada.
// El navegador guarda su token (localStorage) y con él el servidor sabe quién eres.
//
// Para probar con varias cuentas en el mismo navegador: abre una pestaña con ?perfil=2 (o 3…).
// Esa pestaña usará otra cuenta mientras siga abierta, aunque recargues.
import { serverBase } from './net.js';

const SLOT_KEY = 'pinpals-perfil';
const slotParam = new URLSearchParams(location.search).get('perfil');
if (slotParam && /^\w{1,12}$/.test(slotParam)) sessionStorage.setItem(SLOT_KEY, slotParam);
const slot = sessionStorage.getItem(SLOT_KEY);
const TOKEN_KEY = slot ? `pinpals-token-${slot}` : 'pinpals-token';

const api = (path) => `${serverBase().replace(/^ws/, 'http')}${path}`;

async function request(method, path, body) {
  const token = localStorage.getItem(TOKEN_KEY);
  const res = await fetch(api(path), {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `http-${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const profile = {
  data: null, // { id, name, lang, stats }
  get token() {
    return localStorage.getItem(TOKEN_KEY);
  },

  // Carga tu perfil o, si no tienes (o ya no vale), te crea uno de invitado.
  async load(lang) {
    if (this.token) {
      try {
        this.data = (await request('GET', '/api/me')).profile;
        return this.data;
      } catch (e) {
        if (e.status !== 401) throw e; // sin red: lo reintentará quien llama
        localStorage.removeItem(TOKEN_KEY);
      }
    }
    const { token, profile: p } = await request('POST', '/api/guest', { lang });
    localStorage.setItem(TOKEN_KEY, token);
    this.data = p;
    return p;
  },

  async update(patch) {
    this.data = (await request('PATCH', '/api/me', patch)).profile;
    return this.data;
  },

  forget() {
    localStorage.removeItem(TOKEN_KEY);
  },
};

// Perfiles de jugador: cuenta de invitado, nombre, idioma y estadísticas.
//
// Dos almacenes con la misma interfaz:
//  - Postgres, si hay DATABASE_URL (producción en Render).
//  - Un archivo JSON (server/data/db.json), si no: para desarrollar sin instalar nada.
//
// Nunca guardamos el token del jugador, solo su SHA-256: quien vea la base de datos no puede
// hacerse pasar por nadie.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_AVATAR } from './names.js';

const hash = (token) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

const EMPTY_STATS = { played: 0, wins: 0, losses: 0, draws: 0, best: 0, streak: 0, bestStreak: 0 };

// Lo que ve el cliente de un perfil.
export const publicProfile = (u) => ({
  id: u.id,
  name: u.name,
  lang: u.lang,
  avatar: u.avatar || DEFAULT_AVATAR,
  stats: { ...u.stats },
});

// Aplica el resultado de una partida a unas estadísticas (lo usa el almacén de archivo; en
// Postgres hacemos lo mismo en SQL). Un empate o una derrota cortan la racha.
function applyResult(stats, result, score) {
  const s = { ...stats };
  s.played++;
  if (result === 'win') s.wins++;
  else if (result === 'loss') s.losses++;
  else s.draws++;
  s.streak = result === 'win' ? s.streak + 1 : 0;
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  s.best = Math.max(s.best, score);
  return s;
}

class FileStore {
  constructor(file) {
    this.file = file;
    this.users = new Map(); // id -> user
    this.byHash = new Map(); // token hash -> id
    if (existsSync(file)) {
      for (const u of JSON.parse(readFileSync(file, 'utf8'))) {
        this.users.set(u.id, u);
        this.byHash.set(u.tokenHash, u.id);
      }
    }
  }

  async init() {
    console.log(`perfiles en archivo: ${this.file}`);
    if (process.env.RENDER) {
      console.warn('AVISO: falta DATABASE_URL. Los perfiles se guardan en el disco del servidor y se perderán en el próximo despliegue.');
    }
  }

  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify([...this.users.values()], null, 1));
  }

  async create({ name, lang, avatar }) {
    const token = newToken();
    const user = { id: randomUUID(), tokenHash: hash(token), name, lang, avatar, stats: { ...EMPTY_STATS }, createdAt: Date.now() };
    this.users.set(user.id, user);
    this.byHash.set(user.tokenHash, user.id);
    this.save();
    return { user, token };
  }

  async byToken(token) {
    const id = this.byHash.get(hash(token));
    return id ? this.users.get(id) : null;
  }

  async update(id, patch) {
    const user = this.users.get(id);
    if (!user) return null;
    Object.assign(user, patch);
    this.save();
    return user;
  }

  async recordResult(id, result, score) {
    const user = this.users.get(id);
    if (!user) return null;
    const oldBest = user.stats.best;
    user.stats = applyResult(user.stats, result, score);
    this.save();
    return { user, newBest: score > oldBest && score > 0 };
  }
}

class PgStore {
  constructor(url) {
    this.url = url;
  }

  async init() {
    const { default: pg } = await import('pg');
    // La URL interna de Render (mismo centro de datos) no usa SSL; la externa sí.
    const ssl = /\.render\.com|sslmode=require/.test(this.url) ? { rejectUnauthorized: false } : false;
    this.pool = new pg.Pool({ connectionString: this.url, ssl, max: 5 });
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id uuid PRIMARY KEY,
        token_hash text UNIQUE NOT NULL,
        name text NOT NULL,
        lang text NOT NULL,
        played integer NOT NULL DEFAULT 0,
        wins integer NOT NULL DEFAULT 0,
        losses integer NOT NULL DEFAULT 0,
        draws integer NOT NULL DEFAULT 0,
        best bigint NOT NULL DEFAULT 0,
        streak integer NOT NULL DEFAULT 0,
        best_streak integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        seen_at timestamptz NOT NULL DEFAULT now()
      )`);
    // Columnas añadidas después de crear la tabla (las bases ya existentes no las tienen).
    await this.pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar text');
    console.log('perfiles en Postgres');
  }

  static toUser(r) {
    return {
      id: r.id,
      name: r.name,
      lang: r.lang,
      avatar: r.avatar,
      stats: {
        played: r.played,
        wins: r.wins,
        losses: r.losses,
        draws: r.draws,
        best: Number(r.best),
        streak: r.streak,
        bestStreak: r.best_streak,
      },
    };
  }

  async create({ name, lang, avatar }) {
    const token = newToken();
    const { rows } = await this.pool.query(
      'INSERT INTO users (id, token_hash, name, lang, avatar) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [randomUUID(), hash(token), name, lang, avatar],
    );
    return { user: PgStore.toUser(rows[0]), token };
  }

  async byToken(token) {
    // Por el índice único de token_hash; de paso apuntamos cuándo se le vio por última vez.
    const { rows } = await this.pool.query('UPDATE users SET seen_at = now() WHERE token_hash = $1 RETURNING *', [
      hash(token),
    ]);
    return rows[0] ? PgStore.toUser(rows[0]) : null;
  }

  async update(id, patch) {
    const { rows } = await this.pool.query(
      `UPDATE users SET name = COALESCE($2, name), lang = COALESCE($3, lang), avatar = COALESCE($4, avatar)
       WHERE id = $1 RETURNING *`,
      [id, patch.name ?? null, patch.lang ?? null, patch.avatar ?? null],
    );
    return rows[0] ? PgStore.toUser(rows[0]) : null;
  }

  async recordResult(id, result, score) {
    const win = result === 'win' ? 1 : 0;
    const { rows } = await this.pool.query(
      `WITH old AS (SELECT best FROM users WHERE id = $1)
       UPDATE users SET
         played = played + 1,
         wins = wins + $2,
         losses = losses + $3,
         draws = draws + $4,
         best = GREATEST(best, $5),
         streak = CASE WHEN $2 = 1 THEN streak + 1 ELSE 0 END,
         best_streak = GREATEST(best_streak, CASE WHEN $2 = 1 THEN streak + 1 ELSE 0 END)
       WHERE id = $1
       RETURNING users.*, (SELECT best FROM old) AS old_best`,
      [id, win, result === 'loss' ? 1 : 0, result === 'draw' ? 1 : 0, score],
    );
    if (!rows[0]) return null;
    return { user: PgStore.toUser(rows[0]), newBest: score > Number(rows[0].old_best) && score > 0 };
  }
}

export function createStore() {
  if (process.env.DATABASE_URL) return new PgStore(process.env.DATABASE_URL);
  const here = dirname(fileURLToPath(import.meta.url));
  return new FileStore(process.env.DATA_FILE || join(here, 'data', 'db.json'));
}

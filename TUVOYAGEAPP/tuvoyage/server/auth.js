import { config } from './config.js';
import { all, get, insert, run } from './db.js';
import { HttpError } from './http.js';
import { DUMMY_HASH, hashPassword, randomToken, sha256, tempPassword, verifyPassword } from './util/crypto.js';
import { nowIso } from './util/time.js';

export const COOKIE = 'tv_session';
const DAY = 86_400_000;

export function createSession(ctx, userId) {
  const token = randomToken();
  const exp = new Date(Date.now() + config.sessionDays * DAY).toISOString();
  run('INSERT INTO sessions(id_hash, user_id, created_at, expires_at, ua) VALUES(?,?,?,?,?)', sha256(token), userId, nowIso(), exp, String(ctx.req.headers['user-agent'] || '').slice(0, 200));
  ctx.setCookie(COOKIE, token, { maxAge: config.sessionDays * 86_400 });
}

export function destroySession(ctx, token) {
  if (token) run('DELETE FROM sessions WHERE id_hash = ?', sha256(token));
  ctx.setCookie(COOKIE, '', { maxAge: 0 });
}

/** Carrega o usuário da sessão (ou null). Renova o "visto por último" no máx. 1x por minuto. */
export function userFromToken(token) {
  if (!token) return null;
  const row = get(
    `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND u.active = 1`,
    sha256(token),
  );
  if (!row) return null;
  if (row.expires_at < nowIso()) {
    run('DELETE FROM sessions WHERE id_hash = ?', sha256(token));
    return null;
  }
  if (!row.last_seen_at || Date.now() - Date.parse(row.last_seen_at) > 60_000) run('UPDATE users SET last_seen_at = ? WHERE id = ?', nowIso(), row.id);
  return row;
}

export const revokeUserSessions = (userId, exceptHash = null) =>
  run('DELETE FROM sessions WHERE user_id = ? AND id_hash IS NOT ?', userId, exceptHash);

// ----- limite de tentativas de login (por IP+usuário e por IP) -----
const fails = new Map();
const WINDOW = 15 * 60_000;
function bucket(key) {
  const now = Date.now();
  const b = (fails.get(key) || []).filter((t) => now - t < WINDOW);
  fails.set(key, b);
  return b;
}
export function assertLoginAllowed(ip, username) {
  if (bucket(`u:${ip}:${username}`).length >= 6 || bucket(`ip:${ip}`).length >= 30)
    throw new HttpError(429, 'Muitas tentativas. Aguarde 15 minutos e tente de novo.', 'rate_limited');
}
export const registerLoginFailure = (ip, username) => {
  bucket(`u:${ip}:${username}`).push(Date.now());
  bucket(`ip:${ip}`).push(Date.now());
};
export const clearLoginFailures = (ip, username) => fails.delete(`u:${ip}:${username}`);

export function checkCredentials(username, password) {
  const u = get('SELECT * FROM users WHERE username = ? AND active = 1', username);
  const ok = verifyPassword(password, u ? u.password_hash : DUMMY_HASH);
  return ok && u ? u : null;
}

// ----- guardas de rota -----
export const needUser = (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'Entre na sua conta para continuar.', 'unauthenticated');
};
export const needAdmin = (ctx) => {
  needUser(ctx);
  if (ctx.user.role !== 'admin') throw new HttpError(403, 'Só quem organiza a viagem pode fazer isso.', 'forbidden');
};

const AVATAR_COLORS = ['#0e7c86', '#d9482b', '#6b4fbb', '#c98a00', '#2f7d4f', '#b83b72', '#2a5fb0', '#8a5a2b'];
export const pickColor = () => AVATAR_COLORS[all('SELECT id FROM users').length % AVATAR_COLORS.length];

/** Primeiro uso: cria o organizador. Senha vem do .env ou é gerada e mostrada no console. */
export function bootstrapAdmin() {
  if (get('SELECT 1 x FROM users LIMIT 1')) return;
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  const generated = !process.env.ADMIN_PASSWORD;
  const pass = process.env.ADMIN_PASSWORD || tempPassword(12);
  insert(
    'INSERT INTO users(username, name, password_hash, role, color, must_change, created_at) VALUES(?,?,?,?,?,?,?)',
    username, process.env.ADMIN_NAME || 'Organizador', hashPassword(pass), 'admin', pickColor(), generated ? 1 : 0, nowIso(),
  );
  console.log('\n  ┌─ Primeiro acesso ─────────────────────────────');
  console.log(`  │ usuário: ${username}`);
  console.log(`  │ senha:   ${pass}${generated ? '   (provisória: será pedida a troca)' : ''}`);
  console.log('  └───────────────────────────────────────────────\n');
}

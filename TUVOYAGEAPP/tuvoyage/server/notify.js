// Notificações internas (sino + tempo real). Cada uma pode ter dedupe_key para nunca repetir.
import { all, get, insert, run } from './db.js';
import { sendTo, broadcast } from './events.js';
import { nowIso } from './util/time.js';

/** Cria uma notificação. Devolve true se criou (false se já existia pela dedupe_key). */
export function notify(userId, { kind, title, body = null, link = null, dedupeKey = null }) {
  if (dedupeKey && get('SELECT 1 x FROM notifications WHERE user_id = ? AND dedupe_key = ?', userId, dedupeKey)) return false;
  const id = insert(
    'INSERT INTO notifications(user_id, kind, title, body, link, dedupe_key, created_at) VALUES(?,?,?,?,?,?,?)',
    userId, kind, title, body, link, dedupeKey, nowIso(),
  );
  sendTo(userId, 'notification', { id, kind, title, body, link });
  sendTo(userId, 'change', { topic: 'notifications' });
  return true;
}

export const activeMemberIds = () => all('SELECT id FROM users WHERE active = 1').map((r) => r.id);
export const adminIds = () => all("SELECT id FROM users WHERE active = 1 AND role = 'admin'").map((r) => r.id);

export function notifyMany(ids, payload, keyFn) {
  let n = 0;
  for (const id of ids) if (notify(id, { ...payload, dedupeKey: keyFn ? keyFn(id) : payload.dedupeKey || null })) n++;
  return n;
}

/** Registra no feed de atividade do grupo e avisa as telas abertas. */
export function logActivity(userId, kind, text, link = null) {
  run('INSERT INTO activity(user_id, kind, text, link, created_at) VALUES(?,?,?,?,?)', userId, kind, text, link, nowIso());
  run('DELETE FROM activity WHERE id <= (SELECT MAX(id) - 300 FROM activity)');
}

export const changed = (topic) => broadcast('change', { topic });

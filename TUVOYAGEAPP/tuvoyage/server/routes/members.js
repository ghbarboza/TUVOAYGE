// Contas, perfil, cadastro de amigos pelo organizador e configurações da viagem.
import { COOKIE, assertLoginAllowed, checkCredentials, clearLoginFailures, createSession, destroySession, needAdmin, needUser, pickColor, registerLoginFailure, revokeUserSessions } from '../auth.js';
import { all, get, getSettings, insert, run, setSetting, tx } from '../db.js';
import { HttpError, bad, parseCookies } from '../http.js';
import { removeFile, saveDataUrl } from '../files.js';
import { changed, logActivity } from '../notify.js';
import { hashPassword, tempPassword, verifyPassword } from '../util/crypto.js';
import { isDateStr } from '../util/time.js';
import { IATA, int, password, text, username } from '../util/validate.js';
import { config } from '../config.js';
import { nowIso } from '../util/time.js';
import { sha256 } from '../util/crypto.js';

export function publicUser(u, viewer) {
  const full = viewer && (viewer.role === 'admin' || viewer.id === u.id);
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    color: u.color,
    avatarV: u.avatar ? u.avatar_v : 0,
    active: !!u.active,
    lastSeenAt: u.last_seen_at,
    ...(full ? { phone: u.phone, mustChange: !!u.must_change } : {}),
  };
}

const activeCount = () => get('SELECT COUNT(*) n FROM users WHERE active = 1').n;

function inviteText(user, pass) {
  const url = config.publicUrl || '(endereço do site)';
  return `Oi, ${user.name.split(' ')[0]}! Já criei seu acesso ao tuvoyage, nosso app da viagem.\n\nSite: ${url}\nUsuário: ${user.username}\nSenha provisória: ${pass}\n\nNo primeiro acesso você escolhe sua própria senha.`;
}

export function register(r) {
  r.post('/api/auth/login', async (ctx) => {
    const b = await ctx.json();
    const uname = String(b.username || '').trim().toLowerCase();
    assertLoginAllowed(ctx.ip, uname);
    const user = checkCredentials(uname, String(b.password || ''));
    if (!user) {
      registerLoginFailure(ctx.ip, uname);
      throw new HttpError(401, 'Usuário ou senha incorretos.', 'bad_credentials');
    }
    clearLoginFailures(ctx.ip, uname);
    createSession(ctx, user.id);
    return { ok: true };
  });

  r.post('/api/auth/logout', async (ctx) => {
    destroySession(ctx, parseCookies(ctx.req.headers.cookie)[COOKIE]);
  });

  // Troca de senha (obrigatória no primeiro acesso). Encerra as outras sessões.
  r.post('/api/me/password', needUser, async (ctx) => {
    const b = await ctx.json();
    if (!verifyPassword(String(b.current || ''), ctx.user.password_hash)) throw bad('A senha atual não confere.');
    const next = password(b.next);
    if (next === b.current) throw bad('Escolha uma senha diferente da atual.');
    run('UPDATE users SET password_hash = ?, must_change = 0 WHERE id = ?', hashPassword(next), ctx.user.id);
    revokeUserSessions(ctx.user.id, sha256(parseCookies(ctx.req.headers.cookie)[COOKIE]));
    changed('members');
  });

  r.patch('/api/me', needUser, async (ctx) => {
    const b = await ctx.json();
    const name = b.name !== undefined ? text(b.name, 'Nome', { max: 60 }) : ctx.user.name;
    const phone = b.phone !== undefined ? text(b.phone, 'Telefone', { max: 25, optional: true }) : ctx.user.phone;
    const color = b.color !== undefined && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : ctx.user.color;
    run('UPDATE users SET name = ?, phone = ?, color = ? WHERE id = ?', name, phone, color, ctx.user.id);
    changed('members');
  });

  r.put('/api/me/avatar', needUser, async (ctx) => {
    const raw = await ctx.raw(900_000);
    let b;
    try { b = JSON.parse(raw.toString('utf8')); } catch { throw bad('JSON inválido.'); }
    const name = saveDataUrl(b.dataUrl, { allow: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 600_000, label: 'Foto' });
    removeFile(ctx.user.avatar);
    run('UPDATE users SET avatar = ?, avatar_v = avatar_v + 1 WHERE id = ?', name, ctx.user.id);
    changed('members');
  });

  r.delete('/api/me/avatar', needUser, async (ctx) => {
    removeFile(ctx.user.avatar);
    run('UPDATE users SET avatar = NULL WHERE id = ?', ctx.user.id);
    changed('members');
  });

  // ----- cadastro de amigos (só organizador) -----
  r.post('/api/admin/members', needAdmin, async (ctx) => {
    const b = await ctx.json();
    const name = text(b.name, 'Nome', { max: 60 });
    const uname = username(b.username);
    const phone = text(b.phone, 'Telefone', { max: 25, optional: true });
    const pass = b.password ? password(b.password) : tempPassword(10);
    const max = Number(getSettings().max_members);
    const id = tx(() => {
      if (activeCount() >= max) throw bad(`O grupo já tem ${max} pessoas. Aumente o limite em Ajustes ou remova alguém.`, 'group_full');
      if (get('SELECT 1 x FROM users WHERE username = ?', uname)) throw bad('Esse usuário já existe. Escolha outro.', 'username_taken');
      return insert(
        'INSERT INTO users(username, name, password_hash, role, phone, color, must_change, created_at) VALUES(?,?,?,?,?,?,1,?)',
        uname, name, hashPassword(pass), 'member', phone, pickColor(), nowIso(),
      );
    });
    logActivity(ctx.user.id, 'member', `${name} entrou no grupo`);
    changed('members');
    const u = get('SELECT * FROM users WHERE id = ?', id);
    return { user: publicUser(u, ctx.user), tempPassword: pass, invite: inviteText(u, pass) };
  });

  r.post('/api/admin/members/:id/reset-password', needAdmin, async (ctx) => {
    const u = get('SELECT * FROM users WHERE id = ?', Number(ctx.params.id));
    if (!u) throw new HttpError(404, 'Pessoa não encontrada.');
    const pass = tempPassword(10);
    run('UPDATE users SET password_hash = ?, must_change = 1 WHERE id = ?', hashPassword(pass), u.id);
    revokeUserSessions(u.id);
    return { tempPassword: pass, invite: inviteText(u, pass) };
  });

  r.patch('/api/admin/members/:id', needAdmin, async (ctx) => {
    const id = Number(ctx.params.id);
    const u = get('SELECT * FROM users WHERE id = ?', id);
    if (!u) throw new HttpError(404, 'Pessoa não encontrada.');
    const b = await ctx.json();
    if (b.role !== undefined) {
      if (!['admin', 'member'].includes(b.role)) throw bad('Papel inválido.');
      if (u.id === ctx.user.id && b.role !== 'admin') throw bad('Você não pode tirar o próprio acesso de organizador.');
      run('UPDATE users SET role = ? WHERE id = ?', b.role, id);
    }
    if (b.active !== undefined) {
      if (u.id === ctx.user.id) throw bad('Você não pode desativar a própria conta.');
      if (b.active && !u.active && activeCount() >= Number(getSettings().max_members)) throw bad('O grupo está cheio.', 'group_full');
      run('UPDATE users SET active = ? WHERE id = ?', b.active ? 1 : 0, id);
      if (!b.active) revokeUserSessions(id);
    }
    if (b.name !== undefined) run('UPDATE users SET name = ? WHERE id = ?', text(b.name, 'Nome', { max: 60 }), id);
    changed('members');
  });

  // ----- configurações da viagem -----
  r.put('/api/trip', needAdmin, async (ctx) => {
    const b = await ctx.json();
    const cur = getSettings();
    const next = {
      trip_name: b.trip_name !== undefined ? text(b.trip_name, 'Nome da viagem', { max: 60 }) : cur.trip_name,
      trip_start: b.trip_start !== undefined ? (b.trip_start || '') : cur.trip_start,
      trip_end: b.trip_end !== undefined ? (b.trip_end || '') : cur.trip_end,
      origin_iata: b.origin_iata !== undefined ? String(b.origin_iata).toUpperCase() : cur.origin_iata,
      max_members: b.max_members !== undefined ? int(b.max_members, 'Limite de pessoas', { min: 2, max: config.hardMaxMembers }) : cur.max_members,
      pix_key: b.pix_key !== undefined ? text(b.pix_key, 'Chave Pix', { max: 100, optional: true }) || '' : cur.pix_key,
      pix_name: b.pix_name !== undefined ? text(b.pix_name, 'Nome do recebedor', { max: 80, optional: true }) || '' : cur.pix_name,
      goal_cents: b.goal_cents !== undefined ? int(b.goal_cents, 'Meta por pessoa', { max: 1e9 }) : cur.goal_cents,
      group_note: b.group_note !== undefined ? text(b.group_note, 'Recado', { max: 400, optional: true }) || '' : cur.group_note,
    };
    for (const d of ['trip_start', 'trip_end']) if (next[d] && !isDateStr(next[d])) throw bad('Data inválida.');
    if (next.trip_start && next.trip_end && next.trip_end < next.trip_start) throw bad('A volta não pode ser antes da ida.');
    if (!IATA.test(next.origin_iata)) throw bad('Aeroporto de origem: use o código de 3 letras (ex.: GRU).');
    if (Number(next.max_members) < activeCount()) throw bad(`Já existem ${activeCount()} pessoas ativas no grupo.`);
    for (const [k, v] of Object.entries(next)) setSetting(k, v);
    logActivity(ctx.user.id, 'trip', 'atualizou os dados da viagem');
    changed('trip');
  });

  r.put('/api/trip/installments', needAdmin, async (ctx) => {
    const b = await ctx.json();
    if (!Array.isArray(b.items) || b.items.length > 36) throw bad('Lista de parcelas inválida.');
    const items = b.items.map((it, i) => {
      const dueDate = String(it.dueDate || '');
      if (!isDateStr(dueDate)) throw bad(`Parcela ${i + 1}: data inválida.`);
      return { label: text(it.label, `Parcela ${i + 1}`, { max: 40 }), dueDate, amount: int(it.amountCents, `Valor da parcela ${i + 1}`, { min: 1, max: 1e9 }) };
    });
    tx(() => {
      run('DELETE FROM installments');
      for (const it of items.sort((a, c) => a.dueDate.localeCompare(c.dueDate)))
        run('INSERT INTO installments(label, due_date, amount_cents, created_at) VALUES(?,?,?,?)', it.label, it.dueDate, it.amount, nowIso());
    });
    changed('trip');
  });
}

export const listMembers = (viewer) => all('SELECT * FROM users ORDER BY active DESC, name COLLATE NOCASE').map((u) => publicUser(u, viewer));

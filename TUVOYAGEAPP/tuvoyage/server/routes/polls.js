// Enquetes com prazo, votos em tempo real, controle de quem viu e de quem ainda não votou.
import { needAdmin, needUser } from '../auth.js';
import { all, get, insert, run, tx } from '../db.js';
import { HttpError, bad } from '../http.js';
import { activeMemberIds, changed, logActivity, notify, notifyMany } from '../notify.js';
import { isIsoDateTime, nowIso } from '../util/time.js';
import { text } from '../util/validate.js';

export const isOpen = (p, now = Date.now()) => !p.closed_at && Date.parse(p.deadline) > now;

export function listPolls() {
  const opts = all('SELECT * FROM poll_options ORDER BY pos, id');
  const votes = all('SELECT poll_id, option_id, user_id FROM poll_votes');
  const views = all('SELECT poll_id, user_id FROM poll_views');
  const now = Date.now();
  return all('SELECT * FROM polls ORDER BY id DESC').map((p) => {
    const options = opts.filter((o) => o.poll_id === p.id).map((o) => ({
      id: o.id, label: o.label, voters: votes.filter((v) => v.option_id === o.id).map((v) => v.user_id),
    }));
    const voted = [...new Set(votes.filter((v) => v.poll_id === p.id).map((v) => v.user_id))];
    return {
      id: p.id, question: p.question, description: p.description, multi: !!p.multi, deadline: p.deadline, closedAt: p.closed_at,
      open: isOpen(p, now), createdBy: p.created_by, createdAt: p.created_at,
      options, votedUserIds: voted, seenUserIds: views.filter((v) => v.poll_id === p.id).map((v) => v.user_id),
    };
  });
}

/** Fecha enquetes vencidas (chamado pelo agendador e antes de votar). Avisa o resultado. */
export function closeExpiredPolls() {
  const due = all('SELECT * FROM polls WHERE closed_at IS NULL AND deadline <= ?', nowIso());
  for (const p of due) finishPoll(p, p.deadline);
}

export function finishPoll(p, closedAt = nowIso()) {
  run('UPDATE polls SET closed_at = ? WHERE id = ? AND closed_at IS NULL', closedAt, p.id);
  const rows = all(
    `SELECT o.label, COUNT(v.user_id) n FROM poll_options o LEFT JOIN poll_votes v ON v.option_id = o.id WHERE o.poll_id = ? GROUP BY o.id ORDER BY n DESC, o.pos`, p.id);
  const top = rows[0];
  const tie = rows.length > 1 && rows[1].n === top.n;
  const total = rows.reduce((a, r) => a + r.n, 0);
  const body = !total ? 'Ninguém votou.' : tie ? `Empate no topo com ${top.n} voto${top.n > 1 ? 's' : ''}.` : `Venceu: ${top.label} (${top.n} voto${top.n > 1 ? 's' : ''}).`;
  notifyMany(activeMemberIds(), { kind: 'poll', title: `Enquete encerrada: ${p.question}`, body, link: '#/enquetes' }, () => `poll:${p.id}:closed`);
  logActivity(null, 'poll', `Enquete encerrada: "${p.question}". ${body}`, '#/enquetes');
  changed('polls');
}

function getPoll(id) {
  const p = get('SELECT * FROM polls WHERE id = ?', Number(id));
  if (!p) throw new HttpError(404, 'Enquete não encontrada.');
  return p;
}
const canManage = (p, u) => p.created_by === u.id || u.role === 'admin';

export function register(r) {
  r.post('/api/polls', needUser, async (ctx) => {
    const b = await ctx.json();
    const question = text(b.question, 'Pergunta', { max: 160 });
    const description = text(b.description, 'Detalhes', { max: 500, optional: true });
    if (!Array.isArray(b.options)) throw bad('Adicione pelo menos 2 opções.');
    const labels = [...new Set(b.options.map((o) => String(o || '').trim()).filter(Boolean))];
    if (labels.length < 2 || labels.length > 12) throw bad('Use de 2 a 12 opções diferentes.');
    if (labels.some((l) => l.length > 100)) throw bad('Cada opção pode ter até 100 caracteres.');
    if (!isIsoDateTime(b.deadline)) throw bad('Defina o prazo da enquete.');
    const deadline = new Date(b.deadline).toISOString();
    if (Date.parse(deadline) < Date.now() + 5 * 60_000) throw bad('O prazo precisa ser daqui a pelo menos 5 minutos.');
    const id = tx(() => {
      const pid = insert('INSERT INTO polls(question, description, multi, deadline, created_by, created_at) VALUES(?,?,?,?,?,?)', question, description, b.multi ? 1 : 0, deadline, ctx.user.id, nowIso());
      labels.forEach((l, i) => insert('INSERT INTO poll_options(poll_id, label, pos) VALUES(?,?,?)', pid, l, i));
      run('INSERT INTO poll_views(poll_id, user_id, seen_at) VALUES(?,?,?)', pid, ctx.user.id, nowIso());
      return pid;
    });
    notifyMany(activeMemberIds().filter((u) => u !== ctx.user.id), { kind: 'poll', title: 'Nova enquete', body: question, link: '#/enquetes' }, () => `poll:${id}:new`);
    logActivity(ctx.user.id, 'poll', `abriu a enquete "${question}"`, '#/enquetes');
    changed('polls');
    return { id };
  });

  r.post('/api/polls/:id/view', needUser, async (ctx) => {
    const p = getPoll(ctx.params.id);
    run('INSERT OR IGNORE INTO poll_views(poll_id, user_id, seen_at) VALUES(?,?,?)', p.id, ctx.user.id, nowIso());
    changed('polls');
  });

  r.put('/api/polls/:id/vote', needUser, async (ctx) => {
    const p = getPoll(ctx.params.id);
    if (!isOpen(p)) throw new HttpError(409, 'Essa enquete já foi encerrada.', 'poll_closed');
    const ids = [...new Set(((await ctx.json()).optionIds || []).map(Number))];
    const valid = new Set(all('SELECT id FROM poll_options WHERE poll_id = ?', p.id).map((o) => o.id));
    if (ids.some((i) => !valid.has(i))) throw bad('Opção inválida.');
    if (!p.multi && ids.length > 1) throw bad('Essa enquete aceita só uma opção.');
    tx(() => {
      run('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?', p.id, ctx.user.id);
      for (const i of ids) run('INSERT INTO poll_votes(poll_id, option_id, user_id, voted_at) VALUES(?,?,?,?)', p.id, i, ctx.user.id, nowIso());
      run('INSERT OR IGNORE INTO poll_views(poll_id, user_id, seen_at) VALUES(?,?,?)', p.id, ctx.user.id, nowIso());
    });
    changed('polls');
  });

  r.post('/api/polls/:id/close', needUser, async (ctx) => {
    const p = getPoll(ctx.params.id);
    if (!canManage(p, ctx.user)) throw new HttpError(403, 'Só quem criou (ou o organizador) encerra.', 'forbidden');
    if (p.closed_at) throw bad('Já está encerrada.');
    finishPoll(p);
  });

  r.post('/api/polls/:id/extend', needUser, async (ctx) => {
    const p = getPoll(ctx.params.id);
    if (!canManage(p, ctx.user)) throw new HttpError(403, 'Só quem criou (ou o organizador) muda o prazo.', 'forbidden');
    const d = (await ctx.json()).deadline;
    if (!isIsoDateTime(d) || Date.parse(d) < Date.now() + 5 * 60_000) throw bad('Escolha um novo prazo no futuro.');
    run('UPDATE polls SET deadline = ?, closed_at = NULL WHERE id = ?', new Date(d).toISOString(), p.id);
    run("DELETE FROM notifications WHERE dedupe_key LIKE ? AND read_at IS NULL", `poll:${p.id}:r%`);
    changed('polls');
  });

  r.delete('/api/polls/:id', needUser, async (ctx) => {
    const p = getPoll(ctx.params.id);
    if (!canManage(p, ctx.user)) throw new HttpError(403, 'Só quem criou (ou o organizador) apaga.', 'forbidden');
    run('DELETE FROM polls WHERE id = ?', p.id);
    changed('polls');
  });

  // "Cutucar": avisa agora quem ainda não votou (uma vez por dia por enquete).
  r.post('/api/polls/:id/nudge', needUser, async (ctx) => {
    const p = getPoll(ctx.params.id);
    if (!canManage(p, ctx.user)) throw new HttpError(403, 'Só quem criou (ou o organizador) cobra voto.', 'forbidden');
    if (!isOpen(p)) throw bad('A enquete já encerrou.');
    const voted = new Set(all('SELECT DISTINCT user_id FROM poll_votes WHERE poll_id = ?', p.id).map((v) => v.user_id));
    const day = new Date().toISOString().slice(0, 10);
    const n = notifyMany(activeMemberIds().filter((u) => !voted.has(u) && u !== ctx.user.id), {
      kind: 'poll', title: `${ctx.user.name.split(' ')[0]} está esperando seu voto`, body: p.question, link: '#/enquetes',
    }, () => `poll:${p.id}:nudge:${day}`);
    return { notified: n };
  });
}

// Estado completo do app, tempo real (SSE), notificações, avatares e cobrança manual.
import { needAdmin, needUser } from '../auth.js';
import { all, get, getSettings, run } from '../db.js';
import { HttpError } from '../http.js';
import { addClient } from '../events.js';
import { notify } from '../notify.js';
import { listMembers, publicUser } from './members.js';
import { moneyOverview, sendFile } from './money.js';
import { CRITERIA, listStays } from './stays.js';
import { listPolls } from './polls.js';
import { fareMeta, listDestinations } from './destinations.js';
import { runMonitor } from '../flights/monitor.js';
import { nowIso, todayStr } from '../util/time.js';

const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function buildState(user) {
  const s = getSettings();
  return {
    serverTime: nowIso(),
    me: publicUser(user, user),
    trip: {
      name: s.trip_name, start: s.trip_start, end: s.trip_end, originIata: s.origin_iata, maxMembers: Number(s.max_members),
      pixKey: s.pix_key, pixName: s.pix_name, goalCents: Number(s.goal_cents), note: s.group_note,
    },
    members: listMembers(user),
    money: moneyOverview(user),
    criteria: CRITERIA,
    stays: listStays(),
    polls: listPolls(),
    destinations: listDestinations(),
    fare: fareMeta(),
    notifications: {
      unread: get('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL', user.id).n,
      items: all('SELECT id, kind, title, body, link, created_at createdAt, read_at readAt FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40', user.id),
    },
    activity: all('SELECT id, user_id userId, kind, text, link, created_at createdAt FROM activity ORDER BY id DESC LIMIT 25'),
  };
}

export function register(r) {
  r.get('/api/state', needUser, async (ctx) => buildState(ctx.user));
  r.get('/api/health', async () => ({ ok: true, time: nowIso() }));

  r.get('/api/events', needUser, async (ctx) => {
    ctx.res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    ctx.res.write('retry: 3000\n\nevent: hello\ndata: {}\n\n');
    addClient(ctx.user.id, ctx.res);
  });

  r.post('/api/notifications/read', needUser, async (ctx) => {
    const b = await ctx.json();
    if (Array.isArray(b.ids) && b.ids.length) {
      for (const id of b.ids.slice(0, 100)) run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', nowIso(), Number(id), ctx.user.id);
    } else run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', nowIso(), ctx.user.id);
  });

  r.get('/api/avatar/:id', needUser, async (ctx) => {
    const u = get('SELECT avatar FROM users WHERE id = ?', Number(ctx.params.id));
    if (!u?.avatar) throw new HttpError(404, 'Sem foto.');
    return sendFile(ctx, u.avatar, 'private, max-age=31536000, immutable');
  });

  // Organizador cobra agora quem está com parcela vencida (no máximo uma vez por dia por pessoa).
  r.post('/api/admin/nudge-payments', needAdmin, async (ctx) => {
    const late = moneyOverview(null).standings.filter((x) => x.status === 'late');
    let n = 0;
    for (const x of late)
      if (notify(x.userId, { kind: 'payment', title: 'Lembrete de pagamento', body: `Faltam ${brl(x.owedCents)} para ficar em dia com a viagem.`, link: '#/saldo', dedupeKey: `pay:nudge:${x.userId}:${todayStr()}` })) n++;
    return { notified: n, late: late.length };
  });

  r.post('/api/admin/refresh-fares', needAdmin, async () => {
    await runMonitor();
  });
}

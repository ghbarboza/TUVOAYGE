// Destinos sugeridos, votos, estimativa de passagem (modelo + base de referência + monitoramento).
import { needAdmin, needUser } from '../auth.js';
import { all, get, getSettings, insert, run } from '../db.js';
import { HttpError, bad } from '../http.js';
import { changed, logActivity } from '../notify.js';
import { CATALOG, REGIONS, byIata } from '../flights/reference.js';
import { liveEnabled } from '../flights/live.js';
import { snapshotDestination } from '../flights/monitor.js';
import { estimate, resolveDest, yearSeries } from '../flights/model.js';
import { nowIso, todayStr } from '../util/time.js';
import { IATA, int, oneOf, text } from '../util/validate.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function listDestinations() {
  const { origin_iata: origin } = getSettings();
  const votes = all('SELECT destination_id, user_id FROM destination_votes');
  const quotes = all(`SELECT destination_id, mid_cents, source, captured_at FROM fare_quotes WHERE captured_at >= ? ORDER BY id`, new Date(Date.now() - 90 * 86_400_000).toISOString());
  const obs = all('SELECT dest, price_cents, source, month, note, observed_at, user_id FROM fare_observations ORDER BY observed_at DESC LIMIT 500');
  return all('SELECT * FROM destinations ORDER BY id DESC').map((d) => {
    const info = resolveDest(d);
    return {
      id: d.id, name: d.name, country: d.country, iata: d.iata, month: d.month, note: d.note, status: d.status, addedBy: d.added_by,
      targetCents: d.target_cents, region: info.region, knownRoute: info.known, createdAt: d.created_at,
      votes: votes.filter((v) => v.destination_id === d.id).map((v) => v.user_id),
      estimate: estimate(d, origin, d.month),
      year: yearSeries(d, origin),
      history: quotes.filter((q) => q.destination_id === d.id).map((q) => ({ t: q.captured_at, midCents: q.mid_cents, source: q.source })),
      observations: obs.filter((o) => o.dest === d.iata).slice(0, 8).map((o) => ({ priceCents: o.price_cents, source: o.source, month: o.month, note: o.note, at: o.observed_at, userId: o.user_id })),
    };
  });
}

export const fareMeta = () => ({
  origin: getSettings().origin_iata,
  liveEnabled: liveEnabled(),
  regions: Object.entries(REGIONS).map(([key, r]) => ({ key, label: r.label })),
  catalog: CATALOG.map(({ name, country, iata, region }) => ({ name, country, iata, region })),
});

function getDest(id) {
  const d = get('SELECT * FROM destinations WHERE id = ?', Number(id));
  if (!d) throw new HttpError(404, 'Destino não encontrado.');
  return d;
}

export function register(r) {
  r.post('/api/destinations', needUser, async (ctx) => {
    const b = await ctx.json();
    const iata = String(b.iata || '').trim().toUpperCase();
    if (!IATA.test(iata)) throw bad('Informe o código do aeroporto com 3 letras (ex.: LIS).');
    if (iata === getSettings().origin_iata) throw bad('Esse é o aeroporto de saída do grupo.');
    const cat = byIata(iata);
    const month = String(b.month || '');
    if (!MONTH.test(month) || month < todayStr().slice(0, 7)) throw bad('Escolha um mês a partir de agora.');
    const region = cat ? null : oneOf(b.region, 'Região', Object.keys(REGIONS));
    const base = cat ? null : int(b.baseCents, 'Preço típico', { min: 10_000, max: 5e7 });
    if (get("SELECT 1 x FROM destinations WHERE iata = ? AND month = ? AND status <> 'discarded'", iata, month)) throw bad('Esse destino já foi sugerido para esse mês.');
    const id = insert(
      'INSERT INTO destinations(name, country, iata, month, note, region, base_cents, target_cents, added_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      text(b.name || cat?.name, 'Nome do destino', { max: 80 }), cat?.country || text(b.country, 'País', { max: 60, optional: true }), iata, month,
      text(b.note, 'Observação', { max: 300, optional: true }), region, base, int(b.targetCents, 'Meta de preço', { min: 10_000, max: 5e7, optional: true }), ctx.user.id, nowIso(),
    );
    run('INSERT OR IGNORE INTO destination_votes(destination_id, user_id) VALUES(?,?)', id, ctx.user.id);
    await snapshotDestination(get('SELECT * FROM destinations WHERE id = ?', id), { notifyChanges: false });
    logActivity(ctx.user.id, 'destination', `sugeriu ${b.name || cat?.name} para ${month.slice(5)}/${month.slice(0, 4)}`, '#/destinos');
    changed('destinations');
    return { id };
  });

  r.patch('/api/destinations/:id', needUser, async (ctx) => {
    const d = getDest(ctx.params.id);
    const b = await ctx.json();
    if (b.status !== undefined) {
      if (ctx.user.role !== 'admin') throw new HttpError(403, 'Só o organizador define o destino final.', 'forbidden');
      run('UPDATE destinations SET status = ? WHERE id = ?', oneOf(b.status, 'Status', ['open', 'chosen', 'discarded']), d.id);
      if (b.status === 'chosen') logActivity(ctx.user.id, 'destination', `definiu ${d.name} como destino`, '#/destinos');
    }
    if (b.targetCents !== undefined) run('UPDATE destinations SET target_cents = ? WHERE id = ?', int(b.targetCents, 'Meta de preço', { min: 10_000, max: 5e7, optional: true }), d.id);
    if (b.month !== undefined) {
      if (!MONTH.test(b.month) || b.month < todayStr().slice(0, 7)) throw bad('Escolha um mês a partir de agora.');
      run('UPDATE destinations SET month = ? WHERE id = ?', b.month, d.id);
    }
    if (b.note !== undefined) run('UPDATE destinations SET note = ? WHERE id = ?', text(b.note, 'Observação', { max: 300, optional: true }), d.id);
    await snapshotDestination(getDest(d.id), { notifyChanges: false });
    changed('destinations');
  });

  r.delete('/api/destinations/:id', needUser, async (ctx) => {
    const d = getDest(ctx.params.id);
    if (d.added_by !== ctx.user.id && ctx.user.role !== 'admin') throw new HttpError(403, 'Só quem sugeriu (ou o organizador) remove.', 'forbidden');
    run('DELETE FROM destinations WHERE id = ?', d.id);
    changed('destinations');
  });

  r.put('/api/destinations/:id/vote', needUser, async (ctx) => {
    const d = getDest(ctx.params.id);
    const on = !!(await ctx.json()).on;
    if (on) run('INSERT OR IGNORE INTO destination_votes(destination_id, user_id) VALUES(?,?)', d.id, ctx.user.id);
    else run('DELETE FROM destination_votes WHERE destination_id = ? AND user_id = ?', d.id, ctx.user.id);
    changed('destinations');
  });

  // "Vi esse preço": alimenta a base de observações que corrige o modelo.
  r.post('/api/destinations/:id/observations', needUser, async (ctx) => {
    const d = getDest(ctx.params.id);
    const b = await ctx.json();
    const price = int(b.priceCents, 'Preço', { min: 10_000, max: 5e7 });
    insert("INSERT INTO fare_observations(origin, dest, month, price_cents, source, note, user_id, observed_at) VALUES(?,?,?,?,'manual',?,?,?)",
      getSettings().origin_iata, d.iata, d.month, price, text(b.note, 'Onde você viu', { max: 120, optional: true }), ctx.user.id, nowIso());
    await snapshotDestination(d);
    logActivity(ctx.user.id, 'destination', `registrou um preço visto para ${d.name}`, '#/destinos');
    changed('destinations');
  });

  r.post('/api/destinations/:id/refresh', needUser, async (ctx) => {
    await snapshotDestination(getDest(ctx.params.id));
    changed('destinations');
  });
}

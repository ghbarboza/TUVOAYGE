// Monitoramento: guarda uma "foto" diária do preço estimado de cada destino em aberto e avisa quedas e metas.
import { all, get, getSettings, insert, run } from '../db.js';
import { activeMemberIds, notifyMany } from '../notify.js';
import { nowIso, todayStr } from '../util/time.js';
import { fetchLive, liveEnabled } from './live.js';
import { estimate } from './model.js';

const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Atualiza (ao vivo, se houver provedor) e registra a foto de um destino. Devolve a estimativa. */
export async function snapshotDestination(d, { notifyChanges = true } = {}) {
  const { origin_iata: origin } = getSettings();
  if (liveEnabled()) {
    try {
      const live = await fetchLive(origin, d.iata, d.month);
      if (live) insert("INSERT INTO fare_observations(origin, dest, month, price_cents, source, note, observed_at) VALUES(?,?,?,?,'live',?,?)",
        origin, d.iata, d.month, live.medianCents, `${live.count} ofertas, a menor ${live.minCents}`, nowIso());
    } catch (e) {
      console.warn(`[monitor] ${d.iata}: ${e.message}`);
    }
  }
  const est = estimate(d, origin, d.month);
  if (!est.available) return est;
  const prev = get('SELECT mid_cents, captured_at FROM fare_quotes WHERE destination_id = ? ORDER BY id DESC LIMIT 1', d.id);
  const hadLive = est.confidence !== 'low';
  insert('INSERT INTO fare_quotes(destination_id, source, min_cents, mid_cents, max_cents, detail, captured_at) VALUES(?,?,?,?,?,?,?)',
    d.id, liveEnabled() && hadLive ? 'live' : hadLive ? 'observed' : 'model', est.minCents, est.midCents, est.maxCents, JSON.stringify(est.factors), nowIso());

  if (notifyChanges) {
    const day = todayStr();
    const everyone = activeMemberIds();
    if (d.target_cents && est.midCents <= d.target_cents)
      notifyMany(everyone, { kind: 'fare', title: `Passagem para ${d.name} chegou na sua meta`, body: `Estimativa de ${brl(est.midCents)} (meta ${brl(d.target_cents)}).`, link: '#/destinos' }, () => `fare:${d.id}:target:${day}`);
    else if (prev && est.midCents <= prev.mid_cents * 0.92)
      notifyMany(everyone, { kind: 'fare', title: `Passagem para ${d.name} ficou mais barata`, body: `De ${brl(prev.mid_cents)} para ${brl(est.midCents)}.`, link: '#/destinos' }, () => `fare:${d.id}:drop:${day}`);
  }
  return est;
}

export async function runMonitor() {
  for (const d of all("SELECT * FROM destinations WHERE status <> 'discarded' AND month >= ?", todayStr().slice(0, 7))) {
    try { await snapshotDestination(d); } catch (e) { console.warn('[monitor]', e.message); }
  }
}

/** Evita lotar a tabela: no máximo 1 foto por dia por destino. */
export function pruneQuotes() {
  run(`DELETE FROM fare_quotes WHERE id NOT IN (SELECT MAX(id) FROM fare_quotes GROUP BY destination_id, substr(captured_at,1,10))`);
}

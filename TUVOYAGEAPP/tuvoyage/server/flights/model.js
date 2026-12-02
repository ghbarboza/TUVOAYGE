// Modelo de aproximação do preço da passagem.
//
//   preço = base(rota) × fatorOrigem × sazonalidade(mês da ida) × antecedência(dias até a ida)
//
// A base vem da referência (reference.js) e é corrigida pelas observações reais da rota (preços vistos pelo grupo
// ou trazidos pelo provedor ao vivo): cada observação é "desfeita" da sazonalidade e da antecedência da época em
// que foi vista, e a mediana dessas bases implícitas é misturada com a base de referência com peso n/(n+3)
// (no máximo 85%). A faixa (mín–máx) abre mais quando faltam dados, quando a data está longe ou muito perto.
import { all } from '../db.js';
import { daysBetween, todayStr, addDays } from '../util/time.js';
import { REGIONS, byIata, leadFactor, originFactor } from './reference.js';

const round10 = (cents) => Math.round(cents / 1000) * 1000;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const monthIndex = (ym) => Number(ym.slice(5, 7)) - 1;
const midMonth = (ym) => `${ym}-15`;

export function resolveDest({ iata, region, base_cents }) {
  const cat = byIata(iata);
  const reg = region || cat?.region || null;
  const base = base_cents || cat?.baseCents || null;
  return { region: reg, baseCents: base, domestic: !!REGIONS[reg]?.domestic, known: !!cat };
}

/** Estima o preço de ida e volta para `dest` (linha de destinations ou { iata, region, base_cents }) no mês `month`. */
export function estimate(dest, origin, month, today = todayStr()) {
  const d = resolveDest(dest);
  if (!d.region || !d.baseCents) return { available: false, reason: 'Sem referência para esse destino. Registre um preço que você viu para começar.' };
  if (origin === dest.iata) return { available: false, reason: 'A origem e o destino são o mesmo aeroporto.' };
  if (month < today.slice(0, 7)) return { available: false, reason: 'Esse mês já passou.' };

  const season = REGIONS[d.region].season;
  const lead = Math.max(0, daysBetween(today, midMonth(month)));
  const of = originFactor(origin);
  const sf = season[monthIndex(month)];
  const lf = leadFactor(lead, d.domestic);
  const baseEff = d.baseCents * of;

  // Observações dos últimos 90 dias, trazidas para o "preço-base equivalente".
  const since = addDays(today, -90);
  const obs = all(
    `SELECT price_cents, month, observed_at FROM fare_observations WHERE origin = ? AND dest = ? AND substr(observed_at,1,10) >= ? ORDER BY observed_at DESC LIMIT 60`,
    origin, dest.iata, since,
  );
  const implied = obs.map((o) => {
    const l = Math.max(0, daysBetween(o.observed_at.slice(0, 10), midMonth(o.month)));
    return o.price_cents / (season[monthIndex(o.month)] * leadFactor(l, d.domestic));
  });
  const n = implied.length;
  const w = Math.min(0.85, n / (n + 3));
  const base = n ? (1 - w) * baseEff + w * median(implied) : baseEff;

  const mid = base * sf * lf;
  const spread = 0.12 + 0.1 * (1 - w) + (lead > 240 ? 0.05 : 0) + (lead < 21 ? 0.06 : 0);
  return {
    available: true,
    minCents: round10(mid * (1 - spread)),
    midCents: round10(mid),
    maxCents: round10(mid * (1 + spread * 1.7)),
    confidence: n >= 3 ? 'high' : n >= 1 ? 'medium' : 'low',
    month,
    leadDays: lead,
    factors: { baseCents: round10(d.baseCents), origin: of, season: +sf.toFixed(2), lead: +lf.toFixed(2), observations: n, observedWeight: +w.toFixed(2) },
  };
}

/** Preço típico mês a mês nos próximos 12 meses (para o gráfico de "melhor época"). */
export function yearSeries(dest, origin, today = todayStr()) {
  const out = [];
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  for (let i = 0; i < 12; i++) {
    const t = new Date(Date.UTC(y, m - 1 + i, 1));
    const month = t.toISOString().slice(0, 7);
    const e = estimate(dest, origin, month, today);
    if (e.available) out.push({ month, minCents: e.minCents, midCents: e.midCents, maxCents: e.maxCents });
  }
  return out;
}

// Provedor opcional de preços ao vivo: Travelpayouts / Aviasales Data API (preços em cache, vistos nas últimas 48h).
// ATENÇÃO: adaptador escrito conforme a documentação pública, mas NÃO testado contra a API real neste ambiente.
// Para ligar: defina TRAVELPAYOUTS_TOKEN no .env. Sem token, o app usa só o modelo + preços registrados pelo grupo.
import { config } from '../config.js';

export const liveEnabled = () => !!config.travelpayoutsToken;

/** Devolve { count, minCents, medianCents } para a rota/mês, ou null se não houver dados. */
export async function fetchLive(origin, dest, month) {
  if (!liveEnabled()) return null;
  const url = new URL('https://api.travelpayouts.com/aviasales/v3/prices_for_dates');
  url.search = new URLSearchParams({ origin, destination: dest, departure_at: month, one_way: 'false', currency: 'brl', sorting: 'price', limit: '30', token: config.travelpayoutsToken }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { 'X-Access-Token': config.travelpayoutsToken } });
  if (!res.ok) throw new Error(`provedor respondeu ${res.status}`);
  const json = await res.json();
  const prices = (json.data || []).map((x) => Number(x.price)).filter((p) => p > 0).sort((a, b) => a - b);
  if (!prices.length) return null;
  const mid = prices[prices.length >> 1];
  return { count: prices.length, minCents: Math.round(prices[0] * 100), medianCents: Math.round(mid * 100) };
}

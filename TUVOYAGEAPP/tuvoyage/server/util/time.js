import { config } from '../config.js';

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.tz,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: config.tz, hour: '2-digit', hour12: false });

/** Data de hoje (YYYY-MM-DD) no fuso do app. */
export const todayStr = (d = new Date()) => dayFmt.format(d);
/** Hora local (0-23) no fuso do app. */
export const localHour = (d = new Date()) => Number(hourFmt.format(d)) % 24;
export const nowIso = () => new Date().toISOString();

const toUtc = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Dias de a até b (b - a), ambos YYYY-MM-DD. */
export const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000);

export const addDays = (s, n) => new Date(toUtc(s) + n * 86_400_000).toISOString().slice(0, 10);

/** Valida YYYY-MM-DD de verdade (rejeita 2026-02-31). */
export function isDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

export function isIsoDateTime(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && !Number.isNaN(Date.parse(s));
}

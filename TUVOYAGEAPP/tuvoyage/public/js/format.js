const brlFull = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlInt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const brl = (cents, { round = false } = {}) => (round || Math.abs(cents) >= 1_000_000 ? brlInt : brlFull).format((cents || 0) / 100);
export const brlShort = (cents) => brlInt.format((cents || 0) / 100);

/** "1.250,50" ou "1250.5" -> centavos (ou null). */
export function parseMoney(s) {
  const t = String(s ?? '').trim().replace(/[R$\s]/g, '');
  if (!t) return null;
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const monthName = (m) => MONTHS[Number(m) - 1];
export const monthShort = (m) => MONTHS[Number(m) - 1].slice(0, 3);
export const monthLabel = (ym) => `${monthName(ym.slice(5, 7))} de ${ym.slice(0, 4)}`;

export const parseDay = (s) => new Date(`${s}T12:00:00`);
export const dayLabel = (s, opts = { day: 'numeric', month: 'short' }) => parseDay(s).toLocaleDateString('pt-BR', opts).replace('.', '');
export const dateTimeLabel = (iso) => new Date(iso).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace('.', '');

export const todayStr = () => new Date().toLocaleDateString('en-CA');
export const daysUntil = (day) => Math.round((parseDay(day) - parseDay(todayStr())) / 86_400_000);

export function remaining(iso, now = Date.now()) {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return 'encerrada';
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.round(ms / 3_600_000);
  if (h < 48) return `${h} h`;
  return `${Math.round(ms / 86_400_000)} dias`;
}

export function ago(iso, now = Date.now()) {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 604800) return `há ${Math.floor(s / 86400)} d`;
  return dayLabel(iso.slice(0, 10));
}

export const firstName = (n) => String(n || '').trim().split(/\s+/)[0];
export const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const score = (n) => (n === null || n === undefined || Number.isNaN(n) ? '–' : n.toFixed(1).replace('.', ','));

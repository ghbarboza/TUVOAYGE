// Tarefas periódicas: fecha enquetes vencidas, cobra votos, avisa vencimentos/atrasos e atualiza preços.
import { all } from './db.js';
import { activeMemberIds, adminIds, notify } from './notify.js';
import { closeExpiredPolls, isOpen } from './routes/polls.js';
import { moneyOverview } from './routes/money.js';
import { pruneQuotes, runMonitor } from './flights/monitor.js';
import { localHour } from './util/time.js';
import { getSettings } from './db.js';

const HOUR = 3_600_000;
const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const quiet = () => localHour() < 8 || localHour() >= 21; // lembretes só entre 8h e 21h

const when = (ms) => {
  const h = ms / HOUR;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} dias`;
};

export function pollReminders(now = Date.now()) {
  const members = activeMemberIds();
  for (const p of all('SELECT * FROM polls WHERE closed_at IS NULL')) {
    if (!isOpen(p, now)) continue;
    const left = Date.parse(p.deadline) - now;
    const t = [1, 6, 24, 48].find((x) => left <= x * HOUR);
    if (!t || Date.parse(p.created_at) > Date.parse(p.deadline) - t * HOUR) continue;
    const voted = new Set(all('SELECT DISTINCT user_id FROM poll_votes WHERE poll_id = ?', p.id).map((v) => v.user_id));
    const seen = new Set(all('SELECT user_id FROM poll_views WHERE poll_id = ?', p.id).map((v) => v.user_id));
    for (const uid of members) {
      if (voted.has(uid)) continue;
      notify(uid, {
        kind: 'poll',
        title: seen.has(uid) ? 'Falta o seu voto' : 'Você ainda não viu essa enquete',
        body: `${p.question} (encerra em ${when(left)})`,
        link: '#/enquetes',
        dedupeKey: `poll:${p.id}:r${t}`,
      });
    }
  }
}

export function paymentReminders() {
  const m = moneyOverview(null);
  const admins = adminIds();
  const names = new Map(all('SELECT id, name FROM users').map((u) => [u.id, u.name]));
  for (const s of m.standings) {
    if (s.late) {
      const d = s.late.daysLate;
      if (d === 0) {
        notify(s.userId, { kind: 'payment', title: `${s.late.label} vence hoje`, body: `Faltam ${brl(s.owedCents)} para ficar em dia.`, link: '#/saldo', dedupeKey: `pay:${s.late.id}:due:0` });
        continue;
      }
      const bucket = d < 3 ? 1 : d < 7 ? 3 : 7 * Math.floor(d / 7);
      notify(s.userId, { kind: 'payment', title: 'Pagamento em atraso', body: `${s.late.label} venceu há ${d} dia${d > 1 ? 's' : ''}. Faltam ${brl(s.owedCents)}.`, link: '#/saldo', dedupeKey: `pay:${s.late.id}:late:${bucket}` });
      if (bucket >= 3) for (const a of admins) if (a !== s.userId)
        notify(a, { kind: 'payment', title: `${names.get(s.userId)} está com pagamento atrasado`, body: `${s.late.label}, ${d} dias. Faltam ${brl(s.owedCents)}.`, link: '#/saldo', dedupeKey: `pay:admin:${s.userId}:${s.late.id}:${bucket}` });
    } else if (s.next && s.next.daysUntil <= 3) {
      const b = s.next.daysUntil <= 1 ? 1 : 3;
      notify(s.userId, { kind: 'payment', title: s.next.daysUntil <= 1 ? `${s.next.label} vence amanhã` : `${s.next.label} vence em ${s.next.daysUntil} dias`, body: `Faltam ${brl(s.next.remainingCents)}.`, link: '#/saldo', dedupeKey: `pay:${s.next.id}:due:${b}` });
    }
  }
}

function tick() {
  try {
    closeExpiredPolls();
    if (!quiet()) {
      pollReminders();
      paymentReminders();
    }
  } catch (e) {
    console.error('[agendador]', e);
  }
}

export function startScheduler() {
  setTimeout(tick, 3_000).unref();
  setInterval(tick, 5 * 60_000).unref();
  const fares = async () => { try { await runMonitor(); pruneQuotes(); } catch (e) { console.error('[monitor]', e); } };
  setTimeout(fares, 15_000).unref();
  setInterval(fares, 6 * HOUR).unref();
}
export { getSettings };

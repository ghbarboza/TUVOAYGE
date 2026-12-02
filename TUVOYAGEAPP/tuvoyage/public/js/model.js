// Cálculos derivados do estado (notas, enquetes, pendências). Sem acesso à rede.
import { brl, remaining, daysUntil, firstName } from './format.js';

// ----- hospedagens -----
export function criterionAvg(stay, key) {
  const v = Object.values(stay.ratings).map((r) => r[key]).filter((x) => x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
/** Nota média considerando só os critérios `keys` (todos, se vazio). */
export function stayScore(stay, criteria, keys = []) {
  const use = keys.length ? keys : criteria.map((c) => c.key);
  const avgs = use.map((k) => criterionAvg(stay, k)).filter((x) => x !== null);
  return avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
}
export const raterCount = (stay) => Object.values(stay.ratings).filter((r) => Object.keys(r).length).length;
export const myRatingCount = (stay, meId) => Object.keys(stay.ratings[meId] || {}).length;

// ----- enquetes -----
export function pollTotals(poll) {
  const voters = poll.votedUserIds.length;
  const top = Math.max(0, ...poll.options.map((o) => o.voters.length));
  const leaders = top ? poll.options.filter((o) => o.voters.length === top) : [];
  return { voters, top, leaders, tie: leaders.length > 1 };
}
export const myVotes = (poll, meId) => poll.options.filter((o) => o.voters.includes(meId)).map((o) => o.id);

// ----- pendências do usuário (usadas no painel e nos selos do menu) -----
export function myTasks(st) {
  const me = st.me;
  const out = [];
  const mine = st.money.standings.find((s) => s.userId === me.id);
  if (mine?.late) out.push({ tone: 'danger', icon: 'wallet', title: `${mine.late.label} em atraso`, detail: `Venceu há ${mine.late.daysLate} dia${mine.late.daysLate === 1 ? '' : 's'}. Faltam ${brl(mine.owedCents)}.`, link: '#/saldo', cta: 'Pagar' });
  else if (mine?.next && mine.next.daysUntil <= 10) out.push({ tone: 'warn', icon: 'wallet', title: `${mine.next.label} vence em ${mine.next.daysUntil} dia${mine.next.daysUntil === 1 ? '' : 's'}`, detail: `Faltam ${brl(mine.next.remainingCents)}.`, link: '#/saldo', cta: 'Ver como pagar' });

  if (me.role === 'admin') {
    const review = st.money.payments.filter((p) => p.status === 'pending').length;
    if (review) out.push({ tone: 'warn', icon: 'file', title: `${review} comprovante${review > 1 ? 's' : ''} para conferir`, detail: 'Confirme ou recuse para o saldo atualizar.', link: '#/saldo', cta: 'Conferir' });
    if (!st.trip.pixKey) out.push({ tone: 'warn', icon: 'key', title: 'Defina a chave Pix do grupo', detail: 'Sem ela, nenhum comprovante é confirmado sozinho.', link: '#/grupo', cta: 'Ajustar' });
    else if (!st.money.perPersonGoalCents) out.push({ tone: 'info', icon: 'sliders', title: 'Defina a meta por pessoa', detail: 'Com a meta e as parcelas, o app mostra quem está em dia.', link: '#/grupo', cta: 'Definir' });
  }

  for (const p of st.polls.filter((x) => x.open && !x.votedUserIds.includes(me.id)).sort((a, b) => a.deadline.localeCompare(b.deadline)))
    out.push({ tone: Date.parse(p.deadline) - Date.now() < 86_400_000 ? 'warn' : 'info', icon: 'poll', title: p.question, detail: `Enquete: falta o seu voto. Encerra em ${remaining(p.deadline)}.`, link: '#/enquetes', cta: 'Votar' });

  const unrated = st.stays.filter((s) => s.status !== 'discarded' && !myRatingCount(s, me.id)).length;
  if (unrated) out.push({ tone: 'info', icon: 'bed', title: `Avalie ${unrated === 1 ? 'uma hospedagem' : `${unrated} hospedagens`}`, detail: 'Dê suas notas para o ranking do grupo ficar completo.', link: '#/hospedagens', cta: 'Avaliar' });
  const unvoted = st.destinations.filter((d) => d.status === 'open' && !d.votes.includes(me.id)).length;
  if (unvoted) out.push({ tone: 'info', icon: 'plane', title: `${unvoted === 1 ? 'Um destino espera' : `${unvoted} destinos esperam`} seu voto`, detail: 'Marque os que você toparia visitar.', link: '#/destinos', cta: 'Ver destinos' });

  const rank = { danger: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

export function navBadges(st) {
  const t = myTasks(st);
  return {
    saldo: t.filter((x) => x.link === '#/saldo').length,
    enquetes: t.filter((x) => x.link === '#/enquetes').length,
  };
}

export const tripCountdown = (trip) => (trip.start ? daysUntil(trip.start) : null);
export { firstName };

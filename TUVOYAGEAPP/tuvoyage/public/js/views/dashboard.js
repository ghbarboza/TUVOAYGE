import { h } from '../dom.js';
import { icon } from '../icons.js';
import { flap } from '../flap.js';
import { activeMembers, isAdmin, membersById } from '../store.js';
import { avatar, avatarStack, btn, chip, empty } from '../ui.js';
import { ago, brl, brlShort, dateTimeLabel, dayLabel, monthLabel, plural, remaining, score } from '../format.js';
import { myTasks, pollTotals, stayScore, raterCount, tripCountdown } from '../model.js';
import { sparkline } from '../charts.js';

const up = (s) => String(s).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function boardRows(st) {
  const rows = [];
  const dests = st.destinations.filter((d) => d.status !== 'discarded');
  const chosenD = dests.find((d) => d.status === 'chosen');
  const leadD = [...dests].sort((a, b) => b.votes.length - a.votes.length)[0];
  rows.push({
    key: 'destino', label: 'Destino', href: '#/destinos',
    text: chosenD ? chosenD.name : leadD ? leadD.name : 'A definir',
    status: chosenD ? ['ok', 'Confirmado'] : leadD ? ['wait', `Líder, ${plural(leadD.votes.length, 'voto', 'votos')}`] : ['todo', 'Sem sugestões'],
  });

  const cd = tripCountdown(st.trip);
  const when = st.trip.start ? `${dayLabel(st.trip.start)}${st.trip.end ? ` a ${dayLabel(st.trip.end, { day: 'numeric', month: 'short', year: '2-digit' })}` : ''}` : chosenD ? monthLabel(chosenD.month) : leadD ? monthLabel(leadD.month) : 'A definir';
  rows.push({
    key: 'quando', label: 'Quando', href: '#/grupo', text: when,
    status: st.trip.start ? (cd >= 0 ? ['ok', cd === 0 ? 'É hoje' : `Faltam ${plural(cd, 'dia', 'dias')}`] : ['ok', 'Em andamento']) : ['todo', 'Sem datas'],
  });

  const stayChosen = st.stays.find((s) => s.status === 'chosen');
  const ranked = st.stays.filter((s) => s.status !== 'discarded').map((s) => ({ s, sc: stayScore(s, st.criteria) })).filter((x) => x.sc !== null).sort((a, b) => b.sc - a.sc);
  rows.push({
    key: 'casa', label: 'Hospedagem', href: '#/hospedagens',
    text: stayChosen ? stayChosen.title : ranked[0] ? ranked[0].s.title : st.stays.length ? `${plural(st.stays.length, 'opção', 'opções')}` : 'Sem opções',
    status: stayChosen ? ['ok', 'Escolhida'] : ranked[0] ? ['wait', `Líder, nota ${score(ranked[0].sc)}`] : st.stays.length ? ['wait', 'Sem notas'] : ['todo', 'Adicione links'],
  });

  const m = st.money;
  const pct = m.groupGoalCents ? Math.min(100, Math.round((m.confirmedCents / m.groupGoalCents) * 100)) : null;
  rows.push({
    key: 'caixa', label: 'Caixa do grupo', href: '#/saldo', text: brl(m.balanceCents, { round: true }),
    status: pct === null ? ['todo', 'Sem meta'] : pct >= 100 ? ['ok', 'Meta batida'] : m.standings.some((s) => s.status === 'late') ? ['alert', `${pct}% da meta, há atrasos`] : ['wait', `${pct}% da meta`],
  });

  const open = st.polls.filter((p) => p.open).sort((a, b) => a.deadline.localeCompare(b.deadline));
  rows.push({
    key: 'enquetes', label: 'Enquetes', href: '#/enquetes', text: open.length ? plural(open.length, 'aberta', 'abertas') : 'Nenhuma aberta',
    status: open.length ? ['wait', `Próxima encerra em ${remaining(open[0].deadline)}`] : ['ok', 'Em dia'],
  });

  const act = activeMembers().length;
  rows.push({ key: 'grupo', label: 'Grupo', href: '#/grupo', text: `${act} de ${st.trip.maxMembers} pessoas`, status: act >= st.trip.maxMembers ? ['ok', 'Completo'] : ['wait', `${st.trip.maxMembers - act} vagas`] });
  return rows;
}

function board(st) {
  const rows = boardRows(st);
  return h('section.board', { 'aria-label': 'Painel da viagem' },
    h('header.board-head', h('h1.board-title', st.trip.name), h('span.board-sub', 'Painel da viagem'), st.trip.note ? h('p.board-note', st.trip.note) : null),
    h('div.board-rows', rows.map((r, i) => h('a.board-row', { href: r.href },
      h('span.board-label', r.label),
      h('span.board-text', flap(`board-${r.key}`, up(r.text), { delay: i * 110 })),
      h(`span.board-status.s-${r.status[0]}`, h('i'), r.status[1]),
      icon('right', 18)))));
}

function tasksCard(st) {
  const tasks = myTasks(st);
  return h('section.panel', h('header.panel-head', h('h2', 'Para você fazer'), tasks.length ? chip(String(tasks.length), 'neutral') : null),
    tasks.length
      ? h('ul.tasks', tasks.slice(0, 6).map((t) => h('li', h(`a.task.t-${t.tone}`, { href: t.link }, h('span.task-ico', icon(t.icon, 20)), h('span.task-body', h('strong', t.title), h('small', t.detail)), h('span.task-cta', t.cta)))))
      : empty('Tudo em dia', 'Você não tem nenhuma pendência agora. Quando algo precisar de você, aparece aqui.'));
}

function cashCard(st) {
  const m = st.money;
  const byId = membersById();
  const goal = m.groupGoalCents;
  const conf = goal ? Math.min(100, (m.confirmedCents / goal) * 100) : 0;
  const pend = goal ? Math.min(100 - conf, (m.pendingCents / goal) * 100) : 0;
  const order = { late: 0, ok: 1, none: 2, done: 3 };
  const people = [...m.standings].sort((a, b) => order[a.status] - order[b.status]);
  return h('section.panel', h('header.panel-head', h('h2', 'Saldo do grupo'), h('a.panel-link', { href: '#/saldo' }, 'Detalhes')),
    h('div.cash-figure', h('strong.num', brl(m.balanceCents)), h('small', goal ? `de ${brlShort(goal)} de meta` : 'defina a meta no grupo')),
    m.series.length > 1 ? sparkline(m.series.map((s) => s.balanceCents), { label: 'Evolução do saldo' }) : null,
    goal ? h('div.meter', { role: 'img', 'aria-label': `${Math.round(conf)}% da meta arrecadada` }, h('i.meter-ok', { style: { width: `${conf}%` } }), h('i.meter-wait', { style: { width: `${pend}%` } })) : null,
    h('ul.dots', people.map((s) => { const mm = byId.get(s.userId); return h(`li.dot.d-${s.status}`, { title: `${mm?.name}: ${s.status === 'late' ? 'atrasado' : s.status === 'done' ? 'quitado' : s.status === 'ok' ? 'em dia' : 'sem parcelas'}` }, avatar(mm, 34)); })),
    h('p.muted.small', people.some((s) => s.status === 'late') ? `${plural(people.filter((s) => s.status === 'late').length, 'pessoa está', 'pessoas estão')} com parcela atrasada.` : 'Ninguém está com parcela atrasada.'));
}

function pollsCard(st) {
  const byId = membersById();
  const open = st.polls.filter((p) => p.open).sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 2);
  return h('section.panel', h('header.panel-head', h('h2', 'Enquetes abertas'), h('a.panel-link', { href: '#/enquetes' }, 'Ver todas')),
    open.length ? h('ul.mini-polls', open.map((p) => {
      const t = pollTotals(p);
      const total = Math.max(1, p.options.reduce((a, o) => a + o.voters.length, 0));
      const voted = p.votedUserIds.includes(st.me.id);
      return h('li', h('a.mini-poll', { href: '#/enquetes' },
        h('strong', p.question),
        h('div.mini-bars', p.options.map((o) => h('span.mini-bar', { title: `${o.label}: ${o.voters.length}`, style: { flexGrow: Math.max(o.voters.length, 0.15) } }, h('i', { style: { opacity: t.top ? 0.35 + 0.65 * (o.voters.length / t.top) : 0.3 } })))),
        h('small', `${t.voters} de ${activeMembers().length} votaram · encerra em ${remaining(p.deadline)}`, voted ? null : h('b.warn-text', ' · falta o seu voto'))));
    })) : empty('Nenhuma enquete aberta', 'Crie uma para decidir destino, datas ou o que for.', btn('Nova enquete', { kind: 'ghost', size: 'sm', onClick: () => (location.hash = '#/enquetes') })));
}

function staysCard(st) {
  const ranked = st.stays.filter((s) => s.status !== 'discarded').map((s) => ({ s, sc: stayScore(s, st.criteria) })).filter((x) => x.sc !== null).sort((a, b) => b.sc - a.sc).slice(0, 3);
  return h('section.panel', h('header.panel-head', h('h2', 'Hospedagens mais bem avaliadas'), h('a.panel-link', { href: '#/hospedagens' }, 'Ranking')),
    ranked.length ? h('ol.rank-mini', ranked.map(({ s, sc }) => h('li', h('a', { href: '#/hospedagens' }, h('span.rank-title', s.title, h('small', `${s.location || s.platform} · ${plural(raterCount(s), 'avaliação', 'avaliações')}`)), h('span.rank-score', score(sc))))))
      : empty('Ainda sem notas', 'Adicione links de Airbnb ou hotéis e peça para a galera avaliar.', btn('Adicionar hospedagem', { kind: 'ghost', size: 'sm', onClick: () => (location.hash = '#/hospedagens') })));
}

function destCard(st) {
  const list = st.destinations.filter((d) => d.status !== 'discarded').sort((a, b) => b.votes.length - a.votes.length).slice(0, 3);
  return h('section.panel', h('header.panel-head', h('h2', 'Destinos e passagens'), h('a.panel-link', { href: '#/destinos' }, 'Ver todos')),
    list.length ? h('ul.dest-mini', list.map((d) => h('li', h('a', { href: '#/destinos' }, h('span', h('strong', d.name), h('small', `${plural(d.votes.length, 'voto', 'votos')} · ${monthLabel(d.month)}`)), d.estimate.available ? h('span.dest-price', h('b', brlShort(d.estimate.midCents)), h('small', `${brlShort(d.estimate.minCents)} a ${brlShort(d.estimate.maxCents)}`)) : h('span.muted.small', 'sem estimativa')))))
      : empty('Nenhum destino sugerido', 'Sugira lugares e veja o preço aproximado da passagem na época.', btn('Sugerir destino', { kind: 'ghost', size: 'sm', onClick: () => (location.hash = '#/destinos') })));
}

function activityCard(st) {
  const byId = membersById();
  return h('section.panel', h('header.panel-head', h('h2', 'Movimento do grupo')),
    st.activity.length ? h('ul.feed', st.activity.slice(0, 8).map((a) => { const u = a.userId ? byId.get(a.userId) : null; return h('li', u ? avatar(u, 28) : h('span.feed-sys', icon('bell', 16)), h('div', h('span', u ? h('b', u.name.split(' ')[0]) : null, u ? ' ' : '', a.text), h('small', ago(a.createdAt)))); })) : empty('Nada por aqui ainda', 'As ações do grupo aparecem aqui conforme acontecem.'));
}

export function dashboardView(st) {
  return h('div.page.page-dash', board(st),
    h('div.dash-grid', h('div.dash-col', tasksCard(st), pollsCard(st), activityCard(st)), h('div.dash-col', cashCard(st), staysCard(st), destCard(st))));
}

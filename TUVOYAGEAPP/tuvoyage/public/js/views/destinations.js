import { h, replace } from '../dom.js';
import { icon } from '../icons.js';
import { act, del, isAdmin, membersById, patch, post, put, store } from '../store.js';
import { avatarStack, btn, busy, chip, confirmBox, empty, field, input, openSheet, select, toast } from '../ui.js';
import { brl, brlShort, monthLabel, parseMoney, plural, todayStr, ago } from '../format.js';
import { sparkline, yearBars } from '../charts.js';
import { openPollForm } from './polls.js';

const CONF = { low: ['Confiança baixa', 'muted'], medium: ['Confiança média', 'warn'], high: ['Confiança alta', 'ok'] };

function openSuggest(st) {
  const cat = st.fare.catalog;
  const list = h('datalist', { id: 'dest-list' }, cat.map((c) => h('option', { value: `${c.name} (${c.iata})` })));
  const place = input({ type: 'text', placeholder: 'Comece a digitar: Lisboa, Salvador, Cancún...', list: 'dest-list', required: true, autofocus: true, autocomplete: 'off' });
  const iata = input({ type: 'text', maxlength: 3, placeholder: 'LIS', style: { textTransform: 'uppercase' } });
  const month = input({ type: 'month', min: todayStr().slice(0, 7), required: true });
  const note = input({ type: 'text', placeholder: 'Por que esse lugar? (opcional)' });
  const region = select(st.fare.regions.map((r) => [r.key, r.label]), st.fare.regions[0].key);
  const base = input({ type: 'text', inputmode: 'decimal', placeholder: 'Quanto costuma custar, ida e volta' });
  const extra = h('div.stack', { hidden: true }, h('p.note', 'Esse aeroporto não está na nossa base de referência. Diga a região e um preço típico para o app estimar.'), h('div.grid2', field('Região', region), field('Preço típico (R$)', base)));
  const sync = () => {
    const m = /\(([A-Z]{3})\)\s*$/.exec(place.value);
    if (m) iata.value = m[1];
    const code = iata.value.toUpperCase();
    extra.hidden = !(code.length === 3 && !cat.some((c) => c.iata === code));
  };
  place.addEventListener('input', sync);
  iata.addEventListener('input', sync);
  const submit = btn('Sugerir destino', { type: 'submit', full: true });
  const sh = openSheet({ title: 'Sugerir destino', body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const code = iata.value.toUpperCase();
    const known = cat.find((c) => c.iata === code);
    const name = known?.name || place.value.replace(/\s*\([A-Z]{3}\)\s*$/, '');
    busy(submit, async () => { if (await act(() => post('/api/destinations', { name, iata: code, month: month.value, note: note.value, region: region.value, baseCents: parseMoney(base.value) }), 'Destino sugerido')) sh.close(); });
  } }, list, field('Destino', place), field('Código do aeroporto', iata, { hint: 'Preenche sozinho para os lugares da lista. Outros: use o código de 3 letras.' }), extra,
    field('Mês da viagem', month, { hint: 'A estimativa de preço é calculada para esse mês.' }), field('Observação', note), submit) });
}

function openObservation(st, d) {
  const price = input({ type: 'text', inputmode: 'decimal', placeholder: '0,00', required: true, autofocus: true });
  const where = input({ type: 'text', placeholder: 'Ex.: Google Voos, site da companhia' });
  const submit = btn('Registrar preço', { type: 'submit', full: true });
  const sh = openSheet({ title: `Preço visto para ${d.name}`, body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const c = parseMoney(price.value);
    if (!c) return toast('Informe o preço.', 'error');
    busy(submit, async () => { if (await act(() => post(`/api/destinations/${d.id}/observations`, { priceCents: c, note: where.value }), 'Preço registrado. A estimativa foi recalculada.')) sh.close(); });
  } }, h('p.muted', `Passagem de ida e volta ${st.fare.origin} → ${d.iata} em ${monthLabel(d.month)}, para 1 pessoa.`), field('Preço encontrado (R$)', price), field('Onde você viu', where), submit,
    h('p.muted.small', 'Cada preço registrado corrige a estimativa desse destino para o grupo inteiro.')) });
}

function openExplain(st, d) {
  const e = d.estimate;
  const f = e.factors;
  openSheet({ title: 'Como estimamos esse preço', body: h('div.stack',
    h('p', 'A estimativa parte de uma base de referência (preço típico de ida e volta saindo de São Paulo) e ajusta para a sua situação:'),
    h('table.factors', h('tbody',
      h('tr', h('th', 'Preço-base da rota'), h('td', brl(f.baseCents))),
      h('tr', h('th', `Saindo de ${st.fare.origin}`), h('td', `× ${f.origin.toFixed(2).replace('.', ',')}`)),
      h('tr', h('th', `Época do ano (${monthLabel(d.month)})`), h('td', `× ${f.season.toFixed(2).replace('.', ',')}`)),
      h('tr', h('th', `Antecedência (${e.leadDays} dias até a ida)`), h('td', `× ${f.lead.toFixed(2).replace('.', ',')}`)),
      h('tr.sum', h('th', 'Preço típico'), h('td', brl(e.midCents))))),
    h('p', f.observations ? `Corrigida por ${plural(f.observations, 'preço visto', 'preços vistos')} nos últimos 90 dias (peso de ${Math.round(f.observedWeight * 100)}% na base).` : 'Ainda sem preços vistos: é só a referência. Registre um preço que encontrar para melhorar.'),
    h('p', `A faixa de ${brl(e.minCents)} a ${brl(e.maxCents)} abre mais quando há poucos dados, quando a viagem está muito longe ou muito perto.`),
    h('p.note', 'É uma aproximação, não uma cotação. Antes de comprar, confira o preço real na companhia ou num buscador de voos.')) });
}

function card(st, d) {
  const byId = membersById();
  const voters = d.votes.map((id) => byId.get(id)).filter(Boolean);
  const iVoted = d.votes.includes(st.me.id);
  const e = d.estimate;
  const canRemove = d.addedBy === st.me.id || isAdmin();
  const hist = d.history.map((x) => x.midCents);
  const change = hist.length > 1 ? Math.round(((hist.at(-1) - hist[0]) / hist[0]) * 100) : null;
  const source = !e.available ? null : e.factors.observations ? `Corrigida por ${plural(e.factors.observations, 'preço visto', 'preços vistos')}` : 'Só referência do modelo';
  const target = h('input.input.input-sm', { type: 'text', inputmode: 'decimal', placeholder: 'Ex.: 3.500', value: d.targetCents ? String(d.targetCents / 100).replace('.', ',') : '', 'aria-label': 'Avisar quando a passagem ficar abaixo de' });
  const saveTarget = () => { const c = parseMoney(target.value); if (target.value && !c) return toast('Valor inválido.', 'error'); act(() => patch(`/api/destinations/${d.id}`, { targetCents: c }), c ? 'Aviso de preço salvo' : 'Aviso de preço removido'); };
  return h(`article.dest${d.status === 'chosen' ? '.is-chosen' : ''}${d.status === 'discarded' ? '.is-discarded' : ''}`,
    h('header.dest-head', h('div', h('h3', d.name), h('p.muted.small', `${d.country || ''}${d.country ? ' · ' : ''}${st.fare.origin} → ${d.iata}`)), h('div.row.wrap', d.status === 'chosen' ? chip('Destino escolhido', 'ok', 'trophy') : null, d.status === 'discarded' ? chip('Descartado', 'muted') : null)),
    h('div.dest-month', icon('calendar', 16), h('input.input.input-sm', { type: 'month', value: d.month, min: todayStr().slice(0, 7), 'aria-label': 'Mês da viagem', onchange: (ev) => ev.target.value && act(() => patch(`/api/destinations/${d.id}`, { month: ev.target.value })) }), h('small.muted', 'mês da viagem')),
    e.available ? h('div.estimate',
      h('div', h('span.est-label', 'Passagem ida e volta, por pessoa'), h('strong.est-range.num', `${brlShort(e.minCents)} a ${brlShort(e.maxCents)}`), h('span.est-mid', `típico ${brlShort(e.midCents)}`)),
      h('div.est-meta', chip(...CONF[e.confidence]), h('span.muted.small', source))) : h('p.note', e.reason),
    e.available ? [h('div.est-chart', h('small.muted', 'Preço típico nos próximos 12 meses'), yearBars(d.year, d.month)),
      hist.length > 1 ? h('div.est-trend', h('small.muted', `Monitoramento: ${plural(hist.length, 'registro', 'registros')} em 90 dias`), sparkline(hist, { label: 'Evolução do preço estimado', w: 240, h: 40 }), h('b', { class: change < 0 ? 'pos' : change > 0 ? 'neg-text' : '' }, change === 0 ? 'estável' : `${change > 0 ? '+' : ''}${change}%`)) : null] : null,
    h('div.row.wrap.dest-target', h('label.inline', 'Avisar abaixo de R$', target), btn('Salvar', { kind: 'ghost', size: 'sm', onClick: saveTarget }), d.targetCents && e.available && e.midCents <= d.targetCents ? chip('Abaixo da sua meta', 'ok', 'check') : null),
    d.note ? h('p.note', d.note) : null,
    h('footer.dest-foot',
      h('button.vote' + (iVoted ? '.on' : ''), { type: 'button', 'aria-pressed': String(iVoted), onclick: () => act(() => put(`/api/destinations/${d.id}/vote`, { on: !iVoted })) }, icon('heart', 18), h('span', iVoted ? 'Eu topo' : 'Eu topo?'), h('b', d.votes.length)),
      voters.length ? avatarStack(voters, { max: 5, size: 26 }) : h('small.muted', 'ninguém votou'),
      h('div.row.wrap.grow.end',
        btn('Vi esse preço', { kind: 'ghost', size: 'sm', ico: 'plus', onClick: () => openObservation(st, d) }),
        e.available ? btn('Como estimamos', { kind: 'link', size: 'sm', onClick: () => openExplain(st, d) }) : null,
        isAdmin() ? [d.status !== 'chosen' ? btn('Escolher', { kind: 'ghost', size: 'sm', ico: 'trophy', onClick: () => act(() => patch(`/api/destinations/${d.id}`, { status: 'chosen' }), `${d.name} é o destino!`) }) : btn('Desfazer escolha', { kind: 'ghost', size: 'sm', onClick: () => act(() => patch(`/api/destinations/${d.id}`, { status: 'open' })) }), d.status !== 'discarded' ? btn('Descartar', { kind: 'link', size: 'sm', onClick: () => act(() => patch(`/api/destinations/${d.id}`, { status: 'discarded' })) }) : null] : null,
        canRemove ? btn('', { kind: 'link', size: 'sm', ico: 'trash', title: 'Remover', onClick: async () => { if (await confirmBox(`Remover ${d.name}?`, { confirmLabel: 'Remover', danger: true })) act(() => del(`/api/destinations/${d.id}`), 'Destino removido'); } }) : null)));
}

function monitorBanner(st) {
  return h('section.monitor', h('div.monitor-ico', icon('refresh', 20)), h('div',
    h('strong', st.fare.liveEnabled ? 'Monitoramento ao vivo ligado' : 'Monitoramento ao vivo desligado'),
    h('p.small', st.fare.liveEnabled ? `Os preços são consultados no provedor a cada 6 horas e registrados. Você é avisado quando cai mais de 8% ou chega na sua meta. Saída: ${st.fare.origin}.`
      : `Hoje a estimativa usa a base de referência e os preços que o grupo registra com "Vi esse preço". Quando o administrador ligar um provedor de preços, o app passa a consultar sozinho e a avisar quedas. Saída: ${st.fare.origin}.`)));
}

export function destinationsView(st) {
  const list = [...st.destinations].sort((a, b) => (a.status === 'discarded') - (b.status === 'discarded') || (b.status === 'chosen') - (a.status === 'chosen') || b.votes.length - a.votes.length);
  const open = list.filter((d) => d.status === 'open').sort((a, b) => b.votes.length - a.votes.length);
  return h('div.page', h('div.page-head', h('h1', 'Destinos e passagens'), h('div.row.wrap', open.length >= 2 ? btn('Criar enquete com os mais votados', { kind: 'ghost', ico: 'poll', onClick: () => openPollForm({ question: 'Qual destino a gente escolhe?', options: open.slice(0, 5).map((d) => d.name) }) }) : null, btn('Sugerir destino', { ico: 'plus', onClick: () => openSuggest(st) }))),
    monitorBanner(st),
    list.length ? h('div.dest-grid', list.map((d) => card(st, d))) : empty('Nenhum destino sugerido', 'Sugira lugares para viajar. Para cada um, o app mostra o preço aproximado da passagem na época escolhida.', btn('Sugerir o primeiro', { ico: 'plus', onClick: () => openSuggest(st) })));
}

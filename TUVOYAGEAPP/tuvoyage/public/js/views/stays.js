import { h, replace } from '../dom.js';
import { icon } from '../icons.js';
import { act, activeMembers, del, isAdmin, membersById, patch, post, put, store } from '../store.js';
import { avatar, avatarStack, btn, busy, chip, confirmBox, empty, field, input, openSheet, scoreInput, select, textarea, toast } from '../ui.js';
import { ago, brl, brlShort, firstName, parseMoney, plural, score } from '../format.js';
import { criterionAvg, myRatingCount, raterCount, stayScore } from '../model.js';

const PLATFORM = { airbnb: 'Airbnb', booking: 'Booking', decolar: 'Decolar', outros: 'Outro site' };
const STATUS = { review: ['Em análise', 'neutral'], finalist: ['Finalista', 'sun'], chosen: ['Escolhida', 'ok'], discarded: ['Descartada', 'muted'] };
const ui = { keys: [], platform: 'all', min: 0, sort: 'score', discarded: false };

const perPerson = (s) => (s.totalCents ? Math.round(s.totalCents / Math.max(1, activeMembers().length)) : null);
const guessPlatform = (u) => (/airbnb\./i.test(u) ? 'airbnb' : /booking\.com/i.test(u) ? 'booking' : /(decolar|despegar)\./i.test(u) ? 'decolar' : u ? 'outros' : null);

function thumb(s) {
  const el = h(`div.thumb.p-${s.platform}`, h('span', PLATFORM[s.platform][0]));
  if (s.imageUrl) {
    const img = h('img', { src: s.imageUrl, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove());
    el.append(img);
  }
  return el;
}

// ---------- adicionar / editar ----------
function openStayForm(st, stay) {
  const edit = !!stay;
  const url = input({ type: 'url', placeholder: 'Cole o link do anúncio', value: stay?.url || '', required: true, autofocus: !edit, inputmode: 'url' });
  const plat = h('span.platform-hint');
  const paintPlat = () => { const p = guessPlatform(url.value); replace(plat, p ? chip(PLATFORM[p], 'neutral', 'link') : ''); };
  url.addEventListener('input', paintPlat);
  paintPlat();
  const title = input({ type: 'text', value: stay?.title || '', placeholder: 'Ex.: Casa com piscina na Lagoa', required: true, maxlength: 100 });
  const loc = input({ type: 'text', value: stay?.location || '', placeholder: 'Bairro ou cidade' });
  const total = input({ type: 'text', inputmode: 'decimal', value: stay?.totalCents ? String(stay.totalCents / 100).replace('.', ',') : '', placeholder: 'Valor da estadia inteira' });
  const nights = input({ type: 'number', min: 1, max: 90, value: stay?.nights || '', placeholder: 'Noites' });
  const cap = input({ type: 'number', min: 1, max: 100, value: stay?.capacity || '', placeholder: 'Pessoas que cabem' });
  const img = input({ type: 'url', value: stay?.imageUrl || '', placeholder: 'Link de uma foto (opcional)' });
  const notes = textarea({ rows: 3, maxlength: 500, placeholder: 'Regras, política de cancelamento, distância da praia...' }, stay?.notes || '');
  notes.value = stay?.notes || '';
  const submit = btn(edit ? 'Salvar alterações' : 'Adicionar hospedagem', { type: 'submit', full: true });
  const sh = openSheet({ title: edit ? 'Editar hospedagem' : 'Adicionar hospedagem', body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const payload = { url: url.value, title: title.value, location: loc.value, totalCents: parseMoney(total.value), nights: nights.value ? Number(nights.value) : null, capacity: cap.value ? Number(cap.value) : null, imageUrl: img.value, notes: notes.value };
    busy(submit, async () => { if (await act(() => (edit ? patch(`/api/stays/${stay.id}`, payload) : post('/api/stays', payload)), edit ? 'Hospedagem atualizada' : 'Hospedagem adicionada')) sh.close(); });
  } },
    field('Link', url, { hint: 'Airbnb, Booking, Decolar ou qualquer site de hotel.' }), plat,
    field('Nome', title), field('Local', loc),
    h('div.grid3', field('Preço total (R$)', total), field('Noites', nights), field('Cabe quantas', cap)),
    field('Foto', img), field('Observações', notes), submit) });
}

// ---------- detalhe ----------
function dotPlot(st, stay, key) {
  const byId = membersById();
  const ratings = Object.entries(stay.ratings).filter(([, r]) => r[key] !== undefined).map(([uid, r]) => ({ m: byId.get(Number(uid)), v: r[key] }));
  const avg = criterionAvg(stay, key);
  return h('div.dotplot', h('div.dp-track', h('i.dp-grid', [0, 1, 2, 3, 4, 5].map((n) => h('b', { style: { left: `${n * 20}%` } }))),
    avg !== null ? h('i.dp-avg', { style: { left: `${(avg / 5) * 100}%` }, title: `Média ${score(avg)}` }) : null,
    ratings.map(({ m, v }) => h('span.dp-dot', { style: { left: `${(v / 5) * 100}%`, background: m?.color }, title: `${m?.name}: ${score(v)}` }, (m?.name || '?')[0]))));
}

function openStay(initialStay) {
  const id = initialStay.id;
  const find = (st) => st.stays.find((s) => s.id === id);
  const draft = {};
  let dirty = false;
  const results = h('div.stack');
  const comments = h('div.stack');
  const head = h('div.stack');
  const mine = h('div.stack');
  const sh = openSheet({ title: initialStay.title, wide: true, body: h('div.stack.stay-detail', head, results, mine, comments) });

  const st0 = store.state;
  const my0 = st0.stays.find((s) => s.id === id)?.ratings[st0.me.id] || {};
  const saveBtn = btn('Salvar minhas notas', { size: 'sm', ico: 'check', onClick: (e) => busy(e.currentTarget, async () => {
    const scores = {};
    for (const [k, v] of Object.entries(draft)) scores[k] = v;
    if (!Object.keys(scores).length) return toast('Mexa em alguma nota antes de salvar.', 'info');
    if (await act(() => put(`/api/stays/${id}/ratings`, { scores }), 'Notas salvas')) { for (const k of Object.keys(draft)) delete draft[k]; dirty = false; paintSave(); }
  }) });
  const paintSave = () => { saveBtn.disabled = !dirty; };
  const mineBuilt = (st) => {
    mine.replaceChildren(h('h3', 'Suas notas'), h('p.muted.small', 'De 0 a 5, de meio em meio ponto. Pode deixar em branco o que não souber avaliar.'),
      ...st.criteria.map((c) => h('div.rate-row', h('div', h('strong', c.label), h('small', c.hint)), scoreInput(my0[c.key] ?? null, (v) => { draft[c.key] = v; dirty = true; paintSave(); }))),
      h('div.row.end', saveBtn));
    paintSave();
  };

  const comment = textarea({ rows: 2, placeholder: 'Escreva um comentário para o grupo', maxlength: 600 });
  const send = btn('Comentar', { size: 'sm', ico: 'send', onClick: (e) => busy(e.currentTarget, async () => { if (!comment.value.trim()) return; if (await act(() => post(`/api/stays/${id}/comments`, { body: comment.value }))) comment.value = ''; }) });
  const commentForm = h('div.stack', comment, h('div.row.end', send));

  const paint = (st) => {
    const stay = find(st);
    if (!stay) { sh.close(); return; }
    const byId = membersById();
    const sc = stayScore(stay, st.criteria);
    const pp = perPerson(stay);
    const canEdit = stay.addedBy === st.me.id || isAdmin();
    replace(head,
      h('div.detail-top', thumb(stay), h('div.stack-sm', h('div.row.wrap', chip(PLATFORM[stay.platform], 'neutral'), chip(...STATUS[stay.status])), stay.location ? h('p.muted', icon('pin', 14), ' ', stay.location) : null,
        h('p.small', 'Sugerida por ', h('b', byId.get(stay.addedBy)?.name || 'alguém'), ' · ', ago(stay.createdAt)),
        h('a.btn.btn-ghost.btn-sm', { href: stay.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external', 16), h('span', 'Abrir anúncio')))),
      h('dl.facts', stay.totalCents ? [h('div', h('dt', 'Total'), h('dd', brl(stay.totalCents))), h('div', h('dt', 'Por pessoa'), h('dd', brl(pp))), stay.nights ? h('div', h('dt', 'Por noite, por pessoa'), h('dd', brl(Math.round(pp / stay.nights)))) : null] : null, stay.capacity ? h('div', h('dt', 'Cabem'), h('dd', `${stay.capacity} pessoas`)) : null, h('div', h('dt', 'Nota do grupo'), h('dd.big', score(sc)))),
      stay.notes ? h('p.note', stay.notes) : null,
      isAdmin() ? h('div.row.wrap', h('span.small.muted', 'Status:'), select(Object.entries(STATUS).map(([k, v]) => [k, v[0]]), stay.status, { onchange: (e) => act(() => patch(`/api/stays/${id}`, { status: e.target.value }), 'Status atualizado') })) : null,
      canEdit ? h('div.row.wrap', btn('Editar', { kind: 'ghost', size: 'sm', ico: 'edit', onClick: () => openStayForm(st, stay) }), btn('Remover', { kind: 'ghost', size: 'sm', ico: 'trash', onClick: async () => { if (await confirmBox('Remover esta hospedagem?', { confirmLabel: 'Remover', danger: true, detail: 'As notas e comentários também somem.' })) { if (await act(() => del(`/api/stays/${id}`), 'Hospedagem removida')) sh.close(); } } })) : null);

    replace(results, h('h3', 'O que cada pessoa achou'), h('p.muted.small', raterCount(stay) ? `${plural(raterCount(stay), 'pessoa avaliou', 'pessoas avaliaram')}. As bolinhas são as notas de cada amigo; a linha é a média.` : 'Ninguém avaliou ainda. Seja o primeiro.'),
      st.criteria.map((c) => { const a = criterionAvg(stay, c.key); return h('div.crit', h('div.crit-head', h('span', c.label), h('b.num', score(a))), dotPlot(st, stay, c.key)); }));

    replace(comments, h('h3', `Comentários${stay.comments.length ? ` (${stay.comments.length})` : ''}`),
      stay.comments.length ? h('ul.comments', stay.comments.map((c) => { const u = byId.get(c.userId); return h('li', avatar(u, 30), h('div', h('p', h('b', u?.name), h('small', ` ${ago(c.createdAt)}`)), h('p.body', c.body), (c.userId === st.me.id || isAdmin()) ? h('button.link-btn.danger', { type: 'button', onclick: () => act(() => del(`/api/stays/${id}/comments/${c.id}`)) }, 'Apagar') : null)); })) : h('p.muted.small', 'Nenhum comentário ainda.'),
      commentForm);
  };
  mineBuilt(st0);
  paint(st0);
  sh.onState(paint);
}

// ---------- tela ----------
function rankingPanel(st, ranked) {
  const criteria = st.criteria;
  const chipEl = (label, on, fn) => h(`button.fchip${on ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(on), onclick: fn }, label);
  const rerender = () => document.dispatchEvent(new Event('tv:rerender'));
  const top = ranked.filter((r) => r.sc !== null).slice(0, 5);
  return h('section.panel.rank-panel', h('header.panel-head', h('h2', 'Ranking do grupo'), h('span.muted.small', ui.keys.length ? `só ${ui.keys.map((k) => criteria.find((c) => c.key === k).label.toLowerCase()).join(' + ')}` : 'todos os critérios')),
    h('div.fchips', { role: 'group', 'aria-label': 'Critérios do ranking' }, chipEl('Geral', !ui.keys.length, () => { ui.keys = []; rerender(); }), criteria.map((c) => chipEl(c.label, ui.keys.includes(c.key), () => { ui.keys = ui.keys.includes(c.key) ? ui.keys.filter((k) => k !== c.key) : [...ui.keys, c.key]; rerender(); }))),
    top.length ? h('ol.rank', top.map(({ s, sc }, i) => h('li', h('button.rank-row', { type: 'button', onclick: () => openStay(s) }, h('span.rank-n', i + 1), h('span.rank-name', h('strong', s.title), h('small', `${PLATFORM[s.platform]}${perPerson(s) ? ` · ${brlShort(perPerson(s))} por pessoa` : ''} · ${plural(raterCount(s), 'nota', 'notas')}`)), h('span.rank-bar', h('i', { style: { width: `${(sc / 5) * 100}%` } })), h('b.rank-score.num', score(sc))))))
      : empty('Sem notas para esse filtro', 'Quando alguém avaliar, o ranking aparece aqui.'));
}

function filters(st) {
  const rerender = () => document.dispatchEvent(new Event('tv:rerender'));
  return h('div.filters',
    h('label.inline', 'Site', select([['all', 'Todos'], ...Object.entries(PLATFORM)], ui.platform, { onchange: (e) => { ui.platform = e.target.value; rerender(); } })),
    h('label.inline', 'Nota mínima', select([['0', 'Qualquer'], ['3', '3 ou mais'], ['4', '4 ou mais']], String(ui.min), { onchange: (e) => { ui.min = Number(e.target.value); rerender(); } })),
    h('label.inline', 'Ordenar por', select([['score', 'Melhor nota'], ['price', 'Menor preço por pessoa'], ['new', 'Mais recentes']], ui.sort, { onchange: (e) => { ui.sort = e.target.value; rerender(); } })),
    h('label.inline.check', h('input', { type: 'checkbox', checked: ui.discarded, onchange: (e) => { ui.discarded = e.target.checked; rerender(); } }), 'Mostrar descartadas'));
}

function stayCard(st, s, sc, rank) {
  const byId = membersById();
  const raters = Object.keys(s.ratings).map((id) => byId.get(Number(id))).filter(Boolean);
  const mineDone = myRatingCount(s, st.me.id);
  const pp = perPerson(s);
  return h(`article.stay${s.status === 'discarded' ? '.is-discarded' : ''}`, h('button.stay-hit', { type: 'button', onclick: () => openStay(s), 'aria-label': `Abrir ${s.title}` }),
    thumb(s),
    h('div.stay-body', h('div.row.between', h('div.row.wrap', chip(PLATFORM[s.platform], 'neutral'), s.status !== 'review' ? chip(...STATUS[s.status]) : null), h('span.stay-score', h('b.num', score(sc)), h('small', '/5'))),
      h('h3', s.title), s.location ? h('p.muted.small', icon('pin', 13), ' ', s.location) : null,
      h('div.stay-foot', pp ? h('span', h('b', brlShort(pp)), ' por pessoa') : h('span.muted', 'sem preço'), raters.length ? avatarStack(raters, { max: 4, size: 24 }) : h('span.muted.small', 'sem notas'),
        !mineDone ? chip('Falta sua nota', 'warn') : null)));
}

export function staysView(st) {
  const list = st.stays.map((s) => ({ s, sc: stayScore(s, st.criteria, ui.keys) }));
  const ranked = [...list].filter((x) => x.s.status !== 'discarded').sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1));
  let shown = list.filter((x) => (ui.discarded || x.s.status !== 'discarded') && (ui.platform === 'all' || x.s.platform === ui.platform) && (!ui.min || (x.sc !== null && x.sc >= ui.min)));
  if (ui.sort === 'score') shown.sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1));
  else if (ui.sort === 'price') shown.sort((a, b) => (perPerson(a.s) ?? 1e12) - (perPerson(b.s) ?? 1e12));
  else shown.sort((a, b) => b.s.id - a.s.id);
  return h('div.page', h('div.page-head', h('h1', 'Hospedagens'), btn('Adicionar link', { ico: 'plus', onClick: () => openStayForm(st) })),
    st.stays.length ? [rankingPanel(st, ranked), filters(st), shown.length ? h('div.stay-grid', shown.map((x, i) => stayCard(st, x.s, x.sc, i + 1))) : empty('Nada com esses filtros', 'Afrouxe a nota mínima ou o site para ver mais opções.')]
      : empty('Nenhuma hospedagem ainda', 'Cole o link de um Airbnb, Booking ou hotel. Todo mundo avalia por critério e o ranking se monta sozinho.', btn('Adicionar a primeira', { ico: 'plus', onClick: () => openStayForm(st) })));
}

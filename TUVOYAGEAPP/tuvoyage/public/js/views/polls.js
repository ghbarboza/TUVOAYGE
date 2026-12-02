import { h, replace } from '../dom.js';
import { icon } from '../icons.js';
import { act, activeMembers, del, isAdmin, membersById, post, put, store } from '../store.js';
import { avatar, avatarStack, btn, busy, chip, confirmBox, empty, field, input, openSheet, segmented, textarea, toast } from '../ui.js';
import { dateTimeLabel, plural, remaining } from '../format.js';
import { myVotes, pollTotals } from '../model.js';

const seenSent = new Set();
const drafts = new Map(); // escolha ainda não enviada, por enquete

function toLocalInput(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function openPollForm(prefill = {}) {
  const q = input({ type: 'text', value: prefill.question || '', placeholder: 'Ex.: Em que mês a gente viaja?', required: true, maxlength: 160, autofocus: true });
  const desc = textarea({ rows: 2, placeholder: 'Detalhes que ajudem a decidir (opcional)', maxlength: 500 });
  const opts = h('div.stack-sm');
  const addOpt = (v = '') => opts.append(h('div.opt-row', input({ type: 'text', value: v, placeholder: `Opção ${opts.children.length + 1}`, maxlength: 100, 'aria-label': `Opção ${opts.children.length + 1}` }), h('button.icon-btn', { type: 'button', 'aria-label': 'Remover opção', onclick: (e) => { if (opts.children.length > 2) e.currentTarget.parentElement.remove(); } }, icon('x', 18))));
  (prefill.options?.length ? prefill.options : ['', '']).forEach(addOpt);
  let multi = false;
  const when = input({ type: 'datetime-local', required: true, min: toLocalInput(new Date(Date.now() + 6 * 60_000)) });
  const setIn = (h_) => { when.value = toLocalInput(new Date(Date.now() + h_ * 3_600_000)); };
  setIn(48);
  const submit = btn('Criar enquete', { type: 'submit', full: true });
  const sh = openSheet({ title: 'Nova enquete', body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const options = [...opts.querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);
    if (options.length < 2) return toast('Coloque pelo menos 2 opções.', 'error');
    busy(submit, async () => { if (await act(() => post('/api/polls', { question: q.value, description: desc.value, options, multi, deadline: new Date(when.value).toISOString() }), 'Enquete criada. A galera foi avisada.')) sh.close(); });
  } }, field('Pergunta', q), field('Detalhes', desc),
    h('div.field', h('span.field-label', 'Opções'), opts, btn('Adicionar opção', { kind: 'link', size: 'sm', ico: 'plus', onClick: () => addOpt() })),
    h('div.field', h('span.field-label', 'Cada pessoa pode escolher'), segmented([['one', 'Uma opção'], ['many', 'Várias']], 'one', (v) => (multi = v === 'many'))),
    field('Prazo para votar', when), h('div.row.wrap', [['Hoje à noite', 6], ['24 h', 24], ['48 h', 48], ['3 dias', 72], ['1 semana', 168]].map(([l, hrs]) => btn(l, { kind: 'chip', size: 'sm', onClick: () => setIn(hrs) }))),
    submit, h('p.muted.small', 'Quem ainda não viu ou não votou recebe lembretes antes do prazo.')) });
}

function openExtend(p) {
  const when = input({ type: 'datetime-local', required: true, min: toLocalInput(new Date(Date.now() + 6 * 60_000)), value: toLocalInput(new Date(Math.max(Date.parse(p.deadline), Date.now()) + 86_400_000)) });
  const submit = btn('Salvar novo prazo', { type: 'submit', full: true });
  const sh = openSheet({ title: 'Mudar o prazo', body: h('form.stack', { onsubmit: (e) => { e.preventDefault(); busy(submit, async () => { if (await act(() => post(`/api/polls/${p.id}/extend`, { deadline: new Date(when.value).toISOString() }), 'Prazo atualizado')) sh.close(); }); } }, field('Novo prazo', when), submit) });
}

function whoPanel(st, p) {
  const members = activeMembers();
  const row = (m) => {
    const voted = p.votedUserIds.includes(m.id);
    const seen = p.seenUserIds.includes(m.id);
    const [state, text, ico] = voted ? ['voted', 'Votou', 'check'] : seen ? ['seen', 'Viu, não votou', 'eye'] : ['unseen', 'Ainda não viu', 'clock'];
    return h(`li.who.w-${state}`, avatar(m, 30), h('span', h('strong', m.name.split(' ')[0]), h('small', text)), icon(ico, 16));
  };
  const order = { unseen: 0, seen: 1, voted: 2 };
  const sorted = [...members].sort((a, b) => {
    const s = (m) => (p.votedUserIds.includes(m.id) ? 'voted' : p.seenUserIds.includes(m.id) ? 'seen' : 'unseen');
    return order[s(a)] - order[s(b)];
  });
  return h('ul.whos', sorted.map(row));
}

function pollCard(st, p) {
  const byId = membersById();
  const t = pollTotals(p);
  const mine = myVotes(p, st.me.id);
  const draft = drafts.get(p.id) ?? mine;
  const total = Math.max(1, p.options.reduce((a, o) => a + o.voters.length, 0));
  const canManage = p.createdBy === st.me.id || isAdmin();
  const dirty = JSON.stringify([...draft].sort()) !== JSON.stringify([...mine].sort());
  const missing = activeMembers().length - t.voters;
  if (p.open && !seenSent.has(p.id) && !p.seenUserIds.includes(st.me.id)) {
    seenSent.add(p.id);
    post(`/api/polls/${p.id}/view`).catch(() => seenSent.delete(p.id));
  }

  const pick = (id) => {
    let next;
    if (p.multi) next = draft.includes(id) ? draft.filter((x) => x !== id) : [...draft, id];
    else next = draft.includes(id) ? [] : [id];
    drafts.set(p.id, next);
    document.dispatchEvent(new Event('tv:rerender'));
  };
  const submit = btn(mine.length ? 'Atualizar voto' : 'Votar', { size: 'sm', disabled: !dirty || !draft.length, onClick: (e) => busy(e.currentTarget, async () => { if (await act(() => put(`/api/polls/${p.id}/vote`, { optionIds: draft }), 'Voto registrado')) drafts.delete(p.id); }) });
  const winner = !p.open && t.top ? t.leaders : [];

  return h(`article.poll${p.open ? '' : '.is-closed'}`,
    h('header.poll-head', h('div', h('h3', p.question), p.description ? h('p.muted', p.description) : null),
      p.open ? chip(`Encerra em ${remaining(p.deadline)}`, Date.parse(p.deadline) - Date.now() < 86_400_000 ? 'warn' : 'neutral', 'clock') : chip('Encerrada', 'muted')),
    h('p.small.muted', `${p.open ? 'Prazo' : 'Encerrou'}: ${dateTimeLabel(p.closedAt || p.deadline)} · criada por ${byId.get(p.createdBy)?.name.split(' ')[0] || 'alguém'}${p.multi ? ' · pode escolher várias' : ''}`),
    h(`ul.options${p.open ? '' : '.final'}`, p.options.map((o) => {
      const n = o.voters.length;
      const on = p.open && draft.includes(o.id);
      const lead = winner.some((w) => w.id === o.id);
      const voters = o.voters.map((id) => byId.get(id)).filter(Boolean);
      return h('li', h(`button.option${on ? '.on' : ''}${lead ? '.lead' : ''}`, { type: 'button', disabled: !p.open, 'aria-pressed': p.open ? String(on) : null, onclick: () => pick(o.id) },
        h('i.option-fill', { style: { width: `${(n / total) * 100}%` } }),
        h('span.option-mark', on || lead ? icon(lead && !on ? 'trophy' : 'check', 14) : null),
        h('span.option-label', o.label),
        h('span.option-n', voters.length ? avatarStack(voters, { max: 4, size: 22 }) : null, h('b.num', `${Math.round((n / total) * 100)}%`), h('small', plural(n, 'voto', 'votos')))));
    })),
    p.open ? h('div.poll-actions', submit, mine.length && !dirty ? h('span.muted.small', icon('check', 14), ' Seu voto está registrado. Dá para mudar até o prazo.') : null) : (winner.length ? h('p.result', icon('trophy', 18), t.tie ? `Empate: ${winner.map((w) => w.label).join(' e ')}` : `Resultado: ${winner[0].label}`) : h('p.muted', 'Ninguém votou.')),
    h('details.who-box', h('summary', h('span', `${t.voters} de ${activeMembers().length} votaram`), missing > 0 && p.open ? h('small.warn-text', `${plural(missing, 'pessoa falta', 'pessoas faltam')}`) : null), whoPanel(st, p),
      p.open && canManage ? h('div.row.wrap', missing > 0 ? btn('Cobrar quem falta', { kind: 'ghost', size: 'sm', ico: 'bell', onClick: async (e) => { const r = await busy(e.currentTarget, () => act(() => post(`/api/polls/${p.id}/nudge`))); if (r) toast(r.notified ? `Lembrete enviado para ${plural(r.notified, 'pessoa', 'pessoas')}.` : 'Já cobramos todo mundo hoje.', 'info'); } }) : null) : null),
    canManage ? h('footer.poll-foot', p.open ? btn('Encerrar agora', { kind: 'link', size: 'sm', onClick: async () => { if (await confirmBox('Encerrar esta enquete agora?', { confirmLabel: 'Encerrar', detail: 'O resultado vai para todo mundo.' })) act(() => post(`/api/polls/${p.id}/close`), 'Enquete encerrada'); } }) : null,
      btn(p.open ? 'Mudar prazo' : 'Reabrir com novo prazo', { kind: 'link', size: 'sm', onClick: () => openExtend(p) }),
      btn('Apagar', { kind: 'link', size: 'sm', onClick: async () => { if (await confirmBox('Apagar esta enquete?', { confirmLabel: 'Apagar', danger: true })) act(() => del(`/api/polls/${p.id}`), 'Enquete apagada'); } })) : null);
}

export function pollsView(st) {
  const open = st.polls.filter((p) => p.open).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const closed = st.polls.filter((p) => !p.open);
  return h('div.page', h('div.page-head', h('h1', 'Enquetes'), btn('Nova enquete', { ico: 'plus', onClick: () => openPollForm() })),
    open.length ? h('div.poll-grid', open.map((p) => pollCard(st, p))) : empty('Nenhuma enquete aberta', 'Crie uma para o grupo decidir destino, datas, hospedagem ou qualquer coisa.', btn('Criar enquete', { ico: 'plus', onClick: () => openPollForm() })),
    closed.length ? [h('h2.section-title', 'Encerradas'), h('div.poll-grid', closed.map((p) => pollCard(st, p)))] : null);
}

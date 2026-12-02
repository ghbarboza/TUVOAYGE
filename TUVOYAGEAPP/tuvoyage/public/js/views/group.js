import { h, replace } from '../dom.js';
import { icon } from '../icons.js';
import { act, activeMembers, isAdmin, patch, post, put } from '../store.js';
import { avatar, btn, busy, chip, confirmBox, copyText, empty, field, input, openSheet, select, textarea, toast } from '../ui.js';
import { ago, brl, dayLabel, parseMoney, plural, score, todayStr } from '../format.js';
import { myRatingCount } from '../model.js';

const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');

function showCredentials(r, name) {
  const wa = `https://wa.me/?text=${encodeURIComponent(r.invite)}`;
  openSheet({ title: `Acesso de ${name.split(' ')[0]}`, body: h('div.stack',
    h('p', 'Envie esses dados para a pessoa. A senha provisória só aparece agora; no primeiro acesso ela escolhe a própria.'),
    h('pre.invite', r.invite),
    h('div.row.wrap', btn('Copiar convite', { ico: 'copy', onClick: () => copyText(r.invite, 'Convite copiado') }), h('a.btn.btn-ghost', { href: wa, target: '_blank', rel: 'noopener' }, icon('whatsapp', 18), h('span', 'Abrir no WhatsApp')))) });
}

function openAddMember(st) {
  const name = input({ type: 'text', placeholder: 'Nome completo', required: true, autofocus: true, maxlength: 60 });
  const user = input({ type: 'text', placeholder: 'ex.: ana.souza', required: true, autocapitalize: 'none', spellcheck: 'false', maxlength: 30 });
  let touched = false;
  user.addEventListener('input', () => (touched = true));
  name.addEventListener('input', () => { if (!touched) user.value = slug(name.value).split('.').slice(0, 2).join('.'); });
  const phone = input({ type: 'tel', placeholder: 'Opcional' });
  const submit = btn('Cadastrar e gerar acesso', { type: 'submit', full: true });
  const sh = openSheet({ title: 'Cadastrar amigo', body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    busy(submit, async () => { const r = await act(() => post('/api/admin/members', { name: name.value, username: user.value, phone: phone.value })); if (r?.tempPassword) { sh.close(); showCredentials(r, name.value); } });
  } }, h('p.muted', `Vagas: ${activeMembers().length} de ${st.trip.maxMembers} usadas.`), field('Nome', name), field('Usuário de login', user, { hint: 'Letras minúsculas, números, ponto ou hífen.' }), field('Telefone', phone), submit,
    h('p.muted.small', 'O app gera uma senha provisória e uma mensagem pronta para mandar no WhatsApp.')) });
}

function openMember(st, m) {
  const stays = st.stays.filter((s) => s.ratings[m.id] && Object.keys(s.ratings[m.id]).length);
  const sh = openSheet({ title: m.name, body: h('div.stack',
    h('div.row', avatar(m, 56), h('div', h('strong', m.name), h('p.muted.small', `@${m.username}${m.role === 'admin' ? ' · organizador' : ''}`), m.lastSeenAt ? h('p.muted.small', `Visto ${ago(m.lastSeenAt)}`) : h('p.muted.small', 'Ainda não entrou'))),
    h('h3', 'Avaliações de hospedagem'),
    stays.length ? h('ul.theirs', stays.map((s) => { const r = s.ratings[m.id]; const vals = Object.values(r); const avg = vals.reduce((a, b) => a + b, 0) / vals.length; return h('li', h('div.row.between', h('strong', s.title), h('b.num', score(avg))), h('small.muted', st.criteria.filter((c) => r[c.key] !== undefined).map((c) => `${c.label} ${score(r[c.key])}`).join(' · '))); })) : h('p.muted.small', 'Ainda não avaliou nenhuma hospedagem.'),
    isAdmin() && m.id !== st.me.id ? h('div.stack-sm', h('h3', 'Ações do organizador'), h('div.row.wrap',
      btn('Redefinir senha', { kind: 'ghost', size: 'sm', ico: 'key', onClick: async () => { if (await confirmBox(`Redefinir a senha de ${m.name.split(' ')[0]}?`, { confirmLabel: 'Redefinir', detail: 'As sessões abertas dela serão encerradas.' })) { const r = await act(() => post(`/api/admin/members/${m.id}/reset-password`)); if (r?.tempPassword) { sh.close(); showCredentials(r, m.name); } } } }),
      btn(m.role === 'admin' ? 'Tirar de organizador' : 'Tornar organizador', { kind: 'ghost', size: 'sm', onClick: () => act(() => patch(`/api/admin/members/${m.id}`, { role: m.role === 'admin' ? 'member' : 'admin' }), 'Papel atualizado').then(() => sh.close()) }),
      btn(m.active ? 'Remover do grupo' : 'Reativar', { kind: 'ghost', size: 'sm', ico: m.active ? 'trash' : 'check', onClick: async () => { if (!m.active || await confirmBox(`Remover ${m.name.split(' ')[0]} do grupo?`, { confirmLabel: 'Remover', danger: true, detail: 'A pessoa perde o acesso. O histórico de pagamentos continua.' })) act(() => patch(`/api/admin/members/${m.id}`, { active: !m.active }), m.active ? 'Pessoa removida' : 'Pessoa reativada').then(() => sh.close()); } }))) : null) });
}

function membersPanel(st) {
  const active = st.members.filter((m) => m.active);
  const inactive = st.members.filter((m) => !m.active);
  const standing = new Map(st.money.standings.map((s) => [s.userId, s]));
  const row = (m) => { const s = standing.get(m.id); return h('li', h('button.member', { type: 'button', onclick: () => openMember(st, m) }, avatar(m, 44), h('span.member-main', h('strong', m.name), h('small', `@${m.username}`)), h('span.member-tags', m.role === 'admin' ? chip('Organizador', 'sun') : null, isAdmin() && m.mustChange ? chip('Não entrou ainda', 'muted') : null, s?.status === 'late' ? chip('Atrasado', 'danger') : null), icon('right', 18))); };
  return h('section.panel', h('header.panel-head', h('h2', 'Pessoas'), h('span.chip.chip-neutral', `${active.length} de ${st.trip.maxMembers}`), isAdmin() ? btn('Cadastrar amigo', { size: 'sm', ico: 'plus', onClick: () => openAddMember(st) }) : null),
    h('div.meter.meter-sm', h('i.meter-ok', { style: { width: `${(active.length / st.trip.maxMembers) * 100}%` } })),
    h('ul.members', active.map(row)), inactive.length && isAdmin() ? [h('h3.sub', 'Removidos'), h('ul.members.dim', inactive.map(row))] : null);
}

// ---------- ajustes da viagem (organizador) ----------
function installmentsEditor(st) {
  const rows = h('div.stack-sm');
  const addRow = (it = {}) => rows.append(h('div.inst-row', input({ type: 'text', value: it.label || '', placeholder: 'Nome', 'aria-label': 'Nome da parcela', maxlength: 40 }), input({ type: 'date', value: it.dueDate || '', 'aria-label': 'Vencimento' }), input({ type: 'text', inputmode: 'decimal', value: it.amountCents ? String(it.amountCents / 100).replace('.', ',') : '', placeholder: 'R$ por pessoa', 'aria-label': 'Valor por pessoa' }), h('button.icon-btn', { type: 'button', 'aria-label': 'Remover parcela', onclick: (e) => e.currentTarget.parentElement.remove() }, icon('x', 18))));
  st.money.installments.forEach(addRow);
  const total = input({ type: 'text', inputmode: 'decimal', placeholder: 'Total por pessoa (R$)', 'aria-label': 'Total por pessoa' });
  const count = input({ type: 'number', min: 1, max: 24, value: 4, 'aria-label': 'Número de parcelas' });
  const first = input({ type: 'date', value: todayStr(), 'aria-label': 'Primeiro vencimento' });
  const generate = () => {
    const t = parseMoney(total.value); const n = Number(count.value);
    if (!t || !n || !first.value) return toast('Preencha total, número de parcelas e primeiro vencimento.', 'error');
    rows.replaceChildren();
    const each = Math.floor(t / n);
    for (let i = 0; i < n; i++) {
      const d = new Date(`${first.value}T12:00:00`); d.setMonth(d.getMonth() + i);
      addRow({ label: i === 0 ? 'Entrada' : `Parcela ${i + 1}`, dueDate: d.toLocaleDateString('en-CA'), amountCents: i === n - 1 ? t - each * (n - 1) : each });
    }
  };
  const save = btn('Salvar parcelas', { size: 'sm', ico: 'check', onClick: (e) => {
    const items = [...rows.children].map((r) => { const [a, b, c] = r.querySelectorAll('input'); return { label: a.value, dueDate: b.value, amountCents: parseMoney(c.value) }; });
    if (items.some((i) => !i.label || !i.dueDate || !i.amountCents)) return toast('Preencha nome, data e valor de todas as parcelas.', 'error');
    busy(e.currentTarget, () => act(() => put('/api/trip/installments', { items }), 'Parcelas salvas'));
  } });
  return h('div.stack', h('p.muted.small', 'As parcelas definem quem está em dia e quando os lembretes de pagamento são enviados. A meta por pessoa passa a ser a soma delas.'),
    h('div.gen', h('strong.small', 'Gerar automaticamente'), h('div.grid3', total, count, first), btn('Gerar parcelas', { kind: 'ghost', size: 'sm', onClick: generate })),
    rows, h('div.row.between', btn('Adicionar parcela', { kind: 'link', size: 'sm', ico: 'plus', onClick: () => addRow() }), save));
}

function settingsPanel(st) {
  const t = st.trip;
  const name = input({ type: 'text', value: t.name, maxlength: 60, required: true });
  const start = input({ type: 'date', value: t.start });
  const end = input({ type: 'date', value: t.end });
  const origin = input({ type: 'text', value: t.originIata, maxlength: 3, style: { textTransform: 'uppercase' } });
  const max = input({ type: 'number', min: 2, max: 50, value: t.maxMembers });
  const pix = input({ type: 'text', value: t.pixKey, placeholder: 'CPF, CNPJ, e-mail, telefone ou chave aleatória', spellcheck: 'false' });
  const pixName = input({ type: 'text', value: t.pixName, placeholder: 'Quem recebe' });
  const goal = input({ type: 'text', inputmode: 'decimal', value: t.goalCents ? String(t.goalCents / 100).replace('.', ',') : '', placeholder: 'Se não usar parcelas' });
  const note = textarea({ rows: 2, maxlength: 400, placeholder: 'Aparece no painel do início' });
  note.value = t.note || '';
  const submit = btn('Salvar ajustes', { type: 'submit' });
  return h('section.panel.panel-wide', h('header.panel-head', h('h2', 'Ajustes da viagem')),
    h('form.stack', { onsubmit: (e) => { e.preventDefault(); busy(submit, () => act(() => put('/api/trip', { trip_name: name.value, trip_start: start.value, trip_end: end.value, origin_iata: origin.value, max_members: Number(max.value), pix_key: pix.value, pix_name: pixName.value, goal_cents: parseMoney(goal.value) ?? 0, group_note: note.value }), 'Ajustes salvos')); } },
      h('div.grid2', field('Nome da viagem', name), field('Aeroporto de saída', origin, { hint: 'Código de 3 letras. Usado nas estimativas de passagem.' })),
      h('div.grid3', field('Ida', start), field('Volta', end), field('Máximo de pessoas', max)),
      h('div.grid2', field('Chave Pix do grupo', pix, { hint: 'Os comprovantes são conferidos contra essa chave.' }), field('Nome de quem recebe', pixName)),
      field('Meta por pessoa (R$)', goal), field('Recado para o grupo', note), h('div.row.end', submit)),
    h('details.fold', h('summary', 'Parcelas e vencimentos'), installmentsEditor(st)));
}

export function groupView(st) {
  return h('div.page', h('div.page-head', h('h1', 'Grupo')), h('div.two-col', membersPanel(st), isAdmin() ? settingsPanel(st) : h('section.panel', h('header.panel-head', h('h2', 'Sobre a viagem')), h('dl.facts', h('div', h('dt', 'Saída'), h('dd', st.trip.originIata)), st.trip.start ? h('div', h('dt', 'Ida'), h('dd', dayLabel(st.trip.start, { day: 'numeric', month: 'long', year: 'numeric' }))) : null, st.trip.end ? h('div', h('dt', 'Volta'), h('dd', dayLabel(st.trip.end, { day: 'numeric', month: 'long', year: 'numeric' }))) : null, h('div', h('dt', 'Meta por pessoa'), h('dd', st.money.perPersonGoalCents ? brl(st.money.perPersonGoalCents) : 'a definir'))), st.trip.note ? h('p.note', st.trip.note) : null)));
}

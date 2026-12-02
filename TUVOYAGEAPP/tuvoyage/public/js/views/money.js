import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, isAdmin, membersById, post, del, activeMembers } from '../store.js';
import { avatar, btn, busy, chip, confirmBox, copyText, empty, field, input, openSheet, readAsDataURL, resizeImage, select, textarea, toast } from '../ui.js';
import { brl, brlShort, dayLabel, daysUntil, parseMoney, plural, todayStr } from '../format.js';
import { sparkline } from '../charts.js';

const FLAG_TEXT = {
  key_mismatch: 'a chave Pix do comprovante é diferente da chave do grupo',
  date_mismatch: 'a data não bate com a data dentro do ID da transação',
  no_proof: 'sem arquivo de comprovante',
  payer_mismatch: 'o nome no comprovante não parece ser o seu',
  high_amount: 'valor alto: sempre passa por revisão',
  no_group_key: 'o grupo ainda não tem chave Pix cadastrada',
  manual: 'lançado pelo organizador',
};

// Espelho das regras do servidor (para dar retorno enquanto a pessoa digita).
export const normKey = (k) => {
  const s = String(k || '').trim();
  if (s.includes('@')) return s.toLowerCase();
  const d = s.replace(/[\s().\-/+]/g, '');
  return /^\d+$/.test(d) ? d.replace(/^55(?=\d{11}$)/, '') : s.replace(/-/g, '').toLowerCase();
};
export function parseE2E(raw) {
  const m = /^([ED])(\d{8})(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})([A-Za-z0-9]{11})$/.exec(String(raw || '').trim());
  if (!m) return null;
  const date = `${m[3]}-${m[4]}-${m[5]}`;
  const t = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date || +m[6] > 23 || +m[7] > 59 ? null : { date };
}
const dayDiff = (a, b) => Math.abs(Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000));

function statusChip(p) {
  if (p.status === 'confirmed') return chip(p.auto ? 'Confirmado automaticamente' : 'Confirmado', 'ok', 'check');
  if (p.status === 'pending') return chip('Em conferência', 'warn', 'clock');
  return chip('Recusado', 'danger', 'x');
}

// ---------- enviar comprovante ----------
export function openReceiptSheet(st) {
  const me = st.me;
  let proof = null;
  const amount = input({ type: 'text', inputmode: 'decimal', placeholder: '0,00', required: true, autofocus: true });
  const date = input({ type: 'date', value: todayStr(), max: todayStr(), required: true });
  const txid = textarea({ rows: 2, placeholder: 'Ex.: E00360305202610141530AbCdEfGh123', spellcheck: 'false', autocapitalize: 'none', class: 'mono' });
  const key = input({ type: 'text', placeholder: 'Chave Pix do recebedor, como aparece no comprovante', spellcheck: 'false' });
  const payer = input({ type: 'text', value: me.name });
  const note = input({ type: 'text', placeholder: 'Opcional. Ex.: parcela 2' });
  const fileInfo = h('span.file-name', 'Nenhum arquivo escolhido');
  const file = h('input', { type: 'file', accept: 'image/*,application/pdf', hidden: true, onchange: async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      if (f.type === 'application/pdf') { if (f.size > 3_000_000) throw new Error('O PDF passa de 3 MB.'); proof = await readAsDataURL(f); }
      else proof = await resizeImage(f, { max: 1600, quality: 0.8 });
      fileInfo.textContent = f.name;
    } catch (e) { proof = null; fileInfo.textContent = 'Nenhum arquivo escolhido'; toast(e.message, 'error'); }
    paint();
  } });
  const checks = h('ul.checks', { 'aria-live': 'polite' });
  const paint = () => {
    const e = parseE2E(txid.value);
    const rows = [];
    rows.push(!txid.value.trim() ? ['idle', 'Cole o ID da transação (E2E) do comprovante'] : e ? ['ok', 'ID da transação válido'] : ['bad', 'ID inválido: tem 32 caracteres e começa com E']);
    if (e && date.value) rows.push(dayDiff(e.date, date.value) <= 1 ? ['ok', 'A data confere com a do ID'] : ['warn', 'A data não bate com o ID: vai para conferência']);
    rows.push(!key.value.trim() ? ['idle', 'Informe a chave Pix que aparece no comprovante'] : st.trip.pixKey && normKey(key.value) === normKey(st.trip.pixKey) ? ['ok', 'A chave confere com a do grupo'] : ['warn', 'A chave é diferente da do grupo: vai para conferência']);
    rows.push(proof ? ['ok', 'Comprovante anexado'] : ['warn', 'Anexe o print ou PDF do comprovante']);
    checks.replaceChildren(...rows.map(([k, t]) => h(`li.c-${k}`, icon(k === 'ok' ? 'check' : k === 'idle' ? 'clock' : 'alert', 16), t)));
  };
  for (const el of [txid, date, key]) el.addEventListener('input', paint);
  paint();
  const submit = btn('Enviar comprovante', { type: 'submit', full: true });
  const body = h('form.stack', { onsubmit: (ev) => {
    ev.preventDefault();
    const cents = parseMoney(amount.value);
    if (!cents) return toast('Informe o valor pago.', 'error');
    busy(submit, async () => {
      const r = await act(() => post('/api/payments', { amountCents: cents, paidOn: date.value, txid: txid.value.trim(), destKey: key.value, payerName: payer.value, note: note.value, proof }));
      if (r) {
        sh.close();
        toast(r.auto ? 'Pagamento confirmado. O saldo já foi atualizado.' : 'Enviado. O organizador vai conferir.', r.auto ? 'ok' : 'info');
      }
    });
  } },
    h('div.pix-box', h('div', h('small', 'Pague para a chave do grupo'), h('strong.mono', st.trip.pixKey || 'O organizador ainda não cadastrou a chave'), st.trip.pixName ? h('small', st.trip.pixName) : null), st.trip.pixKey ? btn('Copiar', { kind: 'ghost', size: 'sm', ico: 'copy', onClick: () => copyText(st.trip.pixKey, 'Chave Pix copiada') }) : null),
    h('div.grid2', field('Valor pago (R$)', amount), field('Data do pagamento', date)),
    field('ID da transação (E2E)', txid, { hint: 'No comprovante do banco, procure "ID da transação" ou "Código de autenticação".' }),
    field('Chave Pix do recebedor', key), field('Nome no comprovante', payer), field('Observação', note),
    h('div.field', h('span.field-label', 'Comprovante'), h('div.file-row', btn('Escolher arquivo', { kind: 'ghost', size: 'sm', ico: 'upload', onClick: () => file.click() }), fileInfo), file),
    checks, submit,
    h('p.muted.small', 'Quando tudo confere, o pagamento é confirmado na hora e o saldo atualiza para todo mundo. Se algo não bater, o organizador confere manualmente.'));
  const sh = openSheet({ title: 'Enviar comprovante Pix', body });
  return sh;
}

function openManualPayment() {
  const who = select(activeMembers().map((m) => [String(m.id), m.name]), undefined);
  const amount = input({ type: 'text', inputmode: 'decimal', placeholder: '0,00', required: true });
  const date = input({ type: 'date', value: todayStr(), max: todayStr() });
  const note = input({ type: 'text', placeholder: 'Ex.: pagou em dinheiro' });
  const submit = btn('Lançar pagamento', { type: 'submit', full: true });
  const sh = openSheet({ title: 'Lançar pagamento de alguém', body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const cents = parseMoney(amount.value);
    if (!cents) return toast('Informe o valor.', 'error');
    busy(submit, async () => { if (await act(() => post('/api/payments', { userId: Number(who.value), amountCents: cents, paidOn: date.value, note: note.value }), 'Pagamento lançado')) sh.close(); });
  } }, field('Quem pagou', who), h('div.grid2', field('Valor (R$)', amount), field('Data', date)), field('Observação', note), submit, h('p.muted.small', 'Use para dinheiro em mãos ou Pix que você já conferiu no extrato. Entra confirmado.')) });
}

function openExpense() {
  const desc = input({ type: 'text', placeholder: 'Ex.: Sinal da casa', required: true, autofocus: true });
  const amount = input({ type: 'text', inputmode: 'decimal', placeholder: '0,00', required: true });
  const date = input({ type: 'date', value: todayStr() });
  const cat = select([['hospedagem', 'Hospedagem'], ['passagens', 'Passagens'], ['transporte', 'Transporte'], ['alimentacao', 'Alimentação'], ['passeios', 'Passeios'], ['outros', 'Outros']], 'hospedagem');
  const submit = btn('Registrar despesa', { type: 'submit', full: true });
  const sh = openSheet({ title: 'Registrar despesa do grupo', body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const cents = parseMoney(amount.value);
    if (!cents) return toast('Informe o valor.', 'error');
    busy(submit, async () => { if (await act(() => post('/api/expenses', { description: desc.value, amountCents: cents, spentOn: date.value, category: cat.value }), 'Despesa registrada')) sh.close(); });
  } }, field('O que foi pago', desc), h('div.grid2', field('Valor (R$)', amount), field('Data', date)), field('Categoria', cat), submit) });
}

// ---------- tela ----------
function header(st) {
  const m = st.money;
  const goal = m.groupGoalCents;
  const conf = goal ? Math.min(100, (m.confirmedCents / goal) * 100) : 0;
  const pend = goal ? Math.min(100 - conf, (m.pendingCents / goal) * 100) : 0;
  return h('section.cash-hero',
    h('div.cash-main',
      h('span.cash-label', 'Saldo do grupo'),
      h('strong.cash-big.num', brl(m.balanceCents)),
      h('p.cash-sub', `${brl(m.confirmedCents)} recebidos − ${brl(m.spentCents)} gastos`),
      m.series.length > 1 ? sparkline(m.series.map((s) => s.balanceCents), { label: 'Evolução do saldo', color: 'var(--ink)' }) : null),
    h('div.cash-side',
      goal ? h('div', h('div.meter.meter-lg', h('i.meter-ok', { style: { width: `${conf}%` } }), h('i.meter-wait', { style: { width: `${pend}%` } })),
        h('p.meter-caption', h('b', `${Math.round(conf)}%`), ` da meta de ${brlShort(goal)}`, m.pendingCents ? h('span.muted', ` · ${brl(m.pendingCents)} em conferência`) : null)) : h('p.muted', 'Defina a meta por pessoa em Grupo para acompanhar o progresso.'),
      h('div.row.wrap', btn('Enviar comprovante Pix', { ico: 'upload', onClick: () => openReceiptSheet(st) }))));
}

function pixCard(st) {
  return h('section.panel', h('header.panel-head', h('h2', 'Como pagar')),
    st.trip.pixKey ? h('div.pix-box', h('div', h('small', 'Chave Pix do grupo'), h('strong.mono', st.trip.pixKey), st.trip.pixName ? h('small', st.trip.pixName) : null), btn('Copiar chave', { kind: 'ghost', size: 'sm', ico: 'copy', onClick: () => copyText(st.trip.pixKey, 'Chave Pix copiada') })) : empty('Chave Pix não cadastrada', isAdmin() ? 'Cadastre em Grupo, nos ajustes da viagem.' : 'O organizador ainda vai cadastrar.'),
    h('ol.howto', h('li', 'Faça o Pix pelo seu banco.'), h('li', 'Abra o comprovante e copie o ID da transação.'), h('li', 'Toque em "Enviar comprovante Pix" e confira os dados.')));
}

function mySchedule(st) {
  const m = st.money;
  const mine = m.standings.find((s) => s.userId === st.me.id);
  if (!m.installments.length) return h('section.panel', h('header.panel-head', h('h2', 'Minhas parcelas')), empty('Sem parcelas cadastradas', m.perPersonGoalCents ? `A meta é ${brl(m.perPersonGoalCents)} por pessoa, sem datas fixas.` : 'O organizador ainda não definiu o valor por pessoa.'));
  let cum = 0;
  return h('section.panel', h('header.panel-head', h('h2', 'Minhas parcelas'), chip(`${brl(mine?.paidCents || 0)} de ${brl(m.perPersonGoalCents)}`, 'neutral')),
    h('ol.timeline', m.installments.map((it) => {
      cum += it.amountCents;
      const paid = (mine?.paidCents || 0) >= cum;
      const d = daysUntil(it.dueDate);
      const state = paid ? 'done' : d < 0 ? 'late' : 'next';
      return h(`li.tl.tl-${state}`, h('span.tl-dot', paid ? icon('check', 14) : null), h('div', h('strong', it.label), h('small', `${brl(it.amountCents)} · ${dayLabel(it.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })}`)),
        h('span.tl-state', paid ? 'Pago' : d < 0 ? `Atrasada há ${plural(-d, 'dia', 'dias')}` : d === 0 ? 'Vence hoje' : `Em ${plural(d, 'dia', 'dias')}`));
    })));
}

function peopleCard(st) {
  const byId = membersById();
  const m = st.money;
  const late = m.standings.filter((s) => s.status === 'late').length;
  const tone = { late: ['Atrasado', 'danger'], ok: ['Em dia', 'ok'], done: ['Quitado', 'ok'], none: ['Sem parcelas', 'neutral'] };
  return h('section.panel', h('header.panel-head', h('h2', 'Quem está em dia'),
    isAdmin() ? h('div.row', late ? btn('Cobrar atrasados', { kind: 'ghost', size: 'sm', ico: 'bell', onClick: async (e) => { const r = await busy(e.currentTarget, () => act(() => post('/api/admin/nudge-payments'))); if (r) toast(r.notified ? `Lembrete enviado para ${plural(r.notified, 'pessoa', 'pessoas')}.` : 'Todos os atrasados já foram avisados hoje.', 'info'); } }) : null, btn('Lançar pagamento', { kind: 'ghost', size: 'sm', ico: 'plus', onClick: openManualPayment })) : null),
    h('ul.people', m.standings.map((s) => {
      const mm = byId.get(s.userId);
      const pct = s.goalCents ? Math.min(100, (s.paidCents / s.goalCents) * 100) : 0;
      return h('li.person', avatar(mm, 36), h('div.person-main', h('strong', mm?.name), h('div.meter.meter-sm', h(`i.meter-${s.status === 'late' ? 'late' : 'ok'}`, { style: { width: `${pct}%` } })), h('small', `${brl(s.paidCents)} de ${brl(s.goalCents)}`, s.late ? ` · ${plural(s.late.daysLate, 'dia', 'dias')} de atraso` : '')), chip(tone[s.status][0], tone[s.status][1]));
    })));
}

function paymentsCard(st) {
  const byId = membersById();
  const list = st.money.payments;
  const admin = isAdmin();
  return h('section.panel.panel-wide', h('header.panel-head', h('h2', 'Pagamentos recebidos'), chip(String(list.length), 'neutral')),
    list.length ? h('ul.ledger', list.map((p) => {
      const u = byId.get(p.userId);
      return h('li.ledger-row', avatar(u, 34), h('div.ledger-main', h('strong', u?.name), h('small', `${dayLabel(p.paidOn, { day: 'numeric', month: 'short', year: 'numeric' })}${p.note ? ` · ${p.note}` : ''}`),
        p.status === 'pending' && p.flags.length ? h('small.flags', icon('alert', 14), 'Conferir: ' + p.flags.map((f) => FLAG_TEXT[f]).filter(Boolean).join('; ')) : null,
        p.status === 'rejected' && p.rejectReason ? h('small.flags.bad', `Motivo: ${p.rejectReason}`) : null),
        h('div.ledger-side', h('strong.num', brl(p.amountCents)), statusChip(p),
          h('div.row.end.wrap',
            p.proofUrl ? h('a.link-btn', { href: p.proofUrl, target: '_blank', rel: 'noopener' }, icon('file', 14), 'Comprovante') : null,
            admin && p.status === 'pending' ? [btn('Confirmar', { size: 'sm', onClick: () => act(() => post(`/api/payments/${p.id}/review`, { action: 'confirm' }), 'Pagamento confirmado') }), btn('Recusar', { kind: 'ghost', size: 'sm', onClick: () => rejectPayment(p) })] : null,
            (admin || (p.userId === st.me.id && p.status !== 'confirmed')) ? h('button.link-btn.danger', { type: 'button', onclick: async () => { if (await confirmBox('Apagar este lançamento?', { confirmLabel: 'Apagar', danger: true, detail: p.status === 'confirmed' ? 'O valor sai do saldo do grupo.' : undefined })) act(() => del(`/api/payments/${p.id}`), 'Lançamento apagado'); } }, icon('trash', 14), 'Apagar') : null)));
    })) : empty('Nenhum pagamento ainda', 'Quando alguém enviar um comprovante, ele aparece aqui.'));
}

function rejectPayment(p) {
  const reason = input({ type: 'text', placeholder: 'Ex.: valor diferente do comprovante', required: true, autofocus: true });
  const submit = btn('Recusar comprovante', { type: 'submit', kind: 'danger', full: true });
  const sh = openSheet({ title: 'Recusar comprovante', body: h('form.stack', { onsubmit: (e) => { e.preventDefault(); busy(submit, async () => { if (await act(() => post(`/api/payments/${p.id}/review`, { action: 'reject', reason: reason.value }), 'Comprovante recusado')) sh.close(); }); } }, field('Motivo (a pessoa vai ler)', reason), submit) });
}

function expensesCard(st) {
  const list = st.money.expenses;
  return h('section.panel.panel-wide', h('header.panel-head', h('h2', 'Gastos do grupo'), isAdmin() ? btn('Registrar despesa', { kind: 'ghost', size: 'sm', ico: 'plus', onClick: openExpense }) : null),
    list.length ? h('ul.ledger', list.map((e) => h('li.ledger-row', h('span.cat', icon('wallet', 18)), h('div.ledger-main', h('strong', e.description), h('small', `${dayLabel(e.spentOn, { day: 'numeric', month: 'short', year: 'numeric' })} · ${e.category}`)), h('div.ledger-side', h('strong.num.neg', `− ${brl(e.amountCents)}`), isAdmin() ? h('button.link-btn.danger', { type: 'button', onclick: async () => { if (await confirmBox('Apagar esta despesa?', { confirmLabel: 'Apagar', danger: true })) act(() => del(`/api/expenses/${e.id}`), 'Despesa apagada'); } }, icon('trash', 14), 'Apagar') : null))))
      : empty('Nenhuma despesa registrada', isAdmin() ? 'Registre o que for pago com o dinheiro do grupo: sinal da casa, passagens, etc.' : 'Os gastos feitos com o dinheiro do grupo aparecem aqui.'));
}

export function moneyView(st) {
  return h('div.page', h('div.page-head', h('h1', 'Saldo')), header(st),
    h('div.two-col', h('div.col-stack', mySchedule(st), peopleCard(st)), h('div.col-stack', pixCard(st))),
    paymentsCard(st), expensesCard(st));
}

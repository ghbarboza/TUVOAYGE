// Saldo do grupo: comprovantes Pix, conferência automática, parcelas, despesas e situação de cada pessoa.
import { needAdmin, needUser } from '../auth.js';
import { all, get, getSettings, insert, run, tx } from '../db.js';
import { HttpError, bad } from '../http.js';
import { fileInfo, removeFile, saveDataUrl } from '../files.js';
import { adminIds, changed, logActivity, notify } from '../notify.js';
import { daysBetween, isDateStr, nowIso, todayStr } from '../util/time.js';
import { int, oneOf, text } from '../util/validate.js';

const EXPENSE_CATEGORIES = ['hospedagem', 'passagens', 'transporte', 'alimentacao', 'passeios', 'outros'];
export const AUTO_CONFIRM_LIMIT_CENTS = 5_000_000; // acima de R$ 50 mil sempre passa por revisão

async function readJson(ctx, limit) {
  const buf = await ctx.raw(limit);
  try {
    const v = JSON.parse(buf.toString('utf8'));
    if (!v || typeof v !== 'object') throw new Error();
    return v;
  } catch {
    throw bad('JSON inválido.');
  }
}

const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Normaliza chaves Pix para comparar: e-mail em minúsculas; CPF/CNPJ/telefone só dígitos; aleatória sem hífens. */
export function normalizePixKey(k) {
  const s = String(k || '').trim();
  if (s.includes('@')) return s.toLowerCase();
  const digits = s.replace(/[\s().\-/+]/g, '');
  if (/^\d+$/.test(digits)) return digits.replace(/^55(?=\d{11}$)/, '');
  return s.replace(/-/g, '').toLowerCase();
}

/**
 * Lê o ID da transação Pix (E2E ID): E/D + ISPB(8) + data/hora UTC AAAAMMDDhhmm(12) + 11 alfanuméricos = 32 caracteres.
 * Devolve { ok, date } ou { ok:false, reason }.
 */
export function parseE2E(raw) {
  const id = String(raw || '').trim();
  const m = /^([ED])(\d{8})(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})([A-Za-z0-9]{11})$/.exec(id);
  if (!m) return { ok: false, reason: 'O ID da transação (E2E) tem 32 caracteres e começa com E. Copie direto do comprovante.' };
  const [, , , y, mo, d, hh, mi] = m;
  const date = `${y}-${mo}-${d}`;
  if (!isDateStr(date) || Number(hh) > 23 || Number(mi) > 59) return { ok: false, reason: 'A data dentro do ID da transação é inválida. Confira se copiou tudo.' };
  return { ok: true, id, date };
}

/** Confere o comprovante. Devolve { flags, hard } — se flags vazio, a confirmação é automática. */
export function checkReceipt({ amount, paidOn, txid, destKey, payerName, hasProof }, user, settings) {
  const flags = [];
  const e2e = parseE2E(txid);
  if (!e2e.ok) throw bad(e2e.reason, 'bad_txid');
  if (!isDateStr(paidOn)) throw bad('Informe a data do pagamento.');
  const today = todayStr();
  if (paidOn > today) throw bad('A data do pagamento não pode ser no futuro.');
  if (daysBetween(paidOn, today) > 180) throw bad('Comprovante com mais de 180 dias. Fale com o organizador.');
  if (!settings.pix_key) flags.push('no_group_key');
  else if (normalizePixKey(destKey) !== normalizePixKey(settings.pix_key)) flags.push('key_mismatch');
  if (Math.abs(daysBetween(e2e.date, paidOn)) > 1) flags.push('date_mismatch');
  if (!hasProof) flags.push('no_proof');
  if (amount > AUTO_CONFIRM_LIMIT_CENTS) flags.push('high_amount');
  if (payerName) {
    const first = strip(user.name).split(/\s+/)[0];
    if (!strip(payerName).split(/\s+/).includes(first)) flags.push('payer_mismatch');
  }
  return { flags, txid: e2e.id };
}

function installmentsOf() {
  return all('SELECT id, label, due_date, amount_cents FROM installments ORDER BY due_date, id');
}

/** Situação de uma pessoa frente ao cronograma de parcelas. */
export function standing(paid, installments, goalCents, today = todayStr()) {
  let cum = 0;
  let dueNow = 0;
  let late = null;
  let next = null;
  for (const it of installments) {
    cum += it.amount_cents;
    if (it.due_date <= today) dueNow = cum;
    if (paid >= cum) continue;
    if (it.due_date <= today) late ||= { label: it.label, dueDate: it.due_date, daysLate: daysBetween(it.due_date, today), id: it.id };
    else next ||= { id: it.id, label: it.label, dueDate: it.due_date, daysUntil: daysBetween(today, it.due_date), remainingCents: cum - paid, amountCents: it.amount_cents };
  }
  const owed = Math.max(0, dueNow - paid);
  let status = 'none';
  if (installments.length) status = late ? 'late' : paid >= cum ? 'done' : 'ok';
  else if (goalCents > 0) status = paid >= goalCents ? 'done' : 'ok';
  return { paidCents: paid, owedCents: owed, status, late, next, goalCents };
}

export function moneyOverview(viewer) {
  const s = getSettings();
  const inst = installmentsOf();
  const members = all('SELECT id FROM users WHERE active = 1');
  const goal = inst.length ? inst.reduce((a, i) => a + i.amount_cents, 0) : Number(s.goal_cents);
  const paidBy = new Map(all("SELECT user_id, SUM(amount_cents) t FROM payments WHERE status = 'confirmed' GROUP BY user_id").map((r) => [r.user_id, r.t]));
  const confirmed = get("SELECT COALESCE(SUM(amount_cents),0) t FROM payments WHERE status = 'confirmed'").t;
  const pending = get("SELECT COALESCE(SUM(amount_cents),0) t FROM payments WHERE status = 'pending'").t;
  const spent = get('SELECT COALESCE(SUM(amount_cents),0) t FROM expenses').t;

  const payments = all('SELECT * FROM payments ORDER BY paid_on DESC, id DESC LIMIT 300').map((p) => {
    const mine = viewer && (viewer.role === 'admin' || viewer.id === p.user_id);
    return {
      id: p.id, userId: p.user_id, amountCents: p.amount_cents, paidOn: p.paid_on, status: p.status, createdAt: p.created_at,
      flags: p.flags ? JSON.parse(p.flags) : [], rejectReason: p.reject_reason, auto: !!p.reviewed_at && !p.reviewed_by,
      hasProof: !!p.proof_file,
      ...(mine ? { txid: p.txid, payerName: p.payer_name, note: p.note, proofUrl: p.proof_file ? `/api/files/proof/${p.id}` : null } : {}),
    };
  });

  const events = [
    ...all("SELECT paid_on d, amount_cents a FROM payments WHERE status = 'confirmed'").map((r) => ({ d: r.d, a: r.a })),
    ...all('SELECT spent_on d, amount_cents a FROM expenses').map((r) => ({ d: r.d, a: -r.a })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  const series = [];
  let run_ = 0;
  for (const e of events) {
    run_ += e.a;
    if (series.length && series[series.length - 1].date === e.d) series[series.length - 1].balanceCents = run_;
    else series.push({ date: e.d, balanceCents: run_ });
  }

  return {
    pixKey: s.pix_key, pixName: s.pix_name,
    perPersonGoalCents: goal, groupGoalCents: goal * members.length,
    confirmedCents: confirmed, pendingCents: pending, spentCents: spent, balanceCents: confirmed - spent,
    installments: inst.map((i) => ({ id: i.id, label: i.label, dueDate: i.due_date, amountCents: i.amount_cents })),
    standings: members.map((m) => ({ userId: m.id, ...standing(paidBy.get(m.id) || 0, inst, goal) })),
    payments, series: series.slice(-120),
    expenses: all('SELECT * FROM expenses ORDER BY spent_on DESC, id DESC LIMIT 200').map((e) => ({
      id: e.id, description: e.description, amountCents: e.amount_cents, spentOn: e.spent_on, category: e.category, createdBy: e.created_by,
    })),
  };
}

const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function register(r) {
  r.post('/api/payments', needUser, async (ctx) => {
    const b = await readJson(ctx, 6_000_000);
    const s = getSettings();
    const forOther = b.userId && Number(b.userId) !== ctx.user.id;
    if (forOther && ctx.user.role !== 'admin') throw new HttpError(403, 'Só o organizador lança pagamento por outra pessoa.', 'forbidden');
    const payer = forOther ? get('SELECT * FROM users WHERE id = ? AND active = 1', Number(b.userId)) : ctx.user;
    if (!payer) throw bad('Pessoa não encontrada.');
    const amount = int(b.amountCents, 'Valor', { min: 100, max: 1e9 });
    const paidOn = String(b.paidOn || '');
    const note = text(b.note, 'Observação', { max: 200, optional: true });

    let proof = null;
    if (b.proof) proof = saveDataUrl(b.proof, { allow: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], maxBytes: 4_500_000, label: 'Comprovante' });
    try {
      let status, flags, txid = null, auto = false;
      if (forOther && !b.txid) {
        // Lançamento manual do organizador (ex.: dinheiro em mãos): confirma direto.
        if (!isDateStr(paidOn)) throw bad('Informe a data do pagamento.');
        status = 'confirmed'; flags = ['manual'];
      } else {
        const chk = checkReceipt({ amount, paidOn, txid: b.txid, destKey: b.destKey, payerName: b.payerName, hasProof: !!proof }, payer, s);
        txid = chk.txid;
        flags = chk.flags;
        auto = flags.length === 0;
        status = auto || (forOther && ctx.user.role === 'admin') ? 'confirmed' : 'pending';
      }
      const id = tx(() => {
        if (txid && get("SELECT 1 x FROM payments WHERE txid = ? AND status <> 'rejected'", txid))
          throw new HttpError(409, 'Esse comprovante já foi enviado. Cada transação Pix só vale uma vez.', 'duplicate_txid');
        return insert(
          `INSERT INTO payments(user_id, amount_cents, paid_on, txid, payer_name, note, proof_file, status, flags, created_at, reviewed_by, reviewed_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
          payer.id, amount, paidOn, txid, text(b.payerName, 'Nome no comprovante', { max: 80, optional: true }), note, proof, status,
          JSON.stringify(flags), nowIso(), forOther ? ctx.user.id : null, status === 'confirmed' ? nowIso() : null,
        );
      });
      if (status === 'confirmed') logActivity(payer.id, 'payment', `pagou ${money(amount)}`, '#/saldo');
      else {
        for (const a of adminIds())
          notify(a, { kind: 'payment', title: 'Comprovante para conferir', body: `${payer.name} enviou ${money(amount)}.`, link: '#/saldo', dedupeKey: `pay-review:${id}` });
        logActivity(payer.id, 'payment', `enviou um comprovante de ${money(amount)} para conferência`, '#/saldo');
      }
      if (forOther && payer.id !== ctx.user.id)
        notify(payer.id, { kind: 'payment', title: 'Pagamento registrado', body: `O organizador lançou ${money(amount)} na sua conta.`, link: '#/saldo' });
      changed('money');
      return { id, status, flags, auto };
    } catch (e) {
      removeFile(proof);
      throw e;
    }
  });

  r.post('/api/payments/:id/review', needAdmin, async (ctx) => {
    const b = await ctx.json();
    const p = get('SELECT * FROM payments WHERE id = ?', Number(ctx.params.id));
    if (!p) throw new HttpError(404, 'Pagamento não encontrado.');
    const action = oneOf(b.action, 'Ação', ['confirm', 'reject']);
    if (action === 'confirm') {
      run("UPDATE payments SET status = 'confirmed', reject_reason = NULL, reviewed_by = ?, reviewed_at = ? WHERE id = ?", ctx.user.id, nowIso(), p.id);
      notify(p.user_id, { kind: 'payment', title: 'Pagamento confirmado', body: `Seu Pix de ${money(p.amount_cents)} foi confirmado.`, link: '#/saldo' });
      logActivity(p.user_id, 'payment', `teve o pagamento de ${money(p.amount_cents)} confirmado`, '#/saldo');
    } else {
      const reason = text(b.reason, 'Motivo', { max: 200 });
      run("UPDATE payments SET status = 'rejected', reject_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?", reason, ctx.user.id, nowIso(), p.id);
      notify(p.user_id, { kind: 'payment', title: 'Comprovante recusado', body: `${money(p.amount_cents)}: ${reason}`, link: '#/saldo' });
    }
    changed('money');
  });

  r.delete('/api/payments/:id', needUser, async (ctx) => {
    const p = get('SELECT * FROM payments WHERE id = ?', Number(ctx.params.id));
    if (!p) throw new HttpError(404, 'Pagamento não encontrado.');
    const own = p.user_id === ctx.user.id && p.status !== 'confirmed';
    if (!own && ctx.user.role !== 'admin') throw new HttpError(403, 'Você só pode apagar comprovantes seus que ainda não foram confirmados.', 'forbidden');
    run('DELETE FROM payments WHERE id = ?', p.id);
    removeFile(p.proof_file);
    changed('money');
  });

  r.get('/api/files/proof/:id', needUser, async (ctx) => {
    const p = get('SELECT user_id, proof_file FROM payments WHERE id = ?', Number(ctx.params.id));
    if (!p || (p.user_id !== ctx.user.id && ctx.user.role !== 'admin')) throw new HttpError(404, 'Arquivo não encontrado.');
    return sendFile(ctx, p.proof_file, 'private, max-age=3600');
  });

  r.post('/api/expenses', needAdmin, async (ctx) => {
    const b = await ctx.json();
    const spentOn = String(b.spentOn || todayStr());
    if (!isDateStr(spentOn)) throw bad('Data inválida.');
    const desc = text(b.description, 'Descrição', { max: 120 });
    const amount = int(b.amountCents, 'Valor', { min: 1, max: 1e10 });
    insert('INSERT INTO expenses(description, amount_cents, spent_on, category, created_by, created_at) VALUES(?,?,?,?,?,?)',
      desc, amount, spentOn, oneOf(b.category || 'outros', 'Categoria', EXPENSE_CATEGORIES), ctx.user.id, nowIso());
    logActivity(ctx.user.id, 'expense', `registrou uma despesa de ${money(amount)}: ${desc}`, '#/saldo');
    changed('money');
  });

  r.delete('/api/expenses/:id', needAdmin, async (ctx) => {
    run('DELETE FROM expenses WHERE id = ?', Number(ctx.params.id));
    changed('money');
  });
}

import fs from 'node:fs';
export function sendFile(ctx, name, cache = 'private, max-age=3600') {
  const info = fileInfo(name);
  if (!info) throw new HttpError(404, 'Arquivo não encontrado.');
  const st = fs.statSync(info.file);
  ctx.res.writeHead(200, { 'Content-Type': info.mime, 'Content-Length': st.size, 'Cache-Control': cache, 'Content-Disposition': 'inline' });
  fs.createReadStream(info.file).pipe(ctx.res);
}

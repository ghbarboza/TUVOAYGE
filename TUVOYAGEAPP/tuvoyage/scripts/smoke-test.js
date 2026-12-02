// Teste de ponta a ponta: sobe o servidor num banco temporário e exercita as regras principais pela API HTTP.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tv-'));
const port = 3900 + Math.floor(Math.random() * 90);
const base = `http://127.0.0.1:${port}`;
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  env: { ...process.env, DATA_DIR: dir, PORT: String(port), ADMIN_USERNAME: 'org', ADMIN_PASSWORD: 'senha-do-org-123' }, stdio: 'ignore',
});
const stop = () => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); };
process.on('exit', stop);

class Client {
  cookie = '';
  async call(method, url, body) {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.getSetCookie?.() || [];
    for (const c of sc) { const v = c.split(';')[0]; if (v.endsWith('=')) this.cookie = ''; else this.cookie = v; }
    const json = await res.json().catch(() => ({}));
    return { ...json, status: res.status, paymentStatus: json.status };
  }
  get = (u) => this.call('GET', u);
  post = (u, b) => this.call('POST', u, b || {});
  put = (u, b) => this.call('PUT', u, b || {});
  patch = (u, b) => this.call('PATCH', u, b || {});
  del = (u) => this.call('DELETE', u);
}

let passed = 0;
const ok = (name, fn) => fn().then(() => { passed++; console.log(`  ok  ${name}`); }, (e) => { console.error(`  FALHOU  ${name}\n   `, e.message); process.exitCode = 1; });

for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }

const org = new Client();
const ana = new Client();
const bia = new Client();
const iso = (d) => d.toISOString().slice(0, 10);
const today = new Date();
// ID Pix válido para hoje (UTC): E + ISPB + AAAAMMDDhhmm + 11 alfanuméricos
const e2e = (suffix = 'A1b2C3d4E5f') => `E00360305${iso(today).replaceAll('-', '')}1530${suffix}`;

await ok('login errado é recusado', async () => assert.equal((await new Client().post('/api/auth/login', { username: 'org', password: 'x' })).status, 401));
await ok('organizador entra e estado exige sessão', async () => {
  assert.equal((await new Client().get('/api/state')).status, 401);
  assert.equal((await org.post('/api/auth/login', { username: 'org', password: 'senha-do-org-123' })).status, 200);
  const st = await org.get('/api/state');
  assert.equal(st.me.role, 'admin');
});

let anaPass;
await ok('organizador cadastra amigos com senha provisória', async () => {
  const r = await org.post('/api/admin/members', { name: 'Ana Souza', username: 'Ana' });
  assert.equal(r.status, 200);
  anaPass = r.tempPassword;
  assert.match(r.invite, /Senha provisória/);
  assert.equal((await org.post('/api/admin/members', { name: 'Outra', username: 'ana' })).status, 400); // usuário duplicado
  assert.equal((await org.post('/api/admin/members', { name: 'Bia Lima', username: 'bia', password: 'bia-12345' })).status, 200);
});
await ok('amigo não acessa área do organizador', async () => {
  await ana.post('/api/auth/login', { username: 'ana', password: anaPass });
  assert.equal((await ana.get('/api/state')).me.mustChange, true);
  assert.equal((await ana.post('/api/polls', { question: 'x' })).code, 'must_change'); // bloqueado até trocar senha
  assert.equal((await ana.post('/api/me/password', { current: anaPass, next: 'curta' })).status, 400);
  assert.equal((await ana.post('/api/me/password', { current: anaPass, next: 'ana-nova-senha' })).status, 200);
  assert.equal((await ana.post('/api/admin/members', { name: 'Z', username: 'zzz' })).status, 403);
  await bia.post('/api/auth/login', { username: 'bia', password: 'bia-12345' });
  await bia.post('/api/me/password', { current: 'bia-12345', next: 'bia-nova-senha' });
});
await ok('limite de pessoas é respeitado', async () => {
  assert.equal((await org.put('/api/trip', { max_members: 3 })).status, 200);
  const r = await org.post('/api/admin/members', { name: 'Cadu', username: 'cadu' });
  assert.equal(r.code, 'group_full');
  assert.equal((await org.put('/api/trip', { max_members: 12 })).status, 200);
});

await ok('configura viagem, Pix e parcelas', async () => {
  const start = new Date(Date.now() + 120 * 86400000);
  assert.equal((await org.put('/api/trip', { trip_name: 'Julho em Floripa', pix_key: '123.456.789-09', pix_name: 'Org', trip_start: iso(start) })).status, 200);
  const d = (n) => iso(new Date(Date.now() + n * 86400000));
  assert.equal((await org.put('/api/trip/installments', { items: [
    { label: 'Entrada', dueDate: d(-10), amountCents: 50000 }, { label: 'Parcela 2', dueDate: d(20), amountCents: 50000 } ] })).status, 200);
  const m = (await org.get('/api/state')).money;
  assert.equal(m.perPersonGoalCents, 100000);
  const sa = m.standings.find((s) => s.status === 'late');
  assert.ok(sa, 'alguém deveria estar atrasado na entrada');
});

await ok('comprovante Pix válido confirma sozinho e atualiza o saldo', async () => {
  const r = await ana.post('/api/payments', { amountCents: 50000, paidOn: iso(today), txid: e2e(), destKey: '12345678909', payerName: 'Ana Souza', proof: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.status === 200 && r.auto, true);
  const m = (await ana.get('/api/state')).money;
  assert.equal(m.balanceCents, 50000);
  assert.equal(m.standings.find((s) => s.status === 'late')?.userId !== (await ana.get('/api/state')).me.id, true);
});
await ok('mesmo comprovante não vale duas vezes', async () => {
  const r = await bia.post('/api/payments', { amountCents: 50000, paidOn: iso(today), txid: e2e(), destKey: '12345678909', proof: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.equal(r.code, 'duplicate_txid');
});
await ok('ID de transação inválido é recusado', async () => {
  const r = await bia.post('/api/payments', { amountCents: 50000, paidOn: iso(today), txid: 'abc', destKey: '12345678909' });
  assert.equal(r.code, 'bad_txid');
});
let pendingId;
await ok('chave Pix diferente vai para conferência do organizador', async () => {
  const r = await bia.post('/api/payments', { amountCents: 30000, paidOn: iso(today), txid: e2e('ZZZZ1111222'), destKey: 'outra@chave.com', payerName: 'Bia Lima', proof: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.equal(r.status, 200); assert.equal(r.auto, false); assert.ok(r.flags.includes('key_mismatch'));
  pendingId = r.id;
  assert.equal((await bia.get('/api/state')).money.balanceCents, 50000); // ainda não conta
  assert.equal((await org.get('/api/state')).notifications.items.some((n) => n.title.includes('conferir')), true);
  assert.equal((await bia.post(`/api/payments/${pendingId}/review`, { action: 'confirm' })).status, 403);
  assert.equal((await org.post(`/api/payments/${pendingId}/review`, { action: 'confirm' })).status, 200);
  assert.equal((await bia.get('/api/state')).money.balanceCents, 80000);
});
await ok('despesa do organizador reduz o saldo', async () => {
  assert.equal((await org.post('/api/expenses', { description: 'Sinal da casa', amountCents: 20000, category: 'hospedagem' })).status, 200);
  assert.equal((await org.get('/api/state')).money.balanceCents, 60000);
});
await ok('comprovante de outra pessoa não vaza', async () => {
  const st = await ana.get('/api/state');
  const p = st.money.payments.find((x) => x.userId !== st.me.id);
  assert.equal(p.proofUrl, undefined); assert.equal(p.txid, undefined);
});

let stayId;
await ok('hospedagem: link, duplicidade, notas e ranking de dados', async () => {
  const r = await ana.post('/api/stays', { url: 'https://www.airbnb.com.br/rooms/123456?adults=4', title: 'Casa na Lagoa', totalCents: 400000, nights: 4 });
  assert.equal(r.status, 200); stayId = r.id;
  assert.equal((await bia.post('/api/stays', { url: 'https://airbnb.com.br/rooms/123456', title: 'dup' })).code, 'duplicate_stay');
  assert.equal((await bia.put(`/api/stays/${stayId}/ratings`, { scores: { location: 4.5, value: 3 } })).status, 200);
  assert.equal((await bia.put(`/api/stays/${stayId}/ratings`, { scores: { location: 4.3 } })).status, 400);
  assert.equal((await bia.put(`/api/stays/${stayId}/ratings`, { scores: { location: 6 } })).status, 400);
  assert.equal((await ana.post(`/api/stays/${stayId}/comments`, { body: 'Tem piscina!' })).status, 200);
  const s = (await ana.get('/api/state')).stays[0];
  assert.equal(s.platform, 'airbnb');
  assert.equal(Object.values(s.ratings)[0].location, 4.5); // ana enxerga a nota da bia
  assert.equal((await bia.patch(`/api/stays/${stayId}`, { status: 'chosen' })).status, 403);
});

await ok('enquete: prazo, voto, visto e encerramento', async () => {
  const soon = new Date(Date.now() + 2 * 60_000).toISOString();
  assert.equal((await org.post('/api/polls', { question: 'Qual mês?', options: ['Julho', 'Julho'], deadline: new Date(Date.now() + 86400000).toISOString() })).status, 400);
  assert.equal((await org.post('/api/polls', { question: 'Qual mês?', options: ['Julho', 'Agosto'], deadline: soon })).status, 400); // prazo muito curto
  const r = await org.post('/api/polls', { question: 'Qual mês?', options: ['Julho', 'Agosto'], deadline: new Date(Date.now() + 86400000).toISOString() });
  assert.equal(r.status, 200);
  let p = (await ana.get('/api/state')).polls[0];
  assert.equal(p.seenUserIds.includes((await ana.get('/api/state')).me.id), false);
  assert.equal((await ana.get('/api/state')).notifications.items.some((n) => n.title === 'Nova enquete'), true);
  assert.equal((await ana.put(`/api/polls/${r.id}/vote`, { optionIds: [p.options[0].id, p.options[1].id] })).status, 400); // única escolha
  assert.equal((await ana.put(`/api/polls/${r.id}/vote`, { optionIds: [p.options[0].id] })).status, 200);
  p = (await ana.get('/api/state')).polls[0];
  assert.equal(p.options[0].voters.length, 1); assert.equal(p.votedUserIds.length, 1);
  assert.equal((await org.post(`/api/polls/${r.id}/nudge`)).notified, 1); // só a Bia falta
  assert.equal((await bia.get('/api/state')).notifications.items.some((n) => n.title.includes('esperando seu voto')), true);
  assert.equal((await org.post(`/api/polls/${r.id}/close`)).status, 200);
  assert.equal((await ana.put(`/api/polls/${r.id}/vote`, { optionIds: [p.options[1].id] })).code, 'poll_closed');
});

await ok('destinos: estimativa, faixa, sazonalidade e preço visto', async () => {
  const month = new Date(Date.now() + 100 * 86400000).toISOString().slice(0, 7);
  const r = await ana.post('/api/destinations', { iata: 'LIS', month });
  assert.equal(r.status, 200, JSON.stringify(r));
  let d = (await ana.get('/api/state')).destinations[0];
  assert.ok(d.estimate.available && d.estimate.minCents < d.estimate.midCents && d.estimate.midCents < d.estimate.maxCents);
  assert.equal(d.estimate.confidence, 'low'); assert.equal(d.year.length, 12); assert.ok(d.history.length >= 1);
  const before = d.estimate.midCents;
  for (let i = 0; i < 3; i++) await bia.post(`/api/destinations/${d.id}/observations`, { priceCents: 300000, note: 'Google Voos' });
  d = (await ana.get('/api/state')).destinations[0];
  assert.equal(d.estimate.confidence, 'high'); assert.ok(d.estimate.midCents < before, 'observações baratas devem puxar a estimativa para baixo');
  assert.equal((await ana.post('/api/destinations', { iata: 'XYZ', month })).status, 400); // fora do catálogo exige região e preço
  assert.equal((await ana.post('/api/destinations', { iata: 'GRU', month })).status, 400); // igual à origem
});

await ok('avatar: foto de perfil é aceita e servida', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  assert.equal((await ana.put('/api/me/avatar', undefined)).status, 400);
  const res = await fetch(base + '/api/me/avatar', { method: 'PUT', headers: { Cookie: ana.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl: png }) });
  assert.equal(res.status, 200);
  const me = (await ana.get('/api/state')).me;
  assert.equal(me.avatarV, 1);
  const img = await fetch(`${base}/api/avatar/${me.id}`, { headers: { Cookie: ana.cookie } });
  assert.equal(img.headers.get('content-type'), 'image/png');
});

await ok('desativar pessoa derruba a sessão', async () => {
  const bid = (await bia.get('/api/state')).me.id;
  assert.equal((await org.patch(`/api/admin/members/${bid}`, { active: false })).status, 200);
  assert.equal((await bia.get('/api/state')).status, 401);
});

console.log(`\n${passed} verificações passaram${process.exitCode ? ', com falhas' : ''}.`);
stop();
process.exit(process.exitCode || 0);

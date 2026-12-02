// Dados de exemplo para conhecer o app: organizador + 6 amigos, pagamentos, hospedagens com notas, destinos e enquetes.
// Uso: npm run seed   (apaga o banco local de demonstração e recria). Senha de todos: demo12345
import fs from 'node:fs';
import path from 'node:path';
process.env.ADMIN_USERNAME = 'organizador';
process.env.ADMIN_PASSWORD = 'demo12345';
const { config } = await import('../server/config.js');
for (const f of ['tuvoyage.db', 'tuvoyage.db-wal', 'tuvoyage.db-shm']) fs.rmSync(path.join(config.dataDir, f), { force: true });
fs.rmSync(path.join(config.dataDir, 'uploads'), { recursive: true, force: true });
const { db, run, insert, setSetting, get } = await import('../server/db.js');
const { hashPassword } = await import('../server/util/crypto.js');
const { bootstrapAdmin, pickColor } = await import('../server/auth.js');
const { addDays, todayStr, nowIso } = await import('../server/util/time.js');
const { snapshotDestination } = await import('../server/flights/monitor.js');
fs.mkdirSync(path.join(config.dataDir, 'uploads'), { recursive: true });

bootstrapAdmin();
run("UPDATE users SET name = 'Gabriel Moreira', must_change = 0 WHERE username = 'organizador'");
const friends = [['Ana Souza', 'ana'], ['Bia Lima', 'bia'], ['Caio Ferreira', 'caio'], ['Duda Ramos', 'duda'], ['Enzo Alves', 'enzo'], ['Lara Costa', 'lara']];
const ids = { organizador: 1 };
for (const [name, u] of friends) ids[u] = insert('INSERT INTO users(username,name,password_hash,role,color,must_change,created_at,last_seen_at) VALUES(?,?,?,?,?,0,?,?)', u, name, hashPassword('demo12345'), 'member', pickColor(), nowIso(), nowIso());

const d = (n) => addDays(todayStr(), n);
setSetting('trip_name', 'Julho em Floripa'); setSetting('trip_start', d(260)); setSetting('trip_end', d(267));
setSetting('pix_key', '123.456.789-09'); setSetting('pix_name', 'Gabriel Moreira'); setSetting('max_members', '10');
setSetting('group_note', 'Fechar hospedagem até o fim do mês. Quem ainda não pagou a entrada, avisa no grupo!');
const inst = [['Entrada', -20, 60000], ['Parcela 2', 10, 60000], ['Parcela 3', 40, 60000], ['Parcela 4', 70, 60000]];
for (const [l, o, c] of inst) insert('INSERT INTO installments(label,due_date,amount_cents,created_at) VALUES(?,?,?,?)', l, d(o), c, nowIso());

let n = 0;
const pay = (u, cents, off, status = 'confirmed') => insert('INSERT INTO payments(user_id,amount_cents,paid_on,txid,payer_name,status,flags,created_at,reviewed_at) VALUES(?,?,?,?,?,?,?,?,?)', ids[u], cents, d(off), `E00360305${d(off).replaceAll('-', '')}1200DEMO${String(++n).padStart(7, '0')}`, null, status, status === 'pending' ? '["key_mismatch"]' : '[]', nowIso(), status === 'confirmed' ? nowIso() : null);
pay('organizador', 60000, -22); pay('organizador', 60000, -2); pay('ana', 60000, -19); pay('ana', 60000, -1); pay('bia', 60000, -18); pay('caio', 60000, -15); pay('caio', 30000, -3); pay('enzo', 60000, -10); pay('lara', 60000, -12); pay('duda', 25000, -1, 'pending');
insert('INSERT INTO expenses(description,amount_cents,spent_on,category,created_by,created_at) VALUES(?,?,?,?,?,?)', 'Sinal da casa na Lagoa', 100000, d(-8), 'hospedagem', 1, nowIso());

const stays = [
  ['https://www.airbnb.com.br/rooms/10001', 'airbnb', 'Casa com piscina na Lagoa da Conceição', 'Lagoa da Conceição', 520000, 7, 10, 'Piscina aquecida, 4 suítes, churrasqueira.'],
  ['https://www.airbnb.com.br/rooms/10002', 'airbnb', 'Cobertura vista mar em Jurerê', 'Jurerê Internacional', 780000, 7, 8, 'Perto da praia, mas o mais caro das opções.'],
  ['https://www.booking.com/hotel/br/pousada-ribeirao', 'booking', 'Pousada Ribeirão da Ilha', 'Ribeirão da Ilha', 310000, 7, 12, 'Café da manhã incluso, longe da balada.'],
];
const crit = ['location', 'value', 'comfort', 'cleanliness', 'amenities', 'leisure', 'capacity', 'safety'];
const sids = stays.map(([url, plat, title, loc, total, nights, cap, notes]) => insert('INSERT INTO stays(url,url_key,platform,title,location,total_cents,nights,capacity,notes,added_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', url, new URL(url).hostname.replace('www.', '') + new URL(url).pathname, plat, title, loc, total, nights, cap, notes, ids.ana, nowIso()));
const grades = [
  { organizador: [4.5, 4, 4.5, 4, 4.5, 5, 4.5, 4], ana: [4, 4.5, 4, 4.5, 4, 5, 4, 3.5], bia: [4, 3.5, 4.5, 4, 4, 4.5, 5, 4], caio: [5, 4, 4, 3.5, 4.5, 5, 4.5, 4] },
  { organizador: [5, 2.5, 5, 4.5, 5, 4, 3.5, 5], ana: [5, 2, 4.5, 5, 4.5, 4, 3, 5], enzo: [4.5, 3, 5, 4.5, 4.5, 4.5, 3, 4.5] },
  { organizador: [3, 4.5, 3.5, 4, 3, 2.5, 5, 4], bia: [2.5, 5, 3, 4, 3.5, 3, 5, 4.5] },
];
grades.forEach((g, i) => { for (const [u, arr] of Object.entries(g)) arr.forEach((v, k) => insert('INSERT INTO stay_ratings(stay_id,user_id,criterion,score,updated_at) VALUES(?,?,?,?,?)', sids[i], ids[u], crit[k], v, nowIso())); });
insert('INSERT INTO stay_comments(stay_id,user_id,body,created_at) VALUES(?,?,?,?)', sids[0], ids.caio, 'A piscina é enorme, o anfitrião respondeu rápido e aceita pets.', nowIso());
insert('INSERT INTO stay_comments(stay_id,user_id,body,created_at) VALUES(?,?,?,?)', sids[1], ids.organizador, 'Linda, mas dividido por 7 pesa no bolso.', nowIso());
run("UPDATE stays SET status = 'finalist' WHERE id IN (?, ?)", sids[0], sids[1]);

const m = (off) => addDays(todayStr(), off).slice(0, 7);
const dests = [['Lisboa', 'Portugal', 'LIS', m(150), ['organizador', 'ana', 'bia']], ['Salvador', 'Brasil', 'SSA', m(120), ['organizador', 'caio', 'enzo', 'lara']], ['Buenos Aires', 'Argentina', 'EZE', m(100), ['duda']], ['Fernando de Noronha', 'Brasil', 'FEN', m(200), ['lara', 'ana']]];
for (const [name, country, iata, month, voters] of dests) {
  const id = insert('INSERT INTO destinations(name,country,iata,month,added_by,created_at) VALUES(?,?,?,?,?,?)', name, country, iata, month, ids[voters[0]], nowIso());
  for (const v of voters) run('INSERT INTO destination_votes(destination_id,user_id) VALUES(?,?)', id, ids[v]);
  await snapshotDestination(get('SELECT * FROM destinations WHERE id = ?', id), { notifyChanges: false });
}
// histórico de exemplo de preço (rotulado como observado) e duas "vi esse preço"
const lis = get("SELECT id FROM destinations WHERE iata = 'LIS'").id;
const base = get('SELECT mid_cents FROM fare_quotes WHERE destination_id = ?', lis).mid_cents;
[-28, -21, -14, -7].forEach((off, i) => insert("INSERT INTO fare_quotes(destination_id,source,min_cents,mid_cents,max_cents,detail,captured_at) VALUES(?,'observed',?,?,?,?,?)", lis, Math.round(base * 0.8), Math.round(base * (1.06 - i * 0.025)), Math.round(base * 1.3), '{}', new Date(Date.now() + off * 86400000).toISOString()));
for (const p of [468000, 452000]) insert("INSERT INTO fare_observations(origin,dest,month,price_cents,source,note,user_id,observed_at) VALUES('GRU','LIS',?,?,'manual','Google Voos',?,?)", m(150), p, ids.ana, nowIso());

const poll = (q, desc, opts, hrs, voters, views = []) => {
  const pid = insert('INSERT INTO polls(question,description,multi,deadline,created_by,created_at) VALUES(?,?,0,?,?,?)', q, desc, new Date(Date.now() + hrs * 3600000).toISOString(), 1, new Date(Date.now() - 36 * 3600000).toISOString());
  const oids = opts.map((o, i) => insert('INSERT INTO poll_options(poll_id,label,pos) VALUES(?,?,?)', pid, o, i));
  for (const [u, o] of voters) { run('INSERT INTO poll_votes(poll_id,option_id,user_id,voted_at) VALUES(?,?,?,?)', pid, oids[o], ids[u], nowIso()); run('INSERT OR IGNORE INTO poll_views(poll_id,user_id,seen_at) VALUES(?,?,?)', pid, ids[u], nowIso()); }
  for (const u of views) run('INSERT OR IGNORE INTO poll_views(poll_id,user_id,seen_at) VALUES(?,?,?)', pid, ids[u], nowIso());
  run('INSERT OR IGNORE INTO poll_views(poll_id,user_id,seen_at) VALUES(?,?,?)', pid, 1, nowIso());
};
poll('Qual casa a gente fecha?', 'Considerando preço por pessoa e a nota do ranking.', ['Casa da Lagoa', 'Cobertura em Jurerê', 'Pousada do Ribeirão'], 30, [['ana', 0], ['bia', 0], ['caio', 0], ['enzo', 1]], ['lara']);
poll('Que mês é melhor para viajar?', null, ['Julho', 'Agosto', 'Setembro'], 80, [['ana', 0], ['caio', 1]]);
run("INSERT INTO activity(user_id,kind,text,created_at) VALUES(?,?,?,?)", ids.caio, 'stay', 'comentou em "Casa com piscina na Lagoa da Conceição"', nowIso());
run("INSERT INTO activity(user_id,kind,text,created_at) VALUES(?,?,?,?)", ids.ana, 'payment', 'pagou R$ 600,00', nowIso());
console.log('Dados de exemplo criados. Entre com: organizador / demo12345  (ou ana, bia, caio, duda, enzo, lara com a mesma senha).');

// Hospedagens sugeridas: links, notas por critério (0 a 5), comentários e status.
import { needAdmin, needUser } from '../auth.js';
import { all, get, insert, run, tx } from '../db.js';
import { HttpError, bad } from '../http.js';
import { changed, logActivity } from '../notify.js';
import { nowIso } from '../util/time.js';
import { httpUrl, int, oneOf, text } from '../util/validate.js';

export const CRITERIA = [
  { key: 'location', label: 'Localização', hint: 'Perto do que a gente quer fazer' },
  { key: 'value', label: 'Custo-benefício', hint: 'O que entrega pelo preço' },
  { key: 'comfort', label: 'Conforto e quartos', hint: 'Camas, espaço, privacidade' },
  { key: 'cleanliness', label: 'Limpeza', hint: 'Fotos e avaliações de quem já foi' },
  { key: 'amenities', label: 'Comodidades', hint: 'Cozinha, wi-fi, ar-condicionado' },
  { key: 'leisure', label: 'Lazer e clima', hint: 'Piscina, varanda, área de convivência' },
  { key: 'capacity', label: 'Cabe o grupo', hint: 'Camas, banheiros, mesa pra todos' },
  { key: 'safety', label: 'Segurança do entorno', hint: 'Bairro, acesso, regras do anfitrião' },
];
const KEYS = CRITERIA.map((c) => c.key);
const STATUSES = ['review', 'finalist', 'chosen', 'discarded'];

const PLATFORMS = [
  [/airbnb\./, 'airbnb'], [/booking\.com/, 'booking'], [/(decolar|despegar)\./, 'decolar'], [/(vrbo|expedia|hoteis\.com|hotels\.com)/, 'outros'],
];
export function detectPlatform(url) {
  const h = new URL(url).hostname.toLowerCase();
  return PLATFORMS.find(([re]) => re.test(h))?.[1] || 'outros';
}
/** Chave de duplicidade: host + caminho (sem parâmetros de rastreio). */
function urlKey(url) {
  const u = new URL(url);
  const keepQuery = u.hostname.includes('booking.com') ? '' : '';
  return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}${keepQuery}`.toLowerCase();
}

export function listStays() {
  const ratings = all('SELECT stay_id, user_id, criterion, score FROM stay_ratings');
  const comments = all('SELECT id, stay_id, user_id, body, created_at FROM stay_comments ORDER BY id');
  const byStay = (rows) => {
    const m = new Map();
    for (const x of rows) (m.get(x.stay_id) || m.set(x.stay_id, []).get(x.stay_id)).push(x);
    return m;
  };
  const rs = byStay(ratings);
  const cs = byStay(comments);
  return all('SELECT * FROM stays ORDER BY id DESC').map((s) => {
    const byUser = {};
    for (const x of rs.get(s.id) || []) (byUser[x.user_id] ||= {})[x.criterion] = x.score;
    return {
      id: s.id, url: s.url, platform: s.platform, title: s.title, location: s.location, imageUrl: s.image_url,
      totalCents: s.total_cents, nights: s.nights, capacity: s.capacity, notes: s.notes, status: s.status, addedBy: s.added_by, createdAt: s.created_at,
      ratings: byUser,
      comments: (cs.get(s.id) || []).map((c) => ({ id: c.id, userId: c.user_id, body: c.body, createdAt: c.created_at })),
    };
  });
}

function fields(b, partial = false) {
  const o = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has('url')) o.url = httpUrl(b.url, 'Link');
  if (has('title')) o.title = text(b.title, 'Nome', { max: 100 });
  if (has('location')) o.location = text(b.location, 'Local', { max: 100, optional: true });
  if (has('imageUrl')) o.image_url = httpUrl(b.imageUrl, 'Link da foto', { optional: true });
  if (has('totalCents')) o.total_cents = int(b.totalCents, 'Preço total', { min: 1, max: 1e10, optional: true });
  if (has('nights')) o.nights = int(b.nights, 'Noites', { min: 1, max: 90, optional: true });
  if (has('capacity')) o.capacity = int(b.capacity, 'Capacidade', { min: 1, max: 100, optional: true });
  if (has('notes')) o.notes = text(b.notes, 'Observações', { max: 500, optional: true });
  return o;
}

export function register(r) {
  r.post('/api/stays', needUser, async (ctx) => {
    const o = fields(await ctx.json());
    const key = urlKey(o.url);
    const dup = get('SELECT id, title FROM stays WHERE url_key = ?', key);
    if (dup) throw new HttpError(409, `Esse link já foi adicionado: "${dup.title}".`, 'duplicate_stay');
    const id = insert(
      `INSERT INTO stays(url, url_key, platform, title, location, image_url, total_cents, nights, capacity, notes, added_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      o.url, key, detectPlatform(o.url), o.title, o.location, o.image_url, o.total_cents, o.nights, o.capacity, o.notes, ctx.user.id, nowIso(),
    );
    logActivity(ctx.user.id, 'stay', `sugeriu a hospedagem "${o.title}"`, '#/hospedagens');
    changed('stays');
    return { id };
  });

  r.patch('/api/stays/:id', needUser, async (ctx) => {
    const s = get('SELECT * FROM stays WHERE id = ?', Number(ctx.params.id));
    if (!s) throw new HttpError(404, 'Hospedagem não encontrada.');
    const b = await ctx.json();
    const isOwner = s.added_by === ctx.user.id || ctx.user.role === 'admin';
    if (b.status !== undefined) {
      if (ctx.user.role !== 'admin') throw new HttpError(403, 'Só o organizador muda o status.', 'forbidden');
      const st = oneOf(b.status, 'Status', STATUSES);
      run('UPDATE stays SET status = ? WHERE id = ?', st, s.id);
      if (st === 'chosen') logActivity(ctx.user.id, 'stay', `escolheu a hospedagem "${s.title}"`, '#/hospedagens');
    }
    const edits = Object.keys(b).filter((k) => k !== 'status');
    if (edits.length) {
      if (!isOwner) throw new HttpError(403, 'Só quem adicionou (ou o organizador) pode editar.', 'forbidden');
      const o = fields(b, true);
      const cols = Object.keys(o);
      if (o.url) {
        o.url_key = urlKey(o.url);
        o.platform = detectPlatform(o.url);
        cols.push('url_key', 'platform');
        const dup = get('SELECT id FROM stays WHERE url_key = ? AND id <> ?', o.url_key, s.id);
        if (dup) throw bad('Esse link já está em outra hospedagem.');
      }
      if (cols.length) run(`UPDATE stays SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => o[c]), s.id);
    }
    changed('stays');
  });

  r.delete('/api/stays/:id', needUser, async (ctx) => {
    const s = get('SELECT * FROM stays WHERE id = ?', Number(ctx.params.id));
    if (!s) throw new HttpError(404, 'Hospedagem não encontrada.');
    if (s.added_by !== ctx.user.id && ctx.user.role !== 'admin') throw new HttpError(403, 'Só quem adicionou (ou o organizador) pode remover.', 'forbidden');
    run('DELETE FROM stays WHERE id = ?', s.id);
    changed('stays');
  });

  // Notas da pessoa logada: { scores: { criterio: 0..5 (passo 0,5) | null } }
  r.put('/api/stays/:id/ratings', needUser, async (ctx) => {
    const s = get('SELECT id FROM stays WHERE id = ?', Number(ctx.params.id));
    if (!s) throw new HttpError(404, 'Hospedagem não encontrada.');
    const { scores } = await ctx.json();
    if (!scores || typeof scores !== 'object') throw bad('Notas inválidas.');
    tx(() => {
      for (const [k, v] of Object.entries(scores)) {
        if (!KEYS.includes(k)) throw bad('Critério desconhecido.');
        if (v === null) { run('DELETE FROM stay_ratings WHERE stay_id = ? AND user_id = ? AND criterion = ?', s.id, ctx.user.id, k); continue; }
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 5 || (n * 2) % 1 !== 0) throw bad('As notas vão de 0 a 5, de meio em meio ponto.');
        run(`INSERT INTO stay_ratings(stay_id, user_id, criterion, score, updated_at) VALUES(?,?,?,?,?)
             ON CONFLICT(stay_id, user_id, criterion) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at`, s.id, ctx.user.id, k, n, nowIso());
      }
    });
    changed('stays');
  });

  r.post('/api/stays/:id/comments', needUser, async (ctx) => {
    const s = get('SELECT id, title FROM stays WHERE id = ?', Number(ctx.params.id));
    if (!s) throw new HttpError(404, 'Hospedagem não encontrada.');
    const body = text((await ctx.json()).body, 'Comentário', { max: 600 });
    insert('INSERT INTO stay_comments(stay_id, user_id, body, created_at) VALUES(?,?,?,?)', s.id, ctx.user.id, body, nowIso());
    logActivity(ctx.user.id, 'stay', `comentou em "${s.title}"`, '#/hospedagens');
    changed('stays');
  });

  r.delete('/api/stays/:sid/comments/:id', needUser, async (ctx) => {
    const c = get('SELECT * FROM stay_comments WHERE id = ?', Number(ctx.params.id));
    if (!c) throw new HttpError(404, 'Comentário não encontrado.');
    if (c.user_id !== ctx.user.id && ctx.user.role !== 'admin') throw new HttpError(403, 'Só quem escreveu pode apagar.', 'forbidden');
    run('DELETE FROM stay_comments WHERE id = ?', c.id);
    changed('stays');
  });
}

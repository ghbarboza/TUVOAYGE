import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { bootstrapAdmin, COOKIE, userFromToken } from './auth.js';
import { config } from './config.js';
import './db.js';
import { HttpError, Router, dispatch, parseCookies, securityHeaders, sendJson, serveStatic } from './http.js';
import * as members from './routes/members.js';
import * as money from './routes/money.js';
import * as stays from './routes/stays.js';
import * as polls from './routes/polls.js';
import * as destinations from './routes/destinations.js';
import * as misc from './routes/misc.js';
import { startScheduler } from './scheduler.js';

const router = new Router();
for (const m of [members, money, stays, polls, destinations, misc]) m.register(router);

// Com o primeiro acesso provisório, só dá para ver o estado, trocar a senha ou sair.
const MUST_CHANGE_OK = new Set(['/api/state', '/api/me/password', '/api/auth/logout']);

const hooks = {
  async before(ctx) {
    const token = parseCookies(ctx.req.headers.cookie)[COOKIE];
    ctx.user = userFromToken(token);
    if (!['GET', 'HEAD'].includes(ctx.req.method)) {
      const origin = ctx.req.headers.origin;
      if (origin && new URL(origin).host !== ctx.req.headers.host) throw new HttpError(403, 'Origem não permitida.', 'bad_origin');
    }
    if (ctx.user?.must_change && !MUST_CHANGE_OK.has(ctx.url.pathname)) throw new HttpError(403, 'Troque sua senha provisória para continuar.', 'must_change');
  },
};

const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) return await dispatch(router, req, res, url, hooks);
    if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'Método não permitido.');
    if (serveStatic(req, res, url.pathname)) return;
    // App de página única: qualquer outro caminho devolve o index.html
    if (!path.extname(url.pathname) && serveStatic(req, res, '/index.html')) return;
    throw new HttpError(404, 'Não encontrado.');
  } catch (e) {
    if (res.headersSent) return res.end();
    if (e instanceof HttpError) return sendJson(res, e.status, { error: e.message, code: e.code });
    console.error(e);
    sendJson(res, 500, { error: 'Algo deu errado no servidor. Tente de novo.' });
  }
});
server.requestTimeout = 60_000;

bootstrapAdmin();
startScheduler();
server.listen(config.port, config.host, () => console.log(`tuvoyage no ar: http://localhost:${config.port}`));

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
export { fs };

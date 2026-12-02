// Mini-framework HTTP sem dependências: roteador, corpo JSON/binário, cookies,
// cabeçalhos de segurança e arquivos estáticos com gzip + ETag.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { config } from './config.js';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const bad = (msg, code) => new HttpError(400, msg, code);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt']);

export function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "connect-src 'self'",
      "manifest-src 'self'",
      "worker-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join('; '),
  );
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function clientIp(req) {
  if (config.trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (xff) return String(xff).split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

export function isHttps(req) {
  return config.cookieSecure || (config.trustProxy && req.headers['x-forwarded-proto'] === 'https');
}

async function readBody(req, limit) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > limit) throw new HttpError(413, 'Arquivo ou conteúdo grande demais.', 'too_large');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'Arquivo ou conteúdo grande demais.', 'too_large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

/** Contexto entregue a cada handler. */
function makeCtx(req, res, url, params) {
  let cachedJson;
  const ctx = {
    req,
    res,
    url,
    params,
    query: Object.fromEntries(url.searchParams),
    user: null,
    ip: clientIp(req),
    async json() {
      if (cachedJson !== undefined) return cachedJson;
      const buf = await readBody(req, 1_000_000);
      if (!buf.length) return (cachedJson = {});
      try {
        const v = JSON.parse(buf.toString('utf8'));
        if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('not object');
        return (cachedJson = v);
      } catch {
        throw bad('JSON inválido.', 'bad_json');
      }
    },
    raw: (limit) => readBody(req, limit),
    setCookie(name, value, opts = {}) {
      const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
      if (opts.maxAge !== undefined) parts.push(`Max-Age=${opts.maxAge}`);
      if (isHttps(req)) parts.push('Secure');
      const prev = res.getHeader('Set-Cookie');
      const all = prev ? [].concat(prev, parts.join('; ')) : [parts.join('; ')];
      res.setHeader('Set-Cookie', all);
    },
  };
  return ctx;
}

export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, ...handlers) {
    const keys = [];
    const re = new RegExp(
      '^' +
        pattern.replace(/\/:([A-Za-z_]+)/g, (_, k) => {
          keys.push(k);
          return '/([^/]+)';
        }) +
        '/?$',
    );
    this.routes.push({ method, re, keys, handlers });
  }

  get = (p, ...h) => this.add('GET', p, ...h);
  post = (p, ...h) => this.add('POST', p, ...h);
  put = (p, ...h) => this.add('PUT', p, ...h);
  patch = (p, ...h) => this.add('PATCH', p, ...h);
  delete = (p, ...h) => this.add('DELETE', p, ...h);

  match(method, pathname) {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.re.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      const params = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { route: r, params };
    }
    return { route: null, pathMatched };
  }
}

export function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/** Executa os handlers em cadeia; o último pode devolver dados (viram JSON 200). */
export async function dispatch(router, req, res, url, hooks) {
  const { route, params, pathMatched } = router.match(req.method, url.pathname);
  if (!route) {
    if (pathMatched) throw new HttpError(405, 'Método não permitido.');
    throw new HttpError(404, 'Rota não encontrada.', 'not_found');
  }
  const ctx = makeCtx(req, res, url, params);
  await hooks.before(ctx);
  let result;
  for (const h of route.handlers) {
    result = await h(ctx);
    if (res.writableEnded || res.headersSent) return;
  }
  sendJson(res, 200, result === undefined ? { ok: true } : result);
}

// ---------- estáticos ----------
const gzCache = new Map();

export function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(config.publicDir, rel));
  if (!file.startsWith(config.publicDir + path.sep) && file !== config.publicDir) return false;
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return false;
  }
  if (!st.isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    ETag: etag,
    'Cache-Control': 'no-cache',
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  const wantsGzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (wantsGzip) {
    let entry = gzCache.get(file);
    if (!entry || entry.etag !== etag) {
      entry = { etag, buf: zlib.gzipSync(fs.readFileSync(file)) };
      gzCache.set(file, entry);
    }
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': entry.buf.length });
    res.end(req.method === 'HEAD' ? undefined : entry.buf);
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end(), true;
  fs.createReadStream(file).pipe(res);
  return true;
}

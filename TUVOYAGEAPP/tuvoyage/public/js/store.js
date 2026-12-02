// Estado global + cliente da API + tempo real (SSE). Toda a tela é função do estado.
import { toast } from './ui.js';

export const store = { state: null, loading: true, error: null, online: true };
const listeners = new Set();
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn(store.state));

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  } catch {
    store.online = false;
    throw new ApiError('Sem conexão com o servidor. Verifique sua internet e tente de novo.', 0, 'offline');
  }
  store.online = true;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Algo deu errado. Tente de novo.', res.status, data.code);
  return data;
}
export const get = (u) => api('GET', u);
export const post = (u, b) => api('POST', u, b || {});
export const put = (u, b) => api('PUT', u, b || {});
export const patch = (u, b) => api('PATCH', u, b || {});
export const del = (u) => api('DELETE', u);

let inflight = null;
export async function refresh() {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      store.state = await get('/api/state');
      store.error = null;
    } catch (e) {
      if (e.status === 401) store.state = null;
      else store.error = e.message;
    } finally {
      store.loading = false;
      inflight = null;
      emit();
    }
  })();
  return inflight;
}

/** Executa uma ação, mostra erro como aviso e atualiza o estado. */
export async function act(fn, okMessage) {
  try {
    const r = await fn();
    if (okMessage) toast(okMessage, 'ok');
    await refresh();
    return r ?? true;
  } catch (e) {
    toast(e.message, 'error');
    if (e.status === 401) await refresh();
    return false;
  }
}

// ---------- tempo real ----------
let es = null;
let debounce = null;
let lastEventAt = 0;
let watchdog = null;
export function connectEvents() {
  if (es) return;
  es = new EventSource('/api/events');
  lastEventAt = Date.now();
  for (const ev of ['hello', 'ping', 'change', 'notification']) es.addEventListener(ev, () => (lastEventAt = Date.now()));
  // Plano B: se algum proxy/túnel travar o tempo real, busca o estado a cada 20 s.
  clearInterval(watchdog);
  watchdog = setInterval(() => { if (!document.hidden && Date.now() - lastEventAt > 45_000) refresh(); }, 20_000);
  es.addEventListener('change', () => {
    clearTimeout(debounce);
    debounce = setTimeout(refresh, 150);
  });
  es.addEventListener('notification', (ev) => {
    const n = JSON.parse(ev.data);
    toast(n.title, 'info', n.body);
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      try { new Notification(n.title, { body: n.body || '', tag: `tv-${n.id}` }); } catch { /* ignora */ }
    }
  });
  es.onerror = () => { /* o navegador reconecta sozinho */ };
  es.addEventListener('hello', () => refresh()); // ao reconectar, ressincroniza
}
export function disconnectEvents() {
  clearInterval(watchdog);
  es?.close();
  es = null;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && store.state) refresh(); });

// ---------- consultas úteis ----------
export const me = () => store.state?.me;
export const isAdmin = () => store.state?.me?.role === 'admin';
export const membersById = () => new Map((store.state?.members || []).map((m) => [m.id, m]));
export const activeMembers = () => (store.state?.members || []).filter((m) => m.active);

// Componentes de interface reutilizáveis.
import { h, replace } from './dom.js';
import { icon } from './icons.js';
import { initials } from './format.js';

// ---------- avatar ----------
export function avatar(m, size = 36) {
  const el = h('span.avatar', { style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.38)}px`, background: m?.color || '#64748b' }, title: m?.name || '' }, initials(m?.name));
  if (m?.avatarV) {
    const img = h('img', { src: `/api/avatar/${m.id}?v=${m.avatarV}`, alt: '', loading: 'lazy', draggable: 'false' });
    img.addEventListener('error', () => img.remove());
    el.append(img);
  }
  return el;
}

export function avatarStack(list, { max = 5, size = 26 } = {}) {
  const shown = list.slice(0, max);
  return h('span.avatar-stack', shown.map((m) => avatar(m, size)), list.length > max ? h('span.avatar-more', { style: { height: `${size}px`, minWidth: `${size}px` } }, `+${list.length - max}`) : null);
}

// ---------- botões, chips ----------
export function btn(label, { kind = 'primary', ico, onClick, type = 'button', disabled, size, title, full } = {}) {
  return h(`button.btn.btn-${kind}${size ? `.btn-${size}` : ''}${full ? '.btn-full' : ''}`, { type, onclick: onClick, disabled, title }, ico ? icon(ico, 18) : null, label ? h('span', label) : null);
}
export const iconBtn = (ico, label, onClick, extra = '') => h(`button.icon-btn${extra}`, { type: 'button', 'aria-label': label, title: label, onclick: onClick }, icon(ico, 20));
export const chip = (label, tone = 'neutral', ico) => h(`span.chip.chip-${tone}`, ico ? icon(ico, 14) : null, label);

export const empty = (title, text, action) => h('div.empty', h('strong', title), text ? h('p', text) : null, action || null);
export const spinner = () => h('div.spinner', { role: 'status', 'aria-label': 'Carregando' });

// ---------- avisos ----------
let toastHost;
export function toast(message, kind = 'info', body) {
  if (!toastHost) {
    toastHost = h('div.toasts', { 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const el = h(`div.toast.toast-${kind}`, { role: kind === 'error' ? 'alert' : 'status' }, icon(kind === 'error' ? 'alert' : kind === 'ok' ? 'check' : 'bell', 18), h('div', h('strong', message), body ? h('span', body) : null));
  toastHost.append(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  setTimeout(kill, kind === 'error' ? 6000 : 4200);
  el.addEventListener('click', kill);
}

// ---------- janela (sheet) ----------
const sheets = [];
export function openSheet({ title, body, wide = false, onClose, footer }) {
  const prevFocus = document.activeElement;
  const bodyEl = h('div.sheet-body');
  const state = { subs: [] };
  const close = () => {
    const i = sheets.indexOf(api);
    if (i >= 0) sheets.splice(i, 1);
    root.classList.add('out');
    setTimeout(() => { root.remove(); if (!sheets.length) document.body.classList.remove('has-sheet'); }, 180);
    onClose?.();
    prevFocus?.focus?.();
  };
  const api = {
    close,
    el: bodyEl,
    setBody: (...n) => replace(bodyEl, ...n),
    onState: (fn) => state.subs.push(fn),
    _notify: (s) => state.subs.forEach((fn) => fn(s)),
  };
  const titleId = `sheet-t-${Math.random().toString(36).slice(2, 7)}`;
  const root = h('div.sheet-root', { onmousedown: (e) => { if (e.target === root) close(); } },
    h(`div.sheet${wide ? '.sheet-wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' },
      h('header.sheet-head', h('h2', { id: titleId }, title), iconBtn('x', 'Fechar', close)),
      bodyEl,
      footer ? h('footer.sheet-foot', footer) : null));
  const content = typeof body === 'function' ? body(api) : body;
  if (content) api.setBody(content);
  document.body.append(root);
  document.body.classList.add('has-sheet');
  sheets.push(api);
  requestAnimationFrame(() => (root.querySelector('[autofocus]') || root.querySelector('.sheet'))?.focus());
  return api;
}
export const notifySheets = (s) => sheets.forEach((sh) => sh._notify(s));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheets.length) sheets.at(-1).close(); });

export function confirmBox(message, { confirmLabel = 'Confirmar', danger = false, detail } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; sh.close(); resolve(v); };
    const sh = openSheet({
      title: message,
      onClose: () => finish(false),
      body: h('div.stack', detail ? h('p.muted', detail) : null, h('div.row.end', btn('Cancelar', { kind: 'ghost', onClick: () => finish(false) }), btn(confirmLabel, { kind: danger ? 'danger' : 'primary', onClick: () => finish(true) }))),
    });
  });
}

// ---------- formulários ----------
export function field(label, input, { hint, error } = {}) {
  const id = `f-${Math.random().toString(36).slice(2, 8)}`;
  if (input.tagName) input.id = input.id || id;
  return h('label.field', { for: input.id }, h('span.field-label', label), input, hint ? h('span.field-hint', hint) : null, error ? h('span.field-error', error) : null);
}
export const input = (props = {}) => h('input.input', props);
export const textarea = (props = {}) => h('textarea.input', { rows: 3, ...props });
export function select(options, value, props = {}) {
  const el = h('select.input', props, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
  el.value = value ?? options[0]?.[0];
  return el;
}

export function segmented(options, value, onChange, { label } = {}) {
  const wrap = h('div.segmented', { role: 'tablist', 'aria-label': label });
  const draw = (v) => replace(wrap, options.map(([val, text, count]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(val === v), class: val === v ? 'on' : '', onclick: () => { onChange(val); draw(val); } }, text, count !== undefined ? h('span.count', count) : null)));
  draw(value);
  return wrap;
}

// ---------- notas de 0 a 5 ----------
export function scoreInput(value, onChange) {
  const out = h('output.score-out');
  const range = h('input.score-range', { type: 'range', min: 0, max: 5, step: 0.5, value: value ?? 2.5, 'aria-label': 'Nota de 0 a 5' });
  const clear = h('button.link-btn', { type: 'button', onclick: () => { cur = null; paint(); onChange(null); } }, 'limpar');
  let cur = value ?? null;
  const paint = () => {
    out.textContent = cur === null ? '–' : cur.toFixed(1).replace('.', ',');
    range.classList.toggle('unset', cur === null);
    clear.hidden = cur === null;
    if (cur !== null) range.value = cur;
    range.style.setProperty('--p', `${((cur ?? 2.5) / 5) * 100}%`);
  };
  range.addEventListener('input', () => { cur = Number(range.value); paint(); onChange(cur); });
  paint();
  return h('div.score-input', range, out, clear);
}

// ---------- utilidades ----------
export async function copyText(text, msg = 'Copiado') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = h('textarea', { style: { position: 'fixed', opacity: 0 } });
    t.value = text;
    document.body.append(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  toast(msg, 'ok');
}

/** Lê uma imagem, reduz e recorta (opcional) e devolve data URL JPEG. */
export function resizeImage(file, { max = 1600, square = false, quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = sh = s; }
      const scale = Math.min(1, max / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.round(sw * scale);
      c.height = Math.round(sh * scale);
      c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Não foi possível ler essa imagem.'));
    img.src = url;
  });
}

export const readAsDataURL = (file) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(new Error('Não foi possível ler o arquivo.'));
  r.readAsDataURL(file);
});

/** Desliga o botão enquanto a ação roda (evita clique duplo). */
export async function busy(button, fn) {
  button.disabled = true;
  button.classList.add('is-busy');
  try { return await fn(); } finally { button.disabled = false; button.classList.remove('is-busy'); }
}

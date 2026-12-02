import { bad } from '../http.js';

/** Texto obrigatório (ou opcional) com limites; remove espaços nas pontas. */
export function text(v, label, { min = 1, max = 200, optional = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (optional) return null;
    throw bad(`Preencha: ${label}.`);
  }
  if (typeof v !== 'string') throw bad(`${label}: valor inválido.`);
  const s = v.trim();
  if (!s && optional) return null;
  if (s.length < min) throw bad(`${label}: preencha este campo.`);
  if (s.length > max) throw bad(`${label}: use no máximo ${max} caracteres.`);
  return s;
}

export function int(v, label, { min = 0, max = 1e12, optional = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (optional) return null;
    throw bad(`Preencha: ${label}.`);
  }
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${label}: valor inválido.`);
  return n;
}

export function oneOf(v, label, list, { optional = false } = {}) {
  if ((v === undefined || v === null || v === '') && optional) return null;
  if (!list.includes(v)) throw bad(`${label}: opção inválida.`);
  return v;
}

export function httpUrl(v, label, { optional = false } = {}) {
  const s = text(v, label, { max: 600, optional });
  if (s === null) return null;
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw bad(`${label}: link inválido.`);
  }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) throw bad(`${label}: link inválido.`);
  return u.toString();
}

export const IATA = /^[A-Z]{3}$/;
export const username = (v) => {
  const s = text(v, 'Usuário', { min: 3, max: 30 }).toLowerCase();
  if (!/^[a-z0-9._-]+$/.test(s)) throw bad('Usuário: use só letras, números, ponto, hífen ou sublinhado.');
  return s;
};
export const password = (v) => {
  if (typeof v !== 'string' || v.length < 8) throw bad('A senha precisa ter pelo menos 8 caracteres.');
  if (v.length > 100) throw bad('Senha longa demais.');
  return v;
};

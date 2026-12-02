// Texto em "placa de painel de aeroporto": cada letra gira até assentar. Só anima quando o texto muda.
import { h } from './dom.js';

const POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const seen = new Map();
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function flap(key, text, { delay = 0 } = {}) {
  const str = String(text).trimEnd();
  const tiles = [];
  const words = str.split(' ').map((w) => h('span.word', [...w].map((c) => { const t = h('span.tile', { 'aria-hidden': 'true' }, c); tiles.push([t, c]); return t; })));
  const el = h('span.flap', { 'aria-label': str, role: 'text' }, words);
  const animate = !reduce && seen.get(key) !== str;
  seen.set(key, str);
  if (animate) {
    tiles.forEach(([tile, final], i) => {
      tile.textContent = ' ';
      let n = 0;
      const steps = 5 + (i % 4);
      setTimeout(() => {
        tile.classList.add('spin');
        const t = setInterval(() => {
          if (++n >= steps) { clearInterval(t); tile.textContent = final; tile.classList.remove('spin'); return; }
          tile.textContent = POOL[Math.floor(Math.random() * POOL.length)];
        }, 55);
      }, delay + i * 38);
    });
  }
  return el;
}

// Gráficos em SVG puro (sem bibliotecas).
import { svg } from './dom.js';
import { h } from './dom.js';
import { brlShort, monthShort } from './format.js';

export function sparkline(values, { label = '', w = 280, h: hh = 56, color = 'var(--lagoon)' } = {}) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (w - 8) + 4, hh - 6 - ((v - min) / span) * (hh - 14)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const last = pts.at(-1);
  return svg('svg', { class: 'spark', viewBox: `0 0 ${w} ${hh}`, role: 'img', 'aria-label': label, preserveAspectRatio: 'none' },
    svg('path', { d: `${d} L${last[0]} ${hh} L${pts[0][0]} ${hh} Z`, fill: color, opacity: 0.12 }),
    svg('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }),
    svg('circle', { cx: last[0], cy: last[1], r: 3.5, fill: color }));
}

/** Barras mês a mês (12 meses). `selected` = 'YYYY-MM' destacado; marca o mais barato. */
export function yearBars(series, selected) {
  if (!series.length) return null;
  const max = Math.max(...series.map((s) => s.maxCents));
  const min = Math.min(...series.map((s) => s.midCents));
  const cheapest = series.reduce((a, b) => (b.midCents < a.midCents ? b : a));
  return h('div.yearbars', { role: 'img', 'aria-label': `Preço típico mês a mês. Mais barato: ${monthShort(cheapest.month.slice(5))} (${brlShort(cheapest.midCents)}).` },
    series.map((s) => h(`div.yb${s.month === selected ? '.sel' : ''}${s === cheapest ? '.cheap' : ''}`, { title: `${monthShort(s.month.slice(5))}: ${brlShort(s.minCents)} a ${brlShort(s.maxCents)}` },
      h('span.yb-val', s === cheapest || s.month === selected ? brlShort(s.midCents).replace('R$', '').trim() : ''),
      h('span.yb-bar', h('i.yb-range', { style: { height: `${(s.maxCents / max) * 100}%` } }), h('i.yb-mid', { style: { height: `${(s.midCents / max) * 100}%` } })),
      h('span.yb-m', monthShort(s.month.slice(5)).slice(0, 3)))));
}

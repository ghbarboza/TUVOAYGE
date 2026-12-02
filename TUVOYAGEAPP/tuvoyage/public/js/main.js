import { h, replace } from './dom.js';
import { icon } from './icons.js';
import { connectEvents, disconnectEvents, isAdmin, post, refresh, store, subscribe } from './store.js';
import { avatar, iconBtn, notifySheets, spinner } from './ui.js';
import { navBadges } from './model.js';
import { loginView, changePasswordView } from './views/login.js';
import { dashboardView } from './views/dashboard.js';
import { moneyView } from './views/money.js';
import { staysView } from './views/stays.js';
import { destinationsView } from './views/destinations.js';
import { pollsView } from './views/polls.js';
import { groupView } from './views/group.js';
import { openAccount } from './views/profile.js';
import { openNotifications } from './views/notifications.js';

const ROUTES = [
  { id: 'inicio', label: 'Início', icon: 'home', view: dashboardView },
  { id: 'saldo', label: 'Saldo', icon: 'wallet', view: moneyView },
  { id: 'hospedagens', label: 'Hospedagens', icon: 'bed', view: staysView },
  { id: 'destinos', label: 'Destinos', icon: 'plane', view: destinationsView },
  { id: 'enquetes', label: 'Enquetes', icon: 'poll', view: pollsView },
  { id: 'grupo', label: 'Grupo', icon: 'users', view: groupView, desktopOnly: true },
];
const current = () => ROUTES.find((r) => r.id === location.hash.replace(/^#\/?/, '').split('?')[0]) || ROUTES[0];

const root = document.getElementById('app');
let shell = null; // { main, nav, ... } — o "casco" é montado uma vez por login
let pendingRender = false;

function typing() {
  const a = document.activeElement;
  return a && shell?.main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'range' && a.type !== 'checkbox' && a.type !== 'radio' && (a.value || '').length > 0;
}

function render() {
  const st = store.state;
  if (store.loading) return replace(root, h('div.splash', h('span.splash-mark', 'tuvoyage'), spinner()));
  if (!st) {
    shell = null;
    disconnectEvents();
    document.title = 'tuvoyage';
    return replace(root, loginView());
  }
  if (st.me.mustChange) {
    shell = null;
    return replace(root, changePasswordView());
  }
  connectEvents();
  if (!shell) shell = buildShell();
  paintShell(st);
  notifySheets(st);
  if (typing()) { pendingRender = true; return; }
  paintMain(st);
}

function paintMain(st) {
  const r = current();
  const y = window.scrollY;
  replace(shell.main, r.view(st));
  window.scrollTo(0, y);
  document.title = `${r.label} · ${st.trip.name}`;
  pendingRender = false;
}
document.addEventListener('focusout', () => { if (pendingRender && !typing() && store.state && shell) setTimeout(() => !typing() && paintMain(store.state), 50); });

function buildShell() {
  const nav = h('nav.nav', { 'aria-label': 'Principal' });
  const side = h('aside.side', h('a.brand', { href: '#/inicio' }, h('span.brand-mark', 'tuvoyage')), h('div.side-trip'), nav.cloneNode(false), h('div.side-foot'));
  const top = h('header.top', h('a.brand', { href: '#/inicio' }, h('span.brand-mark', 'tuvoyage')), h('span.top-trip'), h('div.top-actions'));
  const tabs = h('nav.tabs', { 'aria-label': 'Principal' });
  const main = h('main.main', { id: 'main', tabindex: '-1' });
  replace(root, h('div.app', side, h('div.col', top, main), tabs));
  return { side, top, tabs, main, sideNav: side.querySelector('.nav'), sideTrip: side.querySelector('.side-trip'), sideFoot: side.querySelector('.side-foot'), topActions: top.querySelector('.top-actions'), topTrip: top.querySelector('.top-trip') };
}

function paintShell(st) {
  const badges = navBadges(st);
  const id = current().id;
  const item = (r, cls) => h(`a.${cls}${r.id === id ? '.on' : ''}`, { href: `#/${r.id}`, 'aria-current': r.id === id ? 'page' : null }, icon(r.icon, 22), h('span', r.label), badges[r.id] ? h('span.badge', badges[r.id]) : null);
  replace(shell.sideNav, ROUTES.map((r) => item(r, 'nav-item')));
  replace(shell.tabs, ROUTES.filter((r) => !r.desktopOnly).map((r) => item(r, 'tab')));
  replace(shell.sideTrip, h('span.side-trip-name', st.trip.name));
  const bell = h('button.bell', { type: 'button', 'aria-label': `Avisos${st.notifications.unread ? `, ${st.notifications.unread} novos` : ''}`, onclick: openNotifications }, icon('bell', 22), st.notifications.unread ? h('span.badge.badge-abs', st.notifications.unread > 9 ? '9+' : st.notifications.unread) : null);
  const me = h('button.me', { type: 'button', 'aria-label': 'Minha conta', onclick: openAccount }, avatar(st.me, 34), h('span.me-name', st.me.name.split(' ')[0]));
  replace(shell.topActions, bell, h('a.icon-btn.top-group', { href: '#/grupo', 'aria-label': 'Grupo', title: 'Grupo' }, icon('users', 20)), me);
  replace(shell.topTrip, st.trip.name);
  replace(shell.sideFoot, h('button.me.me-side', { type: 'button', onclick: openAccount }, avatar(st.me, 36), h('span', h('strong', st.me.name), h('small', isAdmin() ? 'Organizador' : 'Participante'))));
}

document.addEventListener('tv:rerender', () => { if (store.state && shell) paintMain(store.state); });
window.addEventListener('hashchange', () => { if (store.state && shell) { paintShell(store.state); paintMain(store.state); window.scrollTo(0, 0); shell.main.focus({ preventScroll: true }); } });
subscribe(render);
if (!location.hash) history.replaceState(null, '', '#/inicio');
render();
refresh();
setInterval(() => { if (store.state && !document.hidden) render(); }, 60_000); // atualiza contagens regressivas

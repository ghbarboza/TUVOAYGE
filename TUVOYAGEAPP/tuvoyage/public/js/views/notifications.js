import { h } from '../dom.js';
import { icon } from '../icons.js';
import { post, refresh, store } from '../store.js';
import { btn, empty, openSheet, toast } from '../ui.js';
import { ago } from '../format.js';

const ICON = { poll: 'poll', payment: 'wallet', fare: 'plane', stay: 'bed' };

export function openNotifications() {
  const sh = openSheet({ title: 'Avisos', body: h('div.stack') });
  const draw = (st) => {
    const n = st.notifications;
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    sh.setBody(
      perm === 'default' ? h('div.note.row.between', h('span', 'Receba avisos no aparelho enquanto o app estiver aberto.'), btn('Ativar', { size: 'sm', onClick: async () => { await Notification.requestPermission(); draw(store.state); } })) : null,
      n.items.length ? [n.unread ? h('div.row.end', btn('Marcar tudo como lido', { kind: 'link', size: 'sm', onClick: async () => { await post('/api/notifications/read'); refresh(); } })) : null,
        h('ul.notifs', n.items.map((it) => h(`li.notif${it.readAt ? '' : '.unread'}`, h('a', { href: it.link || '#/inicio', onclick: () => { sh.close(); if (!it.readAt) post('/api/notifications/read', { ids: [it.id] }).then(refresh); } }, h('span.notif-ico', icon(ICON[it.kind] || 'bell', 18)), h('span', h('strong', it.title), it.body ? h('small', it.body) : null, h('small.when', ago(it.createdAt)))))))]
        : empty('Nenhum aviso ainda', 'Lembretes de enquete, pagamentos e quedas de preço aparecem aqui.'));
  };
  draw(store.state);
  sh.onState(draw);
}

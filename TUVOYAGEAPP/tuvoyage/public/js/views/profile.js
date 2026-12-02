import { h } from '../dom.js';
import { icon } from '../icons.js';
import { act, api, del, isAdmin, patch, post, refresh, store } from '../store.js';
import { avatar, btn, busy, field, input, openSheet, resizeImage, toast } from '../ui.js';

const COLORS = ['#0e7c86', '#d9482b', '#6b4fbb', '#c98a00', '#2f7d4f', '#b83b72', '#2a5fb0', '#8a5a2b'];

export function openAccount() {
  const sh = openSheet({ title: 'Minha conta', body: h('div.stack') });
  const draw = (st) => {
    const me = st.me;
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
      const f = file.files[0]; if (!f) return;
      try { const dataUrl = await resizeImage(f, { max: 320, square: true, quality: 0.85 }); await act(() => api('PUT', '/api/me/avatar', { dataUrl }), 'Foto atualizada'); } catch (e) { toast(e.message, 'error'); }
    } });
    const name = input({ type: 'text', value: me.name, maxlength: 60 });
    const phone = input({ type: 'tel', value: me.phone || '', placeholder: 'Opcional' });
    let color = me.color;
    const swatches = h('div.swatches', COLORS.map((c) => h('button.swatch', { type: 'button', style: { background: c }, 'aria-label': `Cor ${c}`, 'aria-pressed': String(c === color), onclick: (e) => { color = c; swatches.querySelectorAll('.swatch').forEach((s) => s.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } })));
    const saveProfile = btn('Salvar perfil', { size: 'sm', onClick: (e) => busy(e.currentTarget, () => act(() => patch('/api/me', { name: name.value, phone: phone.value, color }), 'Perfil salvo')) });
    const cur = input({ type: 'password', autocomplete: 'current-password' });
    const next = input({ type: 'password', autocomplete: 'new-password', minlength: 8 });
    const savePass = btn('Trocar senha', { kind: 'ghost', size: 'sm', onClick: (e) => busy(e.currentTarget, async () => { if (await act(() => post('/api/me/password', { current: cur.value, next: next.value }), 'Senha alterada')) { cur.value = ''; next.value = ''; } }) });
    sh.setBody(
      h('div.row', avatar(me, 72), h('div.stack-sm', h('strong', `@${me.username}`), h('div.row.wrap', btn('Trocar foto', { kind: 'ghost', size: 'sm', ico: 'camera', onClick: () => file.click() }), me.avatarV ? btn('Remover', { kind: 'link', size: 'sm', onClick: () => act(() => del('/api/me/avatar')) }) : null), file)),
      field('Nome', name), field('Telefone', phone), h('div.field', h('span.field-label', 'Cor do seu perfil'), swatches), h('div.row.end', saveProfile),
      h('hr'), h('h3', 'Senha'), field('Senha atual', cur), field('Nova senha', next, { hint: 'Pelo menos 8 caracteres.' }), h('div.row.end', savePass),
      h('hr'), h('div.row.wrap', h('a.btn.btn-ghost', { href: '#/grupo', onclick: () => sh.close() }, icon('users', 18), h('span', isAdmin() ? 'Grupo e ajustes' : 'Grupo')), btn('Sair', { kind: 'ghost', ico: 'logout', onClick: async () => { await post('/api/auth/logout'); sh.close(); refresh(); } })));
  };
  draw(store.state);
  sh.onState((s) => { if (!sh.el.contains(document.activeElement)) draw(s); });
}

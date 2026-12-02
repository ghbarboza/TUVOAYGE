import { h } from '../dom.js';
import { flap } from '../flap.js';
import { post, refresh } from '../store.js';
import { btn, busy, field, input, toast } from '../ui.js';
import { icon } from '../icons.js';

const CITIES = ['LISBOA', 'FLORIANOPOLIS', 'SALVADOR', 'BUENOS AIRES', 'NOVA YORK', 'FERNANDO DE NORONHA'];

function brandPanel() {
  let i = 0;
  const slot = h('span.login-city');
  const show = () => { slot.replaceChildren(flap('login', CITIES[i++ % CITIES.length].padEnd(19, ' '))); };
  show();
  const t = setInterval(() => { if (!slot.isConnected) return clearInterval(t); show(); }, 3800);
  return h('section.login-brand',
    h('span.brand-mark.brand-xl', 'tuvoyage'),
    h('p.login-tag', 'A viagem do grupo, num lugar só.'),
    h('div.login-board', h('span.login-board-label', 'Próximo destino'), slot),
    h('ul.login-points', h('li', icon('wallet', 18), 'Saldo do grupo sempre atualizado'), h('li', icon('poll', 18), 'Enquetes com prazo e lembretes'), h('li', icon('bed', 18), 'Hospedagens avaliadas por todo mundo')));
}

export function loginView() {
  const user = input({ type: 'text', name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, autofocus: true });
  const pass = input({ type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const err = h('p.form-error', { role: 'alert', hidden: true });
  const submit = btn('Entrar', { type: 'submit', full: true });
  const form = h('form.login-form', {
    onsubmit: (e) => {
      e.preventDefault();
      busy(submit, async () => {
        err.hidden = true;
        try {
          await post('/api/auth/login', { username: user.value, password: pass.value });
          await refresh();
        } catch (ex) {
          err.textContent = ex.message;
          err.hidden = false;
          pass.value = '';
          pass.focus();
        }
      });
    },
  }, h('h1', 'Entrar'), field('Usuário', user), field('Senha', pass), err, submit,
    h('p.muted.small', 'Ainda não tem acesso? Peça ao organizador da viagem para cadastrar você.'));
  return h('div.login', brandPanel(), h('section.login-panel', form));
}

export function changePasswordView() {
  const cur = input({ type: 'password', autocomplete: 'current-password', required: true, autofocus: true });
  const next = input({ type: 'password', autocomplete: 'new-password', required: true, minlength: 8 });
  const again = input({ type: 'password', autocomplete: 'new-password', required: true, minlength: 8 });
  const err = h('p.form-error', { role: 'alert', hidden: true });
  const submit = btn('Salvar nova senha', { type: 'submit', full: true });
  const form = h('form.login-form', {
    onsubmit: (e) => {
      e.preventDefault();
      err.hidden = true;
      if (next.value !== again.value) { err.textContent = 'As duas senhas novas não são iguais.'; err.hidden = false; return; }
      busy(submit, async () => {
        try {
          await post('/api/me/password', { current: cur.value, next: next.value });
          toast('Senha alterada. Bem-vindo!', 'ok');
          await refresh();
        } catch (ex) { err.textContent = ex.message; err.hidden = false; }
      });
    },
  }, h('h1', 'Escolha sua senha'), h('p.muted', 'Você entrou com uma senha provisória. Defina uma só sua para continuar.'),
    field('Senha provisória', cur), field('Nova senha', next, { hint: 'Pelo menos 8 caracteres.' }), field('Repita a nova senha', again), err, submit);
  return h('div.login', brandPanel(), h('section.login-panel', form));
}

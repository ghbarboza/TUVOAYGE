import crypto from 'node:crypto';

const N = 16384; // custo do scrypt (padrão do Node, ~50ms)

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64, { N });
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, n, saltB64, keyB64] = stored.split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(keyB64, 'base64');
    const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n) });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Hash usado só para o usuário "fantasma": mantém o tempo de resposta igual quando o login não existe. */
export const DUMMY_HASH = hashPassword('tuvoyage-dummy-password');

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Alfabeto sem caracteres ambíguos (0/O, 1/l/I) para senhas provisórias fáceis de ditar no WhatsApp.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function tempPassword(len = 10) {
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

export const randomFileName = (ext) => `${crypto.randomBytes(16).toString('hex')}${ext}`;

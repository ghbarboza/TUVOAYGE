// Configuração central. Tudo pode ser sobrescrito por variáveis de ambiente
// (ou por um arquivo .env na raiz do projeto, lido sem nenhuma dependência).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  process.loadEnvFile(path.join(root, '.env'));
} catch {
  // sem .env: segue com os padrões
}

const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export const config = {
  root,
  port: num(process.env.PORT, 3000),
  host: process.env.HOST || '0.0.0.0',
  dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data'),
  publicDir: path.join(root, 'public'),
  // Fuso usado para "hoje", vencimentos e horários de lembrete.
  tz: process.env.APP_TZ || 'America/Sao_Paulo',
  // Só ligue TRUST_PROXY=1 quando estiver atrás de um proxy confiável (Render, Fly, Nginx...).
  trustProxy: process.env.TRUST_PROXY === '1',
  cookieSecure: process.env.COOKIE_SECURE === '1',
  sessionDays: num(process.env.SESSION_DAYS, 30),
  defaultMaxMembers: num(process.env.MAX_MEMBERS, 12),
  hardMaxMembers: 50,
  // Provedor opcional de preços ao vivo (Aviasales/Travelpayouts). Vazio = só estimativa.
  travelpayoutsToken: process.env.TRAVELPAYOUTS_TOKEN || '',
  // Endereço público usado nos textos de convite (ex.: https://tuvoyage.onrender.com)
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, ''),
};

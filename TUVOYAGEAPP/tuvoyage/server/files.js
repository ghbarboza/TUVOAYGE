// Armazenamento de arquivos no disco (avatares e comprovantes). Recebe data URLs e valida tipo/tamanho.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { bad } from './http.js';
import { randomFileName } from './util/crypto.js';

const dir = path.join(config.dataDir, 'uploads');
const TYPES = {
  'image/jpeg': { ext: '.jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 },
  'image/png': { ext: '.png', magic: (b) => b.subarray(1, 4).toString() === 'PNG' },
  'image/webp': { ext: '.webp', magic: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
  'application/pdf': { ext: '.pdf', magic: (b) => b.subarray(0, 4).toString() === '%PDF' },
};

/** Salva uma data URL e devolve o nome do arquivo. `allow` = lista de mimes aceitos. */
export function saveDataUrl(dataUrl, { allow, maxBytes, label }) {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(typeof dataUrl === 'string' ? dataUrl : '');
  if (!m || !allow.includes(m[1]) || !TYPES[m[1]]) throw bad(`${label}: formato não aceito.`);
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > maxBytes) throw bad(`${label}: arquivo vazio ou maior que ${Math.round(maxBytes / 1024)} KB.`);
  if (!TYPES[m[1]].magic(buf)) throw bad(`${label}: o arquivo não parece ser ${m[1]}.`);
  const name = randomFileName(TYPES[m[1]].ext);
  fs.writeFileSync(path.join(dir, name), buf);
  return name;
}

export function fileInfo(name) {
  if (!name || !/^[a-f0-9]{32}\.(jpg|png|webp|pdf)$/.test(name)) return null;
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(name);
  const mime = Object.keys(TYPES).find((k) => TYPES[k].ext === ext);
  return { file, mime };
}

export function removeFile(name) {
  const info = fileInfo(name);
  if (info) fs.rmSync(info.file, { force: true });
}

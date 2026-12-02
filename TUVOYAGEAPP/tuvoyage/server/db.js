// Banco SQLite embutido no Node (node:sqlite). Valores em dinheiro ficam sempre em CENTAVOS (inteiros).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(path.join(config.dataDir, 'uploads'), { recursive: true });

export const db = new DatabaseSync(path.join(config.dataDir, 'tuvoyage.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');

const MIGRATIONS = [
  /* v1 */ `
  CREATE TABLE users (
    id            INTEGER PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
    phone         TEXT,
    avatar        TEXT,
    avatar_v      INTEGER NOT NULL DEFAULT 0,
    color         TEXT NOT NULL DEFAULT '#0f766e',
    must_change   INTEGER NOT NULL DEFAULT 0,
    active        INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    last_seen_at  TEXT
  );
  CREATE TABLE sessions (
    id_hash    TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    ua         TEXT
  );
  CREATE INDEX idx_sessions_user ON sessions(user_id);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE installments (
    id           INTEGER PRIMARY KEY,
    label        TEXT NOT NULL,
    due_date     TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    created_at   TEXT NOT NULL
  );
  CREATE TABLE payments (
    id            INTEGER PRIMARY KEY,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
    paid_on       TEXT NOT NULL,
    txid          TEXT,
    payer_name    TEXT,
    note          TEXT,
    proof_file    TEXT,
    status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
    reject_reason TEXT,
    flags         TEXT,
    created_at    TEXT NOT NULL,
    reviewed_by   INTEGER REFERENCES users(id),
    reviewed_at   TEXT
  );
  CREATE UNIQUE INDEX uq_payments_txid ON payments(txid) WHERE txid IS NOT NULL AND status <> 'rejected';
  CREATE INDEX idx_payments_user ON payments(user_id, status);
  CREATE TABLE expenses (
    id           INTEGER PRIMARY KEY,
    description  TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    spent_on     TEXT NOT NULL,
    category     TEXT NOT NULL DEFAULT 'outros',
    created_by   INTEGER NOT NULL REFERENCES users(id),
    created_at   TEXT NOT NULL
  );

  CREATE TABLE stays (
    id          INTEGER PRIMARY KEY,
    url         TEXT NOT NULL,
    url_key     TEXT NOT NULL UNIQUE,
    platform    TEXT NOT NULL,
    title       TEXT NOT NULL,
    location    TEXT,
    image_url   TEXT,
    total_cents INTEGER,
    capacity    INTEGER,
    nights      INTEGER,
    status      TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review','finalist','chosen','discarded')),
    notes       TEXT,
    added_by    INTEGER NOT NULL REFERENCES users(id),
    created_at  TEXT NOT NULL
  );
  CREATE TABLE stay_ratings (
    stay_id   INTEGER NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
    user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    criterion TEXT NOT NULL,
    score     REAL NOT NULL CHECK (score >= 0 AND score <= 5),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (stay_id, user_id, criterion)
  );
  CREATE TABLE stay_comments (
    id         INTEGER PRIMARY KEY,
    stay_id    INTEGER NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_stay_comments ON stay_comments(stay_id);

  CREATE TABLE destinations (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    country    TEXT,
    iata       TEXT NOT NULL,
    month      TEXT NOT NULL,
    note       TEXT,
    region     TEXT,
    base_cents INTEGER,
    target_cents INTEGER,
    status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','chosen','discarded')),
    added_by   INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  );
  CREATE TABLE destination_votes (
    destination_id INTEGER NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
    user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (destination_id, user_id)
  );
  CREATE TABLE fare_quotes (
    id             INTEGER PRIMARY KEY,
    destination_id INTEGER NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
    source         TEXT NOT NULL CHECK (source IN ('model','live','observed')),
    min_cents      INTEGER NOT NULL,
    mid_cents      INTEGER NOT NULL,
    max_cents      INTEGER NOT NULL,
    detail         TEXT,
    captured_at    TEXT NOT NULL
  );
  CREATE INDEX idx_fare_quotes ON fare_quotes(destination_id, captured_at);
  CREATE TABLE fare_observations (
    id          INTEGER PRIMARY KEY,
    origin      TEXT NOT NULL,
    dest        TEXT NOT NULL,
    month       TEXT NOT NULL,
    price_cents INTEGER NOT NULL CHECK (price_cents > 0),
    source      TEXT NOT NULL DEFAULT 'manual',
    note        TEXT,
    user_id     INTEGER REFERENCES users(id),
    observed_at TEXT NOT NULL
  );
  CREATE INDEX idx_fare_obs ON fare_observations(origin, dest, month);

  CREATE TABLE polls (
    id          INTEGER PRIMARY KEY,
    question    TEXT NOT NULL,
    description TEXT,
    multi       INTEGER NOT NULL DEFAULT 0,
    deadline    TEXT NOT NULL,
    closed_at   TEXT,
    created_by  INTEGER NOT NULL REFERENCES users(id),
    created_at  TEXT NOT NULL
  );
  CREATE TABLE poll_options (
    id      INTEGER PRIMARY KEY,
    poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    label   TEXT NOT NULL,
    pos     INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE poll_votes (
    poll_id   INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    option_id INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
    user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    voted_at  TEXT NOT NULL,
    PRIMARY KEY (poll_id, option_id, user_id)
  );
  CREATE TABLE poll_views (
    poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seen_at TEXT NOT NULL,
    PRIMARY KEY (poll_id, user_id)
  );

  CREATE TABLE notifications (
    id         INTEGER PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,
    title      TEXT NOT NULL,
    body       TEXT,
    link       TEXT,
    dedupe_key TEXT,
    created_at TEXT NOT NULL,
    read_at    TEXT
  );
  CREATE UNIQUE INDEX uq_notif_dedupe ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
  CREATE INDEX idx_notif_user ON notifications(user_id, read_at, id);

  CREATE TABLE activity (
    id         INTEGER PRIMARY KEY,
    user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    kind       TEXT NOT NULL,
    text       TEXT NOT NULL,
    link       TEXT,
    created_at TEXT NOT NULL
  );
  `,
];

const current = db.prepare('PRAGMA user_version').get().user_version;
for (let v = current; v < MIGRATIONS.length; v++) {
  db.exec('BEGIN');
  try {
    db.exec(MIGRATIONS[v]);
    db.exec(`PRAGMA user_version = ${v + 1}`);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// Atalhos que convertem undefined em null (node:sqlite não aceita undefined).
const nn = (a) => a.map((x) => (x === undefined ? null : x));
export const get = (sql, ...p) => db.prepare(sql).get(...nn(p));
export const all = (sql, ...p) => db.prepare(sql).all(...nn(p));
export const run = (sql, ...p) => db.prepare(sql).run(...nn(p));
export const insert = (sql, ...p) => Number(db.prepare(sql).run(...nn(p)).lastInsertRowid);

/** Executa fn dentro de uma transação (com rollback em erro). Não aninhar. */
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------- configurações ----------
const DEFAULT_SETTINGS = {
  trip_name: 'Nossa viagem',
  trip_start: '',
  trip_end: '',
  origin_iata: 'GRU',
  max_members: String(config.defaultMaxMembers),
  pix_key: '',
  pix_name: '',
  goal_cents: '0',
  group_note: '',
};

export function getSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}

export function setSetting(key, value) {
  if (!(key in DEFAULT_SETTINGS)) throw new Error(`Configuração desconhecida: ${key}`);
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    String(value),
  );
}

export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

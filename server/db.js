import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { pickColor } from '../shared/colors.js';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, 'graphplanner.sqlite'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS plans (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  archived    INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nodes (
  id           TEXT PRIMARY KEY,
  plan_id      TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  target_count INTEGER NOT NULL DEFAULT 1,
  done_count   INTEGER NOT NULL DEFAULT 0,
  x            REAL NOT NULL DEFAULT 0,
  y            REAL NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_nodes_plan ON nodes(plan_id);

CREATE TABLE IF NOT EXISTS edges (
  id        TEXT PRIMARY KEY,
  plan_id   TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  UNIQUE (source_id, target_id)
);
CREATE INDEX IF NOT EXISTS idx_edges_plan ON edges(plan_id);

CREATE TABLE IF NOT EXISTS assignments (
  node_id    TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  person     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (node_id, person)
);

CREATE TABLE IF NOT EXISTS contributions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id    TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  person     TEXT NOT NULL,
  amount     INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contrib_node ON contributions(node_id);

-- Wpis w kalendarzu: „tego dnia ten projekt”. done = 0 to plan, done = 1 to
-- wykonana praca. auto = 1 oznacza wpis dodany samoczynnie po odhaczeniu zadania.
CREATE TABLE IF NOT EXISTS entries (
  id         TEXT PRIMARY KEY,
  plan_id    TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  note       TEXT NOT NULL DEFAULT '',
  auto       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (plan_id, day)
);
CREATE INDEX IF NOT EXISTS idx_entries_day ON entries(day);
`);

/* ---------- migracje baz sprzed kalendarza ---------- */

const hasColumn = (table, column) =>
  db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);

db.transaction(() => {
  if (!hasColumn('plans', 'color')) {
    db.exec("ALTER TABLE plans ADD COLUMN color TEXT NOT NULL DEFAULT ''");
    const used = [];
    for (const { id } of db.prepare('SELECT id FROM plans ORDER BY created_at').all()) {
      const color = pickColor(used);
      used.push(color);
      db.prepare('UPDATE plans SET color = ? WHERE id = ?').run(color, id);
    }
  }
  if (!hasColumn('contributions', 'day')) {
    db.exec("ALTER TABLE contributions ADD COLUMN day TEXT NOT NULL DEFAULT ''");
    db.exec('UPDATE contributions SET day = substr(created_at, 1, 10)');
  }
  // Tagi jako tablica JSON – filtruje je klient, więc osobna tabela nic by nie dała.
  for (const table of ['plans', 'nodes']) {
    if (!hasColumn(table, 'tags')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'`);
    }
  }
})();

export const now = () => new Date().toISOString();
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

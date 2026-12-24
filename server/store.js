import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { studioTables } from './studio-store.js';
import { quoteTables } from './quotes.js';
import { seed } from './seed.js';

export function workspaceTables(database, schema = 'main', initialize = true) {
  if (initialize) database.exec(`
    CREATE TABLE IF NOT EXISTS ${schema}.workspace (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ${schema}.media (
      project_id TEXT NOT NULL,
      record_id TEXT NOT NULL,
      mime TEXT NOT NULL,
      name TEXT NOT NULL,
      bytes BLOB NOT NULL,
      PRIMARY KEY (project_id, record_id)
    );
  `);
  return {
    studio: studioTables(database, schema),
    quotes: quoteTables(database, schema),
    read() {
      const row = database.prepare(`SELECT body FROM ${schema}.workspace WHERE id = 1`).get();
      return row ? JSON.parse(row.body) : null;
    },
    save(state) {
      database.prepare(`INSERT INTO ${schema}.workspace VALUES (1, ?)
        ON CONFLICT (id) DO UPDATE SET body = excluded.body`).run(JSON.stringify(state));
    },
    getMedia(project, id) {
      return database.prepare(`SELECT mime, name, bytes FROM ${schema}.media WHERE project_id = ? AND record_id = ?`).get(project, id);
    },
    listMedia(project) {
      return database.prepare(`SELECT record_id, mime, name, bytes FROM ${schema}.media WHERE project_id = ?`).iterate(project);
    },
    changeMedia(project, id, file) {
      if (file) database.prepare(`INSERT INTO ${schema}.media VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (project_id, record_id) DO UPDATE SET mime = excluded.mime, name = excluded.name, bytes = excluded.bytes
      `).run(project, id, file.mime, file.name, file.bytes);
      else database.prepare(`DELETE FROM ${schema}.media WHERE project_id = ? AND record_id = ?`).run(project, id);
    },
  };
}

export function inTransaction(database, change) {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = change();
    database.exec('COMMIT');
    return result;
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK');
    throw error;
  }
}

export function openStore(path, initialState = seed) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  const tables = workspaceTables(database);
  inTransaction(database, () => {
    if (!tables.read()) tables.save(initialState());
  });
  return {
    ...tables,
    projectWrite: change => inTransaction(database, change),
    transact: (change) => inTransaction(database, () => {
      const state = tables.read();
      const result = change(state);
      tables.save(state);
      return result;
    }),
    close: () => database.close(),
  };
}

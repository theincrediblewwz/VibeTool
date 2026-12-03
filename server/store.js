import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { seed } from './seed.js';

export function openStore(path, initialState = seed) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS media (
      project_id TEXT NOT NULL,
      record_id TEXT NOT NULL,
      mime TEXT NOT NULL,
      name TEXT NOT NULL,
      bytes BLOB NOT NULL,
      PRIMARY KEY (project_id, record_id)
    );
  `);
  if (!database.prepare('SELECT id FROM workspace WHERE id = 1').get()) {
    database.prepare('INSERT OR IGNORE INTO workspace (id, body) VALUES (1, ?)').run(JSON.stringify(initialState()));
  }

  const select = database.prepare('SELECT body FROM workspace WHERE id = 1');
  const update = database.prepare('UPDATE workspace SET body = ? WHERE id = 1');
  const saveMedia = database.prepare(`
    INSERT INTO media VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (project_id, record_id) DO UPDATE
    SET mime = excluded.mime, name = excluded.name, bytes = excluded.bytes
  `);
  const deleteMedia = database.prepare('DELETE FROM media WHERE project_id = ? AND record_id = ?');
  const readMedia = database.prepare('SELECT mime, name, bytes FROM media WHERE project_id = ? AND record_id = ?');

  const read = () => JSON.parse(select.get().body);
  return {
    read,
    getMedia: (project, id) => readMedia.get(project, id),
    changeMedia(project, id, file) {
      if (file) saveMedia.run(project, id, file.mime, file.name, file.bytes);
      else deleteMedia.run(project, id);
    },
    transact(change) {
      database.exec('BEGIN IMMEDIATE');
      try {
        const state = read();
        const result = change(state);
        update.run(JSON.stringify(state));
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => database.close(),
  };
}

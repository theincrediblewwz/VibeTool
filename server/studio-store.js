// Keep the original workspace JSON and attachments byte-for-byte independent of
// visual edits. Older builds can still update their own table in the same file.
export function studioTables(db, schema) {
  const table = schema + '.studio_versions';
  const exists = () => !!db.prepare("SELECT 1 FROM " + schema + ".sqlite_master WHERE type='table' AND name='studio_versions'").get();
  function ensure() {
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (
      project TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
      title TEXT NOT NULL, type TEXT NOT NULL, scope TEXT NOT NULL, actor TEXT NOT NULL,
      createdAt TEXT NOT NULL, summary TEXT NOT NULL, pending INTEGER NOT NULL,
      request TEXT, signature TEXT, body TEXT NOT NULL,
      PRIMARY KEY(project,id,version), UNIQUE(project,actor,request))`);
  }
  function ensureImages() {
    db.exec('CREATE TABLE IF NOT EXISTS '+schema+'.studio_images (project TEXT NOT NULL, hash TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY(project,hash))');
  }
  const imagesExist = () => !!db.prepare("SELECT 1 FROM " + schema + ".sqlite_master WHERE type='table' AND name='studio_images'").get();
  const meta = 'id,version,title,type,scope,actor,createdAt,summary,pending';
  return {
    image(project, hash, metadata = false) {
      return imagesExist() && db.prepare('SELECT '+(metadata?'mime':'mime,bytes')+' FROM '+schema+'.studio_images WHERE project=? AND hash=?').get(project, hash);
    },
    putImage(project, hash, mime, bytes) {
      ensureImages();
      db.prepare('INSERT OR IGNORE INTO '+schema+'.studio_images VALUES(?,?,?,?)').run(project,hash,mime,bytes);
    },
    list(project) {
      if (!exists()) return [];
      return db.prepare(`SELECT ${meta} FROM ${table} WHERE project=? AND rowid IN
        (SELECT max(rowid) FROM ${table} WHERE project=? GROUP BY id) ORDER BY rowid DESC`).all(project, project);
    },
    changes(project, id, page, actor, limit = 30) {
      if (!exists()) return [];
      const filters = [project];
      if (id) filters.push(id);
      if (actor) filters.push(actor);
      return db.prepare(`SELECT ${meta} FROM ${table} WHERE project=?${id ? ' AND id=?' : ''}${actor ? ' AND actor=?' : ''}
        ORDER BY rowid DESC LIMIT ? OFFSET ?`).all(...filters, limit, (page - 1) * 30);
    },
    get(project, id, version) {
      if (!exists()) return null;
      const row = db.prepare(`SELECT ${meta},body FROM ${table} WHERE project=? AND id=? AND version<=?
        ORDER BY version DESC LIMIT 1`).get(project, id, version ?? Number.MAX_SAFE_INTEGER);
      if (!row || (version != null && row.version !== version)) return null;
      const { body, ...info } = row;
      const { firstChanges, ...document } = JSON.parse(body);
      return { ...info, document, firstChanges };
    },
    receipt(project, actor, request) {
      return request && exists() && db.prepare(`SELECT id,version,signature FROM ${table}
        WHERE project=? AND actor=? AND request=?`).get(project, actor, request);
    },
    append(project, doc, version, actor, summary, request, signature) {
      ensure();
      db.prepare(`INSERT INTO ${table} VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        project, doc.id, version, doc.title, doc.type, doc.scope ?? '', actor, new Date().toISOString(),
        summary, Number(!!doc.pending), request || null, signature, JSON.stringify(doc));
    },
    copyTo(project, target) {
      if (!exists()) return;
      if (imagesExist()) {
        for (const row of db.prepare('SELECT * FROM '+schema+'.studio_images WHERE project=?').iterate(project))
          target.putImage(project,row.hash,row.mime,row.bytes);
      }
      target.importRows(db.prepare(`SELECT * FROM ${table} WHERE project=? ORDER BY rowid`).iterate(project));
    },
    importRows(rows) {
      ensure();
      const insert = db.prepare(`INSERT INTO ${table} VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const row of rows) insert.run(...Object.values(row));
    },
  };
}

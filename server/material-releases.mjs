import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fail } from './http.mjs';
import { canonicalMaterialPath } from './material-sources.mjs';
import { atomic } from './storage.mjs';

export function initMaterialReleases(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS material_release_events (
      id INTEGER PRIMARY KEY,
      material_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('publish','withdraw')),
      sha256 TEXT,
      file_identity TEXT,
      actor_id TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      public_metadata TEXT
    );
    CREATE INDEX IF NOT EXISTS material_release_history ON material_release_events(material_id, id DESC);
  `);
  atomic(db, () => {
    if (!db.prepare('PRAGMA table_info(material_release_events)').all().some(row => row.name === 'public_metadata')) {
      db.exec('ALTER TABLE material_release_events ADD COLUMN public_metadata TEXT');
    }
  });
}

export function latestMaterialReleases(db) {
  const records = db.prepare(`SELECT event.* FROM material_release_events event
    JOIN (SELECT MAX(id) AS id FROM material_release_events GROUP BY material_id) latest USING(id)`).all();
  return new Map(records.map(record => [record.material_id, record]));
}

export function materialHistory(db, id) {
  return db.prepare(`SELECT event.id,event.action,event.sha256,event.note,event.public_metadata,event.created_at AS createdAt,
    COALESCE(users.name,'已移除账号') AS actorName FROM material_release_events event
    LEFT JOIN users ON users.id=event.actor_id WHERE event.material_id=? ORDER BY event.id DESC LIMIT 25`).all(id).map(({ public_metadata, ...event }) => ({
    ...event, metadata: public_metadata ? JSON.parse(public_metadata) : null
  }));
}

export function latestMaterialRelease(db, id) {
  return db.prepare('SELECT * FROM material_release_events WHERE material_id=? ORDER BY id DESC LIMIT 1').get(id);
}

export function latestPublishedMaterialRelease(db, id) {
  return db.prepare("SELECT * FROM material_release_events WHERE material_id=? AND action='publish' ORDER BY id DESC LIMIT 1").get(id);
}

export function recordMaterialRelease(db, id, action, asset, actor, note, metadata = null) {
  return db.prepare(`INSERT INTO material_release_events(material_id,action,sha256,file_identity,actor_id,note,created_at,public_metadata)
    VALUES(?,?,?,?,?,?,?,?)`).run(id, action, asset?.sha256 ?? null, asset?.identity ?? null, actor, note, new Date().toISOString(),
    metadata === null ? null : JSON.stringify(metadata));
}

export function fileIdentity(details) {
  return [details.dev, details.ino, details.size, details.mtimeNs, details.ctimeNs].map(String).join(':');
}

export function assertMaterialIdentity(asset) {
  try {
    const details = lstatSync(asset.file, { bigint: true });
    if (details.isFile() && relative(asset.file, realpathSync(asset.file)) === '' && fileIdentity(details) === asset.identity) return;
  } catch { /* A missing or moved file also requires another review. */ }
  fail(409, '原文件已发生变更，请重新核对');
}

export async function openMaterial(rootPath, subpath) {
  if (!canonicalMaterialPath(subpath)) fail(404, '资料文件不在已配置的目录内');
  let handle;
  try {
    const root = await realpath(resolve(rootPath));
    const requested = join(root, ...subpath.split('/'));
    const file = await realpath(requested);
    if (relative(requested, file) !== '') fail(404, '资料文件不在已配置的目录内');
    const before = await lstat(file, { bigint: true });
    if (!before.isFile()) fail(404, '资料文件暂不可用');
    handle = await open(file, 'r');
    const details = await handle.stat({ bigint: true });
    const identity = fileIdentity(details);
    const asset = { handle, details, identity, file };
    if (!details.isFile() || identity !== fileIdentity(before)) fail(409, '原文件已发生变更，请重新核对');
    assertMaterialIdentity(asset);
    return asset;
  } catch (error) {
    await handle?.close();
    if (error.status) throw error;
    fail(404, '资料文件暂不可用');
  }
}

export async function fingerprintMaterial(asset) {
  const hash = createHash('sha256');
  for await (const chunk of asset.handle.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
  if (fileIdentity(await asset.handle.stat({ bigint: true })) !== asset.identity) fail(409, '原文件在复核时发生变化，请重新核对');
  assertMaterialIdentity(asset);
  return { sha256: hash.digest('hex'), identity: asset.identity };
}

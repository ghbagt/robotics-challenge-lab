import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { crc32 } from 'node:zlib';
import { acceptsModel, requiredRouteLessons, scopedHardwareModels } from './learning-paths.mjs';
import { kitCommandNotes, kitSourceNotes } from './kit-teaching.mjs';

const identifier = /^[a-z0-9][a-z0-9-]{0,70}$/;
const safeName = /^(?:[a-z0-9][a-z0-9._-]*\/)*(?:[a-z0-9][a-z0-9._-]*\.[a-z0-9]+|Dockerfile|Makefile)$/i;
const textExt = /(?:Dockerfile|Makefile|\.(?:md|txt|py|js|mjs|sh|ps1|json|jsonl|log|yaml|yml|csv|tsv|ini|toml|xml|launch|lock|conf|dockerignore))$/i;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function imageType(path, bytes) {
  const extension = extname(path).toLowerCase();
  if (extension === '.png' && bytes.subarray(0, 8).equals(pngSignature)) return 'image/png';
  if ((extension === '.jpg' || extension === '.jpeg') && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (extension === '.webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (extension === '.gif' && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'image/gif';
  if (extension === '.svg' && /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/.test(bytes.toString('utf8', 0, 1024))) return 'image/svg+xml';
  return null;
}

function checkedFile(folder, path) {
  if (typeof path !== 'string' || !safeName.test(path) || path.includes('..')) throw new Error('Kit file has invalid name');
  const location = realpathSync(join(folder, path));
  const remainder = relative(folder, location);
  if (!remainder || remainder.startsWith('..' + sep) || remainder === '..' || isAbsolute(remainder)) throw new Error('Kit file is outside its directory');
  const stat = statSync(location);
  if (!stat.isFile() || stat.size > 1_500_000) throw new Error('Kit file exceeds limit or is not a regular file');
  return readFileSync(location);
}

function archive(files) {
  const chunks = [];
  const directory = [];
  let position = 0;
  for (const { path, bytes } of files) {
    const name = Buffer.from(path);
    const checksum = crc32(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x21, 12); // 1980-01-01, fixed for repeatable archives.
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    chunks.push(local, name, bytes);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(bytes.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(position, 42);
    directory.push(central, name);
    position += local.length + name.length + bytes.length;
  }
  const footer = Buffer.alloc(22);
  footer.writeUInt32LE(0x06054b50);
  footer.writeUInt16LE(files.length, 8);
  footer.writeUInt16LE(files.length, 10);
  footer.writeUInt32LE(directory.reduce((total, item) => total + item.length, 0), 12);
  footer.writeUInt32LE(position, 16);
  return Buffer.concat([...chunks, ...directory, footer]);
}

function variant(manifest, lessonId, entry, files, mode) {
  const allFiles = [...files].sort((left, right) => left.path.localeCompare(right.path, 'en'));
  const checksums = allFiles.map(({ path, bytes }) => hash(bytes) + '  ' + path).join('\n') + '\n';
  const info = { id: manifest.id, title: manifest.title, lessonId, version: manifest.version, mode, entry: entry.entry,
    models: entry.hardware?.models || [], ...(mode === 'hardware' ? { hardware: entry.hardware } : {}) };
  const payload = archive([...allFiles,
    { path: 'KIT.json', bytes: Buffer.from(JSON.stringify(info, null, 2) + '\n') },
    { path: 'MANIFEST.sha256', bytes: Buffer.from(checksums) }]);
  return { ...info, bytes: payload, sha256: hash(payload), files: allFiles };
}

const fileMetadata = (file) => ({ id: file.id, path: file.path, label: file.label, description: file.description,
  bytes: file.bytes.length, preview: textExt.test(file.path), image: Boolean(file.imageType), hardwareOnly: file.hardwareOnly === true });

const releaseVersion = /^[a-z0-9][a-z0-9.-]{0,29}$/i;
const shaPattern = /^[a-f0-9]{64}$/;

export function initKitReleases(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS lesson_kit_releases (
      lesson_id TEXT PRIMARY KEY,
      release_sha256 TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK(visibility IN ('staged', 'published')),
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS lesson_kit_release_history (
      id INTEGER PRIMARY KEY,
      lesson_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('stage', 'publish', 'default')),
      previous_sha256 TEXT NOT NULL,
      previous_visibility TEXT NOT NULL,
      release_sha256 TEXT NOT NULL,
      visibility TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lesson_kit_release_history_lesson ON lesson_kit_release_history(lesson_id, id DESC);
    -- Older default restores recorded their exact digest only in the history.
    INSERT OR IGNORE INTO lesson_kit_releases (lesson_id, release_sha256, visibility, updated_at)
      SELECT h.lesson_id,h.release_sha256,h.visibility,h.created_at FROM lesson_kit_release_history h
      JOIN (SELECT lesson_id,MAX(id) AS id FROM lesson_kit_release_history GROUP BY lesson_id) current USING(id)
      WHERE h.action='default' AND h.visibility='published';
  `);
}

function foldersAt(root) {
  try { return readdirSync(root, { withFileTypes: true }).filter(dir => dir.isDirectory()); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return []; }
}

function readManifest(folder, expectedId, expectedVersion) {
  const manifest = JSON.parse(checkedFile(folder, 'kit.json').toString('utf8').replace(/^\uFEFF/, ''));
  if (manifest.id !== expectedId || typeof manifest.title !== 'string' || !manifest.title.trim() ||
      !releaseVersion.test(manifest.version || '') || manifest.version.includes('..') ||
      (expectedVersion && expectedVersion !== manifest.version)) {
    throw new Error('Kit identity or version is invalid: ' + expectedId);
  }
  if (!Array.isArray(manifest.files) || !manifest.files.length || manifest.files.length > 160) {
    throw new Error('Invalid kit file list: ' + expectedId);
  }
  const known = new Set(['kit.json', 'manifest.sha256']);
  const files = manifest.files.map((file, index) => {
    const key = String(file.path).toLowerCase();
    if (known.has(key)) throw new Error('Duplicate kit path: ' + file.path);
    known.add(key);
    const bytes = checkedFile(folder, file.path);
    return { ...file, id: 'f' + (index + 1), bytes, imageType: imageType(file.path, bytes) };
  });
  if (files.reduce((size, file) => size + file.bytes.length, 0) > 9_000_000) {
    throw new Error('Kit exceeds aggregate file limit: ' + expectedId);
  }
  return { manifest, files };
}

function buildRelease(manifest, files, lessonId, entry, isDefault) {
  if (!entry || typeof entry !== 'object' ||
      (entry.entry && !files.some(file => file.path === entry.entry)) ||
      (entry.files && (!Array.isArray(entry.files) || entry.files.some(path => !files.some(file => file.path === path))))) {
    throw new Error('Missing or invalid entry for ' + lessonId);
  }
  const offline = files.filter(file => !file.hardwareOnly);
  const hardware = entry.hardware?.models?.length
    ? variant(manifest, lessonId, entry, files.filter(file => !file.hardwareOnly ||
      (!file.lessons || file.lessons.includes(lessonId))), 'hardware') : null;
  const local = variant(manifest, lessonId, entry, offline, entry.mode === 'simulation' ? 'simulation' : 'local');
  const releaseSha256 = hash(Buffer.from(JSON.stringify([local.sha256, hardware?.sha256 || null, manifest.summary, entry])));
  return { local, hardware, entry, summary: manifest.summary, releaseSha256, isDefault };
}

function hardwareMetadata(kit) {
  const { bytes, files, ...info } = kit;
  return info;
}

function selectionFor(db, lessonId, group) {
  const saved = db?.prepare('SELECT * FROM lesson_kit_releases WHERE lesson_id=?').get(lessonId);
  return saved
    ? { sha256: saved.release_sha256, visibility: saved.visibility, updatedAt: saved.updated_at }
    : { sha256: group.baseline.releaseSha256, visibility: 'published', updatedAt: null };
}

function selectionAt(db, lessonId, group, time) {
  const instant = Date.parse(time);
  if (!Number.isFinite(instant)) return null;
  const effective = db.prepare(`SELECT release_sha256 AS sha256,visibility FROM lesson_kit_release_history
    WHERE lesson_id=? AND created_at<=? ORDER BY id DESC LIMIT 1`).get(lessonId, new Date(instant).toISOString());
  if (effective) return effective;
  const initial = db.prepare(`SELECT previous_sha256 AS sha256,previous_visibility AS visibility
    FROM lesson_kit_release_history WHERE lesson_id=? ORDER BY id LIMIT 1`).get(lessonId);
  if (initial) return initial;
  const selected = selectionFor(db, lessonId, group);
  return selected.updatedAt === null || Date.parse(selected.updatedAt) <= instant ? selected : null;
}

function releaseInfo(item) {
  return {
    id: item.local.id, title: item.local.title, version: item.local.version, mode: item.local.mode,
    sha256: item.releaseSha256, localSha256: item.local.sha256, hardwareSha256: item.hardware?.sha256 ?? null,
    hasHardware: Boolean(item.hardware), models: item.hardware?.models || [], isDefault: item.isDefault
  };
}

function summarizeLesson(db, group, { id, title }) {
  const saved = selectionFor(db, id, group);
  return {
    lessonId: id, lessonTitle: title, defaultSha256: group.baseline.releaseSha256,
    ...saved, available: group.candidates.has(saved.sha256),
    releases: [...group.candidates.values()].map(releaseInfo)
  };
}

const modelKey = model => model.toLowerCase().replace(/\s+/g, '');
const assetKey = ({ model, assetId }) => modelKey(model) + '\n' + assetId;

async function describeHardware(ctx, release, published) {
  const hardware = release?.hardware;
  if (!hardware) return null;
  const { records } = published ? await ctx.readFieldReadiness(hardwareMetadata(hardware)) : { records: [] };
  const distinct = new Map();
  for (const { model, assetId } of records) distinct.set(assetKey({ model, assetId }), { model, assetId });
  const approvedAssets = [...distinct.values()];
  const approvedKeys = new Set(approvedAssets.map(item => modelKey(item.model)));
  return { version: hardware.version, sha256: hardware.sha256, models: hardware.models,
    approvedModels: hardware.models.filter(model => approvedKeys.has(modelKey(model))), approvedAssets };
}

function routeCompatibility(catalog, lesson, current, target) {
  const intersection = (expected, hardware) => expected.filter(model => acceptsModel(hardware?.models || [], model));
  return (catalog.tracks || []).flatMap(track => {
    const expectedModels = scopedHardwareModels(track, lesson);
    if (!expectedModels.length) return [];
    return [{
      trackId: track.id, title: track.title, required: requiredRouteLessons(track).includes(lesson.id),
      expectedModels, currentModels: intersection(expectedModels, current), targetModels: intersection(expectedModels, target)
    }];
  });
}

async function publicationImpact(ctx, group, release, lesson) {
  const saved = selectionFor(ctx.db, release.local.lessonId, group);
  const current = group.candidates.get(saved.sha256);
  const target = await describeHardware(ctx, release, true);
  const before = current === release && saved.visibility === 'published'
    ? target : await describeHardware(ctx, current, saved.visibility === 'published');
  const afterKeys = new Set(target?.approvedAssets.map(assetKey));
  const afterModels = new Set(target?.approvedModels.map(modelKey));
  return { current: before, target, currentVisibility: saved.visibility,
    routeCoverage: routeCompatibility(ctx.catalog, lesson, saved.visibility === 'published' ? before : null, target),
    removedAssets: (before?.approvedAssets || []).filter(item => !afterKeys.has(assetKey(item))),
    removedModels: (before?.approvedModels || []).filter(model => !afterModels.has(modelKey(model))) };
}

function auditRows(db, lessonId) {
  const select = `SELECT id, lesson_id AS lessonId, action, previous_sha256 AS previousSha256,
    previous_visibility AS previousVisibility, release_sha256 AS sha256, visibility,
    actor_name AS actor, created_at AS createdAt FROM lesson_kit_release_history`;
  return lessonId
    ? db.prepare(select + ' WHERE lesson_id=? ORDER BY id DESC LIMIT 100').all(lessonId)
    : db.prepare(select + ' ORDER BY id DESC LIMIT 100').all();
}

function updateSelection(ctx, operator, group, lesson, { action, sha256, expectedDefaultSha256 }) {
  if (!['stage', 'publish', 'default'].includes(action)) ctx.fail(400, '请选择暂存、发布或恢复默认');
  if (sha256 !== undefined && (typeof sha256 !== 'string' || !shaPattern.test(sha256))) {
    ctx.fail(400, '版本摘要必须是完整的 SHA-256');
  }
  if (action === 'publish' && !sha256) ctx.fail(400, '发布时必须选择准确的版本摘要');
  if (expectedDefaultSha256 !== undefined && (action !== 'default' || typeof expectedDefaultSha256 !== 'string' || !shaPattern.test(expectedDefaultSha256))) {
    ctx.fail(400, '默认版本摘要无效，请刷新版本列表');
  }
  if (expectedDefaultSha256 !== undefined && expectedDefaultSha256 !== group.baseline.releaseSha256) {
    ctx.fail(409, '部署的默认版本已更新，请刷新并核对后恢复');
  }
  const { db } = ctx;
  ctx.transaction(() => {
    const saved = selectionFor(db, lesson.id, group);
    const selected = action === 'default' ? group.baseline.releaseSha256 : sha256 || saved.sha256;
    if (!group.candidates.has(selected)) ctx.fail(404, '当前部署中找不到该版本');
    const visibility = action === 'stage' ? 'staged' : 'published';
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO lesson_kit_releases (lesson_id,release_sha256,visibility,updated_at) VALUES (?,?,?,?)
      ON CONFLICT (lesson_id) DO UPDATE SET release_sha256=excluded.release_sha256,
        visibility=excluded.visibility,updated_at=excluded.updated_at`).run(lesson.id, selected, visibility, now);
    db.prepare(`INSERT INTO lesson_kit_release_history
      (lesson_id,action,previous_sha256,previous_visibility,release_sha256,visibility,actor_id,actor_name,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(lesson.id, action, saved.sha256, saved.visibility, selected,
        visibility, String(operator.id), String(operator.name || '管理员'), now);
  });
  return summarizeLesson(db, group, lesson);
}

export function loadKits(root, lessonIds, releasesRoot = join(dirname(root), 'kit-releases')) {
  const index = new Map();
  const kitIds = new Set();
  for (const dir of foldersAt(root)) {
    if (!identifier.test(dir.name)) continue;
    const { manifest, files } = readManifest(realpathSync(join(root, dir.name)), dir.name);
    kitIds.add(dir.name);
    for (const [lessonId, entry] of Object.entries(manifest.lessons || {})) {
      if (!lessonIds.has(lessonId) || index.has(lessonId)) throw new Error('Invalid or duplicate kit lesson: ' + lessonId);
      const baseline = buildRelease(manifest, files, lessonId, entry, true);
      index.set(lessonId, { baseline, candidates: new Map([[baseline.releaseSha256, baseline]]) });
    }
  }
  for (const kitDir of foldersAt(releasesRoot)) {
    if (!identifier.test(kitDir.name)) continue;
    if (!kitIds.has(kitDir.name)) throw new Error('Release has no base kit: ' + kitDir.name);
    for (const versionDir of foldersAt(join(releasesRoot, kitDir.name))) {
      if (!releaseVersion.test(versionDir.name) || versionDir.name.includes('..')) continue;
      const folder = realpathSync(join(releasesRoot, kitDir.name, versionDir.name));
      const { manifest, files } = readManifest(folder, kitDir.name, versionDir.name);
      const entries = Object.entries(manifest.lessons || {});
      if (!entries.length) throw new Error('Release has no lessons: ' + kitDir.name + '/' + versionDir.name);
      for (const [lessonId, entry] of entries) {
        const group = index.get(lessonId);
        if (group?.baseline.local.id !== kitDir.name || group.baseline.local.version === manifest.version) {
          throw new Error('Release has incorrect lesson or duplicates the base version: ' + lessonId);
        }
        const candidate = buildRelease(manifest, files, lessonId, entry, false);
        group.candidates.set(candidate.releaseSha256, candidate);
      }
    }
  }
  function get(lessonId, db, { privileged = false, releaseSha256 } = {}) {
    const group = index.get(lessonId);
    if (!group) return undefined;
    if (releaseSha256 && privileged) return group.candidates.get(releaseSha256);
    const selected = selectionFor(db, lessonId, group);
    return selected.visibility === 'published' || privileged ? group.candidates.get(selected.sha256) : undefined;
  }
  async function manage(ctx) {
    const operator = ctx.needAdmin();
    const visibleLessons = new Map(ctx.catalog.lessons.filter(lesson => index.has(lesson.id)).map(lesson => [lesson.id, lesson]));
    if (ctx.method === 'GET') {
      const lessonId = ctx.url.searchParams.get('lessonId');
      if (lessonId && !visibleLessons.has(lessonId)) ctx.fail(404, '课程源码包不存在');
      const comparison = ctx.url.searchParams.get('compareRelease');
      if (comparison !== null) {
        if (!lessonId || !shaPattern.test(comparison)) ctx.fail(400, '请选择关卡和版本摘要');
        const group = index.get(lessonId);
        const release = group.candidates.get(comparison);
        if (!release) ctx.fail(404, '当前部署中找不到该版本');
        ctx.json(await publicationImpact(ctx, group, release, visibleLessons.get(lessonId)));
        return true;
      }
      const lessons = [...visibleLessons.values()].map(lesson => summarizeLesson(ctx.db, index.get(lesson.id), lesson));
      ctx.json({ lessons, history: auditRows(ctx.db, lessonId) });
      return true;
    }
    if (ctx.method === 'POST') {
      const body = await ctx.body();
      if (!body || typeof body !== 'object' || Array.isArray(body)) ctx.fail(400, '提交内容必须为 JSON 对象');
      const lesson = visibleLessons.get(body.lessonId);
      if (!lesson) ctx.fail(404, '课程源码包不存在');
      const result = updateSelection(ctx, operator, index.get(lesson.id), lesson, body);
      ctx.json({ lesson: result, history: auditRows(ctx.db, lesson.id) });
      return true;
    }
    return false;
  }
  return {
    get,
    wasFieldPackagePublished(db, lessonId, hardwareSha256, time) {
      const group = index.get(lessonId);
      const selected = group && selectionAt(db, lessonId, group, time);
      return selected?.visibility === 'published' && group.candidates.get(selected.sha256)?.hardware?.sha256 === hardwareSha256;
    },
    fieldPackageForBooking(db, lessonId, checkedInAt) {
      const current = get(lessonId, db);
      if (!current) return null;
      const group = index.get(lessonId);
      const selected = selectionAt(db, lessonId, group, checkedInAt);
      const hardware = selected?.visibility === 'published' && group.candidates.get(selected.sha256)?.hardware;
      return hardware ? { ...hardwareMetadata(hardware), historical: current.hardware?.sha256 !== hardware.sha256 } : null;
    },
    findField(sha256, lessonId, db, { privileged = false } = {}) {
      const kit = get(lessonId, db, { privileged })?.hardware;
      return kit?.sha256 === sha256 ? hardwareMetadata(kit) : null;
    },
    fieldPackages(db, { privileged = false } = {}) {
      return [...index.keys()].flatMap(lessonId => {
        const kit = get(lessonId, db, { privileged })?.hardware;
        return kit ? [hardwareMetadata(kit)] : [];
      });
    },
    fieldCandidates(db, lessonId) {
      const groups = lessonId === undefined ? [...index] : [[lessonId, index.get(lessonId)]];
      return groups.flatMap(([id, group]) => {
        if (!group) return [];
        const selected = selectionFor(db, id, group);
        return [...group.candidates.values()].flatMap(item => item.hardware ? [{
          ...hardwareMetadata(item.hardware), releaseSha256: item.releaseSha256,
          visibility: item.releaseSha256 === selected.sha256 ? selected.visibility : 'candidate'
        }] : []);
      });
    },
    async handle(ctx) {
      if (ctx.path === '/api/admin/kits') return manage(ctx);
      if (!ctx.path.startsWith('/api/learn/kits/') || !['GET', 'HEAD'].includes(ctx.method)) return false;
      const user = ctx.needUser();
      const [, , , , lessonId, action, fileId, extra] = ctx.path.split('/');
      const isTeacher = ['teacher', 'admin'].includes(user.role);
      const requestedRelease = ctx.url.searchParams.get('release');
      if (requestedRelease && !shaPattern.test(requestedRelease)) ctx.fail(400, '版本摘要格式错误');
      const current = get(lessonId, ctx.db, { privileged: isTeacher });
      if (requestedRelease && !isTeacher && requestedRelease !== current?.releaseSha256) {
        ctx.fail(403, '所选版本未向学生开放，请刷新课程源码');
      }
      const item = requestedRelease && isTeacher ? get(lessonId, ctx.db, { privileged: true, releaseSha256: requestedRelease }) : current;
      if (!item || extra || ctx.catalog.lessons.every(lesson => lesson.id !== lessonId)) ctx.fail(404, '课程源码包不存在');
      const hardware = item.hardware;
      const model = ctx.url.searchParams.get('model');
      const verified = hardware && item === current
        ? (await ctx.approvedFieldModels(hardwareMetadata(hardware))).filter(value => hardware.models.includes(value))
        : [];
      const fieldRequested = ctx.url.searchParams.get('variant') === 'hardware';
      if (fieldRequested && model && !hardware?.models.includes(model)) ctx.fail(404, '该真机包未列出所选机型');
      const accessible = isTeacher || Boolean(model && verified.includes(model));
      const kit = fieldRequested ? hardware : item.local;
      if (!kit) ctx.fail(404, '该关卡没有真机包');
      if (fieldRequested && !accessible) ctx.fail(403, '所选机型需要完成现场复测后开放');
      if (action === 'download' && !fileId) {
        ctx.res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': kit.bytes.length,
          'X-Kit-Sha256': kit.sha256,
          'Content-Disposition': 'attachment; filename="' + kit.lessonId + '-' + kit.version + '-' + kit.mode + '.zip"',
          'Cache-Control': 'private, no-store'
        });
        ctx.res.end(ctx.method === 'HEAD' ? undefined : kit.bytes);
        return true;
      }
      if (action === 'image' && fileId) {
        const file = kit.files.find(entry => entry.id === fileId);
        if (!file?.imageType) ctx.fail(404, '找不到此课程图示');
        ctx.res.writeHead(200, { 'Content-Type': file.imageType, 'Content-Length': file.bytes.length,
          'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
          'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
        ctx.res.end(ctx.method === 'HEAD' ? undefined : file.bytes);
        return true;
      }
      if (action === 'files' && fileId) {
        const file = kit.files.find(entry => entry.id === fileId);
        if (!file || !textExt.test(file.path)) ctx.fail(404, '该源文件不可预览');
        const content = file.bytes.toString('utf8');
        const teaching = kitSourceNotes(kit, file, content);
        ctx.json({ ...fileMetadata(file), content, ...(teaching ? { teaching } : {}) });
        return true;
      }
      if (action || fileId) ctx.fail(404, '课程源码接口不存在');
      const commandNotes = kitCommandNotes(kit, item.entry.commands);
      ctx.json({ id: kit.id, title: kit.title, version: kit.version, mode: kit.mode, sha256: kit.sha256,
        releaseSha256: item.releaseSha256, visibility: item === current
          ? selectionFor(ctx.db, lessonId, index.get(lessonId)).visibility : 'preview',
        summary: item.summary, entry: item.entry.entry, description: item.entry.description, commands: item.entry.commands,
        ...(commandNotes.length ? { commandNotes } : {}),
        expected: item.entry.expected, inputs: item.entry.inputs, outputs: item.entry.outputs, parameters: item.entry.parameters,
        highlighted: item.entry.files, files: kit.files.map(file => ({ ...fileMetadata(file), ...(kitSourceNotes(kit, file) ? { guided:true } : {}) })),
        hardware: hardware ? { ...item.entry.hardware, sha256: hardware.sha256, verifiedModels: verified, educator: isTeacher } : null
      });
      return true;
    }
  };
}


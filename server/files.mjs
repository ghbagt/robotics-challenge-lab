import { closeSync, constants as fsConstants, createWriteStream, fstatSync, lstatSync, openSync, renameSync, unlinkSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpError, sendFile, text } from './http.mjs';
import { markProgress } from './learning.mjs';
import { assessmentVersion } from './grade.mjs';
import { linkFieldSubmission } from './field.mjs';
import { assertMaterialIdentity, fingerprintMaterial, latestMaterialRelease, latestMaterialReleases, latestPublishedMaterialRelease, materialHistory, openMaterial, recordMaterialRelease } from './material-releases.mjs';
import { eligibleMaterial, materialSources } from './material-sources.mjs';
import { atomic } from './storage.mjs';
import { acceptsModel, markLearningRoute, scopedHardwareModels } from './learning-paths.mjs';
import { videoRetention } from './video-retention.mjs';

const videoTypes = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };
const videoKey = /^([a-z0-9-]+\/)?[a-z0-9-]+\.(mp4|webm|mov)$/;
const videoReadFlags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW || 0);
function selectedMime(bytes) {
  if (bytes.subarray(0, 4).toString('hex') === '1a45dfa3') return 'video/webm';
  if (bytes.subarray(4, 8).toString('ascii') === 'ftyp') {
    return bytes.subarray(8, 12).toString('ascii') === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }
  return '';
}
function remove(file) {
  try { unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
export function videoFiles(db, dataDir) {
  const folder = join(dataDir, 'videos');
  const retention = videoRetention(db, folder);
  function available(fileKey) {
    if (typeof fileKey !== 'string' || !videoKey.test(fileKey)) return false;
    const path = join(folder, fileKey);
    try {
      const original = lstatSync(path, { bigint: true });
      if (!original.isFile() || original.size < 16n) return false;
      const file = openSync(path, videoReadFlags);
      try {
        const opened = fstatSync(file, { bigint: true });
        return opened.isFile() && opened.size >= 16n && opened.dev === original.dev && opened.ino === original.ino;
      } finally { closeSync(file); }
    } catch { return false; }
  }
  return {
    available, retention,
    async upload(ctx, user, lesson, rawName, verifyField, route) {
      const { req, settings, json, fail } = ctx;
      let replayNotes = null;
      const encodedNotes = req.headers['x-lab-replay-notes'];
      if (lesson.id === 'rookie-reproduce') {
        if (typeof encodedNotes !== 'string') fail(400, '请填写队友可复制的复跑说明');
        let decoded;
        try { decoded = decodeURIComponent(encodedNotes); }
        catch { fail(400, '无法读取复跑说明，请检查后重新提交'); }
        replayNotes = text(decoded, 600, '复跑说明');
      }
      const pending = field => {
        if (!field) {
          return db.prepare("SELECT 1 FROM submissions WHERE user_id=? AND lesson_id=? AND status='pending'").get(user.id, lesson.id);
        }
        const models = scopedHardwareModels(route, lesson);
        return db.prepare(`SELECT f.model FROM submissions s JOIN field_submissions f ON f.submission_id=s.id
          WHERE s.user_id=? AND s.lesson_id=? AND s.status='pending'`).all(user.id, lesson.id)
          .some(item => acceptsModel(models.length ? models : [field.model], item.model));
      };
      if (pending(verifyField?.())) fail(409, '已有一份提交等待审核');
      const limit = settings.maxVideoMB * 1024 * 1024;
      if (Number(req.headers['content-length']) > limit) fail(413, `视频应小于 ${settings.maxVideoMB} MB`);
      const name = basename(text(rawName, 170, '文件名').replaceAll('\\', '/')).replace(/[\u0000-\u001f\u007f]/g, '');
      if (!Object.values(videoTypes).includes(extname(name).toLowerCase())) fail(415, '支持 MP4、WebM、MOV 视频');
      const id = randomUUID();
      const temporary = join(folder, id + '.uploading');
      let size = 0;
      let first = Buffer.alloc(0);
      let key;
      let stored = false;
      try {
        const inspector = new Transform({
          transform(chunk, encoding, callback) {
            size += chunk.length;
            if (size > limit) return callback(new HttpError(413, `视频应小于 ${settings.maxVideoMB} MB`));
            if (first.length < 16) first = Buffer.concat([first, chunk.subarray(0, 16 - first.length)]);
            callback(null, chunk);
          }
        });
        req.on('aborted', () => inspector.destroy(new HttpError(400, '上传连接已中断')));
        req.on('error', (error) => inspector.destroy(error));
        await pipeline(req.pipe(inspector), createWriteStream(temporary, { flags: 'wx' }));
        const type = selectedMime(first);
        if (!type || size < 16) fail(415, '无法识别视频格式');
        key = id + videoTypes[type];
        atomic(db, () => {
          const field = verifyField?.();
          if (pending(field)) fail(409, '已有一份提交等待审核');
          const submittedAt = new Date().toISOString();
          renameSync(temporary, join(folder, key));
          db.prepare(`INSERT INTO submissions (id,user_id,lesson_id,kind,status,file_name,file_key,answer,feedback,created_at,grading_version,rubric_snapshot)
            VALUES(?,?,?,'video','pending',?,?,?,?,?,?,?)`)
            .run(id, user.id, lesson.id, name, key, replayNotes, '等待教师或助教审核', submittedAt,
              assessmentVersion(lesson), JSON.stringify(lesson.rubric || []));
          if (field) linkFieldSubmission(db, id, field);
          markProgress(db, user.id, lesson.id, 'pending');
          markLearningRoute(db, user.id, route, lesson.id, submittedAt);
        });
        stored = true;
        json({ id, status: 'pending', feedback: '视频已上传，等待审核' }, 201);
      } finally {
        if (!stored && key) remove(join(folder, key));
        remove(temporary);
      }
    },
    async download(ctx, id, inline = false, admin = true) {
      const member = admin ? ctx.needTeacher() : ctx.needUser();
      const item = db.prepare("SELECT * FROM submissions WHERE id=? AND kind='video'").get(id);
      if (!item || (!admin && item.user_id !== member.id) || item.deleted_at || !available(item.file_key)) ctx.fail(404, '视频文件已清理或不可用');
      const type = Object.keys(videoTypes).find((candidate) => videoTypes[candidate] === extname(item.file_key));
      await sendFile(ctx.req, ctx.res, join(folder, item.file_key), { type, name: item.file_name, inline, range: true });
    },
    changeArchive(fileKey, archived) {
      if (!videoKey.test(fileKey)) throw new Error('存储文件名无效');
      const next = archived ? 'archive/' + basename(fileKey) : basename(fileKey);
      if (next !== fileKey) renameSync(join(folder, fileKey), join(folder, next));
      return next;
    },
    cleanup: retention.cleanup,
  };
}

function materialMetadata(record) {
  return record?.action === 'publish' && record.public_metadata ? JSON.parse(record.public_metadata) : null;
}

function publicationMetadata(input, row, file, bytes, fail) {
  const values = input === undefined && row.visibility === 'verified' ? row : input;
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    fail(400, '请填写审核后的公开资料信息');
  }
  const snapshot = {
    title: text(values.title || (input === undefined ? file.name : ''), 160, '公开标题'),
    category: text(values.category || (input === undefined ? '技术资料' : ''), 80, '资料类别'),
    model: text(values.model, 80, '机型', false),
    version: text(values.version, 80, '版本', false),
    description: text(values.description, 1000, '公开说明', false)
  };
  const privatePath = /(?:[a-z]:[\\/]|\\\\|file:\/\/|(?:^|\s)\/[^/\s]+\/|\.\.[\\/])/i;
  if (Object.values(snapshot).some(value => privatePath.test(value)) || snapshot.category === '内部归档') {
    fail(400, '公开资料信息不得包含本地路径或内部归档类别');
  }
  return { ...snapshot, bytes, extension: file.extension };
}

function materialFilename(row, metadata, file) {
  if (!metadata && row.visibility === 'verified') return file.name;
  const title = (metadata?.title || row.title || '课程资料').replace(/[\\<>:"/|?*\u0000-\u001f\u007f]/gu, '_');
  return title.toLowerCase().endsWith(file.extension) ? title : title + file.extension;
}

function publicUrlFilename(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    const name = decodeURIComponent(url.pathname.split('/').at(-1));
    return name.length <= 240 && /^[^/\\\u0000-\u001f\u007f]+\.[a-z0-9]{1,12}$/i.test(name) ? name : '';
  } catch {
    return '';
  }
}

function searchableDownloadName(row, record) {
  const metadata = materialMetadata(record);
  const file = row.visibility === 'verified'
    ? { name: basename(row.path), extension: extname(row.path).toLowerCase() }
    : { extension: row.extension };
  return materialFilename(row, metadata, file);
}

function confirmReleaseVersion(payload, current, fail) {
  const supplied = payload.expectedReleaseId;
  if (supplied === undefined) return;
  if (supplied !== null && (!Number.isSafeInteger(supplied) || supplied < 1)) fail(400, '发布状态版本无效');
  if (supplied !== (current?.id ?? null)) fail(409, '资料发布状态已更新，请刷新后再处理');
}

export function materials(inventory, access, readers = {}) {
  const rows = Array.isArray(inventory.files) ? inventory.files : [];
  const approved = new Set(Array.isArray(access.allowed) ? access.allowed : []);
  const roots = access.roots || {};
  const byId = new Map(rows.map(row => [row.id, row]));
  const readerFor = id => Object.hasOwn(readers, id) && typeof readers[id] === 'string' && readers[id].trim() ? readers[id] : null;
  const sources = materialSources(rows, roots);
  const canReview = row => eligibleMaterial(row) && sources.hasRoot(row);
  const releaseState = (row, record) => record?.action || (row?.visibility === 'verified' && approved.has(row.id) ? 'legacy' : 'unpublished');
  const canDownload = (row, record) => canReview(row) && ['publish', 'legacy'].includes(releaseState(row, record)) &&
    (row.visibility === 'verified' || Boolean(materialMetadata(record)));
  const hasReviewedRelease = (row, record) => record?.action === 'publish' && /^[a-f0-9]{64}$/.test(record.sha256) &&
    Boolean(record.file_identity) && canDownload(row, record);
  const studentDownload = (row, record) => {
    if (!canDownload(row, record)) return undefined;
    const path = '/api/resources/' + encodeURIComponent(row.id);
    if (hasReviewedRelease(row, record)) return `${path}?release=${record.id}&sha256=${record.sha256}`;
    if (!record) return path;
  };

  async function approvedIdentity(db, row, record) {
    if (!hasReviewedRelease(row, record)) return null;
    const file = await sources.lookup(row);
    if (!file) return null;
    let asset;
    try {
      asset = await openMaterial(roots[row.source], file.path);
      if (asset.identity === record.file_identity && latestMaterialRelease(db, row.id)?.id === record.id) {
        return { file: asset.file, identity: asset.identity, releaseId: record.id };
      }
      return null;
    } catch (error) {
      if (error.status === 404 || error.status === 409) return null;
      throw error;
    } finally {
      await asset?.handle.close();
    }
  }

  async function legacyDownloadExists(db, row) {
    const file = await sources.lookup(row);
    if (!file) return false;
    let asset;
    try {
      asset = await openMaterial(roots[row.source], file.path);
      return !latestMaterialRelease(db, row.id);
    } catch (error) {
      if (error.status === 404 || error.status === 409) return false;
      throw error;
    } finally {
      await asset?.handle.close();
    }
  }

  function materialOption(id, row, published, downloadReady) {
    const publicDetails = materialMetadata(published) || (row?.visibility === 'verified' ? row : {});
    return { id, title: publicDetails.title || '资料暂不可下载', category: publicDetails.category || '',
      model: publicDetails.model || '', version: publicDetails.version || '', description: publicDetails.description || '',
      downloadReady, publishedAt: published?.created_at ?? null };
  }

  async function lessonOptions(ctx) {
    const { url, db, fail, json } = ctx;
    const id = url.searchParams.get('id');
    if (id !== null && !/^[a-f0-9]{24}$/.test(id)) fail(400, '资料编号格式无效');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 120);
    const releases = id === null ? latestMaterialReleases(db) : new Map([[id, latestMaterialRelease(db, id)]]);
    const matching = [...releases].flatMap(([id, record]) => {
      const row = byId.get(id);
      if (!hasReviewedRelease(row, record)) return [];
      const option = materialOption(id, row, record, true);
      return !q || [option.title, option.category, option.model, option.version, option.description]
        .some(value => value.toLowerCase().includes(q)) ? [{ row, record, option }] : [];
    });
    matching.sort((a, b) => a.option.title.localeCompare(b.option.title, 'zh-CN') || a.option.id.localeCompare(b.option.id));
    const available = [];
    const checkBatchSize = 16;
    for (let start = 0; start < matching.length; start += checkBatchSize) {
      const checks = await Promise.all(matching.slice(start, start + checkBatchSize).map(async ({ row, record, option }) =>
        await approvedIdentity(db, row, record) ? option : null));
      available.push(...checks.filter(Boolean));
    }
    const pageSize = 25;
    const total = available.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const requested = Number(url.searchParams.get('page') || 1);
    const page = Number.isSafeInteger(requested) ? Math.min(Math.max(1, requested), pages) : 1;
    json({ items: available.slice((page - 1) * pageSize, page * pageSize), total, page, pages });
  }

  async function lessonLinks(db, ids) {
    return Promise.all(ids.map(async id => {
      const row = byId.get(id);
      const current = latestMaterialRelease(db, id);
      const published = current?.action === 'publish' ? current : latestPublishedMaterialRelease(db, id);
      return materialOption(id, row, published, Boolean(await approvedIdentity(db, row, current)));
    }));
  }

  async function prepareLessonLinks(db, ids, fail) {
    const checked = new Map(await Promise.all(ids.map(async id =>
      [id, await approvedIdentity(db, byId.get(id), latestMaterialRelease(db, id))])));
    return requested => {
      for (const id of requested) {
        const proof = checked.get(id);
        if (!proof || latestMaterialRelease(db, id)?.id !== proof.releaseId) {
          fail(409, '配套资料当前未发布或原件已变化，请重新选择已开放的资料');
        }
        assertMaterialIdentity(proof);
      }
    };
  }

  function releasedLessonLinks(db, lessons) {
    const ids = new Set(lessons.flatMap(lesson => lesson.localMaterialIds || []));
    if (!ids.size) return ids;
    const releases = latestMaterialReleases(db);
    return new Set([...ids].filter(id => hasReviewedRelease(byId.get(id), releases.get(id))));
  }

  async function reviewFile(row, fail) {
    const file = await sources.lookup(row);
    if (!file) fail(404, '资料尚无可供复核的本地文件');
    return file;
  }

  async function writeDecision(ctx, row, operator) {
    const { db, fail, json } = ctx;
    const payload = await ctx.body();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail(400, '审核资料需要 JSON 对象');
    const { action, note: rawNote, expectedSha256, expectedIdentity } = payload;
    if (!['publish', 'withdraw'].includes(action)) fail(400, '请选择发布或撤回');
    const current = latestMaterialRelease(db, row.id);
    confirmReleaseVersion(payload, current, fail);
    const note = text(rawNote, 280, '审核备注', action === 'withdraw');
    let asset;
    let fingerprint;
    let metadata = null;
    try {
      if (action === 'publish') {
        if (!canReview(row)) fail(409, '请先为此资料配置来源目录，并确认文件类型');
        const file = await reviewFile(row, fail);
        if ((expectedSha256 !== undefined || row.visibility === 'review') &&
            (typeof expectedSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedSha256))) {
          fail(400, '请确认预审原件的完整 SHA-256 摘要后发布');
        }
        if (expectedIdentity !== undefined && (typeof expectedIdentity !== 'string' || !expectedIdentity || expectedIdentity.length > 256)) {
          fail(400, '预审文件版本无效，请重新准备文件');
        }
        asset = await openMaterial(roots[row.source], file.path);
        if (expectedIdentity !== undefined && asset.identity !== expectedIdentity) fail(409, '预审原件已变化，请重新核对');
        metadata = publicationMetadata(payload.metadata, row, file, Number(asset.details.size), fail);
        fingerprint = await fingerprintMaterial(asset);
        if (expectedSha256 !== undefined && fingerprint.sha256 !== expectedSha256.toLowerCase()) {
          fail(409, '预审原件的 SHA-256 已变化，请重新核对');
        }
      }
      const releaseId = ctx.transaction(() => {
        if (latestMaterialRelease(db, row.id)?.id !== current?.id) fail(409, '他人已更新发布状态，请刷新后重试');
        if (action === 'withdraw' && !['publish', 'legacy'].includes(releaseState(row, current))) fail(409, '资料当前未开放下载');
        if (asset) assertMaterialIdentity(asset);
        return recordMaterialRelease(db, row.id, action, fingerprint, operator.id, note, metadata).lastInsertRowid;
      });
      json({ action, releaseId, sha256: fingerprint?.sha256, metadata, message: action === 'publish' ? '资料已发布' : '资料下载已撤回' });
    } finally {
      await asset?.handle.close();
    }
  }

  async function adminIndex(ctx) {
    const { db, url, json } = ctx;
    const filter = key => (url.searchParams.get(key) || '').trim().slice(0, 120);
    const [source, visibility, release, query] = ['source', 'visibility', 'release', 'q'].map(filter);
    const releases = latestMaterialReleases(db);
    const filters = rows.filter(row => (!source || row.source === source) && (!visibility || row.visibility === visibility) &&
      (!release || (eligibleMaterial(row) && releaseState(row, releases.get(row.id)) === release)));
    const reviewNames = new Map();
    async function nameFor(row) {
      if (!reviewNames.has(row.id)) {
        reviewNames.set(row.id, row.visibility === 'review' ? (await sources.lookup(row))?.name || null : null);
      }
      return reviewNames.get(row.id);
    }
    if (query) await Promise.all(filters.map(row => nameFor(row)));
    const matching = filters.filter(row => !query || [
      row.id, row.title, row.category, row.track, row.model, row.version, reviewNames.get(row.id), materialMetadata(releases.get(row.id))?.title
    ].some(value => String(value || '').toLowerCase().includes(query.toLowerCase())));
    const total = matching.length;
    const pageSize = 35;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const candidate = Number(filter('page') || 1);
    const page = Number.isSafeInteger(candidate) ? Math.max(1, Math.min(candidate, pages)) : 1;
    const items = await Promise.all(matching.slice((page - 1) * pageSize, page * pageSize).map(async row => {
      const record = releases.get(row.id);
      const reviewName = await nameFor(row);
      const safe = eligibleMaterial(row);
      return {
        ...row, path: safe && row.visibility === 'verified' ? row.path : undefined, reviewName,
        downloadable: canDownload(row, record), canReview: canReview(row) && (row.visibility !== 'review' || Boolean(reviewName)),
        sourceConfigured: sources.hasRoot(row), release: safe ? releaseState(row, record) : undefined,
        releaseId: record?.id ?? null, sha256: record?.sha256, metadata: materialMetadata(record),
        releaseNote: record?.note, releaseDate: record?.created_at
      };
    }));
    json({ items, total, page, pages, sources: inventory.sources || [] });
  }

  async function studentIndex(ctx) {
    const { catalog, db, url, json, fail } = ctx;
    const query = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 120);
    const availability = url.searchParams.get('availability') || '';
    if (availability && !['ready','catalog'].includes(availability)) fail(400, '资料可用状态筛选无效');
    const facetNames = ['category', 'model', 'source', 'version'];
    const filters = ['track', ...facetNames].map(key => [key, url.searchParams.get(key)]);
    const unlabeled = '__unlabeled__';
    const supportsUnlabeled = name => name === 'model' || name === 'version';
    const hasLabel = value => Boolean(String(value ?? '').trim());
    const rawIds = url.searchParams.get('ids');
    const ids = rawIds === null ? null : [...new Set(rawIds.split(','))];
    if (ids && (ids.length > 50 || ids.some(id => !/^[a-z0-9_-]{1,80}$/i.test(id)))) fail(400, '资料编号格式无效');
    const releases = latestMaterialReleases(db);
    const local = rows.flatMap(row => {
      if (!eligibleMaterial(row)) return [];
      const record = releases.get(row.id);
      const metadata = materialMetadata(record);
      if (row.visibility !== 'verified' && !metadata) return [];
      return [{ ...row, ...metadata }];
    });
    const dataset = [...(catalog.resources || []), ...local].map(row => ({
      id: row.id, title: row.title, track: row.track, category: row.category, model: row.model,
      version: row.version, description: row.description, bytes: row.bytes, source: row.source, extension: row.extension,
      url: typeof row.url === 'string' && /^https:\/\//i.test(row.url) ? row.url : undefined,
      ...(readerFor(row.id) ? { readable: true } : {}),
      download: studentDownload(byId.get(row.id), releases.get(row.id))
    }));
    const byResourceId = ids && new Map(dataset.map(row => [row.id, row]));
    const matched = ids ? ids.map(id => byResourceId.get(id)).filter(Boolean) : dataset;
    const contains = value => String(value || '').toLowerCase().includes(query);
    const downloadMatches = new Set();
    const candidates = matched.filter(row => {
      if (!query || [row.title, row.category, row.model, row.version, row.description, row.source, publicUrlFilename(row.url)].some(contains)) return true;
      if (!row.download || !contains(searchableDownloadName(byId.get(row.id), releases.get(row.id)))) return false;
      downloadMatches.add(row);
      return true;
    });
    const ready = row => Boolean(row.readable || row.url || row.download);
    const matchesAvailability = row => !availability || ready(row) === (availability === 'ready');
    const matchesFilters = (row, excluded) => filters.every(([key, value]) => {
      if (key === excluded || (excluded === 'model' && key === 'version') || !value) return true;
      if (supportsUnlabeled(key) && value === unlabeled) return !hasLabel(row[key]);
      return value === row[key];
    });
    const toCheck = candidates.filter(row => row.download && (downloadMatches.has(row) ||
      (releases.get(row.id)?.action === 'publish' && (availability
        ? facetNames.some(name => matchesFilters(row, name)) : matchesFilters(row)))));
    const checkBatchSize = 16;
    for (let start = 0; start < toCheck.length; start += checkBatchSize) {
      await Promise.all(toCheck.slice(start, start + checkBatchSize).map(async item => {
        const row = byId.get(item.id);
        const record = releases.get(item.id);
        const available = record?.action === 'publish' ? await approvedIdentity(db, row, record) : await legacyDownloadExists(db, row);
        if (!available) delete item.download;
      }));
    }
    const textMatches = candidates.filter(row => !downloadMatches.has(row) || row.download);
    const filtered = textMatches.filter(row => matchesFilters(row));
    const readyCount = filtered.filter(ready).length;
    const hits = filtered.filter(matchesAvailability);
    const facetCandidates = textMatches.filter(matchesAvailability);
    const facets = Object.fromEntries(facetNames.map(name => {
      const options = new Set();
      const tracksAbsence = supportsUnlabeled(name);
      let hasUnlabeled = false;
      for (const row of facetCandidates) {
        if (!matchesFilters(row, name)) continue;
        const value = row[name];
        if (!hasLabel(value)) hasUnlabeled ||= tracksAbsence;
        else if (!tracksAbsence || value !== unlabeled) options.add(value);
      }
      const values = [...options].sort((a, b) => String(a).localeCompare(String(b), 'zh-CN'));
      if (hasUnlabeled) values.push(unlabeled);
      return [name, values];
    }));
    const pageSize = 30;
    const pages = Math.max(1, Math.ceil(hits.length / pageSize));
    const rawPage = Number(url.searchParams.get('page') || 1);
    const page = Number.isSafeInteger(rawPage) ? Math.max(1, Math.min(rawPage, pages)) : 1;
    json({
      items: hits.slice((page - 1) * pageSize, page * pageSize), total: hits.length, sourceTotal: rows.length, page, pages,
      sources: inventory.sources || [], availabilityCounts: { ready: readyCount, catalog: filtered.length - readyCount },
      facets
    });
  }

  return {
    lessonLinks, prepareLessonLinks, releasedLessonLinks,
    async handle(ctx) {
      const { path, method, url, json, fail, needUser, db } = ctx;
      const reading = ['GET', 'HEAD'].includes(method);
      if (reading && path === '/api/admin/materials/lesson-options') {
        ctx.needAdmin();
        await lessonOptions(ctx);
        return true;
      }
      const adminItem = /^\/api\/admin\/materials\/([a-z0-9_-]+)(?:\/(file|history|prepare))?$/i.exec(path);
      if (adminItem) {
        const operator = ctx.needAdmin();
        const [, id, operation] = adminItem;
        const row = byId.get(id);
        if (!eligibleMaterial(row)) fail(404, '资料条目不存在或需要先核对可见范围');
        if (reading && operation === 'history') {
          json({ history: materialHistory(db, id) });
        } else if (reading && operation === 'file') {
          const file = await reviewFile(row, fail);
          const asset = await openMaterial(roots[row.source], file.path);
          try {
            const expected = url.searchParams.get('identity');
            if (expected !== null && expected !== asset.identity) fail(409, '预审原件已变化，请重新核对');
            await sendFile(ctx.req, ctx.res, asset.file, { name: file.name, range: true, ...asset });
          } finally { await asset.handle.close(); }
        } else if (method === 'GET' && operation === 'prepare') {
          const current = latestMaterialRelease(db, id);
          const file = await reviewFile(row, fail);
          const asset = await openMaterial(roots[row.source], file.path);
          try {
            const fingerprint = await fingerprintMaterial(asset);
            if (latestMaterialRelease(db, id)?.id !== current?.id) fail(409, '资料发布状态已更新，请刷新后再处理');
            json({
              ...fingerprint, basename: file.name, bytes: Number(asset.details.size), extension: file.extension,
              releaseId: current?.id ?? null, publishedSha256: current?.sha256 ?? null,
              sourceChanged: Boolean(current?.file_identity && current.file_identity !== asset.identity), metadata: materialMetadata(current)
            });
          } finally { await asset.handle.close(); }
        } else if (method === 'POST' && !operation) await writeDecision(ctx, row, operator);
        else fail(405, '请求方法无效');
        return true;
      }
      if (!reading) return false;
      if (path === '/api/admin/materials') {
        ctx.needAdmin();
        await adminIndex(ctx);
        return true;
      }
      if (path !== '/api/resources' && !path.startsWith('/api/resources/')) return false;
      needUser();
      if (path === '/api/resources') {
        await studentIndex(ctx);
        return true;
      }
      const reader = /^\/api\/resources\/([a-z0-9_-]+)\/read$/i.exec(path);
      if (reader) {
        const [, id] = reader;
        const body = readerFor(id);
        const local = byId.get(id);
        const current = local && latestMaterialRelease(db, id);
        const published = (ctx.catalog.resources || []).some(resource => resource.id === id) ||
          (eligibleMaterial(local) && (local.visibility === 'verified' || Boolean(materialMetadata(current))));
        if (!body || !published) fail(404, '该资料暂未提供站内讲义');
        json({ body });
        return true;
      }
      const id = path.slice('/api/resources/'.length);
      const row = byId.get(id);
      const record = latestMaterialRelease(db, id);
      if (!canDownload(row, record)) fail(404, '下载未开放');
      const expectedReleases = url.searchParams.getAll('release');
      const expectedHashes = url.searchParams.getAll('sha256');
      if (expectedReleases.length || expectedHashes.length) {
        const [release] = expectedReleases;
        const [hash] = expectedHashes;
        if (expectedReleases.length !== 1 || expectedHashes.length !== 1 ||
            !/^[1-9]\d{0,15}$/.test(release) || !Number.isSafeInteger(Number(release)) || !/^[a-f0-9]{64}$/.test(hash)) {
          fail(400, '下载版本链接格式无效，请刷新资料库');
        }
        if (!hasReviewedRelease(row, record) || String(record.id) !== release || record.sha256 !== hash) {
          fail(409, '资料发布版本已更新，请刷新资料库后核对版本');
        }
      }
      const file = await reviewFile(row, fail);
      const asset = await openMaterial(roots[row.source], file.path);
      try {
        if (latestMaterialRelease(db, id)?.id !== record?.id) fail(409, '资料发布状态已更新，请刷新资料库');
        if (record?.file_identity && asset.identity !== record.file_identity) fail(409, '资料文件已变更，等待管理员复核');
        if (hasReviewedRelease(row, record)) ctx.res.setHeader('X-Material-Sha256', record.sha256);
        await sendFile(ctx.req, ctx.res, asset.file, { name: materialFilename(row, materialMetadata(record), file), range: true, ...asset });
      } finally { await asset.handle.close(); }
      return true;
    }
  };
}

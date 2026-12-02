import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { initKitReleases, loadKits } from '../server/kits.mjs';
import { kitCommandNotes, kitSourceNotes } from '../server/kit-teaching.mjs';

const lessonId = 'safety';
const lesson = { id: lessonId, title: '设备安全' };
const teacher = { id: 'teacher-fixture', role: 'teacher', name: '审阅老师' };
const admin = { id: 'admin-fixture', role: 'admin', name: '台架管理员' };
const student = { id: 'student-fixture', role: 'student', name: '学生' };
const kitURL = '/api/learn/kits/' + lessonId;
const releaseURL = '/api/admin/kits';
const svgDiagram = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><title>工位图</title><rect width="4" height="4"/></svg>';

test('course notes match the selected source and command rather than a filename alone', () => {
  const kit = { id:'foundations', lessonId:'rookie-first', version:'1.0.7', mode:'local' };
  const contents = readFileSync(new URL('../content/kit-releases/foundations/1.0.7/hello.py', import.meta.url), 'utf8');
  const source = { path:'hello.py', bytes:Buffer.from(contents) };
  assert.deepEqual(kitSourceNotes(kit, source).lines.map(([start, end]) => [start, end]), [[1,1],[2,2],[3,3],[4,4]]);
  assert.equal(kitSourceNotes(kit, source, contents.replace('robot team','robot club')), undefined);
  assert.equal(kitSourceNotes({...kit, mode:'hardware'}, source), undefined);
  assert.equal(kitSourceNotes({...kit, version:'1.0.0'}, source), undefined);
  const [notes] = kitCommandNotes(kit, ['py -3 -B lab.py rookie-first','some other command']);
  assert.equal(notes.command,'py -3 -B lab.py rookie-first');
  assert.match(notes.result,/characters 为 10/);
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function writeKit(directory, version) {
  mkdirSync(join(directory, 'hardware'), { recursive: true });
  mkdirSync(join(directory, 'figures'), { recursive: true });
  const manifest = {
    id: 'sample', title: '示例关卡包', version, summary: '用于验证发布的样例',
    files: [
      { path: 'run.py', label: '离线运行', description: '离线运行占位文件' },
      { path: 'hardware/capture.py', label: '记录现场', description: '验证专用的版本文件', hardwareOnly: true },
      { path: 'figures/flow.svg', label: '工位图', description: '用于核对课件图示' },
      { path: 'hardware/station.svg', label: '实机图', description: '仅供实机包', hardwareOnly: true },
      { path: 'figures/invalid.png', label: '无效图片', description: '验证文件类型' }
    ],
    lessons: { [lessonId]: {
      entry: 'run.py', mode: 'local', files: ['run.py'],
      hardware: { models: ['Mini Pi+'], entry: 'hardware/capture.py' }
    } }
  };
  writeFileSync(join(directory, 'kit.json'), JSON.stringify(manifest));
  writeFileSync(join(directory, 'run.py'), "print('" + version + "')\n");
  writeFileSync(join(directory, 'hardware/capture.py'), "print('hardware-" + version + "')\n");
  writeFileSync(join(directory, 'figures', 'flow.svg'), svgDiagram);
  writeFileSync(join(directory, 'hardware', 'station.svg'), svgDiagram);
  writeFileSync(join(directory, 'figures', 'invalid.png'), 'classroom fixture');
}

function fixture(t) {
  const runtime = resolve('.runtime');
  mkdirSync(runtime, { recursive: true });
  const directory = mkdtempSync(join(runtime, 'kit-release-test-'));
  t.after(() => {
    if (dirname(directory) === runtime && basename(directory).startsWith('kit-release-test-')) {
      rmSync(directory, { recursive: true, force: true });
    }
  });
  const curated = join(directory, 'kits', 'sample');
  const candidate = join(directory, 'kit-releases', 'sample', '1.1.0');
  writeKit(curated, '1.0.0');
  writeKit(candidate, '1.1.0');
  const kits = loadKits(join(directory, 'kits'), new Set([lessonId]));
  const db = new DatabaseSync(':memory:');
  initKitReleases(db);
  t.after(() => db.close());
  const approved = new Map();
  const approvedAssets = new Map();
  async function call(path, { user = student, method = 'GET', body, withHeaders = false, registry = kits } = {}) {
    const url = new URL('http://localhost' + path);
    let result, status, headers;
    const fail = (code, message) => { throw new HttpError(code, message); };
    const needUser = () => user || fail(401, '未登录');
    const needAdmin = () => needUser().role === 'admin' ? user : fail(403, '只允许管理员');
    const actual = await registry.handle({
      path: url.pathname, url, method, db, user, body: async () => body, fail, needUser, needAdmin,
      catalog: { lessons: [lesson] },
      approvedFieldModels: ({ sha256 }) => approved.get(sha256) || [],
      readFieldReadiness: ({ sha256 }) => ({ records: approvedAssets.get(sha256) || [] }),
      json: (value, response = 200) => { result = value; status = response; },
      res: {
        writeHead(response, values) { status = response; headers = values; },
        end(value) { result = value; }
      },
      transaction(action) {
        db.exec('BEGIN');
        try { const value = action(); db.exec('COMMIT'); return value; }
        catch (error) { db.exec('ROLLBACK'); throw error; }
      }
    });
    assert.equal(actual, true);
    assert.equal(status, 200);
    return withHeaders ? { body: result, headers } : result;
  }
  return { db, kits, approved, approvedAssets, call, candidate, curated, directory };
}

test('hardware package eligibility follows the publication state at check-in', async t => {
  const { call, db, kits } = fixture(t);
  const initial = await call(kitURL);
  const group = (await call(releaseURL, { user: admin })).lessons[0];
  const next = group.releases.find(item => item.version === '1.1.0');
  const entered = (sha, hour) => kits.wasFieldPackagePublished(db, lessonId, sha, '2026-07-14T0' + hour + ':00:00.000Z');
  async function change(action, hour) {
    await call(releaseURL, { user: admin, method: 'POST', body: { action, lessonId, sha256: next.sha256 } });
    db.prepare('UPDATE lesson_kit_release_history SET created_at=? WHERE id=(SELECT MAX(id) FROM lesson_kit_release_history)')
      .run('2026-07-14T0' + hour + ':00:00.000Z');
  }
  assert.equal(entered(initial.hardware.sha256, 1), true);
  assert.equal(entered(next.hardwareSha256, 1), false);
  await change('stage', 2);
  await change('publish', 4);
  await change('default', 6);
  assert.equal(entered(initial.hardware.sha256, 1), true);
  assert.equal(entered(initial.hardware.sha256, 2), false);
  assert.equal(entered(next.hardwareSha256, 3), false);
  assert.equal(entered(next.hardwareSha256, 4), true);
  assert.equal(entered(next.hardwareSha256, 5), true);
  assert.equal(entered(next.hardwareSha256, 6), false);
  assert.equal(entered(initial.hardware.sha256, 6), true);
});

test('a restored default pins one exact release across redeployment and recovers legacy audit rows', async t => {
  const { call, db, curated, directory } = fixture(t);
  const original = await call(kitURL);
  const { releases } = (await call(releaseURL,{ user:admin })).lessons[0];
  const candidate = releases.find(item=>!item.isDefault);
  const save = (body, registry) => call(releaseURL,{ user:admin,method:'POST',body:{ lessonId,...body },registry });
  await save({ action:'publish',sha256:candidate.sha256 });
  await save({ action:'default',expectedDefaultSha256:original.releaseSha256 });
  const persisted = () => db.prepare('SELECT release_sha256 FROM lesson_kit_releases WHERE lesson_id=?').get(lessonId)?.release_sha256;
  assert.equal(persisted(),original.releaseSha256);

  writeKit(curated,'2.0.0');
  let loaded = loadKits(join(directory,'kits'),new Set([lessonId]));
  assert.equal(loaded.get(lessonId,db),undefined);
  await assert.rejects(call(kitURL,{registry:loaded}),{status:404});
  assert.equal(loaded.fieldPackageForBooking(db,lessonId,new Date().toISOString()),null);
  writeKit(join(directory,'kit-releases','sample','1.0.0'),'1.0.0');
  loaded = loadKits(join(directory,'kits'),new Set([lessonId]));
  // Older installations removed the explicit selection when restoring the default.
  db.prepare('DELETE FROM lesson_kit_releases WHERE lesson_id=?').run(lessonId);
  initKitReleases(db);
  initKitReleases(db);
  assert.equal(persisted(),original.releaseSha256);
  const saved = (await call(releaseURL,{user:admin,registry:loaded})).lessons[0];
  assert.notEqual(saved.defaultSha256,original.releaseSha256);
  assert.equal(saved.sha256,original.releaseSha256);
  assert.equal((await call(kitURL,{registry:loaded})).version,'1.0.0');
  const testTime=new Date(Date.now()+1000).toISOString();
  assert.equal(loaded.fieldPackageForBooking(db,lessonId,testTime).sha256,original.hardware.sha256);
  assert.equal(loaded.fieldPackageForBooking(db,lessonId,testTime).historical,false);
  assert.equal(loaded.wasFieldPackagePublished(db,lessonId,original.hardware.sha256,testTime),true);
  await assert.rejects(save({ action:'default',expectedDefaultSha256:original.releaseSha256 },loaded),{status:409});
  assert.equal(persisted(),original.releaseSha256);
  const restored=await save({ action:'default',expectedDefaultSha256:saved.defaultSha256 },loaded);
  assert.equal(restored.lesson.sha256,saved.defaultSha256);
  assert.equal(restored.history[0].previousSha256,original.releaseSha256);
  assert.equal((await call(kitURL,{registry:loaded})).version,'2.0.0');
  const staged = await save({ action:'stage',sha256:candidate.sha256 },loaded);
  initKitReleases(db);
  assert.equal(persisted(),candidate.sha256);
  assert.equal(staged.lesson.visibility,'staged');
  assert.equal(loaded.get(lessonId,db),undefined);

  const untouched = new DatabaseSync(':memory:');
  t.after(() => untouched.close());
  initKitReleases(untouched);
  assert.equal(loaded.get(lessonId,untouched).local.version,'2.0.0');
  assert.equal(loaded.fieldPackageForBooking(untouched,lessonId,testTime).historical,false);
});

test('source release selection controls publication and the field digest while preserving previews', async (t) => {
  const { call, db, kits, approved } = fixture(t);
  const initial = await call(kitURL);
  const defaultSha = initial.releaseSha256;
  assert.equal(initial.version, '1.0.0');
  const versions = (await call(releaseURL, { user: admin })).lessons[0];
  const next = versions.releases.find(item => item.version === '1.1.0');
  assert.notEqual(next.sha256, defaultSha);
  assert.notEqual(next.hardwareSha256, initial.hardware.sha256);
  assert.deepEqual(kits.fieldCandidates(db, lessonId).map(item => [item.sha256, item.visibility]),
    [[initial.hardware.sha256, 'published'], [next.hardwareSha256, 'candidate']]);
  assert.deepEqual(kits.fieldCandidates(db, 'missing'), []);
  approved.set(initial.hardware.sha256, ['Mini Pi+']);
  await call(kitURL + '/download?variant=hardware&model=Mini%20Pi%2B');

  await assert.rejects(call(releaseURL), { status: 403 });
  await assert.rejects(call(releaseURL, { user: teacher, method: 'POST',
    body: { action: 'publish', lessonId, sha256: next.sha256 } }), { status: 403 });
  await assert.rejects(call(kitURL + '?release=' + next.sha256), { status: 403 });
  assert.equal((await call(kitURL + '?release=' + next.sha256, { user: teacher })).version, '1.1.0');
  assert.equal((await call(kitURL + '/files/f1?release=' + next.sha256, { user: teacher })).content, "print('1.1.0')\n");

  await call(releaseURL, { user: admin, method: 'POST', body: { action: 'stage', lessonId, sha256: next.sha256 } });
  assert.equal(kits.get(lessonId, db), undefined);
  assert.equal(kits.fieldPackages(db).length, 0);
  assert.equal(kits.findField(next.hardwareSha256, lessonId, db), null);
  assert.equal(kits.findField(next.hardwareSha256, lessonId, db, { privileged: true }).version, '1.1.0');
  await assert.rejects(call(kitURL), { status: 404 });
  await assert.rejects(call(kitURL + '/download'), { status: 404 });
  assert.equal((await call(kitURL, { user: teacher })).visibility, 'staged');

  const published = await call(releaseURL, { user: admin, method: 'POST',
    body: { action: 'publish', lessonId, sha256: next.sha256 } });
  assert.equal(published.lesson.visibility, 'published');
  assert.equal(published.lesson.sha256, next.sha256);
  assert.equal(published.history[0].previousVisibility, 'staged');
  assert.equal(published.history[0].actor, admin.name);
  assert.equal((await call(kitURL)).version, '1.1.0');
  assert.equal((await call(kitURL + '?release=' + next.sha256)).version, '1.1.0');
  await assert.rejects(call(kitURL + '?release=' + defaultSha), { status: 403 });
  await assert.rejects(call(kitURL + '/download?variant=hardware&model=Mini%20Pi%2B'), { status: 403 });
  approved.set(next.hardwareSha256, ['Mini Pi+', 'unknown-model']);
  assert.deepEqual((await call(kitURL)).hardware.verifiedModels, ['Mini Pi+']);
  await assert.rejects(call(kitURL + '/download?variant=hardware&model=unknown-model'), { status: 404 });
  await call(kitURL + '/download?variant=hardware&model=Mini%20Pi%2B');

  assert.equal((await call(kitURL + '?release=' + defaultSha, { user: teacher })).visibility, 'preview');
  assert.equal(kits.findField(initial.hardware.sha256, lessonId, db, { privileged: true }), null);
  const restored = await call(releaseURL, { user: admin, method: 'POST', body: { action: 'default', lessonId } });
  assert.equal(restored.lesson.sha256, defaultSha);
  assert.equal((await call(kitURL)).version, '1.0.0');
  assert.deepEqual(restored.history.map(item => item.action), ['default', 'publish', 'stage']);
});

test('bad release requests preserve selection and audit history', async (t) => {
  const { call } = fixture(t);
  const baseline = (await call(kitURL)).releaseSha256;
  await assert.rejects(call(releaseURL, { user: admin, method: 'POST',
    body: { action: 'publish', lessonId } }), { status: 400 });
  await assert.rejects(call(releaseURL, { user: admin, method: 'POST',
    body: { action: 'publish', lessonId, sha256: '../../release' } }), { status: 400 });
  await assert.rejects(call(releaseURL, { user: admin, method: 'POST',
    body: { action: 'stage', lessonId, sha256: '3'.repeat(64) } }), { status: 404 });
  await assert.rejects(call(kitURL + '?release=bogus', { user: teacher }), { status: 400 });
  await assert.rejects(call(releaseURL, { user: null }), { status: 401 });
  await assert.rejects(call(releaseURL, { user: admin, method: 'POST', body: null }), { status: 400 });
  assert.equal((await call(kitURL)).releaseSha256, baseline);
  assert.deepEqual((await call(releaseURL, { user: admin })).history, []);
});

test('release impact compares approved devices by exact hardware ZIP and preserves the current selection', async (t) => {
  const { call, approvedAssets } = fixture(t);
  const initial = await call(kitURL);
  const { releases } = (await call(releaseURL, { user: admin })).lessons[0];
  const next = releases.find(item => item.version === '1.1.0');
  const oldAsset = { assetId: 'p-01', model: 'Mini Pi+' };
  const retainedAsset = { assetId: 'p-02', model: 'mini pi+' };
  approvedAssets.set(initial.hardware.sha256, [oldAsset, retainedAsset]);
  approvedAssets.set(next.hardwareSha256, [{ assetId: retainedAsset.assetId, model: 'Mini Pi+' }]);
  const url = releaseURL + '?' + new URLSearchParams({ lessonId, compareRelease: next.sha256 });
  await assert.rejects(call(url, { user: teacher }), { status: 403 });
  const impact = await call(url, { user: admin });
  assert.equal(impact.current.sha256, initial.hardware.sha256);
  assert.deepEqual(impact.routeCoverage, []);
  assert.equal(impact.target.sha256, next.hardwareSha256);
  assert.equal(impact.current.approvedAssets.length, 2);
  assert.deepEqual(impact.target.approvedModels, ['Mini Pi+']);
  assert.deepEqual(impact.removedAssets, [oldAsset]);
  assert.deepEqual(impact.removedModels, []);
  approvedAssets.delete(next.hardwareSha256);
  const unverified = await call(url, { user: admin });
  assert.deepEqual(unverified.removedModels, ['Mini Pi+']);
  assert.deepEqual(unverified.removedAssets, [oldAsset, retainedAsset]);
  assert.deepEqual(unverified.target.approvedAssets, []);
  assert.equal((await call(kitURL)).releaseSha256, initial.releaseSha256);
  assert.deepEqual((await call(releaseURL, { user: admin })).history, []);
  await assert.rejects(call(releaseURL + '?compareRelease=' + next.sha256, { user: admin }), { status: 400 });
});


test('compiled Embodied route compares declared package compatibility independently of exact device approvals', async t => {
  const read = name => JSON.parse(readFileSync(new URL('../content/' + name, import.meta.url), 'utf8').replace(/^\uFEFF/, ''));
  const original = read('catalog.json');
  const field = read('field-guide.json');
  const catalog = { lessons: [...original.lessons, ...field.lessons], tracks: [...original.tracks, field.track, {
    id: 'optional-mini', title: '额外研习', lessons: ['embodied-video'], requiredLessons: [], models: ['Mini Pi+']
  }] };
  const embodiedId = 'embodied-video';
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  initKitReleases(db);
  const kits = loadKits(resolve('content/kits'), new Set(catalog.lessons.map(item => item.id)));
  const initial = kits.get(embodiedId, db);
  const candidate = kits.fieldCandidates(db, embodiedId).find(item => item.version === '1.0.5');
  assert.ok(candidate);
  const oldDevice = { assetId: 'fixture-minipi', model: 'Mini Pi+' };
  const newDevice = { assetId: 'fixture-rospider', model: 'ROSpider' };
  const verified = new Map([[initial.hardware.sha256, [oldDevice]], [candidate.sha256, [newDevice]]]);
  const reads = [];
  async function compare() {
    const url = new URL(releaseURL + '?' + new URLSearchParams({ lessonId: embodiedId, compareRelease: candidate.releaseSha256 }), 'http://localhost');
    let result;
    const handled = await kits.handle({
      url, path: url.pathname, method: 'GET', catalog, db, needAdmin: () => admin,
      readFieldReadiness: ({ sha256 }) => { reads.push(sha256); return { records: verified.get(sha256) || [] }; },
      json: value => { result = value; },
      fail: (status, message) => { throw new HttpError(status, message); }
    });
    assert.equal(handled, true);
    return result;
  }

  const baseline = await compare();
  const embodied = baseline.routeCoverage.find(row => row.trackId === 'embodied');
  assert.deepEqual(embodied, {
    trackId: 'embodied', title: '人工智能大赛 · 具身智能任务', required: true,
    expectedModels: ['ROSpider', 'SpiderPi'], currentModels: [], targetModels: ['ROSpider', 'SpiderPi']
  });
  assert.deepEqual(baseline.routeCoverage.find(row => row.trackId === 'optional-mini'), {
    trackId: 'optional-mini', title: '额外研习', required: false, expectedModels: ['Mini Pi+'],
    currentModels: ['Mini Pi+'], targetModels: []
  });
  assert.equal(baseline.routeCoverage.length, 2);
  assert.deepEqual(baseline.current.approvedAssets, [oldDevice]);
  assert.deepEqual(baseline.target.approvedAssets, [newDevice]);
  assert.deepEqual(baseline.target.approvedModels, ['ROSpider']);
  assert.deepEqual(baseline.removedAssets, [oldDevice]);
  assert.deepEqual(reads, [candidate.sha256, initial.hardware.sha256]);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM lesson_kit_releases').get().count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM lesson_kit_release_history').get().count, 0);

  db.prepare("INSERT INTO lesson_kit_releases VALUES(?,?,'staged',?)")
    .run(embodiedId, candidate.releaseSha256, '2026-11-10T00:00:00.000Z');
  reads.length = 0;
  const staged = await compare();
  assert.equal(staged.currentVisibility, 'staged');
  assert.equal(staged.current.sha256, candidate.sha256);
  assert.deepEqual(staged.current.approvedAssets, []);
  assert.deepEqual(staged.target.approvedAssets, [newDevice]);
  assert.deepEqual(staged.routeCoverage.find(row => row.trackId === 'embodied').currentModels, []);
  assert.deepEqual(staged.routeCoverage.find(row => row.trackId === 'embodied').targetModels, ['ROSpider', 'SpiderPi']);
  assert.deepEqual(reads, [candidate.sha256]);
  assert.equal(kits.get(embodiedId, db), undefined);
});

test('inline teaching diagrams are authenticated and bound to the selected kit and variant', async (t) => {
  const { call } = fixture(t);
  const active = await call(kitURL);
  const { releases } = (await call(releaseURL, { user: admin })).lessons[0];
  const next = releases.find(item => !item.isDefault);
  assert.equal(active.files.find(file => file.id === 'f3').image, true);
  assert.equal(active.files.find(file => file.id === 'f3').preview, false);
  assert.equal(active.files.find(file => file.id === 'f5').image, false);
  assert.equal(active.files.some(file => file.id === 'f4'), false);
  await assert.rejects(call(kitURL + '/image/f3', { user: null }), { status: 401 });
  await assert.rejects(call(kitURL + '/image/f3?release=' + next.sha256), { status: 403 });
  await assert.rejects(call(kitURL + '/image/f4'), { status: 404 });
  await assert.rejects(call(kitURL + '/image/f4?variant=hardware&model=Mini%20Pi%2B'), { status: 403 });
  await assert.rejects(call(kitURL + '/image/f5'), { status: 404 });
  const image = await call(kitURL + '/image/f3', { withHeaders: true });
  assert.equal(image.body.toString(), svgDiagram);
  assert.equal(image.headers['Content-Type'], 'image/svg+xml');
  assert.equal(image.headers['Cross-Origin-Resource-Policy'], 'same-origin');
  assert.match(image.headers['Content-Security-Policy'], /default-src 'none'.*sandbox/);
  const head = await call(kitURL + '/image/f4?variant=hardware&release=' + next.sha256, { user: teacher, method: 'HEAD', withHeaders: true });
  assert.equal(head.body, undefined);
  assert.equal(head.headers['Content-Length'], Buffer.byteLength(svgDiagram));
});


import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { materials } from '../server/files.mjs';
import { fail, json, readJson } from '../server/http.mjs';
import { initMaterialReleases } from '../server/material-releases.mjs';
import { atomic, openDatabase } from '../server/storage.mjs';

test('local materials are version-pinned, audited and withdrawn independently for each environment', async (t) => {
  const runtime = resolve('.runtime');
  await mkdir(runtime, { recursive: true });
  const temporary = await mkdtemp(join(runtime, 'material-tests-'));
  assert.ok(temporary.startsWith(runtime + sep));
  const source = join(temporary, 'source');
  await mkdir(source);
  const original = join(source, 'manual.pdf');
  const contents = 'manual revision one';
  await writeFile(original, contents);
  await writeFile(join(source, 'legacy.pdf'), 'legacy contents');
  await writeFile(join(temporary, 'private.pdf'), 'private contents');
  const privateBase = '原始候选文件名.pdf';
  const materialPath = '课程预审/' + privateBase;
  const heldFile = join(source, ...materialPath.split('/'));
  await mkdir(join(source, '课程预审'));
  const firstHeld = 'held material revision 1';
  const secondHeld = 'held material revision 2';
  await writeFile(heldFile, firstHeld);
  const rosterPath = '课程预审/学生名单.pdf';
  await writeFile(join(source, ...rosterPath.split('/')), 'private roster fixture');
  const unsupportedPath = '课程预审/setting.exe';
  await writeFile(join(source, ...unsupportedPath.split('/')), 'synthetic executable extension only');
  let linkPath = 'linked.pdf';
  try { await symlink(join(temporary, 'private.pdf'), join(source, linkPath), 'file'); }
  catch (error) {
    if (process.platform !== 'win32' || !['EPERM','EACCES','ENOSYS'].includes(error.code)) throw error;
    await symlink(temporary, join(source, 'linked-directory'), 'junction');
    linkPath = 'linked-directory/private.pdf';
  }
  const official = openDatabase(join(temporary, 'official'));
  const trial = openDatabase(join(temporary, 'trial'));
  for (const db of [official, trial]) {
    initMaterialReleases(db);
    const date = new Date().toISOString();
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)').run('operator', 'operator@whu.edu.cn', '资料管理员', '1', '动机学院', 'admin', date, date);
  }
  const entry = (id, path, visibility = 'verified') => ({ id, title: id, source: 'fixture', version: '2025', path, visibility });
  const review = (relative, extension, category = '技术资料') => ({
    id: createHash('sha256').update('fixture\0' + relative).digest('hex').slice(0, 24),
    source: 'fixture', title: '待审核目录项', category, visibility: 'review', extension, bytes: 1, version: ''
  });
  const held = review(materialPath, '.pdf');
  const blocked = review(rosterPath, '.pdf', '内部归档');
  const mislabeled = review('课程预审/学生名单.pdf', '.pdf');
  const unsafe = review(unsupportedPath, '.exe');
  const handle = materials({ files: [entry('manual', 'manual.pdf'), entry('legacy', 'legacy.pdf'),
    entry('hidden', '../private.pdf', 'review'), entry('outside', '../private.pdf'), entry('linked', linkPath),
    held, { ...blocked, id: 'private-archive-entry' }, mislabeled, unsafe] },
  { roots: { fixture: source }, allowed: ['legacy'] }, {
    official: '# 厂家资料讲义', manual: '# 本地资料讲义', hidden: '# 内部草稿', 'private-archive-entry': '# 内部档案'
  });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const role = req.headers['x-test-role'];
    const db = req.headers['x-test-environment'] === 'trial' ? trial : official;
    const needUser = () => {
      if (!role) fail(401, '请先登录');
      return { id: 'operator', role };
    };
    try {
      if (!await handle.handle({ db, req, res, url, path: url.pathname, method: req.method, fail, needUser,
        needAdmin: () => {
          const user = needUser();
          if (user.role !== 'admin') fail(403, '需要管理权限');
          return user;
        }, catalog: { resources: [{ id: 'official', title: 'Vendor manual', version: '2026', url: 'https://example.test/manual' }] },
        body: () => readJson(req), json: (value) => json(res, value), transaction: (operation) => atomic(db, operation)
      })) fail(404, '未找到');
    } catch (error) { json(res, { message: error.message }, error.status || 500); }
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  t.after(async () => {
    await new Promise((done) => server.close(done));
    official.close();
    trial.close();
    await rm(temporary, { recursive: true, force: true });
  });
  function request(path, { role = 'student', method = 'GET', body, environment = 'official', range } = {}) {
    const headers = { 'x-test-environment': environment };
    if (role) headers['x-test-role'] = role;
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (range) headers.range = range;
    return fetch('http://127.0.0.1:' + server.address().port + path, { method, headers, body: JSON.stringify(body) });
  }
  const item = '/api/admin/materials/manual';
  const download = '/api/resources/manual';
  const decision = (path, action, note, role = 'admin') => request(path, { role, method: 'POST', body: { action, note } });
  assert.equal((await request(download + '/read', { role: null })).status, 401);
  assert.deepEqual(await (await request(download + '/read')).json(), { body: '# 本地资料讲义' });
  assert.deepEqual(await (await request('/api/resources/official/read')).json(), { body: '# 厂家资料讲义' });
  assert.equal((await request('/api/resources/hidden/read')).status, 404);
  assert.equal((await request('/api/resources/private-archive-entry/read')).status, 404);
  assert.equal((await request(download, { role: null })).status, 401);
  assert.equal((await request(download)).status, 404);
  assert.equal((await request(item + '/file', { role: 'teacher' })).status, 403);
  assert.equal((await decision(item, 'publish', '已核对', 'student')).status, 403);
  assert.equal((await decision('/api/admin/materials/hidden', 'publish')).status, 404);
  assert.equal((await decision('/api/admin/materials/outside', 'publish')).status, 404);
  assert.equal(await (await request(item + '/file', { role: 'admin' })).text(), contents);

  const published = await decision(item, 'publish', '已核对');
  assert.equal(published.status, 200);
  const expectedSha = createHash('sha256').update(contents).digest('hex');
  const firstRelease = await published.json();
  assert.equal(firstRelease.sha256, expectedSha);
  const firstDownload = `${download}?release=${firstRelease.releaseId}&sha256=${expectedSha}`;
  const adminPage = await (await request('/api/admin/materials?release=publish', { role: 'admin' })).json();
  assert.deepEqual(adminPage.items.map(row => [row.id, row.sha256]), [['manual', expectedSha]]);
  const page = await (await request('/api/resources?ids=official,hidden,manual&version=2025')).json();
  assert.deepEqual(page.items.map(row => [row.id, row.version, row.download]), [['manual', '2025', firstDownload]]);
  assert.deepEqual(page.facets.version, ['2025', '2026']);
  assert.equal((await request('/api/resources?ids=../unknown')).status, 400);
  assert.equal((await request(firstDownload, { role: null })).status, 401);
  assert.equal((await request(firstDownload, { environment: 'trial' })).status, 404);
  const versionCheck = await request(firstDownload, { method: 'HEAD' });
  assert.equal(versionCheck.status, 200);
  assert.equal(versionCheck.headers.get('X-Material-Sha256'), expectedSha);
  assert.equal(await versionCheck.text(), '');
  for (const path of [download + '?release=1', firstDownload + '&release=2', download + '?release=1&sha256=bad']) {
    assert.equal((await request(path)).status, 400);
  }
  const partial = await request(firstDownload, { range: 'bytes=0-5' });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('Content-Range'), `bytes 0-5/${contents.length}`);
  assert.equal(await partial.text(), 'manual');

  await rename(original, original + '.previous');
  await writeFile(original, 'manual revision two');
  assert.equal((await request(firstDownload)).status, 409);
  const prepared = await (await request(item + '/prepare', { role: 'admin' })).json();
  const republished = await request(item, { role: 'admin', method: 'POST', body: {
    action: 'publish', expectedSha256: prepared.sha256, expectedIdentity: prepared.identity, expectedReleaseId: prepared.releaseId,
    note: '再次复核', metadata: { title: 'Manual 2026', category: '手册', version: '2026' }
  } });
  assert.equal(republished.status, 200);
  const secondRelease = await republished.json();
  const secondDownload = `${download}?release=${secondRelease.releaseId}&sha256=${secondRelease.sha256}`;
  const retainedHref = page.items[0].download;
  const stale = await request(retainedHref);
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get('X-Material-Sha256'), null);
  assert.doesNotMatch(await stale.text(), /Manual 2026|revision two/);
  assert.equal((await request(retainedHref, { method: 'HEAD' })).status, 409);
  assert.equal((await request(`${download}?release=${secondRelease.releaseId}&sha256=${expectedSha}`)).status, 409);
  const refreshed = await (await request('/api/resources?ids=manual')).json();
  assert.deepEqual(refreshed.items.map(row => [row.id, row.version, row.download]), [['manual', '2026', secondDownload]]);
  assert.equal(await (await request(secondDownload)).text(), 'manual revision two');
  assert.equal(await (await request(download)).text(), 'manual revision two');
  assert.equal((await decision(item, 'withdraw', '')).status, 400);
  assert.equal((await decision(item, 'withdraw', '停用旧版本')).status, 200);
  assert.equal((await request(download)).status, 404);
  assert.equal((await request(secondDownload)).status, 404);
  const { history } = await (await request(item + '/history', { role: 'admin' })).json();
  assert.deepEqual(history.map(row => row.action), ['withdraw', 'publish', 'publish']);
  assert.equal(history[0].note, '停用旧版本');
  assert.equal(history[1].metadata.version, '2026');
  assert.equal(history[2].metadata.version, '2025');
  assert.equal(history[2].actorName, '资料管理员');
  assert.equal(history[2].sha256, expectedSha);

  const legacy = '/api/resources/legacy';
  assert.equal(await (await request(legacy)).text(), 'legacy contents');
  const legacyPage = await (await request('/api/resources?ids=legacy')).json();
  assert.equal(legacyPage.items[0].download, legacy);
  assert.equal((await decision('/api/admin/materials/legacy', 'withdraw', '停用旧配置')).status, 200);
  assert.equal((await request(legacy)).status, 404);
  assert.equal(await (await request(legacy, { environment: 'trial' })).text(), 'legacy contents');

  const protectedFile = '/api/admin/materials/' + held.id;
  const studentFile = '/api/resources/' + held.id;
  const administrator = { role: 'admin' };
  const prepare = async () => (await request(protectedFile + '/prepare', administrator)).json();
  const act = body => request(protectedFile, { ...administrator, method: 'POST', body });
  const snapshot = { title: '公开学生实操手册', category: '操作手册与课程', model: '教学机器人', version: '2027', description: '按课程公开的练习任务' };
  assert.equal((await request(studentFile)).status, 404);
  assert.deepEqual((await (await request('/api/resources?ids=' + held.id)).json()).items, []);
  assert.equal((await request(protectedFile + '/prepare')).status, 403);
  assert.equal((await request(protectedFile + '/file', { role: 'teacher' })).status, 403);
  assert.equal((await act(null)).status, 400);
  assert.equal((await act([])).status, 400);
  for (const id of ['private-archive-entry', mislabeled.id, unsafe.id]) {
    const file = '/api/admin/materials/' + id;
    assert.equal((await request(file + '/prepare', administrator)).status, 404);
    assert.equal((await request(file + '/file', administrator)).status, 404);
  }
  assert.equal((await request('/api/admin/materials/linked/file', administrator)).status, 404);
  const reviewPage = await (await request('/api/admin/materials?visibility=review&q=' + encodeURIComponent(privateBase), administrator)).json();
  assert.deepEqual(reviewPage.items.map(row => [row.id,row.reviewName,row.canReview,row.release]), [[held.id,privateBase,true,'unpublished']]);
  const allReview = await (await request('/api/admin/materials?visibility=review', administrator)).json();
  assert.equal(JSON.stringify(allReview).includes('学生名单.pdf'), false);
  assert.equal(allReview.items.find(row => row.id === mislabeled.id).canReview, false);
  assert.equal(allReview.items.find(row => row.id === 'private-archive-entry').canReview, false);
  assert.equal((await act({ action:'publish', metadata:snapshot })).status, 400);

  const first = await prepare();
  assert.equal(first.basename, privateBase);
  assert.equal(first.sha256, createHash('sha256').update(firstHeld).digest('hex'));
  assert.equal(first.releaseId, null);
  assert.equal(first.metadata, null);
  const downloadReviewed = identity => request(protectedFile + '/file?identity=' + encodeURIComponent(identity), administrator);
  assert.equal(await (await downloadReviewed(first.identity)).text(), firstHeld);
  await rename(heldFile, heldFile + '.archived');
  await writeFile(heldFile, secondHeld);
  assert.equal((await downloadReviewed(first.identity)).status, 409);
  assert.equal((await act({ action:'publish', expectedSha256:first.sha256, metadata:snapshot })).status, 409);
  assert.equal((await act({ action:'publish', expectedSha256:first.sha256, expectedIdentity:first.identity, metadata:snapshot })).status, 409);

  const second = await prepare();
  const declaration = { action:'publish', expectedSha256:second.sha256, expectedIdentity:second.identity,
    expectedReleaseId:second.releaseId, note:'已按实际原件审核', metadata:snapshot };
  assert.equal((await act({ ...declaration, metadata: { ...snapshot, description: 'E:/private/folder' } })).status, 400);
  const promoted = await act(declaration);
  assert.equal(promoted.status, 200);
  const publish = await promoted.json();
  assert.equal(publish.sha256, second.sha256);
  assert.equal((await act(declaration)).status, 409);
  assert.equal((await prepare()).metadata.title, snapshot.title);
  const resources = '/api/resources?ids=official,manual,' + held.id;
  const ready = await (await request(resources + '&availability=ready')).json();
  assert.deepEqual(ready.items.map(row => row.id), ['official','manual',held.id]);
  assert.deepEqual(ready.availabilityCounts, { ready:3,catalog:0 });
  const directory = await (await request(resources + '&availability=catalog')).json();
  assert.deepEqual(directory.items, []);
  assert.equal(ready.items.find(row => row.id === 'manual').readable, true);
  assert.equal(ready.items.find(row => row.id === 'manual').download, undefined);
  const itemInfo = ready.items.find(row => row.id === held.id);
  for (const [key,value] of Object.entries(snapshot)) assert.equal(itemInfo[key], value);
  assert.equal(itemInfo.bytes, Buffer.byteLength(secondHeld));
  assert.equal(itemInfo.download, `${studentFile}?release=${publish.releaseId}&sha256=${publish.sha256}`);
  assert.equal(JSON.stringify(ready).includes(privateBase), false);
  assert.equal(JSON.stringify(ready).includes('课程预审'), false);
  const released = await request(itemInfo.download);
  assert.equal(await released.text(), secondHeld);
  assert.match(decodeURIComponent(released.headers.get('Content-Disposition')), /公开学生实操手册\.pdf/);
  assert.equal(decodeURIComponent(released.headers.get('Content-Disposition')).includes(privateBase), false);
  assert.equal((await request(studentFile, { environment: 'trial' })).status, 404);
  assert.deepEqual((await (await request('/api/resources?ids=' + held.id, { environment:'trial' })).json()).items, []);

  await rename(heldFile, heldFile + '.second');
  await writeFile(heldFile, 'unreviewed third revision');
  assert.equal((await request(studentFile)).status, 409);
  assert.equal((await prepare()).sourceChanged, true);
  assert.equal((await act({ action:'withdraw', note:'暂时撤回', expectedReleaseId:null })).status, 409);
  assert.equal((await act({ action:'withdraw', note:'暂时撤回', expectedReleaseId:publish.releaseId })).status, 200);
  assert.equal((await request(studentFile)).status, 404);
  assert.deepEqual((await (await request('/api/resources?ids=' + held.id)).json()).items, []);
  const heldHistory = await (await request(protectedFile + '/history', administrator)).json();
  assert.deepEqual(heldHistory.history.map(event => event.action), ['withdraw', 'publish']);
  assert.equal(heldHistory.history[1].metadata.title, snapshot.title);
  assert.equal(Object.hasOwn(heldHistory.history[1].metadata, 'path'), false);
});

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { materials } from '../server/files.mjs';
import { fail } from '../server/http.mjs';
import { initMaterialReleases, openMaterial, recordMaterialRelease } from '../server/material-releases.mjs';

const unlabeled = '__unlabeled__';
const hiddenId = 'a'.repeat(24);
const external = (id, model, version, fields = {}) => ({
  id, model, version, title: '姿态调试课程', track: 'course', source: 'vendor', category: '手册',
  url: 'https://example.test/lesson', ...fields
});
const local = (id, model, version, fields = {}) => ({
  id, model, version, title: '姿态调试课程', track: 'course', source: 'library',
  category: '手册', path: id + '.txt', extension: '.txt', visibility: 'verified', ...fields
});

function fixture(t, resources, files = [], access = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  initMaterialReleases(db);
  const api = materials({ files, sources: [{ id: 'library', title: '校内资料' }] }, access);
  async function get(query = '') {
    const url = new URL('/api/resources' + query, 'http://localhost');
    let data;
    await api.handle({ db, url, path: url.pathname, method: 'GET', needUser() {}, catalog: { resources }, fail,
      json(result) { data = result; } });
    return data;
  }
  return { db, get };
}

test('student material facets use the current results scope, ignore their own selection and mark absent metadata', async t => {
  const { get } = fixture(t, [
    external('ros-v1', 'ROSMan', 'v1'),
    external('ros-v2', 'ROSMan', 'v2', { source: 'second-vendor' }),
    external('spider-v1', 'SpiderPi', 'v1'),
    external('ros-no-label', 'ROSMan', '   '),
    external('general', undefined, null, { category: '讲义' }),
    external('other-title', 'ROSMan', 'v3', { title: '新手入门' }),
    external('other-track', 'ROSMan', 'v4', { track: 'another' })
  ], [
    local('indexed-ros', 'ROSMan', 'v5', { source: 'library' }),
    local(hiddenId, '秘密机型', '秘密版本', { visibility: 'review', title: '未开放条目', category: '未开放分类' })
  ]);
  const filter = '?track=course&q=' + encodeURIComponent('姿态') + '&model=ROSMan&version=v1&availability=ready';
  const result = await get(filter);
  assert.deepEqual(result.items.map(item => item.id), ['ros-v1']);
  assert.deepEqual(result.facets.version, ['v1', 'v2', unlabeled]);
  assert.deepEqual(result.facets.model, ['ROSMan', 'SpiderPi', unlabeled]);
  assert.deepEqual(result.facets.source, ['vendor']);
  assert.deepEqual(result.facets.category, ['手册']);

  const uniqueVersion = await get(filter.replace('version=v1', 'version=v2'));
  assert.deepEqual(uniqueVersion.items.map(item => item.id), ['ros-v2']);
  assert.deepEqual(uniqueVersion.facets.model, ['ROSMan', 'SpiderPi', unlabeled]);

  const indexed = await get('?track=course&model=ROSMan&availability=catalog');
  assert.deepEqual(indexed.items.map(item => item.id), ['indexed-ros']);
  assert.deepEqual(indexed.facets.version, ['v5']);
  assert.deepEqual(indexed.facets.source, ['library']);
  assert.deepEqual(indexed.availabilityCounts, { ready: 4, catalog: 1 });

  const withoutVersion = await get('?ids=ros-v2,' + hiddenId + ',general&version=' + unlabeled);
  assert.deepEqual(withoutVersion.items.map(item => item.id), ['general']);
  assert.equal(withoutVersion.items[0].model, undefined);
  assert.equal(withoutVersion.items[0].version, null);
  assert.deepEqual(withoutVersion.facets.version, ['v2', unlabeled]);
  assert.deepEqual(withoutVersion.facets.model, ['ROSMan', unlabeled]);
  assert.deepEqual(withoutVersion.facets.source, ['vendor']);
  assert.doesNotMatch(JSON.stringify(withoutVersion.facets), /秘密|未开放/);

  const withoutModel = await get('?model=' + unlabeled);
  assert.deepEqual(withoutModel.items.map(item => item.id), ['general']);
  assert.equal(withoutModel.facets.version[0], unlabeled);
  assert.ok(withoutModel.facets.model.includes('ROSMan'));

  const unknownCategory = await get('?category=' + encodeURIComponent('未知类别') + '&model=ROSMan');
  assert.deepEqual(unknownCategory.items, []);
  assert.deepEqual(unknownCategory.facets, { category: ['手册'], model: [], source: [], version: [] });

  const hiddenOnly = await get('?ids=' + hiddenId);
  assert.deepEqual(hiddenOnly.facets, { category: [], model: [], source: [], version: [] });
});

test('global and scoped readiness exclude changed or missing publications from rows and dependent facets', async t => {
  const root = resolve('.runtime');
  await mkdir(root, { recursive: true });
  const temporary = await mkdtemp(join(root, 'material-facets-test-'));
  assert.equal(dirname(temporary), root);
  t.after(() => rm(temporary, { recursive: true, force: true }));
  await writeFile(join(temporary, 'pinned.txt'), 'reviewed fixture');
  await writeFile(join(temporary, 'legacy.txt'), 'allowlisted fixture');
  await writeFile(join(temporary, 'second-model.txt'), 'separately versioned model fixture');
  const pinned = local('pinned', 'ROSMan', 'v2');
  const missing = local('missing', 'ROSMan', 'v3');
  const legacy = local('legacy', 'ROSMan', 'v4');
  const secondModel = local('second-model', 'SpiderPi', 'v6');
  const { db, get } = fixture(t, [external('good', 'ROSMan', 'v1')],
    [pinned, missing, legacy, secondModel], { roots: { library: temporary }, allowed: [legacy.id] });
  const file = await openMaterial(temporary, pinned.path);
  await file.handle.close();
  recordMaterialRelease(db, pinned.id, 'publish', { sha256: 'b'.repeat(64), identity: file.identity }, 'admin', 'fixture');
  recordMaterialRelease(db, missing.id, 'publish', { sha256: 'c'.repeat(64), identity: 'missing' }, 'admin', 'fixture');
  const adjacent = await openMaterial(temporary, secondModel.path);
  await adjacent.handle.close();
  recordMaterialRelease(db, secondModel.id, 'publish', { sha256: 'd'.repeat(64), identity: adjacent.identity }, 'admin', 'fixture');

  const initial = await get('?model=ROSMan&availability=ready');
  assert.deepEqual(initial.items.map(item => item.id), ['good', 'pinned', 'legacy']);
  assert.deepEqual(initial.facets.version, ['v1', 'v2', 'v4']);
  const unique = await get('?model=ROSMan&version=v1&availability=ready');
  assert.deepEqual(unique.items.map(item => item.id), ['good']);
  assert.deepEqual(unique.facets.model, ['ROSMan', 'SpiderPi']);
  await writeFile(join(temporary, pinned.path), 'changed fixture bytes');
  await writeFile(join(temporary, secondModel.path), 'changed other fixture bytes');
  const changed = await get('?model=ROSMan&version=v1&availability=ready');
  assert.deepEqual(changed.items.map(item => item.id), ['good']);
  assert.deepEqual(changed.facets.version, ['v1', 'v4']);
  assert.deepEqual(changed.facets.model, ['ROSMan']);
  assert.deepEqual((await get('?availability=ready')).items.map(item => item.id), ['good', 'legacy']);

  const scoped = await get('?ids=good,pinned,missing&availability=ready');
  assert.deepEqual(scoped.items.map(item => item.id), ['good']);
  assert.deepEqual(scoped.availabilityCounts, { ready: 1, catalog: 2 });
  const indexed = await get('?availability=catalog');
  assert.deepEqual(indexed.items.map(item => [item.id, item.download]), [['pinned', undefined], ['missing', undefined], ['second-model', undefined]]);
  assert.deepEqual(indexed.facets.version, ['v2', 'v3', 'v6']);
});

test('dependent facet options stay consistent across server-paginated results', async t => {
  const records = Array.from({ length: 33 }, (_, index) => external('manual-' + index, 'ROSMan', index > 30 ? 'v2' : 'v1'));
  const { get } = fixture(t, records);
  const first = await get('?model=ROSMan');
  const last = await get('?model=ROSMan&page=999');
  assert.equal(first.page, 1);
  assert.equal(first.items.length, 30);
  assert.equal(last.page, 2);
  assert.equal(last.pages, 2);
  assert.equal(last.items.length, 3);
  assert.deepEqual(first.facets, last.facets);
  assert.deepEqual(last.facets.version, ['v1', 'v2']);
});

test('student search matches safe public URL basenames without using URL parameters or directories', async t => {
  const { get } = fixture(t, [
    external('field', 'Mini Pi+', 'main', { url: 'https://example.test/original-bucket/practice-field.png?q=no-search.pdf#not-a-file.png' }),
    external('rule', 'ROSMan', 'v1', { url: 'https://example.test/releases/' + encodeURIComponent('规则 2026.pdf') }),
    external('encoded-slash', 'ROSMan', 'v2', { url: 'https://example.test/a%2Funsafe-alias.pdf' }),
    external('bad-scheme', 'ROSMan', 'v3', { url: 'http://example.test/insecure-alias.pdf' }),
    external('userinfo', 'ROSMan', 'v4', { url: 'https://synthetic:synthetic@example.test/userinfo-alias.pdf' })
  ]);
  assert.deepEqual((await get('?q=PRACTICE-FIELD.PNG')).items.map(item => item.id), ['field']);
  assert.deepEqual((await get('?ids=rule,field&q=' + encodeURIComponent('规则 2026.pdf'))).items.map(item => item.id), ['rule']);
  assert.deepEqual((await get('?ids=rule&q=practice-field.png')).items, []);
  for (const query of ['original-bucket', 'no-search.pdf', 'not-a-file.png', 'unsafe-alias.pdf', 'insecure-alias.pdf', 'userinfo-alias.pdf']) {
    assert.deepEqual((await get('?q=' + query)).items, []);
  }
});

test('student filename matches use released attachment names and exclude renamed originals or stale copies', async t => {
  const root = resolve('.runtime');
  await mkdir(root, { recursive: true });
  const temporary = await mkdtemp(join(root, 'material-filename-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const original = 'draft-shelf/author-working-copy.pdf';
  const reviewId = createHash('sha256').update('library\0' + original).digest('hex').slice(0, 24);
  await mkdir(join(temporary, 'draft-shelf'));
  await writeFile(join(temporary, original), 'synthetic release');
  await writeFile(join(temporary, 'permitted-handout.txt'), 'synthetic legacy file');
  const { db, get } = fixture(t, [external('field', 'ROSMan', 'v1')], [
    local(reviewId, 'ROSMan', 'v2', { title: '原始编目', visibility: 'review', path: undefined, extension: '.pdf' }),
    local('allowed', 'ROSMan', 'v3', { path: 'permitted-handout.txt' }),
    local('missing-legacy', 'ROSMan', 'v4', { path: 'previous-handout.txt' }),
    local('unpublished', 'ROSMan', 'v5', { path: 'unpublished-handout.txt' })
  ], { roots: { library: temporary }, allowed: ['allowed', 'missing-legacy'] });
  const opened = await openMaterial(temporary, original);
  await opened.handle.close();
  const metadata = { title: '姿态:实验练习', category: '手册', model: 'ROSMan', version: 'v2', description: '', extension: '.pdf' };
  const sha = 'a'.repeat(64);
  const release = recordMaterialRelease(db, reviewId, 'publish', { sha256: sha, identity: opened.identity }, 'admin', 'fixture', metadata).lastInsertRowid;
  const filename = encodeURIComponent('姿态_实验练习.pdf');
  const exact = await get('?ids=field,' + reviewId + '&q=' + filename + '&availability=ready');
  assert.deepEqual(exact.items.map(item => [item.id, item.download]), [[reviewId, `/api/resources/${reviewId}?release=${release}&sha256=${sha}`]]);
  assert.deepEqual(exact.facets.version, ['v2']);
  assert.doesNotMatch(JSON.stringify(exact), /author-working-copy|draft-shelf/);
  assert.deepEqual((await get('?q=permitted-handout.txt')).items.map(item => item.id), ['allowed']);
  for (const query of ['author-working-copy.pdf', 'draft-shelf', 'previous-handout.txt', 'unpublished-handout.txt']) {
    assert.deepEqual((await get('?q=' + query)).items, []);
  }
  await writeFile(join(temporary, original), 'modified synthetic bytes');
  const stale = await get('?q=' + filename);
  assert.deepEqual(stale.items, []);
  assert.deepEqual(stale.facets.version, []);
  const title = await get('?q=' + encodeURIComponent(metadata.title));
  assert.deepEqual(title.items.map(item => [item.id, item.download]), [[reviewId, undefined]]);
  recordMaterialRelease(db, reviewId, 'withdraw', null, 'admin', 'fixture');
  assert.deepEqual((await get('?q=' + filename)).items, []);
});

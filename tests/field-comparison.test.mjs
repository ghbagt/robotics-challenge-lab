import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRetestComparator } from '../server/field-comparison.mjs';
import { HttpError, fail } from '../server/http.mjs';
import { loadKits } from '../server/kits.mjs';

const currentHash = 'a'.repeat(64);
const previousHash = 'b'.repeat(64);
const unknownHash = 'c'.repeat(64);
const lessonId = 'hardware-video';
const currentPackage = { id: 'devices', lessonId, sha256: currentHash, mode: 'hardware', version: '1.2.0' };
const previousPackage = { ...currentPackage, sha256: previousHash, version: '1.1.0' };
const device = { id: 'asset-01', model: ' ROS Man ', location: '台账工位', firmware: '建议固件' };

function record(overrides = {}) {
  return {
    id: 'previous', lesson_id: lessonId, package_sha: previousHash, asset_id: device.id,
    model: 'ROSMan', status: 'approved', reviewer_id: 'teacher', reviewed_at: '2026-11-01T01:00:00Z',
    occurred_on: '2026-10-30', created_at: '2026-10-31T01:00:00Z',
    firmware: '固件一', system_version: '系统一', ros_version: 'Noetic', station: '甲位',
    ...overrides
  };
}

test('compares the latest authentic reviewed record under a distinct digest for the same lesson, model and asset', () => {
  const rows = [
    record({ id: 'wrong-model', model: 'Mini Pi+', reviewed_at: '2026-11-13T01:00:00Z' }),
    record({ id: 'wrong-lesson', lesson_id: 'another-lesson', reviewed_at: '2026-11-12T01:00:00Z' }),
    record({ id: 'wrong-asset', asset_id: 'asset-02', reviewed_at: '2026-11-11T01:00:00Z' }),
    record({ id: 'unreviewed', status: 'pending', reviewed_at: '2026-11-10T01:00:00Z' }),
    record({ id: 'missing-reviewer', reviewer_id: null, reviewed_at: '2026-11-09T01:00:00Z' }),
    record({ id: 'unusable-date', reviewed_at: 'not-a-date' }),
    record({ id: 'same-package', package_sha: currentHash, reviewed_at: '2026-11-07T01:00:00Z' }),
    record({ id: 'same-package-second-attempt', package_sha: currentHash, reviewed_at: '2026-11-06T01:00:00Z' }),
    record({ id: 'older', package_sha: unknownHash, reviewed_at: '2026-10-27T01:00:00Z' }),
    record()
  ];
  const evidence = new Map([['previous', { ready: true, canApprove: true }]]);
  const compare = createRetestComparator(rows, [currentPackage, previousPackage], evidence);
  const current = record({ id: 'current-observation', package_sha: currentHash,
    firmware: '固件二', system_version: ' 系统一 ', ros_version: null, station: '乙位' });
  const result = compare(currentPackage, device, current);
  assert.deepEqual(result.previous, {
    id: 'previous', packageSha256: previousHash, version: '1.1.0', status: 'approved',
    reviewedAt: '2026-11-01T01:00:00Z', occurredOn: '2026-10-30',
    firmware: '固件一', systemVersion: '系统一', rosVersion: 'Noetic', station: '甲位', currentlyUsable: true
  });
  assert.deepEqual(result.changes, [
    { label: '固件版本', previous: '固件一', current: '固件二', changed: true },
    { label: '系统版本', previous: '系统一', current: '系统一', changed: false },
    { label: 'ROS 版本', previous: 'Noetic', current: null, changed: null },
    { label: '工位', previous: '甲位', current: '乙位', changed: true }
  ]);
  assert.equal(result.historicalArchive, null);
  for (const wrongScope of [undefined, record({ package_sha: currentHash, asset_id: 'asset-02' }), record()]) {
    assert.ok(compare(currentPackage, device, wrongScope).changes.every(row => row.current === null && row.changed === null));
  }
  assert.equal(compare(currentPackage, { ...device, id: 'not-tested' }, null), null);
});

test('rejected, revoked, incomplete and unregistered prior ZIPs remain historical only', () => {
  for (const [row, evidence, packages] of [
    [record({ status: 'rejected' }), { canApprove: true }, [previousPackage]],
    [record({ status: 'revoked' }), { canApprove: true }, [previousPackage]],
    [record(), { canApprove: false }, [previousPackage]],
    [record(), { canApprove: true }, []]
  ]) {
    const compare = createRetestComparator([row], packages, new Map([[row.id, evidence]]));
    const result = compare(currentPackage, device, null);
    assert.equal(result.previous.id, row.id);
    assert.equal(result.previous.status, row.status);
    assert.equal(result.previous.currentlyUsable, false);
    assert.equal(result.previous.version, packages.length ? previousPackage.version : null);
  }
});

test('slalom archive links to the protected sources guide on the exact historical release', async () => {
  const root = new URL('../content/', import.meta.url);
  const read = path => JSON.parse(readFileSync(new URL(path, root), 'utf8').replace(/^\uFEFF/, ''));
  const lessonIds = new Set([...read('catalog.json').lessons, ...read('field-guide.json').lessons].map(item => item.id));
  const registry = loadKits(fileURLToPath(new URL('kits/', root)), lessonIds);
  const archiveLessons = ['slalom-prepare', 'slalom-video'];
  const candidates = registry.fieldCandidates();
  const compare = createRetestComparator([], candidates, new Map());
  const noSource = createRetestComparator([], [], new Map());
  for (const id of archiveLessons) {
    const candidate = candidates.find(item => item.lessonId === id && item.version === '1.0.2');
    const { previous, changes, historicalArchive: archive } = compare({ lessonId: id, sha256: currentHash }, null, null);
    assert.equal(previous, null);
    assert.deepEqual(changes, []);
    assert.equal(archive.date, '2026-05-31');
    assert.ok(archive.limits.some(note => note.includes('裁判计时')));
    assert.ok(archive.actions.some(note => note.includes('净空')));
    assert.equal(noSource({ lessonId: id, sha256: currentHash }, null, null).historicalArchive.sourceUrl, null);
    const url = new URL(archive.sourceUrl, 'http://localhost');
    assert.equal(url.searchParams.get('release'), candidate.releaseSha256);
    let document;
    const request = {
      url, path: url.pathname, method: 'GET', catalog: { lessons: [{ id }] }, fail,
      needUser: () => ({ role: 'teacher' }), approvedFieldModels: async () => [],
      json: data => { document = data; }
    };
    assert.equal(await registry.handle(request), true);
    assert.equal(document.path, 'guide/sources.md');
    assert.match(document.content, /2026-05-31/);
    await assert.rejects(registry.handle({ ...request, needUser: () => { throw new HttpError(401, '请先登录'); } }), { status: 401 });
    await assert.rejects(registry.handle({ ...request, needUser: () => ({ role: 'student' }) }), { status: 403 });
  }
  assert.equal(compare(currentPackage, device, null), null);
});
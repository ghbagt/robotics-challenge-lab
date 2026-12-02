import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rmdir, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { evidenceStatus, inspectTextEvidence, recheckLegacyDescriptor, resolvedEvidenceDescriptor, verifyEvidence } from '../server/field-evidence.mjs';

const record = {
  package_sha: 'a'.repeat(64), asset_id: 'lab-asset-01', model: 'Mini Pi+', lesson_id: 'hardware-video',
  firmware: '固件 F-1', system_version: '系统 22.04', ros_version: 'ROS 2 Humble', station: '工位 A',
  occurred_on: '2024-02-29', conditions: '照明 400 lx\n围栏外拍摄', criteria: '按标线停车\n保留日志与录像'
};
const original = { name: '实际输出.log', sha256: 'b'.repeat(64) };
const identity = {
  package_sha256: record.package_sha, asset_id: record.asset_id, model: record.model,
  outcome: 'passed', evidence: [original]
};
const metadata = {
  operator: '值班教师', recorded_at: record.occurred_on, firmware: record.firmware, os: record.system_version,
  ros: record.ros_version, station: record.station, conditions: record.conditions, criteria: record.criteria
};

async function evidenceFixture(t, filename) {
  const root = resolve('.runtime', 'field-descriptors');
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'check-'));
  const path = join(directory, filename);
  t.after(async () => {
    await unlink(path);
    await rmdir(directory);
  });
  return { directory, path };
}

async function fixture(t) {
  const { path } = await evidenceFixture(t, 'descriptor.json');
  return async (data, current = record, extension = '.json') => {
    await writeFile(path, typeof data === 'string' ? data : JSON.stringify(data));
    return inspectTextEvidence(path, extension, current);
  };
}

test('complete descriptor includes matched station fields and canonical evidence hashes', async t => {
  const inspect = await fixture(t);
  const descriptor = await inspect({
    ...identity, ...metadata, lesson_id: record.lesson_id, model: 'miniPi+',
    package_sha256: record.package_sha.toUpperCase(),
    conditions: metadata.conditions.replaceAll('\n', '\r\n'),
    criteria: metadata.criteria.replaceAll('\n', '\r\n'),
    evidence: [{ ...original, sha256: original.sha256.toUpperCase() }],
    controller: '不同课包可提供自己的控制器字段', version: '旧课包提供的附加信息'
  });
  const { recorded_at: recordedAt, ...station } = metadata;
  assert.deepEqual(descriptor, { outcome: 'passed', evidence: [original], complete: true, metadata: { ...station, recordedAt } });
  const legacy = { ...record, criteria: record.criteria.replaceAll('\n', '\r\n') };
  assert.equal((await inspect({ ...identity, ...metadata }, legacy)).complete, true);
});

async function archivedFixture(t, data, saved = { outcome: 'passed', evidence: [original] }) {
  const fileKey = '0d8593d3-fc35-4b54-837b-59d523120f12.json';
  const { directory, path } = await evidenceFixture(t, fileKey);
  const bytes = Buffer.from(JSON.stringify(data));
  await writeFile(path, bytes);
  const row = { release_id: 'release-fixture', file_key: fileKey, bytes: bytes.length,
    digest: createHash('sha256').update(bytes).digest('hex'), descriptor: JSON.stringify(saved) };
  return { row, directory, path, bytes, registration: { ...record, id: row.release_id } };
}

test('legacy originals can be re-derived read-only and cached only for matching registration', async t => {
  const { row, directory, path, bytes, registration } = await archivedFixture(t, { ...identity, ...metadata });
  const saved = row.descriptor;
  assert.equal(resolvedEvidenceDescriptor(row, directory).complete, false);
  await recheckLegacyDescriptor(row, directory, registration);
  const restored = resolvedEvidenceDescriptor(row, directory);
  assert.equal(restored.complete, true);
  assert.equal(restored.metadata.operator, metadata.operator);
  assert.equal(restored.metadata.criteria, record.criteria);
  assert.equal(evidenceStatus(row, directory), 'verified');
  assert.deepEqual(await readFile(path), bytes);
  assert.equal(row.descriptor, saved);

  await recheckLegacyDescriptor(row, directory, { ...registration, station: '另一工位' });
  assert.deepEqual(resolvedEvidenceDescriptor(row, directory), { ...JSON.parse(saved), complete: false });
  await recheckLegacyDescriptor(row, directory, registration);
  assert.equal(resolvedEvidenceDescriptor(row, directory).complete, true);
});

test('same-size edits invalidate derived metadata even when the modification clock is restored', async t => {
  const { row, directory, path, bytes, registration } = await archivedFixture(t, { ...identity, ...metadata });
  await recheckLegacyDescriptor(row, directory, registration);
  assert.equal(resolvedEvidenceDescriptor(row, directory).complete, true);

  const originalStat = await stat(path);
  const changed = Buffer.from(bytes.toString('utf8').replace('值班教师', '其他教师'));
  assert.equal(changed.length, bytes.length);
  await setTimeout(20);
  await writeFile(path, changed);
  await utimes(path, originalStat.atime, originalStat.mtime);
  assert.equal(resolvedEvidenceDescriptor(row, directory).complete, false);
  await recheckLegacyDescriptor(row, directory, registration);
  assert.equal(evidenceStatus(row, directory), 'mismatch');
  assert.equal(resolvedEvidenceDescriptor(row, directory).complete, false);

  await writeFile(path, bytes);
  await recheckLegacyDescriptor(row, directory, registration);
  assert.equal(resolvedEvidenceDescriptor(row, directory).complete, true);
});

test('unmatched or incomplete archive metadata keeps the legacy fallback', async t => {
  for (const [data, saved] of [
    [identity, { outcome: 'passed', evidence: [original] }],
    [{ ...identity, ...metadata, outcome: 'aborted' }, { outcome: 'passed', evidence: [original] }],
    [{ ...identity, ...metadata }, { outcome: 'passed', evidence: [{ ...original, sha256: 'c'.repeat(64) }] }]
  ]) {
    const { row, directory, registration } = await archivedFixture(t, data, saved);
    await recheckLegacyDescriptor(row, directory, registration);
    assert.equal(evidenceStatus(row, directory), 'verified');
    assert.deepEqual(resolvedEvidenceDescriptor(row, directory), { ...saved, complete: false });
  }
});

test('persisted complete data requires current verification and is never derived from current invalid bytes', async t => {
  const data = { ...identity, ...metadata };
  const inspect = await fixture(t);
  const complete = await inspect(data);
  const { row, directory, registration } = await archivedFixture(t, data, complete);
  assert.equal(resolvedEvidenceDescriptor(row, directory).complete, false);
  await recheckLegacyDescriptor(row, directory, registration);
  assert.equal(evidenceStatus(row, directory), 'unchecked');
  assert.equal(await verifyEvidence(row, directory), 'verified');
  assert.deepEqual(resolvedEvidenceDescriptor(row, directory), complete);
  const noMatch = { ...row, digest: 'f'.repeat(64) };
  assert.equal(evidenceStatus(noMatch, directory), 'mismatch');
  assert.equal(resolvedEvidenceDescriptor(noMatch, directory).complete, false);
  assert.equal(resolvedEvidenceDescriptor({ ...row, descriptor: '{broken' }, directory), null);
});

test('legacy and interrupted descriptors still upload, and absent metadata cannot be complete', async t => {
  const inspect = await fixture(t);
  assert.deepEqual(await inspect(identity), { outcome: 'passed', evidence: [original], complete: false });
  for (const outcome of ['passed', 'failed', 'aborted']) {
    for (const key of Object.keys(metadata)) {
      const partial = { ...identity, ...metadata, outcome };
      delete partial[key];
      assert.deepEqual(await inspect(partial), { outcome, evidence: [original], complete: false });
    }
  }
  assert.equal((await inspect({ ...identity, ...metadata, outcome: 'failed' })).complete, true);
  assert.equal(await inspect({ captured_at: metadata.recorded_at, values: [1, 2] }), null);
  assert.equal(await inspect('{"step":1}\n{"step":2}\n', record, '.jsonl'), null);
});

test('explicit time zones are converted to Beijing day and real leap dates are preserved', async t => {
  const inspect = await fixture(t);
  const valid = [
    '2024-02-29',
    '2024-02-28T16:05:12.123456Z',
    '2024-03-01T00:15:00+09:00',
    '2024-02-28T22:10:00-02:00',
    '2024-02-29T13:15+0800',
    '2024-02-29 13:15:29+08'
  ];
  for (const recorded_at of valid) {
    const result = await inspect({ ...identity, ...metadata, recorded_at });
    assert.equal(result.complete, true, recorded_at);
    assert.equal(result.metadata.recordedAt, recorded_at);
  }
  const invalid = [
    ['2024-02-29T16:00:00Z', '2024-02-29'],
    ['2024-02-29T15:59:59Z', '2024-03-01'],
    ['2023-02-29', '2023-03-01'],
    ['2024-02-30T12:00:00+08:00', '2024-03-01'],
    ['2024-02-29T24:00:00+08:00', '2024-03-01'],
    ['2024-02-29T12:00:00+24:00', '2024-02-29'],
    ['2024-02-29T12:00:00+08:60', '2024-02-29'],
    ['2024-02-29T12:00:00', '2024-02-29'],
    ['2024-02-29附加文字', '2024-02-29'],
    ['0000-02-29', '0000-02-29']
  ];
  for (const [recorded_at, occurred_on] of invalid) {
    await assert.rejects(inspect({ ...identity, ...metadata, recorded_at }, { ...record, occurred_on }), { status: 409 }, recorded_at);
  }
});

test('metadata conflicts are rejected even when an interrupted run omits other details', async t => {
  const inspect = await fixture(t);
  const conflicts = {
    package_sha256: 'c'.repeat(64), asset_id: 'lab-asset-02', model: '另一机型', lesson_id: 'another-lesson',
    firmware: '旧固件', os: '另一系统', ros: '不同 ROS 版本', station: '工位 B',
    conditions: '照明 600 lx\n围栏外拍摄', criteria: '继续运动\n保留日志与录像'
  };
  for (const [key, value] of Object.entries(conflicts)) {
    await assert.rejects(inspect({ ...identity, outcome: 'aborted', [key]: value }), { status: 409 }, key);
  }
  for (const operator of ['', '   ', 1, '操'.repeat(121), '教师\n下一行', '教师\u2028下一行', '教师\u0000其他']) {
    await assert.rejects(inspect({ ...identity, ...metadata, operator }), { status: 415 });
  }
  assert.equal((await inspect({ ...identity, ...metadata, operator: '操'.repeat(120) })).complete, true);
  await assert.rejects(inspect({ ...identity, evidence: [{ ...original, sha256: 'bad' }] }), { status: 415 });
  await assert.rejects(inspect({ ...identity, evidence: [{ ...original, name: 'RUN.log' }, { ...original, name: 'run.LOG' }] }), { status: 415 });
});

import { readFileSync } from 'node:fs';

const sha256 = /^[0-9a-f]{64}$/;
const slalomLessons = new Set(['slalom-prepare', 'slalom-video']);
const reviewedStates = new Set(['approved', 'rejected', 'revoked']);
const directory = new URL('../content/kit-releases/competition/1.0.2/', import.meta.url);
const guideFile = 'guide/sources.md';
const environmentFields = [
  ['固件版本', 'firmware', 'firmware'],
  ['系统版本', 'system_version', 'systemVersion'],
  ['ROS 版本', 'ros_version', 'rosVersion'],
  ['工位', 'station', 'station']
];

function scopeKey(lessonId, assetId, model) {
  const normalized = typeof model === 'string' ? model.toLowerCase().replace(/\s+/g, '') : '';
  return JSON.stringify([lessonId, assetId, normalized]);
}

function packageKey(lessonId, hash) {
  return JSON.stringify([lessonId, hash]);
}

function readArchive() {
  const read = name => JSON.parse(readFileSync(new URL(name, directory), 'utf8').replace(/^\uFEFF/, ''));
  try {
    const provenance = read('fixtures/archive/provenance.json');
    const manifest = read('kit.json');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(provenance.run_local_date) ||
        manifest.id !== 'competition' || manifest.version !== '1.0.2') return null;
    const index = manifest.files.findIndex(file => file.path === guideFile && !file.hardwareOnly);
    return {
      fileId: index < 0 ? null : 'f' + (index + 1),
      date: provenance.run_local_date,
      title: '2026 年绕桩历史归档',
      limits: [
        '归档可重放软件事件和测距估算。档案未绑定本轮设备、现场环境或当前 ZIP。',
        '归档缺少独立的裁判计时和外轮廓净空测量。后续调参 YAML 属于另一版本。'
      ],
      actions: [
        '按本轮 ZIP 核对设备台账、固件、系统、ROS、相机标定及场地。',
        '重新采集日志与原始录像，记录实际计时、最小净空和测量不确定度。'
      ]
    };
  } catch {
    return null;
  }
}

const archive = readArchive();

function archivalReferences(packages) {
  const references = new Map();
  if (!archive) return references;
  const { fileId, ...info } = archive;
  for (const lessonId of slalomLessons) {
    const release = packages.find(item => item.lessonId === lessonId && item.mode === 'hardware' &&
      item.id === 'competition' && item.version === '1.0.2' && sha256.test(item.releaseSha256));
    const sourceUrl = fileId && release ? '/api/learn/kits/' + lessonId + '/files/' + fileId +
      '?' + new URLSearchParams({ release: release.releaseSha256 }) : null;
    references.set(lessonId, { ...info, sourceUrl });
  }
  return references;
}

function environmentValue(row, column, key) {
  const value = row?.[column] ?? row?.[key];
  return typeof value === 'string' ? value.trim() || null : null;
}

export function createRetestComparator(records, packages, evidenceSummaries) {
  const packageIndex = new Map(packages.map(pkg => [packageKey(pkg.lessonId, pkg.sha256), pkg]));
  const archiveByLesson = archivalReferences(packages);
  const latestVersions = new Map();
  const reviewed = records.filter(row => reviewedStates.has(row.status) && row.reviewer_id &&
      Number.isFinite(Date.parse(row.reviewed_at)) && sha256.test(row.package_sha))
    .sort((a, b) => Date.parse(b.reviewed_at) - Date.parse(a.reviewed_at) ||
      String(b.created_at || '').localeCompare(String(a.created_at || '')) || a.id.localeCompare(b.id));
  for (const row of reviewed) {
    const key = scopeKey(row.lesson_id, row.asset_id, row.model);
    const versions = latestVersions.get(key) || [];
    if (versions.length >= 2 || versions.some(prior => prior.package_sha === row.package_sha)) continue;
    versions.push(row);
    latestVersions.set(key, versions);
  }

  return (pkg, device, currentRecord) => {
    const historicalArchive = archiveByLesson.get(pkg.lessonId) || null;
    const key = device && scopeKey(pkg.lessonId, device.id, device.model);
    const row = key && latestVersions.get(key)?.find(prior => prior.package_sha !== pkg.sha256);
    if (!row) return historicalArchive ? { previous: null, changes: [], historicalArchive } : null;

    const previousPackage = packageIndex.get(packageKey(row.lesson_id, row.package_sha));
    const previous = {
      id: row.id, packageSha256: row.package_sha, version: previousPackage?.version ?? null, status: row.status,
      reviewedAt: row.reviewed_at, occurredOn: row.occurred_on,
      currentlyUsable: Boolean(previousPackage) && row.status === 'approved' && evidenceSummaries.get(row.id)?.canApprove === true
    };
    const currentKey = currentRecord && scopeKey(currentRecord.lesson_id ?? currentRecord.lessonId,
      currentRecord.asset_id ?? currentRecord.assetId, currentRecord.model);
    const observed = currentKey === key && (currentRecord.package_sha ?? currentRecord.packageSha256) === pkg.sha256
      ? currentRecord : null;
    const changes = environmentFields.map(([label, column, field]) => {
      const earlier = environmentValue(row, column, field);
      const current = environmentValue(observed, column, field);
      previous[field] = earlier;
      return { label, previous: earlier, current, changed: earlier === null || current === null ? null : earlier !== current };
    });
    return { previous, changes, historicalArchive };
  };
}
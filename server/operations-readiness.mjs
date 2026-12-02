import { publicAccess } from './access-config.mjs';
import { smtpReadiness } from './access-mailbox.mjs';
import { configuredPythonBackend } from './grade.mjs';
import { latestGraderCheck } from './grader-self-check.mjs';
import { locationEvidence } from './lab-location.mjs';
import { acceptsModel, requiredRouteLessons, scopedHardwareModels } from './learning-paths.mjs';

const hashPattern = /^[a-f0-9]{64}$/;
const operationLessons = ['ssh', 'vpn'];

function gradingStatus(db) {
  const { total } = db.prepare(`
    SELECT COUNT(*) AS total FROM submissions
    WHERE kind='auto' AND status='passed'
      AND CASE WHEN json_valid(grade_execution) THEN json_extract(grade_execution,'$.backend') END IN ('docker', 'wasm')
  `).get();
  return { backend: configuredPythonBackend, configured: configuredPythonBackend !== 'disabled', passingRecords: total,
    selfCheck: latestGraderCheck(db) };
}

function connectionStatus(ctx) {
  const { db } = ctx;
  const policies = new Map(db.prepare('SELECT lesson_id,required FROM operation_station_policies').all()
    .map(row => [row.lesson_id, Boolean(row.required)]));
  const stations = db.prepare('SELECT id,lesson_id,receipt_required FROM operation_stations WHERE active=1').all();
  const receiptRows = db.prepare(`
    WITH receipt AS (
      SELECT a.station_id,
        CASE WHEN json_valid(a.receipt_evidence) THEN json_extract(a.receipt_evidence,'$.observedSha256') END AS digest,
        CASE WHEN json_valid(a.receipt_evidence) THEN json_extract(a.receipt_evidence,'$.issuedAt') END AS issued_at
      FROM operation_station_attempts a
      JOIN operation_stations s ON s.id=a.station_id AND s.lesson_id=a.lesson_id AND s.revision=a.station_revision
      JOIN submissions p ON p.id=a.submission_id AND p.lesson_id=a.lesson_id AND p.kind='operation'
      WHERE s.active=1 AND s.receipt_required=1 AND a.receipt_verified=1
    )
    SELECT station_id,COUNT(*) AS total,MAX(issued_at) AS recent
    FROM receipt
    WHERE length(digest)=64 AND digest NOT GLOB '*[^a-f0-9]*'
      AND issued_at GLOB '????-??-??T??:??:??.???Z' AND datetime(issued_at) IS NOT NULL
    GROUP BY station_id
  `).all();
  const receipts = new Map(receiptRows.map(row => [row.station_id, row]));

  return operationLessons.map(lessonId => {
    const active = stations.filter(row => row.lesson_id === lessonId);
    const managed = active.filter(row => row.receipt_required === 1);
    const ready = managed.filter(row => Boolean(ctx.operationReceiptKey?.(row.id)));
    let verifiedReceipts = 0;
    let lastVerifiedAt = null;
    for (const station of ready) {
      const receipt = receipts.get(station.id);
      if (!receipt) continue;
      verifiedReceipts += receipt.total;
      if (!lastVerifiedAt || receipt.recent > lastVerifiedAt) lastVerifiedAt = receipt.recent;
    }
    return {
      lessonId, assignmentRequired: policies.get(lessonId) ?? false, activeStations: active.length,
      receiptStations: managed.length, signingConfiguredStations: ready.length, verifiedReceipts, lastVerifiedAt
    };
  });
}

function packageModels(pkg) {
  return Array.isArray(pkg?.models) ? pkg.models : pkg?.model ? [pkg.model] : [];
}

function routeKitMismatches(catalog, published) {
  const byLesson = new Map(published.map(kit => [kit.lessonId, kit]));
  const lessons = new Map((catalog.lessons || []).map(lesson => [lesson.id, lesson]));
  return (catalog.tracks || []).flatMap(track => requiredRouteLessons(track).flatMap(lessonId => {
    const lesson = lessons.get(lessonId);
    if (!lesson) return [];
    const models = scopedHardwareModels(track, lesson);
    const kit = byLesson.get(lessonId);
    const supported = packageModels(kit);
    const missingModels = models.filter(model => !acceptsModel(supported, model));
    if (!missingModels.length) return [];
    return [{
      trackId: track.id, trackTitle: track.title, lessonId, lessonTitle: lesson.title,
      expectedModels: models, missingModels, currentVersion: kit?.version || null
    }];
  }));
}

function publishedHardware(ctx) {
  return [...new Map(ctx.fieldPackages()
    .filter(pkg => pkg.mode === 'hardware' && hashPattern.test(pkg.sha256))
    .map(pkg => [pkg.lessonId + ':' + pkg.sha256, pkg])).values()];
}

function registeredDevices(ctx) {
  return (ctx.readBookingDevices?.() ?? ctx.catalog.devices)
    .filter(device => ['available', 'maintenance'].includes(device.status) && device.id && device.model);
}

function exactApprovalQuery(db) {
  return db.prepare(`
    SELECT id,asset_id,model,reviewed_at FROM field_releases
    WHERE package_sha=? AND lesson_id=? AND status='approved' AND reviewer_id IS NOT NULL
  `);
}

function currentApprovals(query, pkg, byAsset) {
  return query.all(pkg.sha256, pkg.lessonId).filter(row => {
    const device = byAsset.get(row.asset_id);
    return device && Number.isFinite(Date.parse(row.reviewed_at)) &&
      acceptsModel(packageModels(pkg), row.model) && acceptsModel([device.model], row.model);
  });
}

function hardwareStatus(ctx) {
  const published = publishedHardware(ctx);
  const registered = registeredDevices(ctx);
  const byAsset = new Map(registered.map(device => [device.id, device]));
  const compatibleAvailable = registered.filter(device => device.status === 'available' &&
    published.some(pkg => acceptsModel(packageModels(pkg), device.model)));
  const query = exactApprovalQuery(ctx.db);
  const approvalAssets = new Set();
  let recordedApprovalPackages = 0;
  let recordedApprovals = 0;
  for (const pkg of published) {
    const approvals = currentApprovals(query, pkg, byAsset);
    if (approvals.length) recordedApprovalPackages++;
    recordedApprovals += approvals.length;
    for (const row of approvals) approvalAssets.add(row.asset_id);
  }
  return {
    publishedPackages: published.length, availableAssets: new Set(compatibleAvailable.map(device => device.id)).size,
    recordedApprovalPackages, recordedApprovalAssets: approvalAssets.size, recordedApprovals,
    routeMismatches: routeKitMismatches(ctx.catalog, published)
  };
}

export async function inspectPublishedFieldEvidence(ctx) {
  const published = publishedHardware(ctx);
  const byAsset = new Map(registeredDevices(ctx).map(device => [device.id, device]));
  const query = exactApprovalQuery(ctx.db);
  const byLesson = new Map(published.map(pkg => [pkg.lessonId, pkg]));
  const lessons = new Map(ctx.catalog.lessons.map(lesson => [lesson.id, lesson]));
  const availableAssets = new Set();
  const maintenanceAssets = new Set();
  const verifiedModels = new Map();
  const evidenceGaps = [];
  for (const pkg of published) {
    const approvals = currentApprovals(query, pkg, byAsset);
    if (!approvals.length) continue;
    const approvalIds = new Set(approvals.map(row => row.id));
    const { records } = await ctx.readFieldReadiness(pkg);
    const valid = records.filter(record => approvalIds.has(record.id) && byAsset.has(record.assetId));
    if (valid.length < approvals.length) {
      evidenceGaps.push({ lessonId: pkg.lessonId, lessonTitle: lessons.get(pkg.lessonId)?.title ?? pkg.lessonId,
        version: pkg.version, packageSha256: pkg.sha256, count: approvals.length - valid.length });
    }
    for (const record of valid) {
      if (byAsset.get(record.assetId).status === 'maintenance') {
        maintenanceAssets.add(record.assetId);
        continue;
      }
      availableAssets.add(record.assetId);
      const models = verifiedModels.get(pkg.lessonId) || new Set();
      models.add(record.model);
      verifiedModels.set(pkg.lessonId, models);
    }
  }

  const routeGaps = ctx.catalog.tracks.flatMap(track => requiredRouteLessons(track).flatMap(lessonId => {
    const lesson = lessons.get(lessonId);
    const pkg = byLesson.get(lessonId);
    if (!lesson || !pkg) return [];
    const models = [...(verifiedModels.get(lessonId) || [])];
    const missingModels = scopedHardwareModels(track, lesson).filter(model =>
      acceptsModel(packageModels(pkg), model) && !acceptsModel(models, model));
    return missingModels.length ? [{ trackId: track.id, trackTitle: track.title, lessonId, lessonTitle: lesson.title,
      packageSha256: pkg.sha256, missingModels }] : [];
  }));
  return { checkedAt: new Date().toISOString(), readyPackages: verifiedModels.size, readyAssets: availableAssets.size,
    maintenanceAssets: maintenanceAssets.size, needsEvidence: evidenceGaps.reduce((sum, item) => sum + item.count, 0), evidenceGaps, routeGaps };
}

export function readOperationsReadiness(ctx) {
  const mode = (ctx.shownAccess ?? publicAccess(ctx.access, ctx.localRequest)).mode;
  const mail = smtpReadiness(ctx.accessDb, ctx.access);
  const source = ctx.settings.locationSource;
  return {
    mode,
    mail: { configured: mail.configured, confirmedAt: mail.deliveryAt },
    location: { configured: Boolean(ctx.settings.locationReady), source: ['override', 'environment'].includes(source) ? source : null,
      ...locationEvidence(ctx.db, ctx.settings) },
    grading: gradingStatus(ctx.db),
    connections: connectionStatus(ctx),
    hardware: hardwareStatus(ctx)
  };
}

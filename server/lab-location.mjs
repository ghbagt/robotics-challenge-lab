import { createHash } from 'node:crypto';

export function initLabLocation(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS lab_location_setting (
      id INTEGER PRIMARY KEY CHECK (id=1),
      latitude REAL CHECK (latitude BETWEEN -90 AND 90),
      longitude REAL CHECK (longitude BETWEEN -180 AND 180),
      radius_m INTEGER CHECK (radius_m BETWEEN 5 AND 5000),
      max_accuracy_m INTEGER CHECK (max_accuracy_m BETWEEN 5 AND 5000),
      revision INTEGER NOT NULL,
      changed_at TEXT NOT NULL,
      changed_by TEXT NOT NULL REFERENCES users(id),
      changed_by_name TEXT NOT NULL,
      CHECK ((latitude IS NULL AND longitude IS NULL AND radius_m IS NULL AND max_accuracy_m IS NULL) OR
        (latitude IS NOT NULL AND longitude IS NOT NULL AND radius_m IS NOT NULL AND max_accuracy_m IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS booking_location_checks (
      booking_id TEXT NOT NULL REFERENCES bookings(id),
      action TEXT NOT NULL CHECK(action IN ('checkin','checkout')),
      settings_sha TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (booking_id,action)
    );
    CREATE INDEX IF NOT EXISTS booking_location_checks_settings ON booking_location_checks(settings_sha,action);
  `);
}

function locationSettingsHash(location) {
  const parameters = [location.latitude, location.longitude, location.radiusMeters, location.maxAccuracy];
  return location.locationReady && parameters.every(Number.isFinite)
    ? createHash('sha256').update(JSON.stringify(['lab-location-v1', ...parameters])).digest('hex') : null;
}

export function recordLocationCheck(db, bookingId, action, location, recordedAt) {
  const hash = locationSettingsHash(location);
  if (!hash) return;
  db.prepare('INSERT INTO booking_location_checks (booking_id,action,settings_sha,recorded_at) VALUES(?,?,?,?)')
    .run(bookingId, action, hash, recordedAt);
}

export function locationEvidence(db, location) {
  const hash = locationSettingsHash(location);
  const basis = { checkins: 0, completedSessions: 0, lastCompletedAt: null };
  if (!hash) return basis;
  const row = db.prepare(`SELECT COUNT(*) AS checkins, COUNT(o.recorded_at) AS completedSessions,
      MAX(o.recorded_at) AS lastCompletedAt
    FROM booking_location_checks i JOIN bookings b ON b.id=i.booking_id AND b.checkin_at=i.recorded_at
    LEFT JOIN booking_location_checks o ON o.booking_id=b.id AND o.action='checkout' AND o.settings_sha=i.settings_sha
      AND o.recorded_at=b.checkout_at AND o.recorded_at>=i.recorded_at AND b.status='completed'
    WHERE i.action='checkin' AND i.settings_sha=?`).get(hash);
  return { ...row };
}

export function getLabLocation(db, fallback) {
  const row = db.prepare('SELECT * FROM lab_location_setting WHERE id=1').get();
  const override = row?.latitude != null;
  const latitude = override ? row.latitude : fallback.latitude;
  const longitude = override ? row.longitude : fallback.longitude;
  return {
    source: override ? 'override' : 'environment',
    latitude, longitude,
    locationReady: Number.isFinite(latitude) && Number.isFinite(longitude),
    radiusMeters: override ? row.radius_m : fallback.radiusMeters,
    maxAccuracy: override ? row.max_accuracy_m : fallback.maxAccuracy,
    revision: row?.revision || 0,
    changedAt: row?.changed_at || null,
    changedBy: row?.changed_by_name || null,
  };
}

export async function handleLabLocation(ctx, fallback) {
  if (ctx.path !== '/api/admin/lab-location' || !['GET', 'POST'].includes(ctx.method)) return false;
  const { db, needAdmin, fail, json } = ctx;
  const actor = needAdmin();
  if (ctx.method === 'GET') {
    json(getLabLocation(db, fallback));
    return true;
  }
  const payload = await ctx.body();
  const action = payload.action ?? 'save';
  if (!['save', 'reset'].includes(action)) fail(400, '请选择保存位置或恢复部署配置');
  const { revision, latitude, longitude, radiusMeters, maxAccuracy } = payload;
  if (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 0)) fail(400, '设置版本无效');
  if (action === 'save') {
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) fail(400, '请填写 -90 至 90 度之间的纬度');
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) fail(400, '请填写 -180 至 180 度之间的经度');
    if (!Number.isInteger(radiusMeters) || radiusMeters < 5 || radiusMeters > 5000) fail(400, '签到半径应为 5 至 5000 米的整数');
    if (!Number.isInteger(maxAccuracy) || maxAccuracy < 5 || maxAccuracy > 5000) fail(400, '允许定位误差应为 5 至 5000 米的整数');
  }
  const saved = ctx.transaction(() => {
    const current = getLabLocation(db, fallback);
    if (revision !== undefined && revision !== current.revision) fail(409, '签到位置已更新，请刷新后重新编辑');
    const values = action === 'save' ? [latitude, longitude, radiusMeters, maxAccuracy] : [null, null, null, null];
    db.prepare(`INSERT INTO lab_location_setting (id,latitude,longitude,radius_m,max_accuracy_m,revision,changed_at,changed_by,changed_by_name)
      VALUES (1,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      latitude=excluded.latitude,longitude=excluded.longitude,radius_m=excluded.radius_m,max_accuracy_m=excluded.max_accuracy_m,
      revision=excluded.revision,changed_at=excluded.changed_at,changed_by=excluded.changed_by,changed_by_name=excluded.changed_by_name`)
      .run(...values, current.revision + 1, new Date().toISOString(), actor.id, actor.name || '管理员');
    return getLabLocation(db, fallback);
  });
  json(saved);
  return true;
}

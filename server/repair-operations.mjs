import { text } from './http.mjs';

export function initRepairOperations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS repair_management_history (
      id INTEGER PRIMARY KEY,
      repair_id TEXT NOT NULL REFERENCES repairs(id),
      status TEXT NOT NULL CHECK (status IN ('open','resolved')),
      note TEXT NOT NULL,
      device_action TEXT NOT NULL CHECK (device_action IN ('keep','maintenance','available')),
      device_status TEXT CHECK (device_status IN ('pending','available','maintenance')),
      actor_id TEXT NOT NULL REFERENCES users(id),
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS repair_management_by_repair ON repair_management_history(repair_id,id DESC)
  `);
}

function eventShape(row) {
  return {
    status: row.status, note: row.note, actorName: row.actor_name, createdAt: row.created_at,
    deviceAction: row.device_action, deviceStatus: row.device_status
  };
}

export function repairAdminRecords(db, records) {
  const history = new Map();
  for (const event of db.prepare('SELECT * FROM repair_management_history ORDER BY id DESC').iterate()) {
    if (!history.has(event.repair_id)) history.set(event.repair_id, []);
    history.get(event.repair_id).push(eventShape(event));
  }
  const future = new Map(db.prepare(`
    SELECT device_id,COUNT(*) AS affected FROM bookings WHERE status='booked' AND start>? GROUP BY device_id
  `).all(new Date().toISOString()).map(row => [row.device_id, row.affected]));
  return records.map(row => ({
    ...row, history: history.get(row.id) || [],
    affectedFutureBookings: future.get(row.device_id) || 0
  }));
}

export function repairStudentRecords(db, userId) {
  return db.prepare(`
    SELECT r.*, h.status AS management_status, h.note AS management_note, h.created_at AS management_time
    FROM repairs r LEFT JOIN repair_management_history h ON h.id=(
      SELECT m.id FROM repair_management_history m WHERE m.repair_id=r.id ORDER BY m.id DESC LIMIT 1
    )
    WHERE r.user_id=? ORDER BY r.created_at DESC,r.id LIMIT 100
  `).all(userId).map(row => ({
    id: row.id, deviceId: row.device_id, bookingId: row.booking_id, description: row.description,
    status: row.status, createdAt: row.created_at,
    management: row.management_time ? { status: row.management_status, note: row.management_note, createdAt: row.management_time } : null
  }));
}

export function manageRepair(ctx, id, payload, actor, updateDeviceStatus) {
  const { db, fail, transaction } = ctx;
  const modern = Object.hasOwn(payload, 'note') || Object.hasOwn(payload, 'deviceAction');
  const status = modern ? payload.status : payload.status === 'resolved' ? 'resolved' : 'open';
  const deviceAction = modern ? payload.deviceAction : 'keep';
  if (!['open', 'resolved'].includes(status)) fail(400, '请选择有效的报修状态');
  if (!['keep', 'maintenance', 'available'].includes(deviceAction)) fail(400, '请选择设备状态操作');
  if (deviceAction === 'available' && status !== 'resolved') fail(400, '恢复可预约前须处理完成本条报修');
  const note = modern ? text(payload.note, 2000, '处理说明') : '';
  transaction(() => {
    const repair = db.prepare('SELECT status,device_id FROM repairs WHERE id=?').get(id);
    if (!repair) fail(404, '找不到报修记录');
    const previous = db.prepare('SELECT * FROM repair_management_history WHERE repair_id=? ORDER BY id DESC LIMIT 1').get(id);
    if (repair.status === status && (!modern || (previous?.status === status && previous.note === note &&
        previous.device_action === deviceAction && previous.actor_id === actor.id))) return;

    let deviceStatus;
    if (deviceAction === 'keep') {
      const devices = ctx.readBookingDevices?.() ?? ctx.catalog.devices;
      deviceStatus = devices.find(device => device.id === repair.device_id)?.status ?? null;
    } else {
      deviceStatus = updateDeviceStatus(repair.device_id, deviceAction);
    }
    db.prepare('UPDATE repairs SET status=? WHERE id=?').run(status, id);
    db.prepare(`
      INSERT INTO repair_management_history (repair_id,status,note,device_action,device_status,actor_id,actor_name,created_at)
      VALUES(?,?,?,?,?,?,?,?)
    `).run(id, status, note, deviceAction, deviceStatus, actor.id, actor.name || '管理员', new Date().toISOString());
  });
}

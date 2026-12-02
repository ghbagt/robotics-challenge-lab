export function initBookingHours(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS booking_hours_setting (
      id INTEGER PRIMARY KEY CHECK (id=1),
      open_hour INTEGER CHECK (open_hour BETWEEN 0 AND 23),
      close_hour INTEGER CHECK (close_hour BETWEEN 1 AND 24),
      slot_minutes INTEGER CHECK (slot_minutes BETWEEN 15 AND 360),
      booking_days INTEGER CHECK (booking_days BETWEEN 1 AND 90),
      revision INTEGER NOT NULL CHECK (revision > 0),
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL REFERENCES users(id),
      updated_by_name TEXT NOT NULL,
      CHECK (
        (open_hour IS NULL AND close_hour IS NULL AND slot_minutes IS NULL AND booking_days IS NULL) OR
        (open_hour IS NOT NULL AND close_hour IS NOT NULL AND slot_minutes IS NOT NULL AND booking_days IS NOT NULL AND
          (close_hour - open_hour) * 60 >= slot_minutes)
      )
    )
  `);
}

export function getBookingHours(db, defaults) {
  const row = db.prepare('SELECT * FROM booking_hours_setting WHERE id=1').get();
  const override = row?.open_hour != null;
  return {
    openHour: override ? row.open_hour : defaults.openHour,
    closeHour: override ? row.close_hour : defaults.closeHour,
    slotMinutes: override ? row.slot_minutes : defaults.slotMinutes,
    bookingDays: override ? row.booking_days : defaults.bookingDays,
    revision: row?.revision || 0, source: override ? 'override' : 'deployment',
    updatedAt: row?.updated_at || null, updatedBy: row?.updated_by_name || null,
  };
}

function integer(value, minimum, maximum, error, fail) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) fail(400, error);
  return parsed;
}

export function saveBookingHours(ctx, args, actor) {
  const { db, fail, transaction } = ctx;
  const defaults = ctx.bookingHoursDefaults ?? ctx.settings;
  const { p_action: action } = args;
  if (action !== 'save' && action !== 'reset') fail(400, 'INVALID_LAB_HOURS_ACTION');
  const revision = integer(args.p_expected_revision, 0, Number.MAX_SAFE_INTEGER, 'INVALID_LAB_HOURS_REVISION', fail);
  let values = [null, null, null, null];
  if (action === 'save') {
    const openHour = integer(args.p_open_hour, 0, 23, 'INVALID_LAB_OPEN_HOUR', fail);
    const closeHour = integer(args.p_close_hour, 1, 24, 'INVALID_LAB_CLOSE_HOUR', fail);
    const slotMinutes = integer(args.p_slot_minutes, 15, 360, 'INVALID_LAB_SLOT_MINUTES', fail);
    const bookingDays = integer(args.p_booking_days, 1, 90, 'INVALID_LAB_BOOKING_DAYS', fail);
    if ((closeHour - openHour) * 60 < slotMinutes) fail(400, 'INVALID_LAB_OPENING_INTERVAL');
    values = [openHour, closeHour, slotMinutes, bookingDays];
  }
  return transaction(() => {
    const current = getBookingHours(db, defaults);
    if (revision !== current.revision) fail(409, 'LAB_HOURS_CHANGED');
    db.prepare(`
      INSERT INTO booking_hours_setting
        (id,open_hour,close_hour,slot_minutes,booking_days,revision,updated_at,updated_by,updated_by_name)
      VALUES (1,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET open_hour=excluded.open_hour,close_hour=excluded.close_hour,
        slot_minutes=excluded.slot_minutes,booking_days=excluded.booking_days,revision=excluded.revision,
        updated_at=excluded.updated_at,updated_by=excluded.updated_by,updated_by_name=excluded.updated_by_name
    `).run(...values, revision + 1, new Date().toISOString(), actor.id, actor.name || '管理员');
    return getBookingHours(db, defaults);
  });
}

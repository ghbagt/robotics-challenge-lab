const minuteMs = 60_000;
export const hourMs = 60 * minuteMs;
export const dayMs = 24 * hourMs;

export const chinaTime = (now = Date.now()) => new Date(now + 8 * hourMs).toISOString().slice(0, 23);
export const chinaDay = (now = Date.now()) => chinaTime(now).slice(0, 10);
export const chinaMidnight = date => Date.parse(date + 'T00:00:00+08:00');

export function dateInBookingWindow(date, bookingDays, now = Date.now()) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const start = chinaMidnight(date);
  const today = chinaMidnight(chinaDay(now));
  return Number.isFinite(start) && chinaDay(start) === date && start >= today && start < today + bookingDays * dayMs;
}

export function openingStarts(settings, durationMinutes) {
  const start = settings.openHour * 60;
  const close = settings.closeHour * 60;
  const count = Math.max(0, Math.floor((close - start) / durationMinutes));
  return Array.from({ length: count }, (_, index) => start + index * durationMinutes);
}

export function labSlotWindows(date, settings) {
  const midnight = chinaMidnight(date);
  return openingStarts(settings, settings.slotMinutes).map(minutes => ({
    start: new Date(midnight + minutes * minuteMs).toISOString(),
    end: new Date(midnight + (minutes + settings.slotMinutes) * minuteMs).toISOString()
  }));
}

export const hardwareVideoLesson = 'hardware-video';
const physicalVideos = new Set([
  hardwareVideoLesson, 'raicom-video', 'penalty-video', 'slalom-video', 'sprint-video',
  'embodied-video', 'rookie-physical', 'rookie-scrimmage'
]);

export function requiresFieldBooking(lesson) {
  return lesson?.kind === 'video' && (lesson.fieldAssessment === true || physicalVideos.has(lesson.id));
}
export const normalizeModel = model => typeof model === 'string' ? model.trim().toLowerCase().replace(/\s+/g, '') : '';

export function requiredRouteLessons(track) {
  return [...new Set([...(track.teamEligible ? ['safety'] : []), ...(track.requiredLessons || track.lessons || []), ...(track.prerequisites || [])])];
}

export function routeForLesson(catalog, trackId, lessonId) {
  const track = catalog.tracks?.find(item => item.id === trackId);
  return track && [...requiredRouteLessons(track), ...(track.lessons || [])].includes(lessonId) ? track : null;
}

export function scopedHardwareModels(track, lesson = hardwareVideoLesson) {
  const byId = typeof lesson === 'string';
  const lessonId = byId ? lesson : lesson?.id;
  const physical = byId || !lesson?.kind ? physicalVideos.has(lessonId) : requiresFieldBooking(lesson);
  if (!physical || !track || !routeForLesson({ tracks: [track] }, track.id, lessonId)) return [];
  const models = Array.isArray(track.models) && track.models.length ? track.models : String(track.model || '').split(/[\/／]/u);
  return [...new Set(models.filter(model => typeof model === 'string' && model.trim()).map(model => model.trim()))];
}

export function acceptsModel(models, candidate) {
  return models.some(model => normalizeModel(model) === normalizeModel(candidate));
}

export function readHardwareAttempts(db, userId) {
  const select = `SELECT s.user_id AS userId,s.lesson_id AS lessonId,f.model,s.status,s.feedback,
    COALESCE(s.reviewed_at,s.created_at) AS updatedAt
    FROM submissions s JOIN field_submissions f ON f.submission_id=s.id WHERE s.kind='video'`;
  const order = ' ORDER BY s.created_at DESC,s.rowid DESC';
  return userId === undefined
    ? db.prepare(select + order).all()
    : db.prepare(select + ' AND s.user_id=?' + order).all(userId);
}

export function hardwareProgress(track, attempts, fallbackStatus, lesson = hardwareVideoLesson) {
  const models = scopedHardwareModels(track, lesson);
  if (!models.length) return null;
  const lessonId = typeof lesson === 'string' ? lesson : lesson.id;
  const matching = attempts.filter(attempt => attempt.lessonId === lessonId && acceptsModel(models, attempt.model));
  const match = matching.find(attempt => attempt.status === 'passed') || matching.find(attempt => attempt.status === 'pending') || matching[0];
  return { models, status: match?.status || (fallbackStatus ? 'started' : null), feedback: match?.feedback || null, updatedAt: match?.updatedAt || null };
}

export function routeHardwareProgress(track, lessonsById, attempts, progressById) {
  const ids = new Set([...requiredRouteLessons(track), ...(track.lessons || [])]);
  return Object.fromEntries([...ids].flatMap(id => {
    const base = progressById.get(id);
    const field = hardwareProgress(track, attempts, base?.status, lessonsById.get(id) || id);
    return field ? [[id, { ...field, seconds: base?.seconds || 0 }]] : [];
  }));
}

export function scopedRouteProgress(db, catalog, userId, progress) {
  if (!userId) return {};
  const attempts = readHardwareAttempts(db, userId);
  const lessonsById = new Map(catalog.lessons.map(lesson => [lesson.id, lesson]));
  const progressById = new Map(Object.entries(progress));
  return Object.fromEntries(catalog.tracks.flatMap(track => {
    const checks = routeHardwareProgress(track, lessonsById, attempts, progressById);
    return Object.keys(checks).length ? [[track.id, checks]] : [];
  }));
}

export function learningRoutes(db, userId) {
  return userId ? db.prepare(`SELECT track_id AS trackId,lesson_id AS lessonId,updated_at AS updatedAt FROM learning_routes
    WHERE user_id=? ORDER BY updated_at DESC,track_id`).all(userId) : [];
}

export function markLearningRoute(db, userId, track, lessonId, updatedAt) {
  if (track) db.prepare(`INSERT INTO learning_routes (user_id,track_id,lesson_id,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(user_id,track_id) DO UPDATE SET lesson_id=excluded.lesson_id,updated_at=excluded.updated_at`)
    .run(userId, track.id, lessonId, updatedAt);
}

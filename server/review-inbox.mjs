import { acceptsModel, learningRoutes, normalizeModel, requiresFieldBooking, routeForLesson, scopedHardwareModels } from './learning-paths.mjs';
import { uncheckedReviewItems, videoEvidenceAvailable } from './manual-reviews.mjs';

function reviewDestination(catalog, recentRoutes, lesson, model) {
  if (!lesson || (requiresFieldBooking(lesson) && !model)) return null;
  const candidates = catalog.tracks.filter(track => {
    if (!routeForLesson(catalog, track.id, lesson.id)) return false;
    const models = scopedHardwareModels(track, lesson);
    return !models.length || acceptsModel(models, model);
  });
  for (const entry of recentRoutes) {
    const candidate = candidates.find(track => track.id === entry.trackId);
    if (candidate) return candidate;
  }
  return candidates[0] || null;
}

function preferredAttempt(attempts) {
  return attempts.find(attempt => attempt.status === 'pending') ||
    attempts.find(attempt => attempt.status === 'passed') || attempts[0];
}

const priority = row => row.historyOnly ? 3 : { rejected: 0, pending: 1, passed: 2 }[row.status];

function attemptSummary(attempt, ctx) {
  const { fileKey, deletedAt, rubricSnapshot, rubricChecks, hasAnswer, ...result } = attempt;
  return {
    ...result,
    hasFile: result.kind === 'video' && videoEvidenceAvailable(ctx, fileKey, deletedAt),
    hasAnswer: result.kind === 'operation' && Boolean(hasAnswer),
    unchecked: result.status === 'rejected' ? uncheckedReviewItems(rubricSnapshot, rubricChecks) : []
  };
}

export function reviewInbox(db, catalog, userId, ctx = {}) {
  const lessons = new Map(catalog.lessons.map(lesson => [lesson.id, lesson]));
  const groups = new Map();
  const recentRoutes = learningRoutes(db, userId);
  const attempts = db.prepare(`SELECT s.id,s.lesson_id AS lessonId,s.kind,s.status,s.feedback,
      s.created_at AS createdAt,s.reviewed_at AS reviewedAt,f.model,s.grading_version AS gradingVersion,
      s.file_key AS fileKey,s.deleted_at AS deletedAt,(s.answer IS NOT NULL) AS hasAnswer,
      s.rubric_snapshot AS rubricSnapshot,s.rubric_checks AS rubricChecks
    FROM submissions s LEFT JOIN field_submissions f ON f.submission_id=s.id
    WHERE s.user_id=? AND s.kind IN ('video','operation') AND s.status IN ('pending','passed','rejected')
    ORDER BY s.created_at DESC,s.rowid DESC`).all(userId);
  for (const attempt of attempts) {
    const key = JSON.stringify([attempt.lessonId, normalizeModel(attempt.model)]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(attempt);
  }
  const items = [...groups.values()].map(group => {
    const attempt = preferredAttempt(group);
    const lesson = lessons.get(attempt.lessonId);
    const destination = reviewDestination(catalog, recentRoutes, lesson, attempt.model);
    const prior = attempt.status === 'pending' ? group[group.indexOf(attempt) + 1] : null;
    return {
      ...attemptSummary(attempt, ctx), lessonTitle: lesson?.title || attempt.lessonId, trackId: destination?.id || null,
      trackTitle: destination?.title || null, historyOnly: !destination,
      ...(prior?.status === 'rejected' ? { priorReturn: attemptSummary(prior, ctx) } : {})
    };
  });
  return items.sort((a, b) => priority(a) - priority(b) ||
    (b.reviewedAt || b.createdAt).localeCompare(a.reviewedAt || a.createdAt));
}

export function handleReviewInbox(ctx) {
  if (ctx.method !== 'GET' || ctx.path !== '/api/learn/review-inbox') return false;
  const user = ctx.needUser();
  const requested = ctx.url.searchParams.get('learnerId');
  if (requested !== null && requested !== user.id) ctx.fail(409, '当前登录身份已变化，请重新打开个人中心');
  ctx.json({ items: reviewInbox(ctx.db, ctx.catalog, user.id, ctx) });
  return true;
}

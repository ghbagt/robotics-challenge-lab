export function requiredLessons(track) {
  return [...new Set([...(track.teamEligible ? ['safety'] : []), ...(track.requiredLessons || track.lessons || []), ...(track.prerequisites || [])])];
}

export function lessonProgress(data, track, id) {
  return data.routeProgress?.[track.id]?.[id] || data.progress?.[id] || {};
}

export function routeRequirements(data, track) {
  const ids = requiredLessons(track);
  const order = [...new Set([...(ids.includes('safety') ? ['safety'] : []), ...(track.prerequisites || []), ...(track.lessons || []), ...ids])];
  return order.filter(id => ids.includes(id)).map(id => ({ id, record: lessonProgress(data, track, id) }));
}

export function routeSummary(data, track) {
  const required = routeRequirements(data, track);
  const passed = required.filter(({ record }) => record.status === 'passed').length;
  const nextId = required.find(({ record }) => !['passed', 'pending'].includes(record.status))?.id ||
    required.find(({ record }) => record.status === 'pending')?.id;
  return { passed, total: required.length, nextId };
}

export function recentLearning(data) {
  const tracks = data.catalog.tracks || [];
  const lessons = new Map((data.catalog.lessons || []).filter(lesson => lesson.published !== false).map(lesson => [lesson.id, lesson]));
  const trackById = new Map(tracks.map(track => [track.id, track]));
  const stored = new Map();
  for (const { trackId, lessonId } of data.learningRoutes || []) {
    const track = trackById.get(trackId);
    if (!track || stored.has(track)) continue;
    const lesson = lessons.get(lessonId);
    const belongs = requiredLessons(track).includes(lessonId) || track.lessons?.includes(lessonId);
    stored.set(track, lesson && belongs ? { lesson, status: lessonProgress(data, track, lessonId).status } : null);
  }
  const inferred = new Set();
  const datedProofs = tracks.map(track => ({ track, stamp: Object.values(data.routeProgress?.[track.id] || {})
    .map(record => record.updatedAt || '').sort().at(-1) })).filter(item => item.stamp).sort((left, right) => right.stamp.localeCompare(left.stamp));
  for (const { track } of datedProofs) inferred.add(track);
  for (const [id] of Object.entries(data.progress || {}).sort(([, left], [, right]) => (right.updatedAt || '').localeCompare(left.updatedAt || ''))) {
    const relevant = tracks.filter(track => track.lessons?.includes(id));
    if (relevant.length === 1) inferred.add(relevant[0]);
  }
  if (!stored.size && !inferred.size && Object.keys(data.progress || {}).length) {
    const foundation = tracks.find(track => track.id === 'foundations');
    if (foundation) inferred.add(foundation);
  }
  return [...new Set([...stored.keys(), ...inferred])].map(track => {
    const { nextId, passed, total } = routeSummary(data, track);
    return {
      track, passed, total, last: stored.get(track) || null,
      next: lessons.get(nextId), nextStatus: nextId && lessonProgress(data, track, nextId).status,
    };
  });
}

export function resumeCheckpoint(route) {
  if (route?.last && route.last.status !== 'passed') return route.last;
  return route?.next ? { lesson: route.next, status: route.nextStatus } : null;
}

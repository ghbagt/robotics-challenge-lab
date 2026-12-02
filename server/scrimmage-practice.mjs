import experiment from '../content/kit-releases/competition/1.0.7/fixtures/rookie-scrimmage.json' with { type: 'json' };

export function handleScrimmagePractice(ctx) {
  if (ctx.path !== '/api/learn/scrimmage-practice' || ctx.method !== 'GET') return false;
  ctx.needUser();
  if (!ctx.catalog.lessons.some(lesson => lesson.id === 'rookie-scrimmage')) ctx.fail(404, '找不到模拟赛课程');
  ctx.json({ ...experiment, kitVersion: '1.0.7' });
  return true;
}

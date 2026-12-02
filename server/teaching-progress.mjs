import { readHardwareAttempts, requiredRouteLessons, routeHardwareProgress, scopedHardwareModels } from './learning-paths.mjs';

const statuses = ['not-started', 'started', 'pending', 'rejected', 'passed'];
const filters = new Set(['track', 'lesson', 'team', 'status', 'q', 'page']);
const pageSize = 20;
const studentFields = 'student.id, student.name, student.student_id AS studentId';
const verifiedStudent = "student.role='student' AND student.verified_at<>''";
const byName = new Intl.Collator('zh-CN', { numeric: true });
const routeLessonIds = track => [...new Set([...requiredRouteLessons(track), ...(track.lessons || [])])];

function groupBy(records, key) {
  const groups = new Map();
  for (const row of records) {
    if (!groups.has(row[key])) groups.set(row[key], []);
    groups.get(row[key]).push(row);
  }
  return groups;
}

function roster(db, track, team, tracks) {
  if (team) {
    return db.prepare(`SELECT ${studentFields} FROM community_members member
      JOIN users student ON student.id=member.user_id
      WHERE member.team_id=? AND ${verifiedStudent}`).all(team.id);
  }
  const otherLessons = new Set(tracks.filter(item => item.id !== track.id).flatMap(routeLessonIds));
  const exclusive = routeLessonIds(track).filter(id => !otherLessons.has(id));
  return db.prepare(`WITH attributed(user_id) AS (
    SELECT user_id FROM learning_routes WHERE track_id=?
    UNION SELECT m.user_id FROM community_members m JOIN community_teams t ON t.id=m.team_id WHERE t.track_id=?
    UNION SELECT owner_id FROM community_teams WHERE track_id=?
    UNION SELECT user_id FROM progress WHERE lesson_id IN (SELECT value FROM json_each(?))
    ) SELECT ${studentFields} FROM attributed JOIN users student ON student.id=attributed.user_id
    WHERE ${verifiedStudent}`).all(track.id, track.id, track.id, JSON.stringify(exclusive));
}

export function readTeachingProgress(ctx) {
  ctx.needTeacher();
  const { db, url, catalog } = ctx;
  const query = url.searchParams;
  if ([...query.keys()].some(key => !filters.has(key) || query.getAll(key).length !== 1)) ctx.fail(400, '请检查进度筛选条件');
  const lessonsById = new Map(catalog.lessons.filter(lesson => lesson.published !== false).map(lesson => [lesson.id, lesson]));
  const tracks = catalog.tracks.filter(track => routeLessonIds(track).some(id => lessonsById.has(id)));
  const trackOptions = tracks.map(({ id, title }) => ({ id, title }));
  if (!tracks.length) return ctx.json({ tracks: trackOptions, track: null });
  const track = query.has('track') ? tracks.find(item => item.id === query.get('track')) : tracks[0];
  if (!track) ctx.fail(400, '请选择有效的培训赛道');
  const required = requiredRouteLessons(track);
  const available = routeLessonIds(track).filter(id => lessonsById.has(id));
  const lessonOptions = available.map(id => ({ id, title: lessonsById.get(id).title, required: required.includes(id) }));
  const lesson = query.has('lesson') ? lessonOptions.find(item => item.id === query.get('lesson')) : lessonOptions[0];
  if (!lesson) ctx.fail(400, '请选择该赛道已发布的训练关卡');
  const teams = db.prepare('SELECT id,title,status FROM community_teams WHERE track_id=? ORDER BY created_at DESC,id').all(track.id);
  const team = query.has('team') ? teams.find(item => item.id === query.get('team')) : null;
  if (query.has('team') && !team) ctx.fail(400, '请选择该赛道中的队伍');
  const status = query.get('status') ?? 'all';
  if (status !== 'all' && !statuses.includes(status)) ctx.fail(400, '请选择有效的关卡状态');
  const search = query.get('q')?.trim() || '';
  if (search.length > 120) ctx.fail(400, '请输入不超过 120 个字符的姓名或学号');
  const requestedPage = query.get('page') ?? '1';
  if (!/^[1-9][0-9]{0,5}$/.test(requestedPage)) ctx.fail(400, '请选择有效页码');

  const members = groupBy(db.prepare(`SELECT m.user_id,t.title,t.status FROM community_members m
    JOIN community_teams t ON t.id=m.team_id WHERE t.track_id=? ORDER BY t.created_at DESC,t.id`).all(track.id), 'user_id');
  const needle = search.toLocaleLowerCase();
  const students = roster(db, track, team, tracks)
    .map(student => ({ ...student, studentId: student.studentId?.startsWith('TEST-') ? null : student.studentId }))
    .filter(({ name, studentId }) => [name, studentId].some(value => value?.toLocaleLowerCase().includes(needle)));
  const checkpoints = [...new Set([...required, lesson.id])];
  const progress = groupBy(db.prepare(`SELECT user_id,lesson_id,status FROM progress
    WHERE user_id IN (SELECT value FROM json_each(?)) AND lesson_id IN (SELECT value FROM json_each(?))`)
    .all(JSON.stringify(students.map(student => student.id)), JSON.stringify(checkpoints)), 'user_id');
  const needsHardware = checkpoints.some(id => scopedHardwareModels(track, lessonsById.get(id) || id).length);
  const hardware = groupBy(needsHardware && students.length ? readHardwareAttempts(db) : [], 'userId');
  const counts = Object.fromEntries(statuses.map(state => [state, 0]));
  const rows = students.map(({ id, name, studentId }) => {
    const ordinary = new Map((progress.get(id) || []).map(item => [item.lesson_id, item]));
    const scoped = routeHardwareProgress(track, lessonsById, hardware.get(id) || [], ordinary);
    const state = id => (scoped[id] ?? ordinary.get(id))?.status;
    const current = state(lesson.id);
    const checkpoint = statuses.includes(current) ? current : 'not-started';
    counts[checkpoint]++;
    return {
      name,
      studentId: studentId || null,
      teams: (members.get(id) || []).map(({ title, status }) => ({ title, status })),
      status: checkpoint,
      passed: required.filter(id => state(id) === 'passed').length,
    };
  }).filter(row => status === 'all' || row.status === status)
    .sort((a, b) => byName.compare(a.name, b.name) || byName.compare(a.studentId || '', b.studentId || ''));

  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Number(requestedPage), pages);
  return ctx.json({
    tracks: trackOptions,
    track: { id: track.id, title: track.title },
    lessons: lessonOptions,
    lesson: { ...lesson, models: scopedHardwareModels(track, lessonsById.get(lesson.id) || lesson.id) },
    teams, team, status, search, required: required.length, cohort: students.length, counts, total, page, pages,
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
  });
}

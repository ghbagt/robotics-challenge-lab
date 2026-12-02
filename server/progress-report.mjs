import { chinaDay } from './booking-hours.mjs';
import { writeCsv } from './csv.mjs';
import { hardwareVideoLesson, requiredRouteLessons, scopedHardwareModels } from './learning-paths.mjs';

const studentHeader = [
  '学生姓名', '学号', '学院', '已开始关卡数', '已通过关卡数', '待审核关卡数', '累计线上学习秒数', '已签退次数',
  '累计线下实训秒数（重叠合并）'
];
const teamHeader = [
  '队伍名称', '赛道', '队伍状态', '当前成员数', '当前成员姓名', '每人必过关卡数', '成员必过验收项总数',
  '已通过验收项数', '待审核验收项数', '完成全部必过关卡人数', '当前成员全平台累计线上学习秒数',
  '当前成员全平台累计签退次数', '当前成员全平台累计线下实训秒数（成员内重叠合并）'
];
const teamStates = { open: '招募中', closed: '已关闭招募', disbanded: '已解散' };

function addDurations(total, { progress, practice }) {
  total.study += progress.reduce((seconds, lesson) => seconds + (lesson.seconds ?? 0), 0);
  total.sessions += practice.count;
  total.practice += practice.seconds;
  return total;
}

function studentRows({ users }) {
  return users.filter(user => user.role === 'student' && user.verified_at).map(user => {
    const { progress } = user;
    const { study, sessions, practice } = addDurations({ study: 0, sessions: 0, practice: 0 }, user);
    return [user.name, user.student_id, user.college, progress.length,
      progress.filter(item => item.status === 'passed').length, progress.filter(item => item.status === 'pending').length,
      study, sessions, practice];
  });
}

function requiredProgress(track, roster, lessonsById) {
  if (!track) return [null, null, null, null, null];
  const lessons = requiredRouteLessons(track);
  let passed = 0;
  let pending = 0;
  let complete = 0;
  for (const member of roster) {
    const progress = new Map(member.progress.map(item => [item.lesson_id, item.status]));
    let memberPassed = 0;
    for (const id of lessons) {
      const scoped = scopedHardwareModels(track, lessonsById.get(id) || id).length > 0;
      const legacy = id === hardwareVideoLesson ? member.routeProofs?.[track.id] : null;
      const status = scoped ? (member.routeLessonProofs?.[track.id]?.[id] || legacy)?.status : progress.get(id);
      if (status === 'passed') memberPassed++;
      else if (status === 'pending') pending++;
    }
    passed += memberPassed;
    if (lessons.length > 0 && memberPassed === lessons.length) complete++;
  }
  return [lessons.length, lessons.length * roster.length, passed, pending, complete];
}

function teamRows({ users, teams, lessons }, tracks, trackId) {
  const lessonsById = new Map(lessons.map(lesson => [lesson.id, lesson]));
  const people = new Map(users.map(user => [user.id, user]));
  return teams.filter(team => trackId === null || team.track_id === trackId).map(team => {
    const track = tracks.get(team.track_id);
    const roster = [...new Set(team.memberIds)].map(id => people.get(id)).filter(Boolean);
    const { study, sessions, practice } = roster.reduce(addDurations, { study: 0, sessions: 0, practice: 0 });
    return [
      team.title, track?.title || team.track_id, teamStates[team.status] || team.status, roster.length,
      roster.map(member => member.name).join('、'), ...requiredProgress(track, roster, lessonsById), study, sessions, practice
    ];
  });
}

export function writeProgressReport(ctx, state) {
  const query = ctx.url.searchParams;
  const scope = query.get('scope');
  if (!['students', 'teams'].includes(scope) || query.getAll('scope').length !== 1) ctx.fail(400, '请选择学生或队伍报表');
  const trackId = query.get('track');
  const tracks = new Map(state.tracks.map(track => [track.id, track]));
  if (trackId !== null && (scope !== 'teams' || !tracks.has(trackId) || query.getAll('track').length !== 1)) {
    ctx.fail(400, '请选择队伍报表中的有效赛道');
  }
  const students = scope === 'students';
  const data = students ? studentRows(state) : teamRows(state, tracks, trackId);
  const filename = (students ? 'student-progress-' : 'team-progress-') + chinaDay() + '.csv';
  writeCsv(ctx, filename, [students ? studentHeader : teamHeader, ...data]);
}
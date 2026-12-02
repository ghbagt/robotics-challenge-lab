import { bindOperationStations, renderOperationStations } from './operation-stations.js';
import { bindLessonEditor, renderLessonEditor } from './lesson-editor.js';
import { bindAdminMaterials, renderAdminMaterials } from './material-admin.js';
import { renderWalletReport, walletFundingOptions, walletReportPath } from './wallet-admin.js';
import { routeRequirements, routeSummary } from './learning-progress.js';
import { bindOperationsReadiness, renderOperationsReadiness } from './operations-readiness.js';
import { noticePublicationDate } from './notice-date.js';
import { bindTeachingProgress, loadTeachingProgress, renderTeachingProgress } from './teaching-progress.js';

const tabs = {
  community: { teams: '赛道组队', mentors: '前辈咨询', forum: '学创论坛', notices: '通知与安排', feedback: '平台反馈' },
  admin: { overview: '运营概览', reviews: '验收工作台', 'auto-attempts': '自动评测记录', 'teaching-progress': '关卡进度', people: '学生与队伍', publish: '赛项与通知', lessons: '关卡教案', 'operation-stations': '训练连接环境', practice: '线下实训', community: '论坛与排班', materials: '资料发布', points: '学习币与反馈', settings: '平台设置' },
};
const activeTabs = new Map();
const title = {
  community: ['竞赛交流', '和同赛道同学组队，向获奖前辈请教，沉淀可复用的实训经验。'],
  wallet: ['我的学习币', '查看服务奖励、论坛悬赏和组织者回购申请。'],
  admin: ['实验室管理后台', '查看学生和队伍进度，审核实践成果并管理赛道与实训。'],
};
const states = {
  open: '开放', closed: '已关闭', answered: '已采纳', pending: '待处理', processing: '结算中', approved: '已确认', rejected: '已退回',
  passed: '已通过', completed: '已完成', checked_in: '实训中', checked_out: '已签退', cancelled: '已取消', booked: '已预约', interrupted: '实训已中止',
  expired: '已过期', started: '已开始', active: '已预约', resolved: '已处理', scheduled: '已预约', confirmed: '已预约', checkedin: '实训中',
};

const dateFormat = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });
const auditDateFormat = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'medium' });
function date(value) {
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '—';
}

function chinaDateTimeInput(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time + 8 * 60 * 60 * 1000).toISOString().slice(0, 16) : '';
}

const readableMinutes = value => {
  const seconds = Number(value) || 0;
  return seconds < 60 ? seconds + ' 秒' : (seconds / 60).toFixed(1) + ' 分钟';
};
const readState = state => state === 'withdrawn' ? '已撤回' : states[state] || String(state ?? '—');
const isVerified = user => Boolean(user?.verifiedAt || user?.verified_at || user?.role === 'admin');
const selected = (left, right) => left === right ? ' selected' : '';
const checked = value => value ? ' checked' : '';
const disabled = value => value ? ' disabled' : '';
const attr = value => value ? ' open' : '';

function pill(label, e) {
  return '<span class="pill">' + e(label) + '</span>';
}

function empty(message) {
  return '<div class="empty">' + message + '</div>';
}

function field(label, element) {
  return '<label class="field"><span>' + label + '</span>' + element + '</label>';
}

function input(e, label, name, options = {}) {
  const { value = '', type = 'text', optional = false, limit = 120, min, max } = options;
  return field(label, '<input type="' + type + '" name="' + name + '" value="' + e(value ?? '') + '"' +
    (optional ? '' : ' required') + ' maxlength="' + limit + '"' + (min === undefined ? '' : ' min="' + min + '"') +
    (max === undefined ? '' : ' max="' + max + '"') + '>');
}

function textarea(e, label, name, options = {}) {
  return field(label, '<textarea name="' + name + '" rows="' + (options.rows || 3) + '" maxlength="' + (options.limit || 2000) +
    '"' + (options.optional ? '' : ' required') + '>' + e(options.value ?? '') + '</textarea>');
}

function select(e, label, name, options, value = '', allowEmpty = false) {
  return field(label, '<select name="' + name + '"' + (allowEmpty ? '' : ' required') + '>' +
    (allowEmpty ? '<option value="">' + (typeof allowEmpty === 'string' ? e(allowEmpty) : '通用 / 不限赛道') + '</option>' : '') +
    options.map(option => '<option value="' + e(option[0]) + '"' + selected(option[0], value) + '>' + e(option[1]) + '</option>').join('') + '</select>');
}

const checkbox = (e, label, name, value = false, item = null) =>
  '<label class="cm-check"><input type="checkbox" name="' + name + '"' + (item === null ? '' : ' value="' + e(item) + '"') + checked(value) + '> ' + e(label) + '</label>';

const submit = (label, options = {}) => '<button class="btn ' + (options.secondary ? '' : 'btn-primary') + '" type="submit"' + disabled(options.disabled) + '>' + label + '</button>';
const act = (e, label, path, confirm) => '<button type="button" class="btn" data-cm-endpoint="' + e(path) + '"' + (confirm ? ' data-cm-confirm="' + e(confirm) + '"' : '') + '>' + e(label) + '</button>';
const form = (path, fields, button, options = {}) => '<form class="cm-form" data-cm-endpoint="' + path + '"' + (options.mode ? ' data-cm-mode="' + options.mode + '"' : '') + '>' + fields + button + '</form>';
const trackChoices = catalog => (catalog.tracks || []).map(item => [item.id, item.title]);
const trackName = (catalog, id) => catalog.tracks.find(item => item.id === id)?.title || id || '通用';
const safeEmail = value => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const emailLink = (e, email, label) => safeEmail(email) ? '<a class="btn" href="mailto:' + e(encodeURIComponent(email).replace('%40','@')) + '">' + e(label || email) + '</a>' : '';

const adminGroups = [
  ['教学运营', ['overview', 'reviews', 'auto-attempts', 'teaching-progress', 'people', 'publish', 'lessons']],
  ['实训服务', ['practice', 'operation-stations', 'community', 'materials']],
  ['平台管理', ['points', 'settings']],
];
const adminRoute = (tab, label, active) => '<a href="#/admin?tab=' + tab + '"' + (active ? ' aria-current="page"' : '') +
  '><i aria-hidden="true"></i>' + label + '</a>';
const bookingLinks = '<a class="btn" href="/booking/">预约前台</a><a class="btn" href="/booking/manager.html">查看管理</a>' +
  '<a class="btn" href="/booking/super_manager.html">超级管理</a><a class="btn" href="#/field">真机复测</a><a class="btn" href="#/kits-admin">源码发布</a>';

export function renderCommunity(view, ctx) {
  const [heading, subtitle] = title[view] ?? title.community;
  const isAdmin = view === 'admin';
  const state = ctx.data.access?.testAvailable ? '本机测试' : '校邮模式';
  const actions = isAdmin && ctx.user?.role === 'admin'
    ? '<nav class="cm-heading-actions" aria-label="后台工作台">' + bookingLinks + '<a class="btn" href="#/team-prep">队伍备赛</a><a class="btn" href="#/exams">考试管理</a><a class="btn" href="#/exchanges">学习币兑换</a></nav>'
    : isAdmin && ctx.user?.role === 'teacher'
      ? '<nav class="cm-heading-actions" aria-label="教师工作台"><a class="btn" href="/booking/manager.html">查看预约</a><a class="btn" href="#/team-prep">队伍备赛</a><a class="btn" href="#/exams">考试管理</a><a class="btn" href="#/exchanges">学习币兑换</a></nav>'
    : view === 'community' && isVerified(ctx.user)
      ? '<a class="btn" href="#/wallet">我的学习币</a>'
      : '';
  const context = isAdmin ? '<span class="cm-mode">' + state + '</span>' : '';
  return '<section class="container cm cm-view-' + view + '" data-community-root><header class="cm-heading"><div>' +
    '<nav class="cm-breadcrumb" aria-label="面包屑"><a href="#/">平台首页</a><span aria-hidden="true">/</span><span>' + heading +
    '</span></nav><div class="cm-page-title"><h1>' + heading + '</h1>' + context +
    '</div><p>' + subtitle + '</p></div>' + actions +
    '</header><div data-cm-panel aria-busy="true"><div class="card cm-loading"><p>正在读取工作台数据…</p></div></div></section>';
}

function signIn(ctx, view) {
  const testing = ctx.data.access?.testAvailable;
  const message = testing ? '可用测试学生身份体验。' :
    view === 'wallet' ? '核验教育邮箱后可使用学习币。' : '请使用武汉大学邮箱登录。';
  return empty(message + ' <button type="button" class="btn btn-primary" data-cm-auth>' +
    (testing ? '选择测试身份' : '登录或注册') + '</button>');
}
function adminSignIn(ctx) {
  if (ctx.data.access?.testAvailable) return '<div class="card cm-item cm-entry"><h2>本机测试后台</h2>' +
    '<p class="muted">可免邮箱进入管理后台，试用全部管理功能。</p>' +
    '<button type="button" class="btn btn-primary" data-cm-test-admin>以测试管理员进入</button></div>';
  return ctx.user ? empty('此页面需要管理员权限。') : signIn(ctx, 'admin');
}

const teamProgressLabels = { passed: '已通过', pending: '待审核', rejected: '需补交', started: '学习中' };

function teamLessonHref(e, track, id, section) {
  const query = new URLSearchParams({ track: track.id, lesson: id });
  if (section) query.set('section', section);
  return '#/training?' + e(query.toString());
}

function teamGate(ctx, track, lessons, eligible, joined, expanded) {
  const e = ctx.escape;
  const requirements = routeRequirements(ctx.data, track);
  const { passed, total, nextId } = routeSummary(ctx.data, track);
  const next = requirements.find(item => item.id === nextId);
  const pending = next?.record.status === 'pending';
  const tone = eligible ? 'green' : pending ? 'amber' : 'neutral';
  const status = joined ? '已加入队伍' : eligible ? '可组队' : pending ? '待审核' : '待满足条件';
  const rows = requirements.map(({ id, record }) => {
    const scoped = ctx.data.routeProgress?.[track.id]?.[id];
    const models = scoped?.models || [];
    const otherEvidence = models.length && !['passed', 'pending', 'rejected'].includes(record.status) &&
      ctx.data.progress?.[id]?.status === 'passed';
    const kind = id === 'safety' ? '安全前置' : track.prerequisites?.includes(id) ? '赛道前置' : '必修关卡';
    const state = teamProgressLabels[record.status] || '未开始';
    const section = ['pending', 'rejected'].includes(record.status) ? 'review' : null;
    return '<li class="cm-team-requirement"><div><span class="cm-team-requirement-kind">' + kind + '</span>' +
      '<a href="' + teamLessonHref(e, track, id, section) + '">' + e(lessons.get(id)?.title || '课程详情') + '</a>' +
      (models.length ? '<small>符合本赛道的机型：' + e(models.join('、')) + '</small>' : '') +
      (otherEvidence ? '<small class="cm-team-unmatched">现有通过记录未计入本赛道，请提交符合机型要求的验收。</small>' : '') +
      '</div><span class="cm-team-lesson-state" data-state="' + e(record.status || 'new') + '">' + e(state) + '</span></li>';
  }).join('');
  let action = '';
  if (!eligible && next) {
    const label = pending ? '查看待审提交' : next.record.status === 'rejected' ? '查看反馈并补交' : '前往下一关';
    action = '<div class="cm-team-next"><div><strong>' + (pending ? '等待教师审核' : '下一步') + '</strong><p>' +
      e(lessons.get(nextId)?.title || '查看关卡') + '</p></div><a class="btn ' + (pending ? '' : 'btn-primary') +
      '" href="' + teamLessonHref(e, track, nextId, pending || next.record.status === 'rejected' ? 'review' : null) + '">' + label + '</a></div>';
  } else if (!eligible) {
    action = '<p class="cm-team-gate-note muted">已满足所列学习条件，组队入口以赛项当前资格状态为准。</p>';
  }
  return '<details class="cm-team-gate" data-team-gate="' + e(track.id) + '"' + attr(expanded) + '><summary>' +
    '<span><strong>' + e(track.title) + '</strong><small>' + passed + ' / ' + total + ' 项已通过</small></span>' +
    '<span class="cm-tag cm-tag-' + tone + '">' + status + '</span><span class="cm-chevron" aria-hidden="true">⌄</span></summary>' +
    '<div class="cm-team-gate-body">' +
    (total ? '<progress aria-label="' + e(track.title + '组队条件') + '" max="' + total + '" value="' + passed + '"></progress>' : '') +
    '<ul class="cm-team-requirements">' + rows + '</ul>' + action + '</div></details>';
}

function teamsPage(ctx, data) {
  const e = ctx.escape;
  const catalog = ctx.data.catalog;
  const verified = isVerified(ctx.user);
  const eligible = new Set(data.eligible);
  const activeTracks = new Set(data.teams.filter(team => (team.ownerIsMe || team.joined) && team.status !== 'disbanded').map(team => team.trackId));
  const canJoinTrack = id => eligible.has(id) && !activeTracks.has(id);
  const options = trackChoices(catalog).filter(([id]) => canJoinTrack(id));
  const tracks = catalog.tracks.filter(track => track.teamEligible === true);
  const contest = ctx.params.get('track') || '';
  const gates = tracks.filter(track => !contest || track.id === contest);
  const lessons = new Map(catalog.lessons.map(lesson => [lesson.id, lesson]));
  const firstGate = gates.find(track => !eligible.has(track.id)) || gates[0];
  const requirements = verified && gates.length ? '<section class="card cm-item cm-team-gates"><div class="cm-team-gates-heading"><h2>组队资格</h2>' +
    '<span>' + gates.filter(track => eligible.has(track.id)).length + ' / ' + gates.length + ' 个赛道达标</span></div>' +
    gates.map(track => teamGate(ctx, track, lessons, eligible.has(track.id), activeTracks.has(track.id), track === firstGate)).join('') + '</section>' : '';
  const query = searchTerms(ctx, 'q');
  const onlyMine = ctx.params.get('filter') === 'mine';
  const matches = data.teams.filter(team => (!contest || team.trackId === contest) && (!onlyMine || team.ownerIsMe || team.joined) &&
    matchesText(query, team.title, team.description, team.owner));
  const list = paged(matches, ctx, 'community', 'teams');
  const filter = filterBar(input(e, '查找队名或招募方向', 'q', { value: query, optional: true }) +
    select(e, '按赛道查看', 'track', tracks.map(track => [track.id, track.title]), contest, '全部赛道') +
    select(e, '范围', 'filter', [['all', '全部队伍'], ['mine', '我的队伍']], onlyMine ? 'mine' : 'all'), matches.length);
  return dashboardCaption('竞赛组队', '通过赛道规定关卡后可发起招募或加入同赛道队伍') +
    '<div class="cm-split cm-teams-layout' + (requirements && !options.length ? ' cm-teams-gates-first' : '') +
    '"><section class="cm-teams-list">' + filter + '<div class="cm-stack">' + (list.items.length ? list.items.map(team => {
      const endpoint = '/api/community/teams/' + team.id + '/';
      const room = team.memberCount < team.capacity;
      const prep = team.ownerIsMe || team.joined ? '<a class="btn" href="#/team-prep?team=' + e(encodeURIComponent(team.id)) + '">' +
        (team.status === 'disbanded' ? '备赛记录' : '备赛工作台') + '</a>' : '';
      let action = '';
      if (team.status !== 'disbanded') {
        if (team.ownerIsMe) {
          const recruitment = team.status === 'open' ? act(e, '关闭招募', endpoint + 'close', '停止接收新成员，现有队员仍保留。继续关闭招募？') :
            eligible.has(team.trackId) ? act(e, '恢复招募', endpoint + 'reopen') : '';
          action = recruitment + act(e, '解散队伍', endpoint + 'disband', '解散后，所有成员可重新选择同赛道队伍。确认解散？');
        } else if (team.joined) action = act(e, '退出队伍', endpoint + 'leave', '确认退出这个队伍？');
        else if (team.status === 'open' && room) {
          if (canJoinTrack(team.trackId)) action = act(e, '加入队伍', endpoint + 'join');
          else if (activeTracks.has(team.trackId)) action = '<a class="btn" href="#/community?tab=teams&amp;filter=mine&amp;track=' +
            e(encodeURIComponent(team.trackId)) + '">已有队伍，查看我的队伍</a>';
          else if (verified) action = '<button type="button" class="btn" data-cm-team-gate="' + e(team.trackId) + '">查看尚缺条件</button>';
        }
      }
      const label = team.status === 'disbanded' ? '已解散' : team.status === 'closed' ? '已停止招募' : room ? '招募中' : '已满员';
      return '<article class="card cm-item cm-team-card"><div class="cm-team-heading"><div class="cm-person-avatar" aria-hidden="true">' +
        e(team.title.slice(0, 1)) + '</div><div><h3>' + e(team.title) + '</h3><p class="muted">' + e(team.owner) + ' 发起</p></div>' +
        '<span class="cm-tag ' + (team.status === 'open' && room ? 'cm-tag-green' : 'cm-tag-neutral') + '">' +
        label + '</span></div><p class="cm-pre">' + e(team.description) +
        '</p><div class="cm-team-foot"><div class="cm-meta">' + pill(trackName(catalog, team.trackId), e) +
        '<span class="muted">' + team.memberCount + ' / ' + team.capacity + ' 人</span>' +
        (team.status !== 'disbanded' && (team.ownerIsMe || team.joined) ? pill(team.ownerIsMe ? '我的招募' : '已加入', e) : '') + '</div>' +
        (prep || action ? '<div class="cm-actions">' + prep + action + '</div>' : '') + '</div>' +
        (team.members.length ? '<p class="muted">成员　' + e(team.members.join('、')) + '</p>' : '') + '</article>';
    }).join('') : empty('没有符合筛选条件的队伍。')) + '</div>' + list.pagination +
    '</section><aside class="cm-team-sidebar">' + requirements +
    '<section class="card cm-item cm-side-form"><h2>发布组队需求</h2>' +
    (!verified ? signIn(ctx, 'community') : options.length ? form('/api/community/teams',
      select(e, '赛道', 'trackId', options, options.some(([id]) => id === contest) ? contest : '') +
      input(e, '队伍名称', 'title', { limit: 60 }) +
      input(e, '队伍人数上限', 'capacity', { type: 'number', min: 2, max: 12, value: 4 }) +
      textarea(e, '招募说明', 'description', { limit: 1200 }), submit('发布招募')) :
      activeTracks.size ? '<p class="muted">你已有正在参与的队伍，可查看名单与招募状态。</p><a class="btn btn-primary" href="#/community?tab=teams&amp;filter=mine">我的队伍</a>' :
        '<p class="muted">' + (tracks.length ? '满足组队资格后，可在这里发起该赛道的招募。' : '当前没有开放组队的赛道。') + '</p>') +
    '</section></aside></div>';
}

function mentorsPage(ctx, data) {
  const e = ctx.escape;
  const catalog = ctx.data.catalog;
  const options = trackChoices(catalog);
  const requested = ctx.params.get('track');
  const track = options.some(([id]) => id === requested) ? requested : '';
  const appliesToTrack = trackId => !track || !trackId || trackId === track;
  const mentors = data.mentors.filter(mentor => appliesToTrack(mentor.trackId || mentor.track));
  const schedules = data.schedules.filter(item => appliesToTrack(item.trackId));
  const filter = '<div class="cm-track-filter">' + select(e, '按赛道筛选前辈和指导安排', 'cmTrackFilter', options, track, '全部赛道') + '</div>' +
    '<p class="muted">标为「通用」的前辈和指导安排面向所有赛道。</p>';
  return filter + '<h2>开放咨询的获奖前辈</h2><div class="grid cm-cards">' + (mentors.length ? mentors.map(mentor =>
    '<article class="card cm-item"><div class="cm-row"><h3>' + e(mentor.name) + '</h3>' + pill(trackName(catalog, mentor.trackId || mentor.track), e) +
    '</div><p>' + e(mentor.achievement || mentor.description || '') + '</p>' + emailLink(e, mentor.email, '发送邮件') + '</article>'
  ).join('') : empty('暂无已公开联系方式的指导人员。')) + '</div><h2>近期指导安排</h2><div class="cm-stack">' +
    scheduleCards(ctx, schedules) + '</div>';
}

function scheduleCards(ctx, schedules) {
  const e = ctx.escape;
  const now = Date.now();
  return schedules.length ? schedules.map(item => '<article class="card cm-item"><div class="cm-row"><h3>' + e(item.duty) + '</h3>' +
    '<div class="cm-meta">' + pill(trackName(ctx.data.catalog, item.trackId), e) +
    pill(Date.parse(item.startsAt) <= now ? '指导进行中' : '即将开始', e) + '</div></div><p>' + e(item.name) + ' · ' + e(item.location) +
    '</p><p class="muted">' + date(item.startsAt) + ' 至 ' + date(item.endsAt) + '</p></article>').join('') : empty('暂无公开的指导安排。');
}

function forumBountyLabel(question) {
  if (!question.bounty) return '';
  const amount = numberText(question.settlement?.amount ?? question.bounty) + ' 币';
  switch (question.settlement?.state) {
    case 'held': return '悬赏暂存 ' + amount;
    case 'paid': return '已发给答主 ' + amount;
    case 'refunded': return '已退回 ' + amount;
    case 'unverified': return '悬赏流水待核对';
    default: return '悬赏 ' + amount;
  }
}

function forumSettlementDetail(question) {
  const entry = question.settlement;
  if (!entry?.settledAt) return '';
  if (entry.state === 'paid') return '采纳同学答复，悬赏已发给答主。';
  if (entry.reason === 'free_admin') return '采纳管理员免费答复，悬赏已退回提问者。';
  return '提问者关闭问题，悬赏已退回。';
}

function forumPage(ctx, data) {
  const e = ctx.escape;
  const catalog = ctx.data.catalog;
  if (!isVerified(ctx.user)) return signIn(ctx, 'community');
  const query = searchTerms(ctx, 'q');
  const track = ctx.params.get('track') || '';
  const filter = ctx.params.get('filter') || 'all';
  const requestedQuestion = ctx.params.get('question');
  const openQuestion = requestedQuestion || activeTabs.get('openQuestion');
  const matches = data.questions.filter(q => (!track || q.trackId === track) &&
    (filter === 'all' || (filter === 'effective' ? q.effective : filter === 'mine' ? q.ownerIsMe : q.status === filter)) &&
    matchesText(query, q.title, q.details, q.author, q.answers.map(answer => answer.details)));
  if (requestedQuestion) matches.sort((first, second) => Number(second.id === requestedQuestion) - Number(first.id === requestedQuestion));
  const results = paged(matches, ctx, 'community', 'forum');
  const search = filterBar(input(e, '搜索讨论、设备现象或解决办法', 'q', { value: query, optional: true }) +
    select(e, '赛道', 'track', trackChoices(catalog), track, '全部赛道') +
    select(e, '状态', 'filter', [['all', '全部讨论'], ['open', '待回答'], ['answered', '已采纳'], ['effective', '有效经验'], ['mine', '我的提问']], filter), matches.length);
  const list = results.items.map(q => {
    const base = '/api/community/questions/' + q.id;
    const answers = [...q.answers].sort((first, second) => Number(second.accepted) - Number(first.accepted)).map(answer =>
      '<article class="cm-answer' + (answer.accepted ? ' cm-answer-accepted' : '') + '"><div class="cm-row"><strong>' + e(answer.author) +
      '</strong><span>' + (answer.staff ? pill('管理员', e) : '') + (answer.accepted ? pill('已采纳', e) : '') +
      '</span></div><p class="cm-pre">' + e(answer.details) + '</p>' + emailLink(e, answer.contact, '联系回答者') +
      (q.ownerIsMe && q.status === 'open' ? '<form data-cm-endpoint="' + base + '/accept" class="cm-inline"><input type="hidden" name="answerId" value="' +
        e(answer.id) + '">' + submit('采纳回答', { secondary: true }) + '</form>' : '') + '</article>').join('');
    const solved = q.answers.find(answer => answer.accepted);
    const snip = (solved?.details || q.details).slice(0, 105);
    const settlementDetail = forumSettlementDetail(q);
    return '<details class="card cm-item cm-discussion" data-cm-question="' + e(q.id) + '"' + attr(openQuestion === q.id) +
      '><summary><span class="cm-discussion-title"><strong>' + e(q.title) + '</strong><span aria-hidden="true" class="cm-chevron">⌄</span></span>' +
      '<span class="cm-discussion-excerpt">' + e(snip) + ((solved?.details || q.details).length > snip.length ? '…' : '') +
      '</span><span class="cm-meta">' + pill(trackName(catalog, q.trackId), e) +
      '<span class="cm-tag ' + (q.effective ? 'cm-tag-green' : 'cm-tag-neutral') + '">' + (q.effective ? '有效经验' : readState(q.status)) + '</span>' +
      (q.bounty ? pill(forumBountyLabel(q), e) : '') + '<span class="muted">' + numberText(q.answers.length) + ' 条答复</span></span></summary>' +
      '<p class="muted">' + e(q.author) + ' · ' + date(q.createdAt) +
      '</p>' + (q.restricted ? '<p class="muted">' + (q.assigneeEmail ? '指定答疑 ' + e(q.assigneeEmail) : '已指定答疑同学') + '</p>' : '') +
      '<p class="cm-pre">' + e(q.details) + '</p>' + emailLink(e, q.contact, '联系提问者') +
      (settlementDetail ? '<p class="cm-field-note">' + e(settlementDetail) + ' ' + date(q.settlement.settledAt) + '</p>' : '') +
      '<div class="cm-stack">' + (answers || '<p class="muted">暂无回答。</p>') + '</div>' +
      (q.status !== 'open' ? '' : q.ownerIsMe ? act(e, '关闭问题', base + '/close', '关闭后暂存的学习币将退回。') :
        q.mayAnswer ? form(base + '/answers', textarea(e, '你的回答', 'details', { limit: 6000 }) + checkbox(e, '被采纳后向提问者开放我的邮箱', 'shareEmail'),
          submit('提交回答')) : '<p class="muted">等待指定同学或管理员答复。</p>') + '</details>';
  }).join('');
  const effectiveCount = data.questions.filter(q => q.effective).length;
  return dashboardCaption('学创论坛', '查找同学留下的处理经验，或提交需要协助的实训问题',
    '<a class="btn" href="#/community?tab=forum&amp;filter=effective">有效经验 ' + numberText(effectiveCount) + '</a>') +
    '<div class="cm-split"><section>' + search + '<div class="cm-stack">' +
    (list || empty(query || filter !== 'all' || track ? '没有找到符合条件的讨论。' : '暂无讨论。可以从你在实训中遇到的问题开始。')) +
    '</div>' + results.pagination + '</section><aside class="card cm-item cm-side-form"><h2>提出问题</h2>' +
    '<div class="cm-field-note">可用 ' + numberText(data.balance) + ' 币。管理员答复免费。采纳管理员回答或关闭问题时退回暂存的悬赏。' +
    ' <a href="#/wallet">查看学习币流水</a></div>' +
    (data.technicalContact ? emailLink(e, data.technicalContact, '官方技术咨询') : '') +
    form('/api/community/questions', select(e, '关联赛道', 'trackId', trackChoices(catalog), track, true) +
      input(e, '问题标题', 'title') + textarea(e, '问题背景、现象与已尝试的处理', 'details', { limit: 6000 }) +
      input(e, '指定答疑同学的武大邮箱', 'assigneeEmail', { type: 'email', optional: true }) +
      input(e, '悬赏学习币', 'bounty', { type: 'number', min: 0, max: Math.min(data.balance, 10000), value: 0 }) +
      checkbox(e, '采纳回答后向回答者开放我的邮箱', 'shareEmail'), submit('发布问题')) + '</aside></div>';
}

function feedbackStatus(item) {
  return item.state === 'closed' ? '已回复' : '待处理';
}

function feedbackReplies(item, e, staff = false) {
  const [latest, ...older] = item.history || [];
  if (!latest) return '';
  const renderReply = (reply, label) => '<article class="cm-feedback-response"><div class="cm-row"><strong>' + label +
    '</strong><span class="muted">' + [staff && reply.operatorName ? e(reply.operatorName) : '', reply.recordedAt ? date(reply.recordedAt) : ''].filter(Boolean).join(' · ') +
    '</span></div><p class="cm-pre">' + e(reply.response) + '</p></article>';
  return renderReply(latest, latest.legacy ? '历史回复' : '管理员回复') + (older.length ?
    '<details class="cm-feedback-history"><summary>之前的回复（' + numberText(older.length) + '）</summary>' +
    older.map(reply => renderReply(reply, reply.legacy ? '历史回复' : '第 ' + numberText(reply.revision) + ' 版')).join('') + '</details>' : '');
}

function feedbackPage(ctx, data) {
  const e = ctx.escape;
  if (!isVerified(ctx.user)) return signIn(ctx, 'community');
  const selected = ctx.params.get('feedback');
  const missing = selected && !data.feedback.some(item => item.id === selected);
  return '<div class="cm-split"><div><h2>我的反馈</h2><div class="cm-stack">' +
    (missing ? '<p class="cm-field-note" role="status">当前账号未找到该反馈。</p>' : '') +
    (data.feedback.length ? data.feedback.map(item => '<article class="card cm-item cm-feedback-card" data-cm-feedback="' + e(item.id) +
      '"><div class="cm-row"><h3 tabindex="-1">' + e(item.category) + '</h3>' + pill(feedbackStatus(item), e) +
      '</div><p class="muted">提交于 ' + date(item.createdAt) + '</p><p class="cm-pre">' + e(item.details) + '</p>' +
      feedbackReplies(item, e) + '<a class="cm-feedback-link" href="#/community?tab=feedback&amp;feedback=' + e(encodeURIComponent(item.id)) +
      '">查看此条反馈</a></article>').join('') : empty('暂无反馈记录。')) + '</div></div><aside class="card cm-item"><h2>提交反馈</h2>' +
    form('/api/community/feedback', select(e, '类型', 'category', [['功能问题', '功能问题'], ['维护建议', '维护建议'], ['其他', '其他']]) +
      textarea(e, '请描述问题、所在页面或维护建议', 'details', { limit: 4000 }), submit('提交反馈')) + '</aside></div>';
}

function buybackQuote(item) {
  if (!item.cents_per_coin) return '';
  const rate = (item.cents_per_coin / 100).toFixed(2);
  const quoted = (item.amount * item.cents_per_coin / 100).toFixed(2);
  return '<p>锁定回购金额 <strong>¥' + quoted + '</strong><span class="muted"> · ¥' + rate + ' / 币</span></p>';
}

const walletLedgerKinds = { registration: '身份核验赠币', reward: '服务奖励', forum: '论坛悬赏', buyback: '组织者回购', other: '其他' };
const walletRequestKinds = [['service', '服务奖励'], ['redeem', '组织者回购']];
const walletRequestStates = [['pending', '待处理'], ['processing', '待线下结算'], ['approved', '已确认'], ['rejected', '已退回'], ['withdrawn', '已撤回']];
const walletRequestState = Object.fromEntries(walletRequestStates);
const walletYuan = cents => '¥' + (cents / 100).toFixed(2);
const walletCoinLimit = 10000;

function walletLedger(e, ledger, isTest) {
  const kinds = isTest ? { ...walletLedgerKinds, registration: '试用赠币' } : walletLedgerKinds;
  const rows = ledger.map(item => {
    const kind = Object.hasOwn(kinds, item.kind) ? item.kind : 'other';
    const label = isTest && kind === 'registration' ? '本机测试注册奖励' : item.label;
    return '<li class="cm-wallet-ledger-row" data-cm-wallet-entry data-kind="' + kind + '">' +
      '<div><strong>' + e(label) + '</strong><small>' + kinds[kind] + ' · ' + date(item.createdAt) + '</small></div>' +
      '<div class="cm-wallet-ledger-amount"><strong data-credit="' + (item.delta > 0) + '">' +
      (item.delta > 0 ? '+' : '') + numberText(item.delta) + ' 币</strong>' +
      (Number.isFinite(item.balanceAfter) ? '<small>流水余额 ' + numberText(item.balanceAfter) + ' 币</small>' : '') + '</div></li>';
  }).join('');
  return '<section class="card cm-item cm-wallet-ledger" aria-labelledby="wallet-ledger-title"><h2 id="wallet-ledger-title">学习币流水</h2>' +
    (rows ? '<div class="cm-wallet-filters" data-cm-wallet-filter role="group" aria-label="筛选流水">' +
      select(e, '流水类型', 'walletKind', Object.entries(kinds), '', '全部流水') +
      '<p data-cm-wallet-count role="status">' + ledger.length + ' 笔流水</p></div><ul class="cm-wallet-ledger-list">' + rows + '</ul>' +
      '<p data-cm-wallet-empty hidden>没有符合筛选条件的流水。</p>' : '<p class="muted">暂无学习币流水。</p>') + '</section>';
}

function walletRequestCard(e, item, policy, history) {
  const redeem = item.kind === 'redeem';
  const held = redeem && ['pending', 'processing'].includes(item.state);
  const settled = redeem && item.state === 'approved' && Number.isFinite(item.amount_paid_cents);
  const status = settled ? '已登记线下付款' : !redeem && item.state === 'approved' ? '奖励已到账' :
    walletRequestState[item.state] || readState(item.state);
  const datePaid = typeof item.offline_paid_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.offline_paid_on) ? item.offline_paid_on : null;
  const tone = item.state === 'approved' ? 'green' : ['pending', 'processing'].includes(item.state) ? 'amber' : 'neutral';
  const events = (history || []).map(entry => {
    const stop = walletRequestState[entry.to_state] || '状态更新';
    const start = walletRequestState[entry.from_state];
    return '<li><span>' + e(start ? start + ' → ' + stop : '提交申请') + '</span><small>' +
      date(entry.created_at) + (entry.actor ? ' · ' + e(entry.actor) : '') + '</small>' +
      (entry.note ? '<p class="cm-pre">' + e(entry.note) + '</p>' : '') + '</li>';
  }).join('');
  return '<li class="cm-wallet-request-card" data-cm-wallet-entry data-kind="' + (redeem ? 'redeem' : 'service') +
    '" data-request-state="' + e(item.state) + '"><div class="cm-wallet-request-head"><div><h3>' +
    e(redeem ? '组织者回购' : policy.rewardLabels[item.kind] || '服务奖励') + '</h3><small>' + date(item.created_at) +
    '</small></div><span class="cm-tag cm-tag-' + tone + '">' + e(status) + '</span></div>' +
    '<p class="cm-wallet-request-amount">' + (held ? '当前预留 ' : settled ? '已扣减 ' : '申请 ') + numberText(item.amount) + ' 币</p>' +
    (redeem && item.cents_per_coin ? '<p class="cm-wallet-request-quote">' + (held || settled ? '锁定回购金额 ' : '申请时回购报价 ') +
      '<strong>' + walletYuan(item.amount * item.cents_per_coin) + '</strong> · ' + walletYuan(item.cents_per_coin) + ' / 币</p>' : '') +
    (settled ? '<p class="cm-wallet-request-payment">线下实付 <strong>' + walletYuan(item.amount_paid_cents) + '</strong>' +
      (datePaid ? ' · <time datetime="' + e(datePaid) + '">' + e(datePaid) + '</time>' : '') +
      (item.funding_source ? '<small>经费来源 ' + e(item.funding_source) + '</small>' : '') + '</p>' : '') +
    (item.state === 'processing' ? '<p class="muted">组织者已接单，等待线下付款登记。</p>' : '') +
    (item.details ? '<p class="cm-pre">' + e(item.details) + '</p>' : '') +
    (item.decision ? '<p class="cm-pre">处理说明　' + e(item.decision) + '</p>' : '') +
    (events ? '<details class="cm-wallet-request-events"><summary>查看处理记录</summary><ol>' + events + '</ol></details>' : '') +
    (item.state === 'pending' ? act(e, '撤回申请', '/api/wallet/requests/' + item.id + '/withdraw', redeem ?
      '撤回后，预留的 ' + numberText(item.amount) + ' 币将恢复可用。确认撤回？' : '确认撤回这笔待处理申请？') : '') + '</li>';
}

function walletRequests(e, data) {
  const rows = data.requests.map(item => walletRequestCard(e, item, data.policy, data.requestsHistory?.[item.id])).join('');
  return '<section class="card cm-item cm-wallet-requests" aria-labelledby="wallet-requests-title"><h2 id="wallet-requests-title">我的申请</h2>' +
    (rows ? '<div class="cm-wallet-filters cm-wallet-request-filters" data-cm-wallet-filter role="group" aria-label="筛选申请">' +
      select(e, '申请类别', 'walletKind', walletRequestKinds, '', '全部类别') +
      select(e, '处理状态', 'walletState', walletRequestStates, '', '全部状态') +
      '<p data-cm-wallet-count role="status">' + data.requests.length + ' 笔申请</p></div><ul class="cm-wallet-request-list">' + rows + '</ul>' +
      '<p data-cm-wallet-empty hidden>没有符合筛选条件的申请。</p>' : '<p class="muted">暂无申请。</p>') + '</section>';
}

function walletPage(ctx, data) {
  if (!isVerified(ctx.user)) return signIn(ctx, 'wallet');
  const e = ctx.escape;
  const options = Object.entries(data.policy.rewardLabels).filter(([id]) => data.policy[id] > 0)
    .map(([id, name]) => [id, name + ' · ' + numberText(data.policy[id]) + ' 币']);
  if (data.policy.buybackCents) options.push(['redeem', '向老师申请兑换']);
  const totals = [
    ['余额', '可用学习币', data.balance, '流水余额扣除兑换预留后可使用的币数。'],
    ['账本', '流水余额', data.ledgerBalance ?? data.balance + data.reserved, '已计入论坛暂存与其他流水变动。'],
    ['论坛', '论坛悬赏暂存', data.heldBounty, '答复被采纳或问题关闭时结算。'],
    ['回购', '兑换预留', data.reserved, '等待处理或线下结算的申请暂占。'],
    ['流通', '可兑换学习币', data.redeemable, '已流通且目前未被占用的学习币。'],
  ];
  return '<section class="card cm-item"><h2>学习币规则</h2><p>注册赠送 200 学习币。学习币仅流通后可找老师兑换，1 币 = 1 元。</p>' +
    '<p>采纳有悬赏的论坛答复后，答题者收到的币计为已流通。注册赠币可以用于悬赏。仅暂存、撤回或退款不会新增可兑换额度。</p>' +
    (['admin','teacher'].includes(ctx.user.role) ? '<a class="btn" href="#/exchanges">处理兑换申请</a>' : '') +
    '</section><section class="cm-wallet-overview" aria-label="学习币余额">' + totals.map(([key, label, value, note], index) =>
    '<article class="card cm-item cm-wallet-total' + (index === 0 ? ' cm-wallet-available' : '') + '" data-cm-wallet-total="' + key +
    '"><h2>' + label + '</h2><p class="cm-wallet-total-amount">' +
    (Number.isFinite(value) ? '<strong>' + numberText(value) + '</strong> 币' : '<strong>—</strong>') +
    '</p><p class="cm-wallet-note">' + note + '</p></article>').join('') +
    '<div class="cm-wallet-bounty"><span>当前单次可悬赏 <strong>' +
    numberText(Math.min(data.balance, walletCoinLimit)) + ' 币</strong></span><a href="#/community?tab=forum&amp;filter=mine">查看我的提问</a></div></section>' +
    '<div class="cm-wallet-layout">' +
    '<section class="card cm-item cm-wallet-application"><h2>申请奖励或兑换</h2>' +
    '<p class="muted">' + (ctx.user.isTest ? '本机测试使用模拟金额。' : '') + '服务奖励由管理员审核，兑换由接单老师核实并登记线下付款。' +
    (data.policy.buybackCents ? '当前兑换单价 ' + walletYuan(data.policy.buybackCents) + ' / 币。' : '兑换暂未开放。') + '</p>' +
    (options.length ? form('/api/wallet/requests', select(e, '申请类型', 'kind', options) +
      '<div data-cm-redeem hidden>' + input(e, '申请回购的币数', 'amount', { type: 'number', min: 1, max: walletCoinLimit, optional: true }) +
      '<div class="cm-wallet-quote" role="status" aria-live="polite"><p>预计回购金额 <strong data-cm-wallet-quote>—</strong></p>' +
      '<p data-cm-wallet-quote-note>填写币数后计算。</p></div></div>' +
      textarea(e, '服务日期、内容或回购备注', 'details', { limit: 1500, optional: true }), submit('提交申请'), { mode: 'wallet-request' }) :
      '<p class="muted">暂时没有开放的申请类型。</p>') + '</section>' + walletLedger(e, data.ledger, ctx.user.isTest) + walletRequests(e, data) + '</div>';
}

function syncWalletRequest(form, data) {
  const redeem = form.elements.kind.value === 'redeem';
  const box = form.querySelector('[data-cm-redeem]');
  const amount = form.elements.amount;
  const limit = Math.min(data.redeemable ?? 0, walletCoinLimit);
  const count = amount.valueAsNumber;
  const valid = redeem && Number.isInteger(count) && count > 0 && count <= limit;
  box.hidden = !redeem;
  amount.disabled = !redeem;
  amount.required = redeem;
  amount.max = Math.max(1, limit);
  form.elements.details.required = !redeem;
  form.elements.details.labels[0].querySelector('span').textContent = redeem ? '回购备注（选填）' : '服务日期、内容和完成情况';
  amount.setCustomValidity(redeem && !limit ? '当前没有可兑换的已流通学习币。' : '');
  box.querySelector('[data-cm-wallet-quote]').textContent = valid ? walletYuan(count * data.policy.buybackCents) : '—';
  const guidance = !limit ? '当前没有可兑换的已流通学习币。' : valid ?
    '提交将预留 ' + numberText(count) + ' 币，预计可用余额为 ' + numberText(data.balance - count) + ' 币。' :
    '请输入 1 至 ' + numberText(limit) + ' 币。';
  box.querySelector('[data-cm-wallet-quote-note]').textContent = guidance;
}

function filterWalletHistory(controls) {
  const panel = controls.closest('section');
  const kind = controls.querySelector('[name="walletKind"]').value;
  const state = controls.querySelector('[name="walletState"]')?.value;
  let total = 0;
  for (const row of panel.querySelectorAll('[data-cm-wallet-entry]')) {
    row.hidden = Boolean((kind && row.dataset.kind !== kind) || (state && row.dataset.requestState !== state));
    if (!row.hidden) total++;
  }
  controls.querySelector('[data-cm-wallet-count]').textContent = total + (state === undefined ? ' 笔流水' : ' 笔申请');
  panel.querySelector('[data-cm-wallet-empty]').hidden = total > 0;
}


const numberFormat = new Intl.NumberFormat('zh-CN');
const numberText = value => numberFormat.format(Number(value) || 0);
const series = [
  ['verified', '完成身份核验', 'registration'], ['assessments', '关卡提交', 'engagement'], ['practice', '完成实训', 'practice'],
];
const durationSeries = [['studySeconds', '线上学习', 'engagement'], ['practiceSeconds', '线下实训', 'practice']];
const minutesText = seconds => (Number(seconds || 0) / 60).toFixed(seconds > 0 && seconds < 60 ? 2 : 1);
const periodName = days => '近 ' + days + ' 天';

function dashboardCaption(title, description, actions = '') {
  return '<div class="cm-workspace-title"><div><h2>' + title + '</h2>' +
    (description ? '<p class="muted">' + description + '</p>' : '') + '</div>' +
    (actions ? '<div class="cm-workspace-actions">' + actions + '</div>' : '') + '</div>';
}

function adminLink(tab, label, params = {}) {
  return '<a class="btn" href="#/admin?' + new URLSearchParams({ tab, ...params }).toString().replaceAll('&', '&amp;') + '">' + label + '</a>';
}

function reportLink(e, text, name) {
  return '<button type="button" class="btn" data-cm-export="' + e(name) + '">' + e(text) + '</button>';
}

function timelineChart(data, e, timed = false) {
  const set = timed ? durationSeries : series;
  const valueText = value => timed ? minutesText(value) : numberText(value);
  const peak = Math.max(timed ? 60 : 1, ...data.flatMap(row => set.map(([key]) => row[key])));
  const labelsFrequency = Math.max(1, Math.ceil(data.length / 7));
  const legend = '<div class="cm-legend">' + set.map(([, label, style]) =>
    '<span><i class="cm-dot cm-' + style + '"></i>' + label + '</span>').join('') + '</div>';
  const graph = '<div class="cm-graph" aria-hidden="true">' + data.map((row, index) =>
    '<div class="cm-day"><div class="cm-bars" title="' + e(row.day + ' · ' + set.map(([key, label]) => label + ' ' +
      valueText(row[key]) + (timed ? ' 分钟' : '')).join('，')) + '">' +
    set.map(([key,,style]) => '<i class="cm-' + style + '" style="height:' +
      (row[key] ? Math.max(3, row[key] / peak * 100) : 0) + '%"></i>').join('') +
    '</div><span>' + (index % labelsFrequency === 0 ? e(row.day.slice(5).replace('-', '/')) : '') + '</span></div>'
  ).join('') + '</div>';
  const table = '<details class="cm-chart-details"><summary>查看逐日数据</summary><div class="cm-table-wrap"><table class="cm-table"><thead><tr><th>北京时间</th>' +
    set.map(([,label]) => '<th scope="col">' + label + (timed ? '（分钟）' : '') + '</th>').join('') +
    '</tr></thead><tbody>' + data.map(row => '<tr><td>' + e(row.day) + '</td>' +
    set.map(([key]) => '<td>' + valueText(row[key]) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></details>';
  return legend + '<div class="cm-graph-frame">' + graph +
    (!data.some(row => set.some(([key]) => row[key] > 0)) ? '<p class="cm-chart-empty">所选时段暂无活动记录</p>' : '') + '</div>' + table;
}

function metricCards(stats, e) {
  const list = [
    ['已核验学生', numberText(stats.studentCount), '身份核验人数', 'people'],
    ['线上学习时长', readableMinutes(stats.studySeconds), numberText(stats.learners) + ' 人有计时记录', 'study'],
    ['学生线下实训时长', readableMinutes(stats.practiceSeconds), numberText(stats.sessions) + ' 笔预约已签退', 'lab'],
    ['论坛有效经验', numberText(stats.effectiveQuestions), '管理员确认的经验条目', 'forum'],
  ];
  return '<div class="cm-metric-grid">' + list.map(([label, value, note, type]) =>
    '<article class="card cm-metric cm-metric-' + type + '"><span class="cm-metric-label">' + label +
    '</span><strong>' + e(value) + '</strong>' + (type === 'forum' ? '<a href="#/admin?tab=community&amp;forumState=effective&amp;focus=forum">查看已认定条目</a>' :
      '<span class="muted">' + note + '</span>') + '</article>').join('') + '</div>';
}

function adminOverview(ctx, data) {
  const e = ctx.escape;
  const { stats, analytics } = data;
  const timed = ctx.params.get('metric') === 'duration';
  const rangeLink = (days, metrics) => '#/admin?tab=overview&amp;days=' + days + (metrics ? '&amp;metric=duration' : '');
  const range = '<div class="cm-chart-toolbar"><nav class="cm-segment" aria-label="统计指标">' +
    '<a href="' + rangeLink(analytics.days, false) + '"' + (!timed ? ' aria-current="page"' : '') + '>活动次数</a>' +
    '<a href="' + rangeLink(analytics.days, true) + '"' + (timed ? ' aria-current="page"' : '') + '>学习与实训时长</a></nav>' +
    '<nav class="cm-segment" aria-label="时间范围">' + [7, 14, 30].map(days =>
    '<a href="' + rangeLink(days, timed) + '"' + (days === analytics.days ? ' aria-current="page"' : '') + '>' +
    periodName(days) + '</a>').join('') + '</nav></div>';

  const pending = '<div class="cm-queue">' + analytics.pending.map(item =>
    '<a class="cm-queue-row" href="' + e(item.href || '#/admin?' + new URLSearchParams({ tab: item.destination, ...(item.filter ? { filter: item.filter } : {}), ...(item.focus ? { focus: item.focus } : {}) }).toString()) +
    '"><span>' + e(item.label) + '</span><strong class="' + (item.count ? 'cm-has-count' : '') + '">' + numberText(item.count) +
    '</strong><span aria-hidden="true">›</span></a>').join('') + '</div>';
  const first = analytics.funnel[0].value;
  const funnel = '<ol class="cm-funnel">' + analytics.funnel.map((step, index) =>
    '<li><div><span>' + e(step.label) + '</span><strong>' + numberText(step.value) + ' 人</strong></div>' +
    '<progress class="cm-progress cm-phase-' + index + '" value="' + step.value + '" max="' + Math.max(first, 1) +
    '" aria-label="' + e(step.label) + '"></progress></li>').join('') + '</ol>';
  const tracks = '<div class="cm-table-wrap"><table class="cm-table"><thead><tr><th scope="col">训练路线</th><th scope="col">学习人数</th>' +
    '<th scope="col">完成路线</th><th scope="col">平均必过进度</th></tr></thead><tbody>' + analytics.tracks.map(track =>
      '<tr><th scope="row"><a href="#/training?track=' + e(encodeURIComponent(track.id)) + '">' + e(track.title) + '</a></th><td>' +
      numberText(track.active) + ' 人</td><td>' + numberText(track.complete) + ' 人</td><td><span class="cm-track-progress">' +
      (track.active ? '<progress class="cm-progress" value="' + track.progress + '" max="100" aria-label="平均必过进度"></progress>' +
      track.progress + '%' : '<span class="muted">暂无学习</span>') + '</span></td></tr>').join('') +
    '</tbody></table></div>';
  const dailyActivity = '<section class="card cm-dashboard-card cm-dashboard-activity"><div class="cm-dashboard-card-head"><h3>平台活动趋势</h3><span class="muted">' +
    (timed ? '分钟' : '计数') + '</span></div>' +
    range + timelineChart(analytics.chart, e, timed) + (timed ?
      '<p class="muted cm-chart-note">线上学习和线下实训时长按北京时间分日。实训笔数计入签退当天。</p>' : '') + '</section>';
  const tasks = '<section class="card cm-dashboard-card cm-dashboard-tasks"><div class="cm-dashboard-card-head"><h3>待办工作</h3><span class="muted">实时</span></div>' +
    pending + '</section>';
  const trackCard = '<section class="card cm-dashboard-card cm-dashboard-tracks"><div class="cm-dashboard-card-head"><h3>赛道学习表现</h3>' +
    adminLink('people', '查看学生与队伍') + '</div>' + tracks +
    '<p class="muted cm-chart-note">按路线学习、专属关卡或组队记录统计。' +
    (analytics.learnersWithoutRoute ? '另有 ' + numberText(analytics.learnersWithoutRoute) + ' 名学生已有学习记录，暂未归属具体路线。' : '') + '</p></section>';
  const conversion = '<section class="card cm-dashboard-card cm-dashboard-conversion"><div class="cm-dashboard-card-head"><h3>学习转化</h3>' +
    '<span class="muted">累计人数</span></div>' + funnel + '<p class="muted cm-chart-note">同一学生按已完成阶段累计计入。</p></section>';
  return dashboardCaption('运营概览', '累计指标与实时待办 · 日趋势按北京时间统计', reportLink(e, '导出统计 CSV', 'overview')) +
    metricCards(stats, e) + renderOperationsReadiness(data.readiness, e, date) +
    '<div class="cm-overview-grid"><div class="cm-overview-column">' + dailyActivity + trackCard +
    '</div><aside class="cm-overview-column">' + tasks + conversion + '</aside></div>';
}

function searchTerms(ctx, key) { return (ctx.params.get(key) || '').trim().slice(0, 120); }
function matchesText(needle, ...values) {
  return !needle || values.flat(Infinity).filter(value => value != null).some(value =>
    String(value).toLocaleLowerCase().includes(needle.toLocaleLowerCase()));
}
function pageNavigation(page, max, ctx, view, tab) {
  const link = (to, label) => {
    const params = new URLSearchParams(ctx.params);
    params.set('tab', tab);
    params.set('page', to);
    return '<a class="btn" href="#/' + view + '?' + ctx.escape(params.toString()) + '">' + label + '</a>';
  };
  return max > 1 ? '<nav class="cm-pagination" aria-label="分页">' + (page > 1 ? link(page - 1, '上一页') : '') +
    '<span>第 ' + page + ' / ' + max + ' 页</span>' + (page < max ? link(page + 1, '下一页') : '') + '</nav>' : '';
}
function paged(items, ctx, view, tab, size = 12) {
  const max = Math.max(1, Math.ceil(items.length / size));
  const requested = Number(ctx.params.get('page'));
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(max, requested) : 1;
  return { items: items.slice((page - 1) * size, page * size), pagination: pageNavigation(page, max, ctx, view, tab) };
}
function filterBar(fields, result) {
  return '<form class="card cm-filter-bar" data-cm-filter>' + fields + '<button type="submit" class="btn btn-primary">筛选</button></form>' +
    '<p class="cm-filter-result" aria-live="polite">共 ' + numberText(result) + ' 条记录</p>';
}

function adminPeople(ctx, data) {
  const e = ctx.escape;
  const term = searchTerms(ctx, 'q');
  const subset = ctx.params.get('filter') || 'students';
  const roleLabel = { student: '已核验学生', teacher: '教师', admin: '管理员' };
  const allUsers = data.users.filter(user => (subset === 'all' || (subset === 'staff' ? ['admin', 'teacher'].includes(user.role) : user.role === 'student')) &&
    matchesText(term, user.name, user.email, user.student_id, user.college));
  const result = paged(allUsers, ctx, 'admin', 'people');
  const lessons = new Map(data.lessons.map(lesson => [lesson.id, lesson]));
  const userById = new Map(data.users.map(user => [user.id, user]));
  const trackById = new Map(data.tracks.map(track => [track.id, track]));
  const matchingTeams = data.teams.filter(team => matchesText(term, team.title, trackById.get(team.track_id)?.title, team.memberIds.map(id => userById.get(id)?.name)));
  return dashboardCaption('人员与队伍', '按账号查询通关、实训、考试与学习币记录', adminLink('settings', '管理员账户配置')) +
    '<section class="card cm-people-exports" aria-labelledby="cm-people-export-title">' +
    '<div><h3 id="cm-people-export-title">导出进度 CSV</h3><p class="muted">导出范围为全部学生或队伍，独立于本页筛选。' +
    '队伍时长为当前成员在平台累计的学习与实训时长之和。</p></div>' +
    '<div class="cm-people-export-actions"><a class="btn" download href="/api/admin/progress-report?scope=students">下载全部学生 CSV</a>' +
    '<a class="btn" download href="/api/admin/progress-report?scope=teams">下载全部队伍 CSV</a></div></section>' +
    filterBar(input(e, '姓名、学号、邮箱或学院', 'q', { value: term, optional: true }) +
      select(e, '账户范围', 'filter', [['students', '学生'], ['staff', '教师与管理员'], ['all', '全部账户']], subset), allUsers.length) +
    '<div class="cm-people-layout"><section><h3 class="cm-section-subtitle">人员记录</h3><div class="cm-stack">' +
    (result.items.length ? result.items.map(user => {
      const passed = user.progress.filter(item => item.status === 'passed').length;
      const time = user.progress.reduce((sum, item) => sum + Number(item.seconds || 0), 0);
      const fieldProofs = user.routeLessonProofs
        ? Object.entries(user.routeLessonProofs).flatMap(([trackId, states]) =>
          Object.entries(states).filter(([, state]) => state.status).map(([lessonId, state]) => ({ trackId, lessonId, state })))
        : Object.entries(user.routeProofs || {}).map(([trackId, state]) => ({ trackId, lessonId: 'hardware-video', state }));
      return '<details class="card cm-item cm-person"><summary><span class="cm-person-avatar" aria-hidden="true">' +
        e(String(user.name || '学').slice(0, 1)) + '</span><span class="cm-person-identity"><strong>' + e(user.name || user.email) +
        '</strong><small>' + e(user.college || '学院待填写') + '</small></span><span class="cm-person-count">已通过 ' + numberText(passed) +
        ' 项</span><span class="cm-chevron" aria-hidden="true">⌄</span></summary><div class="cm-person-detail"><p class="muted">' +
        e([user.email.endsWith('.invalid') ? '本机测试身份' : user.email, user.student_id, roleLabel[user.role]].filter(Boolean).join(' · ')) +
        '</p><p>累计学习 ' + readableMinutes(time) + ' · 线下实训 ' + readableMinutes(user.practice?.seconds) +
        '（' + numberText(user.practice?.count || 0) + ' 次签退）</p>' +
        '<p>考试已交卷 ' + numberText(user.exams?.submitted || 0) + ' 场 · 已发布成绩 ' +
        numberText(user.exams?.released || 0) + ' 场 · 学习币余额 ' + numberText(user.balance || 0) + ' 币</p>' +
        (user.progress.length ? '<dl class="cm-dl">' + user.progress.map(item => '<div><dt>' +
          e(lessons.get(item.lesson_id)?.title || item.lesson_id) + '</dt><dd>' + e(readState(item.status)) + ' · ' +
          readableMinutes(item.seconds) + '</dd></div>').join('') + '</dl>' : '<p class="muted">暂无训练记录。</p>') +
        (fieldProofs.length ? '<details class="cm-person-criteria"><summary>各机型实操验收</summary><dl class="cm-dl">' +
          fieldProofs.map(({ trackId, lessonId, state }) => '<div><dt>' +
            e((trackById.get(trackId)?.title || trackId) + ' · ' + (lessons.get(lessonId)?.title || lessonId)) + '</dt><dd>' +
            e(state.status === 'started' ? '待提交对应机型凭证' : readState(state.status)) + '</dd></div>').join('') + '</dl></details>' : '') +
        '</div></details>';
    }).join('') : empty('没有符合筛选条件的账户。')) + '</div>' + result.pagination + '</section>' +
    '<section><h3 class="cm-section-subtitle">队伍通关进度</h3><div class="cm-stack">' +
    (matchingTeams.length ? matchingTeams.map(team => {
      const competition = trackById.get(team.track_id);
      const required = [...new Set([...(competition?.teamEligible ? ['safety'] : []), ...(competition?.requiredLessons || competition?.lessons || []), ...(competition?.prerequisites || [])])];
      const people = team.memberIds.map(id => userById.get(id)).filter(Boolean);
      const status = (person, id) => {
        const scoped = person.routeLessonProofs?.[team.track_id]?.[id] ||
          (id === 'hardware-video' && person.routeProofs?.[team.track_id]);
        return scoped ? scoped.status : person.progress.find(item => item.lesson_id === id)?.status;
      };
      const outcomes = required.map(id => {
        const states = people.map(member => status(member, id));
        return '<tr><th scope="row">' + e(lessons.get(id)?.title || id) + '</th><td>' + states.filter(state => state === 'passed').length +
          '</td><td>' + states.filter(state => state === 'pending').length + '</td></tr>';
      }).join('');
      return '<article class="card cm-item cm-team-progress"><div class="cm-row"><h3>' + e(team.title) + '</h3>' +
        pill(competition?.title || '赛道', e) + '</div><p class="muted">' + numberText(people.length) + ' 名队员 · ' +
        numberText(required.length) + ' 个必过关卡' + (team.status === 'disbanded' ? ' · 已解散' : team.status === 'closed' ? ' · 已关闭招募' : '') +
        '</p><dl class="cm-dl">' + people.map(person => '<div><dt>' + e(person.name) + '</dt><dd>' +
        required.filter(id => status(person, id) === 'passed').length + ' / ' + required.length + '</dd></div>').join('') +
        '</dl>' + (outcomes ? '<details class="cm-person-criteria"><summary>查看各关人数</summary><div class="cm-table-wrap"><table class="cm-table">' +
          '<thead><tr><th scope="col">关卡</th><th scope="col">已通过</th><th scope="col">待审核</th></tr></thead><tbody>' + outcomes +
          '</tbody></table></div></details>' : '') + '</article>';
    }).join('') : empty('暂无符合条件的参赛队伍。')) + '</div></section></div>';
}

function reviewTimeline(entries, e) {
  if (!entries.length) return '<p class="muted">尚无教师审核记录。</p>';
  return '<details class="cm-item"><summary><strong>审核轨迹 · ' + entries.length + ' 次</strong></summary><ol class="cm-stack">' +
    entries.map(entry => {
      const archive = entry.archived ? '教学归档' : entry.previousArchived ? '移出教学归档' : '';
      const transition = entry.previousStatus ? readState(entry.previousStatus) + ' → ' + readState(entry.status) : readState(entry.status);
      return '<li class="cm-item"><strong>' + e(transition) + '</strong>' + (archive ? pill(archive, e) : '') +
        (entry.legacy ? pill('既有审核', e) : '') + '<p class="muted">' + date(entry.reviewedAt) +
        (entry.reviewerName ? ' · ' + e(entry.reviewerName) : '') + '</p>' +
        (entry.feedback ? '<p class="cm-pre">' + e(entry.feedback) + '</p>' : '') +
        (entry.gradingVersion ? '<p class="muted">验收版本 ' + e(entry.gradingVersion) + '</p>' : '') +
        (entry.rubric.length ? '<p class="muted">确认 ' + entry.checks.length + ' / ' + entry.rubric.length + ' 项</p>' : '') +
        (entry.unchecked.length ? '<div class="cm-field-note" data-cm-retest><strong>未确认的验收项</strong><ul>' +
          entry.unchecked.map(point => '<li>' + e(point) + '</li>').join('') + '</ul></div>' : '') + '</li>';
    }).join('') + '</ol></details>';
}

function operationReview(record, e) {
  const details = record.station?.details || {};
  const parameters = record.lessonId === 'ssh' ? [
    ['课程主机', details.host], ['端口', details.port], ['练习账号标识', details.accountAlias],
    ['练习文件相对路径', details.practicePath], ['主机指纹', details.hostFingerprint],
  ] : [
    ['课程网络配置', details.profileName], ['授权核验页', details.targetUrl], ['接入后页面文字', details.expectedVisible],
  ];
  const values = [
    ['训练环境', record.stationLabel], ['分配编号', record.assignmentId], ['环境版本', record.stationRevision],
    ['分配时间', record.assignedAt && date(record.assignedAt)], ['有效期至', record.expiresAt && date(record.expiresAt)],
    ['凭证要求', record.receiptRequired ? '操作记录与签名回执' : '操作记录'],
    ['签名回执', record.receiptVerified ? '已核验' : '未核验'],
    ['回执签发时间', record.receiptEvidence?.issuedAt && date(record.receiptEvidence.issuedAt)],
    ['回执观测 SHA-256', record.receiptEvidence?.observedSha256], ...parameters,
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  return '<details class="cm-review-operation" data-cm-operation-review><summary>本次训练环境与回执</summary><dl class="cm-dl">' +
    values.map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl></details>';
}

function fieldReviewEvidence(field, lessonId, e) {
  if (!field) return '';
  const values = [
    ['预约编号', field.bookingId], ['实训设备', [field.model, field.assetId].filter(Boolean).join(' · ')],
    ['关联签到', field.checkedInAt && date(field.checkedInAt)], ['关联签退', field.checkedOutAt && date(field.checkedOutAt)],
    ['放行记录编号', field.releaseId], ['包 SHA-256', field.packageSha256],
  ].filter(([, value]) => value);
  const release = field.releaseId && /^[a-f0-9]{64}$/.test(field.packageSha256) ? '#/field?' + new URLSearchParams({
    lessonId, packageSha256: field.packageSha256, record: field.releaseId
  }) : '';
  return '<details class="cm-review-operation" data-cm-field-review-evidence><summary>关联预约与放行记录</summary>' +
    '<p class="muted">以下为提交时关联的实训凭证。</p><dl class="cm-dl">' + values.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl>' + (release ?
      '<a class="btn" target="_blank" rel="noopener" href="' + e(release) + '">查看放行原件（新标签页）</a>' : '') + '</details>';
}

function adminReviews(ctx, data) {
  const e = ctx.escape;
  const term = searchTerms(ctx, 'q');
  const filter = ctx.params.get('filter') || 'pending';
  const kind = ctx.params.get('kind') || '';
  const lessonById = new Map(data.lessons.map(lesson => [lesson.id, lesson]));
  const reviewItems = data.reviews.filter(item => ['video', 'operation'].includes(item.kind));
  const evidenceType = item => item.kind === 'operation' ? 'operation' : item.field || item.fieldRequired ? 'field-video' : 'practice-video';
  const evidenceLabels = { 'field-video': '实机视频', 'practice-video': '录屏或实操视频', operation: '操作凭证' };
  const count = state => state === 'archived' ? reviewItems.filter(item => item.archived).length : reviewItems.filter(item => item.status === state).length;
  const selections = [['pending', '待审'], ['passed', '已通过'], ['rejected', '已退回'], ['archived', '教学归档'], ['all', '全部']];
  const reviews = reviewItems.filter(item => (filter === 'all' || (filter === 'archived' ? item.archived : item.status === filter)) &&
    (!kind || evidenceType(item) === kind || (kind === 'video' && item.kind === 'video')) &&
    matchesText(term, item.name, item.student_id, item.file_name, lessonById.get(item.lesson_id)?.title, item.reviewer_name));
  const page = paged(reviews, ctx, 'admin', 'reviews', 10);
  const statusTabs = '<nav class="cm-segment" aria-label="审核状态">' + selections.map(([key, label]) =>
    '<a href="#/admin?' + e(new URLSearchParams({ tab: 'reviews', filter: key, ...(kind ? { kind } : {}), ...(term ? { q: term } : {}) }).toString()) +
    '"' + (filter === key ? ' aria-current="page"' : '') + '>' + label + ' <small>' +
    numberText(key === 'all' ? reviewItems.length : count(key)) + '</small></a>').join('') + '</nav>';
  return dashboardCaption('验收工作台', '普通视频保留 ' + data.preferences.videoRetentionDays + ' 天。课程和团队备赛的待审视频保留到审核完成。',
    ctx.user?.role === 'admin' ? '<a class="btn" href="#/admin?tab=settings&amp;focus=video-retention">视频保留与清理记录</a>' +
      act(e, '清理到期视频', '/api/admin/videos/purge', '清理到期普通视频？待审视频、教学归档、审核和通关记录会保留。') : '') +
    statusTabs + filterBar(input(e, '查找学号、关卡或文件名', 'q', { value: term, optional: true }) +
      '<input type="hidden" name="filter" value="' + e(filter) + '">' +
      select(e, '凭证形式', 'kind', [['video', '全部视频'], ...Object.entries(evidenceLabels)], kind, '全部凭证'), reviews.length) +
    '<div class="cm-stack">' + (page.items.length ? page.items.map(item => {
      const lesson = lessonById.get(item.lesson_id);
      const rubric = item.rubric_snapshot ? JSON.parse(item.rubric_snapshot) : Array.isArray(lesson?.rubric) ? lesson.rubric : [];
      const confirmed = new Set(JSON.parse(item.rubric_checks || '[]'));
      const checklist = rubric.length ? '<fieldset class="cm-review-checklist"><legend>逐项确认验收标准</legend>' +
        rubric.map((point, index) => checkbox(e, point, 'checks', confirmed.has(index), String(index))).join('') +
        '<p class="muted" data-cm-review-count role="status"></p></fieldset>' : '';
      const hasVideo = item.kind === 'video' && item.hasVideo;
      const missingVideo = item.kind === 'video' && !hasVideo && !item.deleted_at;
      const reviewHold = hasVideo && !item.archived && (item.status === 'pending' ? '等待课程验收，暂缓清理' : item.heldForTeamReview ? '等待备赛审核，暂缓清理' : '');
      const deadline = hasVideo && !item.archived && !reviewHold ? new Date(Date.parse(item.created_at) + data.preferences.videoRetentionDays * 86400000).toISOString() : '';
      const src = '/api/admin/video/' + e(item.id);
      const evidence = hasVideo ? '<section class="cm-review-evidence"><h3>提交的视频</h3><video controls preload="none" playsinline src="' +
        src + '?play=1" aria-label="' + e(item.file_name) + '"></video><div class="cm-row"><span class="muted">' + e(item.file_name) +
        '</span><a class="btn" href="' + src + '">下载原视频</a></div></section>' :
        item.kind !== 'video' && item.answer ? '<section class="cm-review-evidence"><h3>提交记录</h3><pre class="cm-answer cm-pre">' + e(item.answer) + '</pre></section>' :
        '<div class="cm-field-note">' + (item.deleted_at ? (item.retentionOutcome === 'already_missing' ?
          '到期检查时原件已缺失。验收记录仍然可查。' : '视频已达到保留期限。验收记录仍然可查。') :
          missingVideo ? '视频原件当前不可读取。' : '当前暂无可预览的凭证。') + '</div>';
      const replayNotes = item.kind === 'video' && item.answer ? '<section class="cm-review-evidence"><h3>复跑说明</h3><pre class="cm-answer cm-pre">' + e(item.answer) + '</pre></section>' : '';
      const history = item.reviewHistory || [];
      const reviewUrl = '/api/admin/reviews/' + e(item.id);
      const reviewVersion = '<input type="hidden" name="expectedReviewId" value="' + e(history[0]?.id || '') + '">';
      const controls = missingVideo && item.status === 'pending' ? form(reviewUrl, reviewVersion +
        '<input type="hidden" name="status" value="rejected">' +
        textarea(e, '重传要求', 'feedback', { limit: 2000 }) +
        '<p class="muted" data-cm-retest-hint hidden>说明哪个视频需要重传，以及应在视频中保留的关卡证据。</p>',
        submit('退回并要求重传'), { mode: 'review' }) :
        !item.deleted_at && (item.kind === 'operation' || hasVideo) ? form(reviewUrl, reviewVersion +
        select(e, '审核结论', 'status', [['', '选择结果'], ['passed', '通过'], ['rejected', '退回']], item.status) +
        checklist + textarea(e, '审核意见', 'feedback', { value: item.reviewed_at ? item.feedback : '', optional: true, limit: 2000 }) +
        '<p class="muted" data-cm-retest-hint hidden>请写明需要重测的项目及判断标准。未确认的量表项会随退回记录保留。</p>' +
        (hasVideo ? checkbox(e, '收入教学成果归档', 'archived', Boolean(item.archived)) : ''), submit('保存审核'), { mode: 'review' }) : '';
      return '<details class="card cm-item cm-review-card" data-cm-review="' + e(item.id) + '"' + attr(activeTabs.get('openReview') === item.id) +
        '><summary><span class="cm-discussion-title"><strong>' + e(lesson?.title || item.lesson_id) + '</strong>' +
        '<span aria-hidden="true" class="cm-chevron">⌄</span></span><span class="cm-meta">' +
        '<span class="cm-tag ' + (item.status === 'pending' ? 'cm-tag-amber' : item.status === 'passed' ? 'cm-tag-green' : 'cm-tag-neutral') +
        '">' + e(readState(item.status)) + '</span>' + pill(evidenceLabels[evidenceType(item)], e) +
        (evidenceType(item) === 'field-video' && !item.field ? pill('未关联预约', e) : '') +
        (item.archived ? pill('教学成果归档', e) : item.deleted_at ? pill({ removed:'到期已清理', already_missing:'到期检查时原件缺失' }[item.retentionOutcome] || '到期清理已登记', e) : '') +
        (missingVideo ? pill('视频原件不可用', e) : '') +
        '<span class="muted">' + e(item.name) + ' · ' + e(item.student_id) + '</span></span></summary>' +
        '<p class="muted">提交于 ' + date(item.created_at) + (reviewHold ? ' · ' + reviewHold : deadline ? ' · 到期日 ' + date(deadline) : '') +
        (item.deleted_at ? ' · 清理登记于 ' + date(item.deleted_at) : '') +
        (item.reviewed_at ? ' · 审核于 ' + date(item.reviewed_at) + (item.reviewer_name ? ' · ' + e(item.reviewer_name) : '') : '') + '</p>' +
        (item.grading_version ? '<p class="muted">验收版本 ' + e(item.grading_version) + '</p>' : '') +
        fieldReviewEvidence(item.field, item.lesson_id, e) +
        '<div class="cm-review-grid"><div>' + evidence + replayNotes + (item.operation ? operationReview(item.operation, e) : '') + '</div>' +
        '<section class="cm-review-side"><h3>验收依据与结论</h3>' +
        (lesson?.deliverable ? '<p class="cm-pre">' + e(lesson.deliverable) + '</p>' : '') +
        (item.feedback && !controls && !history.length ? '<p class="cm-pre">' + e(item.feedback) + '</p>' : '') +
        controls + reviewTimeline(history, e) + '</section></div></details>';
    }).join('') : empty(filter === 'pending' ? '当前没有符合条件的待审凭证。' : '没有符合此筛选条件的提交记录。')) +
    '</div>' + page.pagination;
}

function automaticChecks(items, e) {
  if (!items.length) return '<p class="muted">未保存逐项评测结果。</p>';
  return '<ul class="cm-auto-checks">' + items.map((check, index) => {
    const result = check.passed ?? check.correct ?? ({ passed: true, rejected: false })[check.status];
    const label = check.status === 'missing' ? '未作答' : result === true ? '通过' : result === false ? '未通过' : '已记录';
    const tone = result === true ? 'green' : result === false || check.status === 'missing' ? 'amber' : 'neutral';
    const message = check.feedback || check.message;
    return '<li><div class="cm-row"><strong>' + e(check.title || check.id || ('检查项 ' + (index + 1))) +
      '</strong><span class="cm-tag cm-tag-' + tone + '">' + label + '</span></div>' +
      (message ? '<p class="cm-pre">' + e(message) + '</p>' : '') + '</li>';
  }).join('') + '</ul>';
}

function automaticExecution(execution, e) {
  if (!execution) return '<p class="muted">未保存执行环境。</p>';
  const backends = { 'python-wasm': 'Python WebAssembly', wasm: 'Python WebAssembly', docker: 'Docker', 'ros1-container': 'ROS 1 Noetic 隔离容器', 'bash-container': 'GNU/Linux Bash 隔离容器' };
  const fields = [
    ['评测后端', backends[execution.backend] || execution.backend],
    ['Python 版本', execution.pythonVersion], ['运行时版本', execution.engineVersion],
    ['容器镜像', execution.image], ['镜像 ID', execution.imageId],
    ['组件 SHA-256', execution.artifactSha256], ['预编译产物 SHA-256', execution.nativeSha256],
    ['评测程序 SHA-256', execution.workerSha256], ['进程限制程序 SHA-256', execution.jobSha256],
    ['评测程序上下文 SHA-256', execution.contextSha256],
  ].filter(([, value]) => value);
  if (!fields.length) return '<p class="muted">未保存执行环境。</p>';
  return '<dl class="cm-dl cm-auto-execution">' + fields.map(([name, value]) =>
    '<div><dt>' + name + '</dt><dd><code>' + e(value) + '</code></dd></div>').join('') + '</dl>';
}

const autoAttemptFilters = ['lessonId', 'q', 'status', 'page'];

function autoAttemptQuery(params) {
  return new URLSearchParams(autoAttemptFilters.flatMap(key => params.get(key) ? [[key, params.get(key)]] : []));
}

function autoAttemptLink(ctx, label, id) {
  const params = new URLSearchParams([['tab', 'auto-attempts'], ...autoAttemptQuery(ctx.params)]);
  if (id) params.set('attempt', id);
  return '<a class="btn" href="' + ctx.escape('#/admin?' + params) + '">' + label + '</a>';
}

function autoAttemptCard(ctx, item, exact = false) {
  const e = ctx.escape;
  const passed = item.status === 'passed';
  const result = passed ? '通过' : item.status === 'rejected' ? '未通过' : readState(item.status);
  return '<details class="card cm-item cm-review-card cm-auto-attempt" data-cm-auto-attempt="' + e(item.id) + '"' + attr(exact) + '><summary>' +
    '<span class="cm-discussion-title"><strong>' + e(item.lessonTitle || item.lessonId) +
    '</strong><span aria-hidden="true" class="cm-chevron">⌄</span></span><span class="cm-meta">' +
    '<span class="cm-tag cm-tag-' + (passed ? 'green' : 'neutral') + '">' + e(result) + '</span>' +
    '<span class="muted">' + e(item.studentName || '未登记姓名') + (item.studentId ? ' · ' + e(item.studentId) : '') +
    ' · ' + date(item.createdAt) + '</span></span></summary>' +
    '<p class="muted">' + (item.gradingVersion ? '验收版本 ' + e(item.gradingVersion) : '既有记录 · 未保存验收版本') + '</p>' +
    (item.feedback ? '<p class="cm-pre">' + e(item.feedback) + '</p>' : '') +
    '<div class="cm-review-grid"><section class="cm-review-evidence"><h3>逐项评测结果</h3>' +
    automaticChecks(item.checks || [], e) + '</section><section class="cm-review-side"><h3>执行环境</h3>' +
    automaticExecution(item.execution, e) + '</section></div>' +
    '<section class="cm-auto-source"><div class="cm-actions"><button type="button" class="btn" data-cm-auto-answer="' + e(item.id) + '"' +
    (exact ? ' hidden' : '') + '>查看原始提交</button>' + (exact ? '' : autoAttemptLink(ctx, '本次评测链接', item.id)) + '</div>' +
    '<p class="muted" data-cm-auto-answer-note role="status" hidden></p><h3 data-cm-auto-answer-heading hidden>原始提交</h3>' +
    '<pre data-cm-auto-answer-text tabindex="0" aria-label="原始提交内容" hidden></pre>' +
    '<details class="cm-auto-rule" data-cm-auto-rule hidden><summary>当时验收依据</summary>' +
    '<p class="muted" data-cm-auto-rule-info></p><p class="cm-pre" data-cm-auto-rule-prompt hidden></p>' +
    '<pre data-cm-auto-rule-text tabindex="0" aria-label="该次提交适用的验收规则" hidden></pre></details></section></details>';
}

function adminAutoAttempts(ctx, data) {
  if (Object.hasOwn(data, 'detail')) {
    return dashboardCaption('本次自动评测', '查看这次提交、逐项结果和当时验收依据。', autoAttemptLink(ctx, '返回评测列表')) +
      (data.detail ? autoAttemptCard(ctx, data.detail.item, true) :
        '<p class="empty" tabindex="-1" data-cm-auto-missing>找不到该自动评测记录。</p>');
  }
  const e = ctx.escape;
  const status = ctx.params.get('status') || '';
  const lessonId = ctx.params.get('lessonId') || '';
  const filters = filterBar(
    input(e, '查找姓名或学号', 'q', { value: searchTerms(ctx, 'q'), optional: true, limit: 80 }) +
    select(e, '关卡', 'lessonId', data.lessons.map(lesson => [lesson.id, lesson.title]), lessonId, '全部关卡') +
    select(e, '评测结果', 'status', [['passed', '通过'], ['rejected', '未通过']], status, '全部结果'),
    data.total);
  const rows = data.items.length ? '<div class="cm-stack">' + data.items.map(item => autoAttemptCard(ctx, item)).join('') +
    '</div>' : empty('没有符合筛选条件的自动评测记录。');
  return dashboardCaption('自动评测记录', '按关卡、学生和结果筛选提交，核对验收版本、执行环境和逐项结果。') +
    filters + rows + pageNavigation(data.page, data.pages, ctx, 'admin', 'auto-attempts');
}

function competitionAwardPanel(ctx, data) {
  const e = ctx.escape;
  const awards = data.awards || [];
  const current = awards.find(item => item.id === activeTabs.get('editAward'));
  const latestYear = new Date(Date.now() + 8 * 3600_000).getUTCFullYear();
  const actionLabels = { draft: '保存草稿', published: '发布', updated: '更新', unpublished: '撤回至草稿' };
  const rows = awards.map((item) => {
    const change = data.awardChanges?.[item.id];
    return '<div class="cm-line"><div class="cm-row"><div><h3>' + e(item.title) + '</h3><p class="muted">' +
      e([item.year, item.competition, item.team, item.level].filter(Boolean).join(' · ')) + '</p></div>' +
      pill(item.published === false ? '草稿' : '已发布', e) + '</div>' +
      (change ? '<p class="muted">最近操作 · ' + e(date(change.created_at)) + ' · ' + e(change.actor) + ' · ' +
        e(actionLabels[change.action] || change.action) + '</p>' : '') +
      '<button type="button" class="btn" data-cm-edit-award="' + e(item.id) + '">编辑成果</button></div>';
  }).join('') || empty('暂无竞赛成果。');
  const formFields = (current ? '<input type="hidden" name="id" value="' + e(current.id) + '">' : '') +
    '<input type="hidden" data-cm-award-source-original value="' + e(current?.organizerUrl || '') + '">' +
    input(e, '成果标题', 'title', { value: current?.title, limit: 120 }) +
    '<div class="cm-pref-grid">' + input(e, '获奖年份', 'year', { value: current?.year || latestYear, type: 'number', min: 1900, max: latestYear }) +
    input(e, '奖项等级', 'level', { value: current?.level, limit: 100, optional: true }) + '</div>' +
    input(e, '赛事名称', 'competition', { value: current?.competition, limit: 150, optional: true }) +
    input(e, '获奖队伍', 'team', { value: Array.isArray(current?.team) ? current.team.join('、') : current?.team, limit: 180, optional: true }) +
    textarea(e, '代表作品', 'work', { value: current?.work, limit: 2000, optional: true }) +
    select(e, '关联赛道', 'track', trackChoices({ tracks: data.tracks }), current?.track, '无关联赛道') +
    input(e, '赛事报道或公开佐证链接（HTTPS）', 'sourceUrl', { value: current?.sourceUrl, limit: 600, type: 'url', optional: true }) +
    input(e, '组委会公示链接（HTTPS）', 'organizerUrl', { value: current?.organizerUrl, limit: 600, type: 'url', optional: true }) +
    textarea(e, '组委会公示可核对范围', 'organizerScope', { value: current?.organizerScope, limit: 300, optional: true, rows: 2 }) +
    '<p class="cm-field-note" data-cm-award-source-review role="status" hidden>公示链接已更换。请根据这份公示重新填写可核对范围。</p>' +
    textarea(e, '可公开的来源说明', 'source', { value: current?.source, limit: 600, optional: true, rows: 2 }) +
    '<p class="muted">发布须填写赛事、奖项、队伍、代表作品，以及 HTTPS 佐证链接或可公开的来源说明。</p>' +
    (current?.photo ? '<p class="muted">现场照片对应记录中的获奖年份、赛事和队伍。上述信息变更后，前台将暂停展示这张照片。</p>' : '') +
    checkbox(e, '发布到首页和竞赛成果页', 'published', Boolean(current && current.published !== false));
  return '<section class="card cm-item"><div class="cm-row"><div><h2>竞赛成果与代表作品</h2><p class="muted">登记历届获奖结果和参赛作品。</p></div>' +
    '<div class="cm-actions"><a class="btn" href="#/awards">查看前台成果</a><button type="button" class="btn" data-cm-edit-award="">新增成果</button></div></div>' +
    '<details' + attr(activeTabs.has('editAward')) + '><summary>管理 ' + e(awards.length) + ' 条成果</summary>' +
    '<div class="cm-split"><div class="cm-stack">' + rows + '</div><section><h3>' + (current ? '编辑成果' : '新增成果') + '</h3>' +
    form('/api/admin/awards', formFields, submit('保存成果'), { mode: 'award' }) + '</section></div></details></section>';
}

function trackStep(e, section, item, required = false) {
  const control = (action, label) => '<button type="button" class="btn" data-cm-track-step-action="' + action +
    '" aria-label="' + e(label + ' ' + item.title) + '">' + label + '</button>';
  return '<li data-cm-track-step><input type="hidden" name="' + section + '" value="' + e(item.id) + '">' +
    '<div><strong data-cm-track-step-title>' + e(item.title) + '</strong><div class="cm-track-step-actions">' +
    (section === 'lessons' ? checkbox(e, '必过', 'requiredLessons', required, item.id) : '') +
    control('up', '上移') + control('down', '下移') + control('remove', '移除') + '</div></div></li>';
}

function trackSequence(e, data, section, title, selectedIds, required) {
  const byId = new Map(data.lessons.map(item => [item.id, item]));
  const active = new Set(selectedIds);
  const rows = selectedIds.map(id => trackStep(e, section, byId.get(id) || { id, title: id }, required.has(id))).join('');
  return '<fieldset class="cm-track-sequence" data-cm-track-sequence="' + section + '"><legend>' + title + '</legend>' +
    '<ol class="cm-track-steps" data-cm-track-steps>' + rows + '</ol><p class="muted" data-cm-track-empty' +
    (rows ? ' hidden' : '') + '>尚未添加关卡。</p><div class="cm-track-add">' +
    field('选择要添加的关卡', '<select data-cm-track-select><option value="">请选择</option>' + data.lessons.map(item =>
      '<option value="' + e(item.id) + '"' + disabled(active.has(item.id)) + '>' + e(item.title) + '</option>').join('') + '</select>') +
    '<button type="button" class="btn" data-cm-track-step-action="add" disabled>添加</button></div>' +
    '<p class="cm-track-sequence-status muted" role="status" data-cm-track-status hidden></p></fieldset>';
}

function refreshTrackSequence(sequence) {
  const steps = [...sequence.querySelectorAll('[data-cm-track-step]')];
  steps.forEach((row, index) => {
    row.querySelector('[data-cm-track-step-action="up"]').disabled = index === 0;
    row.querySelector('[data-cm-track-step-action="down"]').disabled = index === steps.length - 1;
  });
  const used = new Set(steps.map(row => row.querySelector('input[type="hidden"]').value));
  const choices = sequence.querySelector('[data-cm-track-select]');
  for (const option of choices.options) option.disabled = used.has(option.value);
  if (used.has(choices.value)) choices.value = '';
  sequence.querySelector('[data-cm-track-step-action="add"]').disabled = !choices.value;
  sequence.querySelector('[data-cm-track-empty]').hidden = steps.length > 0;
}

function changeTrackSequence(button, data, e) {
  const sequence = button.closest('[data-cm-track-sequence]');
  const action = button.dataset.cmTrackStepAction;
  const choices = sequence.querySelector('[data-cm-track-select]');
  let row = button.closest('[data-cm-track-step]');
  let status;
  if (action === 'add') {
    const item = data.lessons.find(item => item.id === choices.value);
    if (!item || choices.selectedOptions[0]?.disabled) return;
    const list = sequence.querySelector('[data-cm-track-steps]');
    list.insertAdjacentHTML('beforeend', trackStep(e, sequence.dataset.cmTrackSequence, item, true));
    row = list.lastElementChild;
    status = '已添加' + item.title;
  } else {
    const title = row.querySelector('[data-cm-track-step-title]').textContent;
    if (action === 'up') row.previousElementSibling?.before(row);
    if (action === 'down') row.nextElementSibling?.after(row);
    if (action === 'remove') row.remove();
    status = action === 'remove' ? '已移除' + title : title + '已调整至第 ' +
      (Array.from(row.parentNode.children).indexOf(row) + 1) + ' 项';
  }
  refreshTrackSequence(sequence);
  const note = sequence.querySelector('[data-cm-track-status]');
  note.hidden = false;
  note.textContent = status;
  if (action === 'add' || action === 'remove') choices.focus();
  else (button.disabled ? row.querySelector('[data-cm-track-step-action]:not([disabled])') : button)?.focus();
}

function adminPublish(ctx, data) {
  const e = ctx.escape;
  const edit = activeTabs.get('editTrack');
  const current = edit ? data.tracks.find(item => item.id === edit) : null;
  const required = new Set(current?.requiredLessons || current?.lessons || []);
  const chosenModels = new Set(current?.models || current?.model?.split(/[\/／]/).map(model => model.trim()) || []);
  const knownModels = data.trackModels || [];
  const original = {
    lessons: current?.lessons || [], requiredLessons: [...required], prerequisites: current?.prerequisites || [], models: [...chosenModels],
    rules: { rulesUrl: current?.rulesUrl || '', rulesVersion: current?.rulesVersion || '',
      rulesStatus: current?.rulesStatus || 'unverified', ruleScope: current?.ruleScope || '' },
  };
  return dashboardCaption('赛项与教学发布', '维护竞赛成果、教学内容和平台通知', adminLink('lessons', '编辑关卡教案')) + competitionAwardPanel(ctx, data) +
    '<div class="cm-split"><div><h2>赛项与赛道</h2><div class="cm-stack">' +
    (data.tracks.length ? data.tracks.map(item => '<article class="card cm-item"><div class="cm-row"><h3>' + e(item.title) + '</h3>' +
      pill(item.published === false ? '草稿' : '已发布', e) + '</div><p class="muted">' + e(item.hardware || '') + ' · ' +
      (item.lessons?.length || 0) + ' 项关卡</p><button type="button" class="btn" data-cm-edit-track="' + e(item.id) + '">编辑赛项</button></article>').join('') :
      empty('暂无赛项。')) + '</div><h2>前台通知</h2><div class="cm-stack">' + (data.notices.length ? data.notices.map(item =>
      '<article class="card cm-item"><div class="cm-row"><h3>' + e(item.title) + '</h3>' + pill(item.published === false ? item.publishedAt ? '已撤回' : '草稿' : '已发布', e) +
      '</div><p class="cm-pre">' + e(item.summary || item.description || item.body || '') + '</p>' +
      (item.published === false ? '' : noticeDateMarkup(item, e)) + '<button type="button" class="btn" data-cm-edit-notice="' +
      e(item.id) + '">编辑通知</button></article>').join('') : empty('暂无通知。')) + '</div></div><aside class="cm-stack">' +
    '<section class="card cm-item"><div class="cm-row"><h2>' + (current ? '编辑赛项' : '新建赛项') + '</h2>' +
    (current ? '<button type="button" class="btn" data-cm-edit-track="">新建</button>' : '') + '</div>' +
    form('/api/admin/tracks', (current ? '<input type="hidden" name="id" value="' + e(current.id) + '">' : '') +
      input(e, '赛项或赛道名称', 'title', { value: current?.title, limit: 100 }) +
      input(e, '赛道分类', 'category', { value: current?.category, limit: 50 }) +
      input(e, '硬件说明', 'hardware', { value: current?.hardware, limit: 140 }) +
      input(e, '控制方式', 'software', { value: current?.software, optional: true, limit: 80 }) +
      textarea(e, '赛项介绍', 'description', { value: current?.description, limit: 3000 }) +
      textarea(e, '验收要求', 'requirement', { value: current?.requirement || current?.requirements, limit: 3000, optional: !!current }) +
      '<fieldset class="cm-track-models"><legend>适用机器人机型</legend>' + (knownModels.length ?
        knownModels.map(model => checkbox(e, model, 'models', chosenModels.has(model), model)).join('') : '<p class="muted">暂无已登记机型。</p>') +
      '</fieldset><input type="hidden" data-cm-track-original value="' + e(JSON.stringify(original)) + '">' +
      trackSequence(e, data, 'prerequisites', '前置关卡', original.prerequisites, required) +
      trackSequence(e, data, 'lessons', '赛道主线关卡', original.lessons, required) +
      '<details class="cm-editor-details"><summary>赛规来源与版本</summary><div class="cm-track-rule-fields">' +
        input(e, '赛规来源链接', 'rulesUrl', { type: 'url', value: current?.rulesUrl, limit: 600, optional: true }) +
        input(e, '赛规版本', 'rulesVersion', { value: current?.rulesVersion, limit: 120, optional: true }) +
        select(e, '适用范围', 'ruleScope', [['historical', '历史赛规 · 供训练参考'], ['current', '当届赛规']], current?.ruleScope || '', '未登记适用范围') +
        select(e, '核验状态', 'rulesStatus', [['unverified', '待核验'], ['confirmed', '已核验']], current?.rulesStatus || 'unverified') +
      '</div></details>' +
      checkbox(e, '允许完成必过关卡后组队', 'teamEligible', current ? current.teamEligible === true : true) +
      checkbox(e, '发布到前台', 'published', current ? current.published !== false : false), submit('保存赛项'), { mode: 'track' }) + '</section>' +
    noticeEditor(ctx, data) + '</aside></div>';
}

function noticeEditor(ctx, data) {
  const e = ctx.escape;
  const current = data.notices.find(item => item.id === activeTabs.get('editNotice'));
  const history = current ? data.noticeHistory?.[current.id] || [] : [];
  const actions = { previous: '历史快照', publish: '发布到前台', correct: '已更正', withdraw: '已撤回', draft: '保存草稿' };
  const versions = history.length ? '<details class="cm-editor-details"><summary>通知版本 ' + numberText(history.length) + ' 条</summary><div class="cm-stack">' +
    history.map(({ snapshot, action, actorName, recordedAt }) => '<article class="cm-answer"><div class="cm-row"><strong>' +
      e(snapshot.title) + '</strong>' + pill(actions[action] || '版本记录', e) + '</div><p class="muted">' +
      (actorName ? e(actorName) + ' · ' : '存档于 ') + '<time datetime="' + e(recordedAt) + '">' + e(auditDateFormat.format(new Date(recordedAt))) +
      '</time></p>' + noticeDateMarkup(snapshot, e) + '<p class="cm-pre">' + e(snapshot.summary) + '</p>' + noticeSourceMarkup(snapshot, e) + '</article>').join('') + '</div></details>' : '';
  return '<details class="card cm-item"' + attr(Boolean(current)) + '><summary><strong>' + (current ? '编辑通知' : '发布其他赛项或通知') +
    '</strong></summary>' + form('/api/admin/notices', (current ? '<input type="hidden" name="id" value="' + e(current.id) + '">' : '') +
      '<input type="hidden" name="expectedRevision" value="' + e(current?.revision || '') + '">' +
      select(e, '通知类型', 'type', [['notice', '平台通知'], ['contest', '其他赛项']], current?.type) +
      input(e, '通知标题', 'title', { value: current?.title, limit: 100 }) +
      textarea(e, '通知内容', 'summary', { value: current?.summary || current?.description || current?.body, limit: 3000 }) +
      '<details class="cm-editor-details"' + attr(Boolean(current?.url || current?.sourceName || current?.sourceVersion || current?.sourceDate)) +
      '><summary>原公告来源</summary><div class="cm-track-rule-fields">' +
      input(e, '原公告链接', 'url', { value: current?.url, limit: 500, optional: true, type: 'url' }) +
      input(e, '发布单位', 'sourceName', { value: current?.sourceName, limit: 120, optional: true }) +
      input(e, '原公告版本', 'sourceVersion', { value: current?.sourceVersion, limit: 100, optional: true }) +
      input(e, '原公告日期', 'sourceDate', { value: current?.sourceDate, optional: true, type: 'date' }) + '</div></details>' +
      checkbox(e, '发布到前台', 'published', current ? current.published !== false : true) +
      '<div data-cm-notice-conflict hidden><p class="cm-field-note" role="status"></p><button class="btn" type="button" data-cm-notice-refresh>刷新通知版本</button></div>',
      submit('保存通知'), { mode:'notice' }) + versions + (current ? '<button type="button" class="btn" data-cm-edit-notice="">新建通知</button>' : '') + '</details>';
}

const repairState = value => value === 'resolved' ? '已处理' : '待处理';
const repairDeviceState = value => ({ available: '可预约', maintenance: '维护中', pending: '待登记' })[value] || '未登记';
const repairActionLabel = { keep: '保留设备状态', maintenance: '停用并标记维护中', available: '恢复为可预约' };

function repairPanel(e, repairs, devices) {
  const pending = repairs.filter(item => item.status === 'open').length;
  const rows = [...repairs].sort((a, b) => (a.status === 'resolved') - (b.status === 'resolved'));
  return '<section class="card cm-item" data-cm-focus="repairs" tabindex="-1" aria-labelledby="cm-repairs-title">' +
    '<div class="cm-row"><h2 id="cm-repairs-title">设备报修</h2>' +
    pill(numberText(pending) + ' 笔待处理', e) + '</div>' +
    (rows.length ? '<div class="cm-repair-list">' + rows.map(item => adminRepair(e, item, devices.get(item.device_id))).join('') + '</div>' :
      empty('暂无报修记录。')) + '</section>';
}

function adminRepair(e, item, device) {
  const canEdit = Array.isArray(item.history);
  const history = canEdit ? item.history : [];
  const recent = history[0];
  const count = item.affectedFutureBookings;
  const actions = ['keep'];
  const registered = device && device.status !== 'pending';
  const canRestore = registered && device.location?.trim();
  if (registered) actions.push('maintenance');
  if (canRestore) actions.push('available');
  const endpoint = '/api/admin/repairs/' + e(encodeURIComponent(item.id));
  const editor = canEdit
    ? '<details class="cm-editor-details" data-cm-repair="' + e(item.id) + '"' + attr(activeTabs.get('openRepair') === item.id) +
      '><summary>登记处理结果</summary>' +
      form(endpoint, select(e, '报修状态', 'status', [['open', '继续处理'], ['resolved', '标记已处理']], item.status) +
        select(e, '设备操作', 'deviceAction', actions.map(value => [value, repairActionLabel[value]]), 'keep') +
        '<p class="muted">' + (canRestore
          ? '标记已处理后可选择恢复预约。若预约网格仍停用，请在高级预约管理启用。'
          : registered ? '在设备台账补齐存放地点后，可恢复预约。' : '设备未登记，当前可更新报修状态和说明。') + '</p>' +
        textarea(e, '处理说明（显示给学生）', 'note', { limit: 2000 }) +
        '<p class="muted cm-repair-message" role="status" data-cm-repair-message hidden></p>',
        submit('保存处理结果'), { mode: 'repair' }) + '</details>'
    : '<p class="muted">更新后台服务后可登记处理结果。</p>';
  const record = entry => '<li><strong>' + repairState(entry.status) + '</strong><span class="muted">' +
    e(entry.actorName || '管理员') + ' · <time datetime="' + e(entry.createdAt || '') + '">' + date(entry.createdAt) +
    '</time></span><span class="muted">' +
    (Object.hasOwn(repairActionLabel, entry.deviceAction) ? repairActionLabel[entry.deviceAction] + ' · ' : '') +
    '结果 ' + repairDeviceState(entry.deviceStatus) + '</span>' +
    (entry.note ? '<p class="cm-pre">' + e(entry.note) + '</p>' : '') + '</li>';
  return '<article class="cm-line cm-repair"><div class="cm-repair-title"><h3>' +
    e([device?.model, item.device_id].filter(Boolean).join(' · ')) + '</h3>' + pill(repairState(item.status), e) +
    '</div><p class="muted">报修学生 ' + e(item.name) + ' · <time datetime="' + e(item.created_at) + '">' + date(item.created_at) +
    '</time></p><p class="muted">设备当前状态 · ' + repairDeviceState(device?.status) + '</p>' +
    '<p class="cm-pre">' + e(item.description) + '</p>' +
    (recent?.note ? '<div class="cm-repair-response"><strong>最近处理</strong><span class="muted">' +
      e(recent.actorName || '管理员') + ' · <time datetime="' + e(recent.createdAt || '') + '">' + date(recent.createdAt) +
      '</time></span><p class="cm-pre">' + e(recent.note) + '</p></div>' : '') +
    (Number.isSafeInteger(count) && count > 0 ? '<p class="cm-field-note">该设备仍有 ' + numberText(count) +
      ' 笔未来预约。停用后仍保留这些预约，请核对并通知预约学生。</p>' : '') +
    editor +
    (history.length ? '<details class="cm-repair-history"><summary>处理历史（' + numberText(history.length) +
      '）</summary><ol>' + history.map(record).join('') + '</ol></details>' : '') + '</article>';
}

function practiceBookingCard(item, deviceName, e, { overdue, openLoans, canInterrupt }) {
  const interruption = item.interruption;
  const summary = overdue ? '逾期未签退' : readState(item.status);
  const audit = interruption ? '<p class="muted">实训中止登记 · ' + e(interruption.operatorName || '管理员') + ' · ' + date(interruption.recordedAt) +
    '</p><p class="cm-pre">' + e(interruption.reason) + '</p><p class="muted">登记时未归还内存卡 ' +
    numberText(interruption.openLoanCount) + ' 张。本次没有定位签退记录。</p>' : '';
  const action = canInterrupt && overdue ? '<details><summary>登记实训中止</summary>' + form('/api/lab/booking',
    '<input type="hidden" name="action" value="interrupt"><input type="hidden" name="id" value="' + e(item.id) + '">' +
    '<p class="muted">确认人员已离场、设备已安全停机后登记。本次保留签到，不计入已完成实训。</p>' +
    (openLoans ? '<p class="cm-field-note">该实训仍有 ' + numberText(openLoans) + ' 张内存卡未归还。借用记录将保留，可在实物归还后另行登记。</p>' : '') +
    textarea(e, '中止原因（学生可见）', 'reason', { limit: 1200 }), submit('确认登记中止', { secondary: true })) + '</details>' : '';
  return '<details class="card cm-item" data-cm-practice-booking="' + e(item.id) + '"><summary><strong>' + e(deviceName) + ' · ' + e(item.name) +
    '</strong><span class="cm-meta">' + pill(summary, e) + (item.slotBlocked ? pill('时段暂停开放', e) : '') +
    '</span></summary><p>预约 ' + date(item.start) + ' 至 ' + date(item.end) + '</p>' +
    (item.slotBlocked ? '<p class="cm-field-note">预约已保留，该时段暂停新的签到。可在高级预约管理核对停用记录。</p>' : '') +
    '<p class="muted">签到 ' + date(item.checkin_at) + (item.checkin_model ? ' · 签到机型 ' + e(item.checkin_model) : '') +
    (item.checkin_lat != null && item.checkin_lon != null ? ' · ' + e(item.checkin_lat) + ', ' + e(item.checkin_lon) : '') +
    '<br>签退 ' + date(item.checkout_at) + (item.checkout_lat != null && item.checkout_lon != null ? ' · ' + e(item.checkout_lat) + ', ' + e(item.checkout_lon) : '') +
    '</p><p class="cm-pre">' + e(['使用前 ' + (item.condition_in || '—'), '使用后 ' + (item.condition_out || '—'), item.notes].filter(Boolean).join('\n')) +
    '</p>' + audit + action + '</details>';
}

function adminPractice(ctx, data) {
  const e = ctx.escape;
  const devices = new Map(data.devices.map(item => [item.id, item]));
  const current = devices.get(activeTabs.get('editDevice'));
  const deviceName = id => devices.get(id)?.model || id;
  const term = searchTerms(ctx, 'q');
  const status = ctx.params.get('status') || '';
  const deviceRows = data.devices.filter(item => matchesText(term, item.id, item.model, item.location));
  const bookingRows = data.bookings.filter(item => {
    const matchingStatus = status === 'closed-slot' ? item.slotBlocked : !status || item.status === status;
    return matchingStatus && matchesText(term, item.name, item.device_id, deviceName(item.device_id));
  });
  const bookedPage = paged(bookingRows, ctx, 'admin', 'practice');
  const blocked = data.bookings.filter(item => item.slotBlocked).length;
  const now = Date.now();
  const overdue = new Set(data.bookings.filter(item => item.status === 'checked_in' && Date.parse(item.end) <= now).map(item => item.id));
  const openLoans = new Map();
  for (const loan of data.loans) {
    if (!loan.returned_at) openLoans.set(loan.booking_id, (openLoans.get(loan.booking_id) || 0) + 1);
  }
  const summary = '<div class="cm-practice-summary">' + [
    ['可用设备', data.devices.filter(item => item.status === 'available').length],
    ['正在实训', data.bookings.filter(item => item.status === 'checked_in' && !overdue.has(item.id)).length,
      overdue.size ? numberText(overdue.size) + ' 笔逾期未签退' : ''],
    ['内存卡未归还', data.loans.filter(item => !item.returned_at).length],
  ].map(([label, total, note]) => '<div class="card"><span class="muted">' + label + '</span><strong>' + numberText(total) + '</strong>' +
    (note ? '<span class="muted">' + note + '</span>' : '') + '</div>').join('') + '</div>';
  const actions = (blocked ? '<a href="#/admin?tab=practice&amp;status=closed-slot" class="btn">停用时段涉及 ' + numberText(blocked) +
    ' 笔预约</a>' : '') + '<a href="/booking/super_manager.html" class="btn">高级预约管理</a>';
  return dashboardCaption('线下实训', '核对设备台账、预约状态和实训留痕', actions) +
    summary + filterBar(input(e, '姓名、设备编号或机型', 'q', { value: term, optional: true }) +
      select(e, '预约状态', 'status', [['booked', '已预约'], ['closed-slot', '时段暂停开放'], ['checked_in', '已签到未签退'],
        ['completed', '已签退'], ['interrupted', '实训已中止'], ['cancelled', '已取消']], status, '全部状态'),
      bookingRows.length) + '<div class="cm-split"><div><h2>设备台账</h2><div class="cm-stack">' + (deviceRows.length ? deviceRows.map(item =>
    '<article class="card cm-item"><div class="cm-row"><h3>' + e(item.model) + ' · ' + e(item.id) + '</h3>' +
     pill(({ available: '可预约', maintenance: '维护中', pending: '待登记' })[item.status] || item.status, e) + '</div><p class="muted">' +
     e(item.location || '') + '</p><button type="button" class="btn" data-cm-edit-device="' + e(item.id) + '">编辑设备</button></article>').join('') :
    empty('暂无设备。')) + '</div><h2>预约与定位记录</h2><div class="cm-stack">' + (bookedPage.items.length ? bookedPage.items.map(item =>
    practiceBookingCard(item, deviceName(item.device_id), e, {
      overdue: overdue.has(item.id), openLoans: openLoans.get(item.id), canInterrupt: ctx.user?.role === 'admin'
    })).join('') : empty('暂无符合条件的预约记录。')) + '</div>' + bookedPage.pagination + '</div><aside class="cm-stack">' +
    '<section class="card cm-item"><div class="cm-row"><h2>' + (current ? '编辑设备' : '登记设备') + '</h2>' +
    (current ? '<button type="button" class="btn" data-cm-edit-device="">登记新设备</button>' : '') + '</div>' +
    form('/api/admin/devices', input(e, '设备编号', 'id', { value: current?.id, limit: 80 }) +
      input(e, '机器人型号', 'model', { value: current?.model, limit: 100 }) +
      input(e, '分类', 'category', { value: current?.category, limit: 80 }) +
      input(e, '存放地点', 'location', { value: current?.location, limit: 120, optional: true }) +
      input(e, '硬件驱动方式', 'hardware', { value: current?.hardware, optional: true }) +
      input(e, '软件控制方式', 'software', { value: current?.software, optional: true }) +
      select(e, '关联赛道', 'track', trackChoices({ tracks: data.tracks }), current?.track, true) +
      select(e, '状态', 'status', [['pending', '待登记'], ['available', '可预约'], ['maintenance', '维护中']], current?.status), submit('保存设备')) +
    '</section>' + repairPanel(e, data.repairs, devices) +
    '<section class="card cm-item"><h2>内存卡借还</h2>' + (data.loans.length ? data.loans.map(item => '<article class="cm-line"><div class="cm-row"><strong>' +
      e(item.card) + ' · ' + e(item.name) + '</strong>' + pill(item.returned_at ? '已归还' : '借用中', e) + '</div><p class="muted">借出 ' + date(item.borrowed_at) +
      '<br>归还 ' + date(item.returned_at) + '</p>' + (item.return_reason ? '<p class="cm-pre muted">后台核销 · ' +
        e(item.return_actor || '管理员') + '\n' + e(item.return_reason) + '</p>' : '') + (item.returned_at ? '' :
        '<details><summary>核实实物后登记归还</summary>' + form('/api/lab/card',
          '<input type="hidden" name="action" value="reconcile"><input type="hidden" name="loanId" value="' + e(item.id) + '">' +
          input(e, '核实情况', 'reason', { limit: 280 }), submit('登记归还', { secondary: true })) + '</details>') +
      '</article>').join('') : empty('暂无借还记录。')) + '</section></aside></div>';
}


function adminForumExperiences(ctx, data) {
  const e = ctx.escape;
  const query = searchTerms(ctx, 'forumQuery');
  const track = ctx.params.get('forumTrack') || '';
  const states = [['needs-review', '待认定'], ['effective', '有效经验'], ['withdrawn', '已撤回'], ['all', '全部讨论']];
  const selectedState = ctx.params.get('forumState');
  const state = states.some(([key]) => key === selectedState) ? selectedState : 'needs-review';
  const open = activeTabs.get('openForumExperience');
  const matches = data.questions.filter(item => {
    const decision = item.decisionHistory[0];
    const status = item.effective ? 'effective' : decision?.effective === false ? 'withdrawn' : item.eligible ? 'needs-review' : 'unavailable';
    return (state === 'all' || state === status) && (!track || item.track_id === track) &&
      matchesText(query, item.title, item.details, item.name, item.accepted_details, item.accepted_author);
  });
  const results = paged(matches, ctx, 'admin', 'community', 8);
  const search = filterBar(input(e, '搜索问题或采纳答案', 'forumQuery', { value: query, optional: true }) +
    select(e, '赛道', 'forumTrack', trackChoices({ tracks: data.tracks }), track, '全部赛道') +
    select(e, '认定状态', 'forumState', states, state), matches.length);
  const list = results.items.map(item => {
    const latest = item.decisionHistory[0];
    const status = item.effective ? latest ? '有效经验' : '历史认定' : item.recordedEffective ? '采纳依据缺失' :
      latest?.effective === false ? '已撤回' : item.eligible ? '待认定' : readState(item.status);
    const discussion = '#/community?' + e(new URLSearchParams({ tab:'forum', question:item.id }).toString());
    const history = item.decisionHistory.length ? '<ol class="cm-compact-list">' + item.decisionHistory.map(entry =>
      '<li><strong>' + (entry.effective ? '认定为有效经验' : '撤回认定') + '</strong><p class="muted">' + e(entry.actorName) +
      ' · <time datetime="' + e(entry.createdAt) + '">' + e(auditDateFormat.format(new Date(entry.createdAt))) + '</time></p>' +
      (entry.note ? '<p class="cm-pre">' + e(entry.note) + '</p>' : '') + '</li>').join('') + '</ol>' : '';
    const controls = item.eligible || item.recordedEffective ? form('/api/admin/forum/' + e(item.id),
      '<input type="hidden" name="effective" value="' + (!item.recordedEffective) + '">' +
      '<input type="hidden" name="expectedDecisionId" value="' + e(latest?.id || '') + '">' +
      textarea(e, item.recordedEffective ? '撤回说明（后台）' : '认定依据（后台）', 'note', { optional:true, limit:400 }) +
      '<div data-cm-forum-conflict hidden><p class="cm-field-note" role="status"></p><button class="btn" type="button" data-cm-forum-refresh>刷新认定记录</button></div>',
      submit(item.recordedEffective ? '撤回认定' : '认定为有效经验', { secondary: Boolean(item.recordedEffective) }), { mode:'forum-experience' }) : '';
    return '<details class="card cm-item cm-discussion" data-cm-forum-experience="' + e(item.id) + '"' + attr(open === item.id) +
      '><summary><span class="cm-discussion-title"><strong>' + e(item.title) + '</strong><span aria-hidden="true" class="cm-chevron">⌄</span></span><span class="cm-meta">' +
      pill(status, e) + pill(trackName({ tracks:data.tracks }, item.track_id), e) + '</span></summary><p class="muted">' + e(item.name) +
      ' · ' + date(item.created_at) + '</p><p class="cm-pre">' + e(item.details) + '</p>' +
      (item.accepted_details ? '<div class="cm-answer cm-answer-accepted"><strong>已采纳 · ' + e(item.accepted_author || '答疑同学') +
        '</strong><p class="cm-pre">' + e(item.accepted_details) + '</p></div>' : '') +
      '<p><a class="btn" href="' + discussion + '">查看原讨论</a></p>' +
      (history ? '<details><summary>认定记录 ' + numberText(item.decisionHistory.length) + ' 条</summary>' + history + '</details>' : '') + controls + '</details>';
  }).join('');
  return '<h2 tabindex="-1" data-cm-focus="forum">论坛经验认定</h2>' + search +
    '<div class="cm-stack">' + (list || empty(state === 'needs-review' ? '暂无待认定的已采纳讨论。' : '没有符合条件的讨论。')) + '</div>' + results.pagination;
}

function adminCommunity(ctx, data) {
  const options = trackChoices({ tracks: data.tracks.filter(track => track.published !== false) });
  return '<div class="cm-split"><div>' + adminForumExperiences(ctx, data) + '<h2>培训排班</h2><div class="cm-stack">' +
    (data.schedules.length ? data.schedules.map(item => adminScheduleCard(ctx, data, item)).join('') : empty('暂无排班记录。')) +
    '</div></div><aside class="cm-stack">' + scheduleEditor(ctx, data, options) + mentorEditor(ctx, data, options) + '</aside></div>';
}

function adminScheduleCard(ctx, data, item) {
  const e = ctx.escape;
  const endpoint = '/api/admin/schedules/' + e(item.id);
  const ended = Date.parse(item.ends_at) <= Date.now();
  const status = item.cancelled_at ? '已取消' : item.completed_at ? '已完成' : ended ? '待登记完成' : '已安排';
  const amount = data.preferences.mentoring;
  const eligible = amount > 0 && Boolean(item.reward_candidate);
  const expected = eligible ? '<input type="hidden" name="expectedReward" value="' + e(amount) + '">' : '';
  const rewardNote = eligible ? '' : '<p class="muted">' + (amount > 0 ? '排班邮箱尚未匹配已核验的账号。' : '培训指导奖励尚未启用。') + '</p>';
  let actions;
  if (item.cancelled_at) {
    actions = '<p class="muted">取消于 ' + date(item.cancelled_at) + (item.cancelled_name ? ' · ' + e(item.cancelled_name) : '') +
      '</p><p class="cm-pre">' + e(item.cancel_reason || '') + '</p>';
  } else if (item.completed_at) {
    actions = '<p class="muted">完成于 ' + date(item.completed_at) + (item.completed_name ? ' · ' + e(item.completed_name) : '') + '</p>' +
      (item.reward ? '<p>已发放 ' + numberText(item.reward) + ' 币' + (item.reward_recipient ? '给 ' + e(item.reward_recipient) : '') +
        '<br><span class="muted">' + [item.rewarded_at ? date(item.rewarded_at) : '', item.rewarded_name ? e(item.rewarded_name) : ''].filter(Boolean).join(' · ') + '</span></p>' :
        '<p class="muted">指导奖励尚未发放。</p>' + (eligible ? form(endpoint + '/reward', expected +
          '<p class="muted">发放给 ' + e(item.reward_candidate) + '</p>', submit('发放 ' + numberText(amount) + ' 币', { secondary: true })) : rewardNote));
  } else {
    actions = '<div class="cm-actions"><button type="button" class="btn" data-cm-edit-schedule="' + e(item.id) + '">编辑排班</button></div>' +
      (ended ? form(endpoint + '/complete', eligible ? expected +
        checkbox(e, '同时向 ' + e(item.reward_candidate) + ' 发放 ' + numberText(amount) + ' 币', 'reward') : rewardNote, submit('登记完成')) : '') +
      '<details><summary>取消排班</summary>' + form(endpoint + '/cancel', textarea(e, '取消原因（仅后台可见）', 'reason', { limit: 500 }),
        submit('确认取消', { secondary: true })) + '</details>';
  }
  return '<article class="card cm-item" data-cm-schedule-id="' + e(item.id) + '"><div class="cm-row"><h3>' + e(item.duty) + '</h3>' + pill(status, e) + '</div><p>' +
    e(item.name) + ' · ' + e(item.location) + '</p><p class="muted">' + e(trackName(data, item.track_id)) + '<br>' +
    date(item.starts_at) + ' 至 ' + date(item.ends_at) + '</p>' + actions + '</article>';
}

function scheduleEditor(ctx, data, tracks) {
  const e = ctx.escape;
  const current = data.schedules.find(item => item.id === activeTabs.get('editSchedule') && !item.completed_at && !item.cancelled_at);
  const mentors = data.mentors.filter(item => item.published !== false && safeEmail(item.email))
    .map(item => [item.id, item.name + ' · ' + trackName(data, item.trackId || item.track)]);
  if (current?.mentor_id && !mentors.some(([id]) => id === current.mentor_id)) {
    mentors.unshift([current.mentor_id, current.name + ' · 原排班人员']);
  }
  const trackOptions = current?.track_id && !tracks.some(([id]) => id === current.track_id) ?
    [[current.track_id, trackName(data, current.track_id)], ...tracks] : tracks;
  return '<section class="card cm-item"><div class="cm-row"><h2>' + (current ? '编辑培训排班' : '新增培训排班') + '</h2>' +
    (current ? '<button type="button" class="btn" data-cm-edit-schedule="">新增排班</button>' : '') + '</div>' +
    form('/api/admin/schedules', (current ? '<input type="hidden" name="id" value="' + e(current.id) + '">' : '') +
      select(e, '指导人员', 'mentorId', mentors, current?.mentor_id, '手动填写指导人员') +
      '<div data-cm-schedule-manual>' + input(e, '指导人员姓名', 'name', { limit: 60, value: current?.name }) +
      input(e, '指导人员联系邮箱', 'email', { type: 'email', limit: 254, value: current?.email }) + '</div>' +
      select(e, '关联赛道', 'trackId', trackOptions, current?.track_id, true) + input(e, '安排事项', 'duty', { value: current?.duty }) +
      input(e, '地点或方式', 'location', { value: current?.location }) +
      input(e, '开始时间（北京时间）', 'startsAt', { type: 'datetime-local', value: chinaDateTimeInput(current?.starts_at) }) +
      input(e, '结束时间（北京时间）', 'endsAt', { type: 'datetime-local', value: chinaDateTimeInput(current?.ends_at) }), submit('保存排班'),
      { mode: 'schedule' }) + '</section>';
}

function mentorEditor(ctx, data, options) {
  const e = ctx.escape;
  const current = data.mentors.find(item => item.id === activeTabs.get('editMentor'));
  return '<section class="card cm-item"><div class="cm-row"><h2>' + (current ? '编辑前辈咨询' : '新增前辈咨询') + '</h2>' +
    (current ? '<button type="button" class="btn" data-cm-edit-mentor="">新增</button>' : '') + '</div>' +
    (data.mentors.length ? '<div class="cm-stack">' + data.mentors.map(item =>
      '<div class="cm-row cm-line"><div><strong>' + e(item.name) + '</strong> ' + pill(item.published === false ? '草稿' : '开放咨询', e) +
      '</div><button type="button" class="btn" data-cm-edit-mentor="' + e(item.id) + '">编辑</button></div>').join('') + '</div>' : '') +
    form('/api/admin/mentors', (current ? '<input type="hidden" name="id" value="' + e(current.id) + '">' : '') +
      input(e, '姓名', 'name', { limit: 60, value: current?.name }) + input(e, '经本人同意展示的邮箱', 'email', { type: 'email', limit: 254, value: current?.email }) +
      select(e, '关联赛道', 'trackId', options, current?.trackId || current?.track, true) +
      textarea(e, '获奖与可咨询方向', 'achievement', { limit: 400, value: current?.achievement || current?.description }) +
      checkbox(e, '已取得本人同意，向已核验学生开放联系邮箱', 'published', current?.published === true), submit('保存指导人员')) + '</section>';
}

function adminBuybackControls(ctx, item) {
  const e = ctx.escape;
  const endpoint = '/api/admin/wallet/' + e(item.id);
  if (item.state === 'pending') {
    return (item.cents_per_coin ? buybackQuote(item) : '<p class="muted">接单时锁定单价。</p>') +
      act(e, '接单并锁定申请', endpoint + '/claim') + '<details><summary>退回回购申请</summary>' +
      form(endpoint, '<input type="hidden" name="state" value="rejected">' +
        textarea(e, '退回原因', 'decision', { limit: 1000 }), submit('确认退回', { secondary: true })) + '</details>';
  }
  if (item.state !== 'processing') return '';
  const quote = buybackQuote(item) + '<p class="muted">' + e(item.processing_name || '') + ' · ' + date(item.processing_at) + ' 接单</p>';
  if (item.processing_admin_id !== ctx.user.id) return quote;
  const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const amount = Number.isSafeInteger(item.cents_per_coin) && item.cents_per_coin > 0 ?
    (item.amount * item.cents_per_coin / 100).toFixed(2) : '';
  return quote + (ctx.user.isTest ? '' : emailLink(e, item.email, '联系申请人')) +
    form(endpoint, '<input type="hidden" name="state" value="approved">' +
      '<div class="cm-wallet-pay-fields">' +
      select(e, '实际经费来源', 'fundingSource', [['', '请选择'], ...walletFundingOptions]) +
      field('实付金额（元）', '<input name="paidAmount" value="' + e(amount) + '" inputmode="decimal" maxlength="10" required>') +
      input(e, '实际付款日期（北京时间）', 'offlinePaidOn', { type: 'date', max: today }) +
      input(e, '线下付款登记号（选填）', 'offlineReference', { optional: true, limit: 120 }) + '</div>' +
      '<label class="cm-check"><input type="checkbox" name="paidOffline" required>已向申请人线下付款</label>' +
      textarea(e, '付款备注', 'decision', { optional: true, limit: 1000, rows: 2 }),
      submit('登记实付并扣币')) + '<details><summary>释放接单</summary>' +
    form(endpoint + '/release', checkbox(e, '已确认尚未付款', 'unpaid') + textarea(e, '释放原因', 'reason', { limit: 1000, rows: 2 }),
      submit('退回待处理', { secondary: true })) + '</details>';
}

function settledBuyback(item, e) {
  if (item.kind !== 'redeem' || item.state !== 'approved') return '';
  return '<dl class="cm-wallet-receipt"><div><dt>实付金额</dt><dd>' +
    (Number.isSafeInteger(item.amount_paid_cents) ? '¥' + (item.amount_paid_cents / 100).toFixed(2) : '未登记') +
    '</dd></div><div><dt>经费来源</dt><dd>' + e(item.funding_source || '未登记') + '</dd></div>' +
    '<div><dt>实际付款日期</dt><dd>' + (item.offline_paid_on ? '<time datetime="' + e(item.offline_paid_on) + '">' +
      e(item.offline_paid_on) + '</time>' : Number.isFinite(Date.parse(item.resolved_at)) ? '未登记 · 报表采用后台登记日' : '未登记') + '</dd></div>' +
    (item.offline_reference ? '<div><dt>线下付款登记号</dt><dd>' + e(item.offline_reference) + '</dd></div>' : '') +
    (item.resolved_at ? '<div><dt>后台登记时间</dt><dd>' + date(item.resolved_at) + '</dd></div>' : '') + '</dl>';
}

function buybackHistory(e, history = []) {
  if (!history.length) return '';
  return '<details><summary>处理记录</summary><div class="cm-stack">' + history.map(change =>
    '<div class="cm-line"><div class="cm-row"><strong>' + e(change.from_state ? readState(change.from_state) + ' → ' + readState(change.to_state) : '提交申请') +
    '</strong><span class="muted">' + date(change.created_at) + '</span></div><p>' + e(change.actor) + '</p>' +
    (change.note ? '<p class="cm-pre">' + e(change.note) + '</p>' : '') + '</div>').join('') + '</div></details>';
}

function adminFeedbackQueue(ctx, items) {
  const e = ctx.escape;
  const states = [['', '全部'], ['open', '待处理'], ['closed', '已回复']];
  const state = states.find(([value]) => value === ctx.params.get('feedbackState'))?.[0] || '';
  const selected = ctx.params.get('feedback');
  const url = (state, id) => {
    const query = new URLSearchParams(ctx.params);
    query.set('tab', 'points');
    query.set('focus', 'feedback');
    if (state) query.set('feedbackState', state); else query.delete('feedbackState');
    if (id) query.set('feedback', id); else query.delete('feedback');
    return e('#/admin?' + query);
  };
  const shown = items.filter(item => !state || item.state === state || item.id === selected);
  const filters = '<nav class="cm-segment" aria-label="筛选反馈状态">' + states.map(([value,label]) =>
    '<a href="' + url(value) + '"' + (value === state ? ' aria-current="page"' : '') + '>' + label + ' <small>' +
    numberText(value ? items.filter(item => item.state === value).length : items.length) + '</small></a>').join('') + '</nav>';
  return '<aside data-cm-focus="feedback" tabindex="-1" class="cm-feedback-queue"><h2>平台反馈</h2>' + filters + '<div class="cm-stack">' +
    (shown.length ? shown.map(item => '<details class="card cm-item cm-feedback-card" data-cm-feedback="' + e(item.id) + '"' +
      attr(item.id === selected || item.state === 'open') + '><summary><strong>' + e(item.category) + ' · ' + e(item.name) +
      '</strong><span class="cm-meta">' + pill(feedbackStatus(item), e) + '</span></summary><p class="muted">提交于 ' + date(item.createdAt) +
      '</p><p class="cm-pre">' + e(item.details) + '</p>' + feedbackReplies(item, e, true) +
      form('/api/admin/feedback/' + e(item.id), '<input type="hidden" name="revision" value="' + e(item.revision) + '">' +
        textarea(e, item.state === 'open' ? '处理回复' : '更新回复', 'response', { value: item.response, limit: 2000 }) +
        '<p class="cm-feedback-error" role="status" data-cm-feedback-error hidden></p>' +
        '<button type="button" class="btn" data-cm-refresh-feedback hidden>查看最新回复</button>',
        submit(item.state === 'open' ? '发送回复' : '保存更新'), { mode: 'feedback' }) +
      '<a class="cm-feedback-link" href="' + url('', item.id) + '">本条反馈链接</a></details>').join('') : empty('当前筛选下没有反馈。')) +
    '</div></aside>';
}

function adminPoints(ctx, data) {
  const e = ctx.escape;
  const term = searchTerms(ctx, 'q');
  const kind = ctx.params.get('kind') || '';
  const state = ctx.params.get('state') || '';
  const labels = data.preferences.rewardLabels;
  const kinds = [['redeem', '组织者回购'], ['service', '全部服务奖励'], ...Object.entries(labels)];
  const states = [['pending','待处理'], ['processing','结算中'], ['approved','已确认或结算'], ['rejected','已退回'], ['withdrawn','已撤回']];
  const filtered = data.requests.filter(item => (!state || item.state === state) &&
    (!kind || (kind === 'service' ? item.kind !== 'redeem' : item.kind === kind)) &&
    matchesText(term, item.id, item.name, item.email, item.details, item.offline_reference, item.kind === 'redeem' ? '组织者回购' : labels[item.kind]));
  const queue = paged(filtered, ctx, 'admin', 'points');
  const requested = ctx.params.get('request') || activeTabs.get('walletRequest');
  const openId = (queue.items.some(item => item.id === requested) ? requested : null) ||
    queue.items.find(item => ['pending', 'processing'].includes(item.state))?.id;
  const preserve = ['from', 'to', 'funding'].filter(key => ctx.params.has(key)).map(key =>
    '<input type="hidden" name="' + key + '" value="' + e(ctx.params.get(key)) + '">').join('');
  const requestFilters = filterBar(preserve + input(e, '查找申请', 'q', { type: 'search', value: term, optional: true, limit: 120 }) +
    select(e, '申请类型', 'kind', kinds, kind, '全部类型') + select(e, '处理状态', 'state', states, state, '全部状态'), filtered.length);
  return dashboardCaption('学习币与反馈处理', '保留奖励审批、回购结算和平台反馈的处理记录') +
    renderWalletReport(ctx, data.walletReport, data.walletReportError) +
    '<div class="cm-split"><div class="cm-wallet-queue" data-cm-focus="requests" tabindex="-1"><h2>奖励与回购申请</h2>' +
    requestFilters + '<div class="cm-stack">' + (queue.items.length ? queue.items.map(item => {
    const redeem = item.kind === 'redeem';
    const requestType = redeem ? '组织者回购' : labels[item.kind] || item.kind;
    const controls = redeem ? adminBuybackControls(ctx, item) : item.state === 'pending' ? form('/api/admin/wallet/' + e(item.id),
      select(e, '处理结果', 'state', [['approved', '确认'], ['rejected', '退回']], 'approved') +
      textarea(e, '处理说明', 'decision', { limit: 1000, optional: true }), submit('保存处理结果')) : '';
    return '<details class="card cm-item" data-cm-wallet-request="' + e(item.id) + '"' + attr(openId === item.id) + '><summary><strong>' + e(item.name) + ' · ' + e(requestType) +
      '</strong><span class="cm-meta">' + pill(item.amount + ' 币', e) + pill(readState(item.state), e) + '</span></summary><p class="muted">' +
      date(item.created_at) + ' · ' + e(item.email) + '</p><p class="cm-pre">' + e(item.details || '') + '</p>' +
      (item.decision ? '<p class="cm-pre">' + e(item.decision) + '</p>' : '') +
      settledBuyback(item, e) + controls +
      (redeem ? buybackHistory(e, data.buybackHistory?.[item.id]) : '') + '</details>';
  }).join('') : empty('当前筛选下没有奖励或回购申请。')) + '</div>' + queue.pagination +
    '</div>' + adminFeedbackQueue(ctx, data.feedback) + '</div>';
}

function smtpOverview(access, e) {
  const ready = access.smtpReadiness || {};
  const receipt = ready.deliveryAt && ready.deliveryEmail ?
    '<p class="muted">回执确认邮箱 ' + e(ready.deliveryEmail) + ' · ' + e(date(ready.deliveryAt)) + '</p>' : '';
  if (access.mode === 'test') {
    const saved = Boolean(access.adminEmails?.length && ready.configured);
    const received = Boolean(ready.deliveryAt && ready.deliveryEmail);
    const steps = [
      ['保存发信配置', saved ? '已保存发信配置和管理员校邮' : '在测试模式保存发信配置和管理员校邮', saved],
      ['确认校邮收件', received ? '已确认收件' : ready.challenge ? '已发送，等待输入回执码' : '向已保存的管理员校邮发送测试邮件', received],
      ['切换正式模式', received ? '可启用，须保留回执确认邮箱' : '等待收件确认', received],
    ];
    return '<ol class="cm-access-steps" aria-label="启用正式模式的步骤">' + steps.map(([name, detail, done]) =>
      '<li data-ready="' + done + '"><strong>' + name + '</strong><p>' + detail + '</p></li>').join('') + '</ol>' + receipt +
      '<p class="muted cm-access-connection">已保存配置的 SMTP 连接检查 ' +
      (ready.connectionAt ? '已通过 · ' + e(date(ready.connectionAt)) : '待检查') + '</p>';
  }
  const rows = [
    ['管理员校邮', (access.adminEmails?.length || 0) + ' 个已保存'],
    ['SMTP 配置', ready.configured ? '配置项已齐备' : '待补齐发信配置'],
    ['连接检查', ready.connectionAt ? '已通过 · ' + date(ready.connectionAt) : '待检查'],
    ['校邮收件', ready.deliveryAt ? '已确认 · ' + date(ready.deliveryAt) : '待确认'],
  ];
  return '<dl class="cm-mail-readiness">' + rows.map(([name, value]) =>
    '<div><dt>' + name + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl>' + receipt;
}

function transitionGuidance(form, access) {
  if (!form || access?.mode !== 'test') return null;
  const readiness = access.smtpReadiness || {};
  const deliveryEmail = readiness.deliveryEmail;
  const fields = form.elements;
  const changingMode = fields.mode.value === 'email';
  const adminEmails = fields.adminEmails.value.toLowerCase().split(/[\s,，;；]+/).filter(Boolean);
  const addressChanged = Boolean(deliveryEmail && !adminEmails.includes(deliveryEmail));
  const configChanged = ['smtpHost', 'smtpUser', 'smtpFrom'].some(name => fields[name].value.trim() !== (access[name] || '')) ||
    (fields.smtpPort.value !== '' && Number(fields.smtpPort.value) !== access.smtpPort) ||
    (fields.smtpSecure.value === 'true') !== access.smtpSecure || Boolean(access.smtpPasswordSet && fields.smtpPasswordClear?.checked);
  if (addressChanged || configChanged) {
    const detail = addressChanged ? '这次改动移除了已确认收件的管理员校邮。' : '这次改动会更新发信配置。';
    return { blocked: changingMode, message: detail + (changingMode ? '请先切回测试模式保存，再完成收件确认。' : '保存后请用当前配置完成收件确认。') };
  }
  if (!changingMode) return fields.smtpPassword.value && readiness.deliveryAt ?
    { message: '若本次填写的 SMTP 密码有改动，保存后请重新完成收件确认。' } : null;
  if (!readiness.configured || !access.adminEmails?.length) {
    return { blocked: true, message: '请选择本机测试模式，先保存至少一个管理员校邮和完整 SMTP 配置。' };
  }
  if (!readiness.deliveryAt || !deliveryEmail) {
    return { blocked: true, message: '请在下方校邮收件测试中发送邮件，并确认邮件中的回执码。' };
  }
  if (fields.smtpPassword.value) {
    return { message: '服务器将核对本次输入的密码。若密码已更改，请先在本机测试模式保存，再完成收件确认。' };
  }
  return { ready: true, message: '当前保存配置的收件回执已确认。切换后请使用管理员武大邮箱重新登录。' };
}

function smtpDraftEdited(form, access) {
  if (!form || access?.mode !== 'email' || form.elements.mode.value !== 'email') return false;
  const fields = form.elements;
  return ['smtpHost', 'smtpUser', 'smtpFrom'].some(name => fields[name].value.trim() !== (access[name] || '')) ||
    Number(fields.smtpPort.value) !== access.smtpPort || (fields.smtpSecure.value === 'true') !== access.smtpSecure ||
    Boolean(fields.smtpPassword.value || (access.smtpPasswordSet && fields.smtpPasswordClear?.checked));
}

function smtpMailbox(access, e, { draft = false } = {}) {
  const saved = access.adminEmails || [];
  const readiness = access.smtpReadiness;
  if (!saved.length || !readiness?.configured) {
    return '<p class="cm-field-note">先保存至少一个管理员校邮和完整 SMTP 配置，再发送收件测试邮件。</p>';
  }
  const challenge = readiness.challenge;
  const pending = challenge && saved.includes(challenge.email) && Date.parse(challenge.expiresAt) > Date.now();
  const email = pending ? challenge.email : saved.includes(readiness.deliveryEmail) ? readiness.deliveryEmail : saved[0];
  const scope = draft ? ' data-cm-mailbox-draft' : '';
  return '<form class="cm-mailbox-form" data-cm-mailbox-action="send"' + scope + '>' +
    select(e, '测试收件邮箱（已保存管理员校邮）', 'email', saved.map(item => [item, item]), email) +
    '<button type="submit" class="btn">' + (draft ? '用新配置发送测试邮件' : '发送测试邮件') + '</button></form>' +
    (pending ? '<form class="cm-mailbox-form cm-mailbox-confirm" data-cm-mailbox-action="confirm"' + scope + '>' +
      '<input type="hidden" name="email" value="' + e(challenge.email) + '">' +
      '<p class="muted">收件邮箱 ' + e(challenge.email) + ' · 有效期至 ' + e(date(challenge.expiresAt)) + '</p>' +
      field('邮件中的 6 位回执码', '<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>') +
      '<button type="submit" class="btn btn-primary">确认收件</button></form>' : '') +
    (access.mode === 'test' && readiness.deliveryAt ? '<button type="button" class="btn cm-access-return" data-cm-access-mode-focus>返回运行模式设置</button>' : '');
}

function smtpDraftMailbox(access, e, readiness = { configured: true }) {
  return smtpMailbox({ ...access, smtpReadiness: readiness }, e, { draft: true });
}

function adminAccessSettings(ctx, access, accessError) {
  const e = ctx.escape;
  const section = '<section class="card cm-item cm-preferences" data-cm-focus="access-settings" tabindex="-1">';
  if (!access) return section + '<h2>运行模式与校邮</h2>' +
    '<p class="empty">' + e(accessError || '无法读取登录设置') + '</p></section>';
  const testMode = access.mode === 'test';
  const modeOptions = access.testAllowed ? [['test', '本机测试模式（免邮箱）'], ['email', '正式模式（校邮验证）']] :
    [['email', '正式模式（校邮验证）']];
  const mode = select(e, '运行模式', 'mode', modeOptions, access.mode);
  const emails = Array.isArray(access.adminEmails) ? access.adminEmails.join('\n') : access.adminEmails || '';
  const teachers = Array.isArray(access.teacherEmails) ? access.teacherEmails.join('\n') : '';
  const password = field('SMTP 密码', '<input type="password" name="smtpPassword" autocomplete="new-password" maxlength="500" placeholder="' +
    (access.smtpPasswordSet ? '已设置，留空保留' : '填写 SMTP 密码或授权码') + '">');
  return section + '<div class="cm-row"><h2>运行模式与校邮</h2>' +
    pill(testMode ? '本机测试模式' : '正式校邮模式', e) + '</div><p class="muted">' +
    (access.testAllowed ? '本机测试体验使用独立数据。正式模式下使用武汉大学校邮接收验证码，登录与发信设置跨模式保留。' :
      '当前服务使用正式校邮模式。') + '</p>' +
    '<div data-cm-smtp-overview aria-live="polite">' + smtpOverview(access, e) + '</div>' +
    form('/api/admin/access', mode + (testMode ? '<p class="cm-access-transition" data-cm-access-transition role="status" tabindex="-1" hidden></p>' : '') +
      textarea(e, '管理员武大邮箱（每行一个）', 'adminEmails', { value: emails, optional: true, limit: 3000 }) +
      textarea(e, '教师、助教武大邮箱（每行一个）', 'teacherEmails', { value: teachers, optional: true, limit: 12000 }) +
      '<div class="cm-pref-grid">' +
      input(e, 'SMTP 主机', 'smtpHost', { value: access.smtpHost, optional: true, limit: 253 }) +
      input(e, 'SMTP 端口', 'smtpPort', { type: 'number', value: access.smtpPort, optional: true, min: 1, max: 65535 }) +
      select(e, '连接方式', 'smtpSecure', [['true', 'SSL/TLS'], ['false', 'STARTTLS']], String(access.smtpSecure !== false)) +
      input(e, '发件邮箱', 'smtpFrom', { type: 'email', value: access.smtpFrom, optional: true, limit: 254 }) +
      input(e, 'SMTP 用户名', 'smtpUser', { value: access.smtpUser, optional: true, limit: 254 }) +
      password + '</div>' +
      (access.smtpPasswordSet ? checkbox(e, '清除已保存的 SMTP 密码', 'smtpPasswordClear') : '') +
      '<p class="muted">连接检查核验 SMTP 通道和身份认证。实际投递由下方校邮收件测试确认。</p>',
      '<div class="cm-actions">' + submit('保存运行模式与校邮') +
      '<button type="button" class="btn" data-cm-smtp-test>检查 SMTP 连接</button></div>' +
      '<p class="cm-mail-status" data-cm-access-save-error role="status" tabindex="-1" hidden></p>' +
      '<p class="cm-mail-status" data-cm-smtp-draft-result role="status" hidden></p>', { mode: 'access' }) +
    '<section class="cm-mailbox-test" data-cm-mailbox-section><h3>校邮收件测试</h3>' +
    '<p class="muted">使用已保存的发信配置发送测试邮件。' +
    (testMode ? '确认邮件中的回执码后，可在上方启用正式模式。' : '填写邮件中的回执码，确认实际投递。') + '</p>' +
    '<div data-cm-mailbox>' + smtpMailbox(access, e) + '</div>' +
    '<p class="cm-mail-status" data-cm-mailbox-feedback role="status" tabindex="-1" hidden></p></section>' +
    (!testMode ? '<section class="cm-mailbox-test" data-cm-mailbox-section data-cm-smtp-draft-panel hidden><h3>新发信配置的收件测试</h3>' +
      '<p class="muted">当前正式配置继续发送登录验证码。用表单里的新配置确认收件后，再保存运行设置。</p>' +
      '<div data-cm-mailbox>' + smtpDraftMailbox(access, e) + '</div>' +
      '<p class="cm-mail-status" data-cm-mailbox-feedback role="status" tabindex="-1" hidden></p></section>' : '') + '</section>';
}

function adminLabLocation(ctx, location, error) {
  const e = ctx.escape;
  const section = '<section class="card cm-item cm-preferences" data-cm-lab-location data-cm-focus="lab-location" tabindex="-1">';
  if (!location) return section + '<h2>实训签到位置</h2>' +
    '<p class="empty">' + e(error || '无法读取签到位置') + '</p></section>';
  const endpoint = '/api/admin/lab-location';
  const revision = '<input type="hidden" name="revision" value="' + e(location.revision) + '">';
  const coordinate = (label, name, limit) => field(label, '<input type="number" required step="any" min="-' + limit +
    '" max="' + limit + '" name="' + name + '" value="' + e(location[name] ?? '') + '">');
  const source = location.source === 'override' ? '后台设置' : '部署环境';
  const scope = ctx.data.access?.testAvailable ? '本机测试' : '正式平台';
  const version = { mode: 'lab-location' };
  return section + '<div class="cm-row"><h2>实训签到位置</h2>' +
    pill(location.locationReady ? '已配置' : '待配置', e) + '</div><p class="muted">' + scope + ' · ' + source +
    (location.changedAt ? ' · ' + e(location.changedBy) + ' 于 ' + e(date(location.changedAt)) + ' 更新' : '') + '</p>' +
    '<p class="muted">填写实验室的 WGS84 经纬度。签到和签退都使用这里设置的范围与定位误差。</p>' +
    form(endpoint, '<input type="hidden" name="action" value="save">' + revision + '<div class="cm-pref-grid">' +
      coordinate('纬度（°）', 'latitude', 90) + coordinate('经度（°）', 'longitude', 180) +
      input(e, '签到半径（米）', 'radiusMeters', { type: 'number', min: 5, max: 5000, value: location.radiusMeters }) +
      input(e, '允许定位误差（米）', 'maxAccuracy', { type: 'number', min: 5, max: 5000, value: location.maxAccuracy }) +
      '</div>', submit('保存签到位置'), version) +
    (location.source === 'override' ? form(endpoint, '<input type="hidden" name="action" value="reset">' + revision,
      submit('恢复部署配置', { secondary: true }), version) : '') + '</section>';
}

function adminSettings(ctx, data) {
  const e = ctx.escape;
  const dataFields = Object.entries(data.preferences.rewardLabels);
  return '<div class="cm-stack">' + adminAccessSettings(ctx, data.access, data.accessError) +
    adminLabLocation(ctx, data.labLocation, data.labLocationError) +
    '<section class="card cm-item cm-preferences"><h2>学习币与视频保留</h2><p class="muted">奖励和保留天数保存后生效。回购由组织者线下结算，经费来源随申请登记。</p>' +
    form('/api/admin/settings', '<div class="cm-pref-grid">' +
      dataFields.map(([value, label]) => input(e, label + '（币）', value, { type: 'number', value: data.preferences[value], min: 0, max: 10000 })).join('') +
      input(e, '普通视频保留（天）', 'videoRetentionDays', { type: 'number', value: data.preferences.videoRetentionDays, min: 1, max: 3650 }) +
    '</div>', submit('保存设置')) + '</section>' + adminVideoRetention(ctx, data.videoRetention, data.videoRetentionError) + '</div>';
}

function adminVideoRetention(ctx, report, error) {
  const e = ctx.escape;
  const start = '<section class="card cm-item" data-cm-video-retention><h2 tabindex="-1" data-cm-focus="video-retention">视频保留与清理记录</h2>';
  const close = '</section>';
  if (!report) return start + empty(e(error || '暂时无法读取视频保留状态。')) + close;
  const counts = report.counts;
  const headings = ['开始时间', '来源', '保留期', '实际删除', '原件已缺失', '待重试', '到期暂留'];
  const latest = report.runs.map(run => {
    const cells = ['<time datetime="' + e(run.startedAt) + '">' + e(auditDateFormat.format(new Date(run.startedAt))) + '</time>' +
      (run.completedAt ? '' : '<small class="muted"> 待确认结果</small>'),
      e(run.source === 'scheduled' ? '定时检查' : '手动清理' + (run.actorName ? ' · ' + run.actorName : '')),
      numberText(run.retentionDays) + ' 天', numberText(run.removed), numberText(run.alreadyMissing), numberText(run.failed),
      '课程 ' + numberText(run.heldForCourseReview) + ' · 备赛 ' + numberText(run.heldForTeamReview)];
    return '<tr role="row">' + cells.map((value, index) => '<td role="cell"><span class="cm-video-run-label" aria-hidden="true">' +
      headings[index] + '</span>' + value + '</td>').join('') + '</tr>';
  }).join('');
  return start + '<p class="muted">当前保留 ' + numberText(report.retentionDays) + ' 天。检查 ' + e(date(report.cutoff)) +
    ' 之前提交的普通视频。审核结束后按原提交时间计算保留期限。</p>' +
    '<div class="cm-row">' + [[counts.eligible, '到期可清理'], [counts.heldForCourseReview, '到期因课程待审暂留'],
      [counts.heldForTeamReview, '到期因备赛待审暂留'], [counts.archived, '教学归档记录']]
      .map(([count, label]) => pill(label + ' ' + numberText(count), e)).join('') + '</div>' +
    '<div class="cm-row">' + act(e, '清理到期视频', '/api/admin/videos/purge', '清理到期普通视频？待审视频、教学归档、审核和通关记录会保留。') +
    '<a class="btn" href="#/admin?tab=reviews&amp;kind=video&amp;filter=archived">查看教学归档</a></div>' +
    (latest ? '<div class="cm-table-wrap" tabindex="0" aria-label="最近的视频清理记录"><table class="cm-table cm-video-run-table" role="table"><thead role="rowgroup"><tr role="row">' +
      headings.map(label => '<th scope="col" role="columnheader">' + label + '</th>').join('') +
      '</tr></thead><tbody role="rowgroup">' + latest + '</tbody></table></div>' : empty('尚无清理记录。定时检查和手动清理完成后会显示结果。')) + close;
}


function noticeDateMarkup(item, e) {
  const published = noticePublicationDate(item, true);
  const corrected = item.correctedAt && Number.isFinite(Date.parse(item.correctedAt)) ? '<time class="muted cm-notice-date" datetime="' +
    e(item.correctedAt) + '">更正于 ' + e(auditDateFormat.format(new Date(item.correctedAt))) + '</time>' : '';
  return (published ? '<time class="muted cm-notice-date" datetime="' + e(published.value) + '">发布于 ' + e(published.label) + '</time>' : '') + corrected;
}

function noticeSourceMarkup(item, e) {
  const facts = [item.sourceName, item.sourceVersion && '版本 ' + item.sourceVersion, item.sourceDate && '原公告日期 ' + item.sourceDate].filter(Boolean);
  let link = '';
  try {
    const source = new URL(item.url);
    if (source.protocol === 'https:' && !source.username && !source.password) link = source.href;
  } catch {}
  return (facts.length ? '<p class="muted">' + facts.map(e).join(' · ') + '</p>' : '') +
    (link ? '<a class="btn" href="' + e(link) + '" target="_blank" rel="noopener noreferrer">查看原公告</a>' : '');
}

function communityNotices(ctx, data) {
  const e = ctx.escape;
  const published = (ctx.data.catalog.notices || []).filter(item => item.published !== false);
  const schedules = data.schedules;
  const id = ctx.params.get('notice');
  const revision = ctx.params.get('revision');
  const focused = id ? published.find(item => item.id === id) : null;
  const listing = id ? focused ? [focused] : [] : published;
  return dashboardCaption('通知与开放指导', '查看赛项、培训和实验室相关安排') +
    '<div class="cm-split"><section><h3 class="cm-section-subtitle">' + (id ? '公告详情' : '最新公告') + '</h3><div class="cm-stack">' +
    (id ? '<p><a href="#/community?tab=notices">查看全部通知</a></p>' : '') +
    (focused && revision && revision !== focused.revision ? '<p class="cm-field-note" role="status">这条通知已有新版，以下是当前公布内容。</p>' : '') +
    (listing.length ? listing.map(item => {
      const href = '#/community?' + e(new URLSearchParams({ tab:'notices', notice:item.id, ...(item.revision ? { revision:item.revision } : {}) }).toString());
      return '<article class="card cm-item cm-notice-card" data-cm-notice="' + e(item.id) + '"><div class="cm-row"><h3>' +
        (id ? e(item.title) : '<a href="' + href + '">' + e(item.title) + '</a>') + '</h3>' +
        pill(item.type === 'contest' ? '其他赛项' : '平台通知', e) + '</div><p class="cm-pre">' +
        e(item.summary || item.description || item.body || '') + '</p>' + noticeDateMarkup(item, e) + noticeSourceMarkup(item, e) + '</article>';
    }).join('') : empty(id ? '这条公告当前不可查看。' : '暂无已发布的公告。')) + '</div></section><aside><h3 class="cm-section-subtitle">近期指导安排</h3><div class="cm-stack">' +
    scheduleCards(ctx, schedules) + '</div></aside></div>';
}

function downloadReport(type, data) {
  if (type !== 'overview' || !data.analytics) return;
  const { stats, analytics } = data;
  const rows = [
    ['报表生成时间', date(analytics.generatedAt)], ['已核验学生人数', stats.studentCount],
    ['累计学习秒数', stats.studySeconds], ['累计实训签退笔数', stats.sessions], ['累计学生实训秒数', stats.practiceSeconds],
    ['论坛有效经验', stats.effectiveQuestions], ['已有学习记录且暂未归属路线的学生', analytics.learnersWithoutRoute], [],
    ['日期（北京时间）', ...series.map(([, label]) => label), '线上学习秒数', '线下实训秒数'],
    ...analytics.chart.map(row => [row.day, ...series.map(([key]) => row[key]), row.studySeconds, row.practiceSeconds]),
    [], ['训练路线', '学习人数', '完成人数', '平均必过进度%'],
    ...analytics.tracks.map(track => [track.title, track.active, track.complete, track.progress]),
  ];
  const encode = value => {
    const raw = String(value ?? '');
    const safe = /^[\t\r\n ]*[=+\-@]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const documentUrl = URL.createObjectURL(new Blob(['\ufeff', rows.map(row => row.map(encode).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const download = document.createElement('a');
  download.href = documentUrl;
  download.download = '实验室运营统计-' + analytics.chart.at(-1).day + '.csv';
  download.click();
  setTimeout(() => URL.revokeObjectURL(documentUrl), 1000);
}

const panels = {
  community: { teams: teamsPage, mentors: mentorsPage, forum: forumPage, notices: communityNotices, feedback: feedbackPage },
  admin: { overview: adminOverview, reviews: adminReviews, 'auto-attempts': adminAutoAttempts, 'teaching-progress': renderTeachingProgress, people: adminPeople, publish: adminPublish, lessons: renderLessonEditor, 'operation-stations': renderOperationStations, practice: adminPractice,
    community: adminCommunity, materials: renderAdminMaterials, points: adminPoints, settings: adminSettings },
  wallet: { wallet: walletPage },
};

function pack(formElement) {
  const formData = new FormData(formElement);
  const payload = Object.fromEntries(formData);
  for (const element of formElement.querySelectorAll('input[type="checkbox"]:not([disabled])')) {
    if (element.value === 'on') payload[element.name] = element.checked;
  }
  for (const element of formElement.querySelectorAll('input[type="number"]')) {
    if (element.value !== '' && !element.disabled) payload[element.name] = Number(element.value);
  }
  for (const element of formElement.querySelectorAll('input[type="datetime-local"]')) {
    if (element.value) payload[element.name] = element.value + ':00+08:00';
  }
  if (formElement.querySelector('[name="checks"]')) payload.checks = formData.getAll('checks').map(Number);
  if (formElement.dataset.cmMode === 'track') {
    const original = JSON.parse(formElement.querySelector('[data-cm-track-original]').value);
    const lessons = formData.getAll('lessons');
    const selectedRequired = new Set(formData.getAll('requiredLessons'));
    const selectedModels = new Set(formData.getAll('models'));
    const changed = {
      lessons,
      requiredLessons: [...new Set([...original.requiredLessons, ...lessons])].filter(id => selectedRequired.has(id)),
      prerequisites: formData.getAll('prerequisites'),
      models: [...new Set([...original.models, ...selectedModels])].filter(model => selectedModels.has(model)),
    };
    for (const [key, ids] of Object.entries(changed)) {
      if (payload.id && JSON.stringify(ids) === JSON.stringify(original[key])) delete payload[key];
      else payload[key] = ids;
    }
    const unchangedRules = Object.entries(original.rules);
    if (payload.id && unchangedRules.every(([key, value]) => payload[key] === value)) {
      for (const [key] of unchangedRules) delete payload[key];
    }
  }
  if (formElement.dataset.cmMode === 'access') {
    payload.adminEmails = payload.adminEmails.split(/[\s,，;；]+/).filter(Boolean);
    payload.teacherEmails = payload.teacherEmails.split(/[\s,，;；]+/).filter(Boolean);
    payload.smtpSecure = payload.smtpSecure === 'true';
    if (payload.smtpPort === '') delete payload.smtpPort;
    if (!payload.smtpPassword) delete payload.smtpPassword;
  }
  if (formElement.dataset.cmMode === 'lab-location') payload.revision = Number(payload.revision);
  if (formElement.dataset.cmMode === 'forum-experience') {
    payload.effective = payload.effective === 'true';
    payload.expectedDecisionId = payload.expectedDecisionId || null;
  }
  if (formElement.dataset.cmMode === 'notice') payload.expectedRevision = payload.expectedRevision || null;
  if (formElement.dataset.cmMode === 'award' && payload.organizerScope?.trim() &&
      formElement.dataset.cmAwardScopeEntered === payload.organizerUrl?.trim()) payload.organizerScopeFor = payload.organizerUrl;
  return payload;
}

export async function bindCommunity(view, ctx) {
  const root = document.querySelector('[data-community-root]');
  if (!root) return;
  const panel = root.querySelector('[data-cm-panel]');
  const teacher = view === 'admin' && ctx.user?.role === 'teacher';
  const viewPanels = teacher ? { reviews: adminReviews, 'auto-attempts': adminAutoAttempts, 'teaching-progress': renderTeachingProgress } : panels[view];
  if (view === 'wallet' && !isVerified(ctx.user) || view === 'admin' && !['admin','teacher'].includes(ctx.user?.role)) {
    panel.innerHTML = view === 'admin' ? adminSignIn(ctx) : signIn(ctx, view);
    panel.removeAttribute('aria-busy');
    root.querySelector('[data-cm-auth]')?.addEventListener('click', () => ctx.openAccount());
    const testEntry = root.querySelector('[data-cm-test-admin]');
    testEntry?.addEventListener('click', async () => {
      testEntry.disabled = true;
      try { await ctx.startTestSession('admin'); }
      catch (error) { ctx.notice(error.message, 'error'); }
      finally { testEntry.disabled = false; }
    });
    return;
  }
  const requested = ctx.params.get('tab');
  const current = Object.hasOwn(viewPanels, requested) ? requested : Object.keys(viewPanels)[0];
  let data;
  function showAutoAnswer(block, { answer, ruleSnapshot }, focus = false) {
    const note = block.querySelector('[data-cm-auto-answer-note]');
    const output = block.querySelector('[data-cm-auto-answer-text]');
    if (answer == null || answer === '') {
      note.textContent = '此记录未保存原始提交。';
      note.hidden = false;
    } else {
      output.textContent = typeof answer === 'string' ? answer : JSON.stringify(answer, null, 2);
      block.querySelector('[data-cm-auto-answer-heading]').hidden = false;
      output.hidden = false;
      if (focus) output.focus({ preventScroll: true });
      note.hidden = true;
    }
    const rule = block.querySelector('[data-cm-auto-rule]');
    const info = rule.querySelector('[data-cm-auto-rule-info]');
    const prompt = rule.querySelector('[data-cm-auto-rule-prompt]');
    const rules = rule.querySelector('[data-cm-auto-rule-text]');
    if (ruleSnapshot) {
      const origins = {
        attempt: '提交时保存的规则快照', archive: '旧提交对应版本的发布记录', current: '旧提交与在用教案的验收版本号相同'
      };
      info.textContent = ['验收版本 ' + ruleSnapshot.version, origins[ruleSnapshot.origin],
        ruleSnapshot.sha256 ? '规则 SHA-256 ' + ruleSnapshot.sha256.slice(0, 12) : ''].filter(Boolean).join(' · ');
      if (ruleSnapshot.sha256) info.title = ruleSnapshot.sha256;
      if (ruleSnapshot.prompt) {
        prompt.textContent = ruleSnapshot.prompt;
        prompt.hidden = false;
      }
      if (ruleSnapshot.assessment) {
        rules.textContent = JSON.stringify({ ...ruleSnapshot.assessment,
          ...(ruleSnapshot.devicePractice ? {devicePractice:ruleSnapshot.devicePractice} : {}),
          ...(ruleSnapshot.simulation ? { simulation: ruleSnapshot.simulation } : {}),
          ...(ruleSnapshot.python ? { python: ruleSnapshot.python } : {}),
          ...(ruleSnapshot.competitionPython ? { competitionPython: ruleSnapshot.competitionPython } : {}),
          ...(ruleSnapshot.ros1 ? { ros1: ruleSnapshot.ros1 } : {}),
          ...(ruleSnapshot.bash ? { bash: ruleSnapshot.bash } : {}) }, null, 2);
        rules.hidden = false;
      }
    } else {
      info.textContent = '此记录缺少可核对的验收规则版本。';
    }
    rule.hidden = false;
    block.querySelector('[data-cm-auto-answer]').hidden = true;
  }

  async function loadAutoAnswer(button) {
    const block = button.closest('.cm-auto-source');
    const note = block.querySelector('[data-cm-auto-answer-note]');
    button.disabled = true;
    note.hidden = false;
    note.textContent = '正在读取原始提交…';
    try {
      const detail = await ctx.api('/api/admin/auto-attempts/' + encodeURIComponent(button.dataset.cmAutoAnswer));
      if (button.isConnected) showAutoAnswer(block, detail, true);
    } catch (error) {
      if (button.isConnected) note.textContent = error.message;
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }

  function paint() {
    if (!root.isConnected) return;
    const page = '<div class="cm-panel">' + viewPanels[current](ctx, data) + '</div>';
    if (view === 'admin') {
      const currentTitle = tabs.admin[current];
      const nav = teacher
        ? '<nav class="cm-nav-group" aria-label="教师工作台">' + adminRoute('reviews', '人工验收', current === 'reviews') +
          adminRoute('auto-attempts', tabs.admin['auto-attempts'], current === 'auto-attempts') +
          adminRoute('teaching-progress', tabs.admin['teaching-progress'], current === 'teaching-progress') + '<a href="#/field">真机复测与发布</a></nav>'
        : '<nav aria-label="管理页面">' + adminGroups.map(([group, ids]) =>
        '<div class="cm-nav-group"><span>' + group + '</span>' + ids.map(id => adminRoute(id, tabs.admin[id], id === current)).join('') +
        '</div>').join('') + '</nav>';
      const sidebar = '<div class="cm-admin-sidebar"><div class="cm-admin-desktop-nav">' + nav +
        '</div><details class="cm-admin-mobile-nav"><summary>管理导航 <span>' + currentTitle + '</span></summary>' + nav + '</details></div>';
      panel.innerHTML = '<div class="cm-admin-shell">' + sidebar + page + '</div>';

    } else {
      const tabList = tabs[view] ? '<nav class="cm-tabs" aria-label="页面分组">' + Object.entries(tabs[view]).map(([id, label]) =>
        '<a href="#/' + view + '?tab=' + id + '"' + (current === id ? ' aria-current="page"' : '') + '>' + label + '</a>').join('') + '</nav>' : '';
      panel.innerHTML = tabList + page;
    }
    panel.removeAttribute('aria-busy');
    syncFormControls();
    if (view === 'admin' && current === 'lessons') bindLessonEditor(panel, ctx, data);
    if (view === 'admin' && current === 'operation-stations') bindOperationStations(panel, ctx, data);
    if (view === 'admin' && current === 'overview') bindOperationsReadiness(panel, ctx, date);
    for (const sequence of panel.querySelectorAll('[data-cm-track-sequence]')) refreshTrackSequence(sequence);
    if (view === 'admin' && current === 'materials') bindAdminMaterials(panel, ctx, data);
    if (view === 'admin' && current === 'teaching-progress') bindTeachingProgress(panel, ctx);
  }

  function syncFormControls() {
    const wallet = root.querySelector('[data-cm-mode="wallet-request"]');
    if (wallet) syncWalletRequest(wallet, data);
    const quiz = root.querySelector('[data-cm-quiz]');
    if (quiz) {
      const active = quiz.closest('form').elements.kind.value === 'auto';
      quiz.hidden = !active;
      for (const field of quiz.querySelectorAll('input,textarea')) field.disabled = !active;
    }
    const manual = root.querySelector('[data-cm-manual]');
    if (manual) {
      const active = ['video', 'operation'].includes(manual.closest('form').elements.kind.value);
      manual.hidden = !active;
      for (const field of manual.querySelectorAll('input,textarea')) field.disabled = !active;
    }
    const accessForm = root.querySelector('[data-cm-mode="access"]');
    if (accessForm) {
      const fields = accessForm.elements;
      const requiresEmail = fields.mode.value === 'email';
      for (const name of ['adminEmails', 'smtpHost', 'smtpPort', 'smtpFrom']) fields[name].required = requiresEmail;
      const clearsPassword = Boolean(fields.smtpPasswordClear?.checked);
      const requiresPassword = requiresEmail && Boolean(fields.smtpUser.value.trim());
      fields.smtpPassword.disabled = clearsPassword;
      fields.smtpPassword.required = requiresPassword && !data.access?.smtpPasswordSet && !clearsPassword;
      fields.smtpPasswordClear?.setCustomValidity(clearsPassword && requiresPassword ?
        '正式模式下使用 SMTP 用户名时需要保留密码。' : '');
      syncSmtpTransition(accessForm);
    }
    const awardForm = root.querySelector('[data-cm-mode="award"]');
    if (awardForm) {
      for (const key of ['competition', 'level', 'team', 'work']) awardForm.elements[key].required = awardForm.elements.published.checked;
    }
    const trackForm = root.querySelector('[data-cm-mode="track"]');
    if (trackForm) {
      const confirmed = trackForm.elements.rulesStatus.value === 'confirmed';
      trackForm.elements.rulesUrl.required = confirmed;
      trackForm.elements.rulesVersion.required = confirmed;
    }
    const scheduleForm = root.querySelector('[data-cm-mode="schedule"]');
    if (scheduleForm) {
      const manual = scheduleForm.querySelector('[data-cm-schedule-manual]');
      manual.hidden = Boolean(scheduleForm.elements.mentorId.value);
      for (const field of manual.querySelectorAll('input')) field.disabled = manual.hidden;
    }
    for (const review of root.querySelectorAll('[data-cm-mode="review"]')) {
      if (review.elements.archived) review.elements.archived.disabled = review.elements.status.value !== 'passed';
      const returning = review.elements.status.value === 'rejected';
      review.elements.feedback.required = returning;
      review.querySelector('[data-cm-retest-hint]').hidden = !returning;
      const count = review.querySelector('[data-cm-review-count]');
      if (count) count.textContent = '确认 ' + review.querySelectorAll('[name="checks"]:checked').length +
        ' / ' + review.querySelectorAll('[name="checks"]').length + ' 项';
    }
    for (const repair of root.querySelectorAll('[data-cm-mode="repair"]')) {
      const action = repair.elements.deviceAction;
      const restore = action.querySelector('option[value="available"]');
      if (!restore) continue;
      restore.disabled = repair.elements.status.value !== 'resolved';
      if (restore.disabled && action.value === 'available') action.value = 'keep';
    }
  }
  let smtpFormRevision = 0;

  function smtpStatus(target, message, state) {
    target.hidden = false;
    target.textContent = message;
    target.dataset.state = state;
  }

  function refreshSmtpOverview() {
    const overview = root.querySelector('[data-cm-smtp-overview]');
    if (overview) overview.innerHTML = smtpOverview(data.access, ctx.escape);
    syncSmtpTransition(root.querySelector('[data-cm-mode="access"]'));
  }

  function syncSmtpTransition(form) {
    const guidance = transitionGuidance(form, data.access);
    const hint = form?.querySelector('[data-cm-access-transition]');
    if (hint) {
      hint.hidden = !guidance;
      const message = guidance?.message || '';
      if (hint.textContent !== message) hint.textContent = message;
      hint.dataset.ready = String(Boolean(guidance?.ready));
    }
    const draftPanel = root.querySelector('[data-cm-smtp-draft-panel]');
    if (draftPanel) draftPanel.hidden = !smtpDraftEdited(form, data.access);
    return guidance;
  }

  function invalidateSmtpPreview(input) {
    if (input.form?.dataset.cmMode !== 'access') return;
    input.form.querySelector('[data-cm-access-save-error]').hidden = true;
    syncSmtpTransition(input.form);
    if (!input.name.startsWith('smtp')) return;
    smtpFormRevision += 1;
    const draftPanel = root.querySelector('[data-cm-smtp-draft-panel]');
    if (draftPanel) {
      draftPanel.querySelector('[data-cm-mailbox]').innerHTML = smtpDraftMailbox(data.access, ctx.escape);
      draftPanel.querySelector('[data-cm-mailbox-feedback]').hidden = true;
    }
    const note = input.form.querySelector('[data-cm-smtp-draft-result]');
    if (!note.hidden) smtpStatus(note, '表单已修改，可重新检查当前填写的 SMTP 配置。', 'muted');
  }

  async function checkSmtp(button) {
    const editor = button.form;
    const note = editor.querySelector('[data-cm-smtp-draft-result]');
    const revision = smtpFormRevision;
    const editable = pack(editor);
    const smtpFields = Object.fromEntries(Object.entries(editable).filter(([name]) => name.startsWith('smtp')));
    button.disabled = true;
    smtpStatus(note, '正在检查 SMTP 连接和身份认证…', 'muted');
    try {
      const { savedConfig, checkedAt } = await ctx.api('/api/admin/access/check-smtp', { method: 'POST', body: smtpFields });
      if (!button.isConnected) return;
      if (savedConfig && checkedAt) {
        data.access.smtpReadiness = { ...data.access.smtpReadiness, connectionAt: checkedAt };
        refreshSmtpOverview();
      }
      if (revision !== smtpFormRevision) return;
      if (savedConfig) editor.elements.smtpPassword.value = '';
      syncSmtpTransition(editor);
      const delivery = data.access.smtpReadiness?.deliveryAt ? '收件回执已确认。' : '请完成收件测试来确认实际投递。';
      smtpStatus(note, savedConfig ? '已保存配置的 SMTP 连接检查通过。' + delivery :
        data.access.mode === 'email' ? '新配置的连接检查通过。请在下方完成新配置的收件测试。' :
          '当前表单通过连接检查。请先保存发信配置，再发送收件测试邮件。', 'passed');
    } catch (error) {
      if (button.isConnected && revision === smtpFormRevision) smtpStatus(note, error.message, 'failed');
    } finally { if (button.isConnected) button.disabled = false; }
  }

  async function runMailbox(formElement, button) {
    const section = formElement.closest('[data-cm-mailbox-section]');
    const feedback = section.querySelector('[data-cm-mailbox-feedback]');
    const controls = [...section.querySelectorAll('button[type="submit"]')];
    if (!button || controls.some(item => item.disabled)) return;
    const submit = new FormData(formElement);
    const send = formElement.dataset.cmMailboxAction === 'send';
    const draft = formElement.hasAttribute('data-cm-mailbox-draft');
    const editor = draft && root.querySelector('[data-cm-mode="access"]');
    if (draft && (!editor?.reportValidity() || !smtpDraftEdited(editor, data.access))) return;
    const revision = smtpFormRevision;
    const email = submit.get('email');
    const code = formElement.elements.namedItem('code');
    const body = send ? { email } : { email, code: submit.get('code') };
    if (draft) body.smtpDraft = Object.fromEntries(Object.entries(pack(editor)).filter(([name]) => name.startsWith('smtp')));
    if (code) code.value = '';
    controls.forEach(item => { item.disabled = true; });
    smtpStatus(feedback, send ? '正在发送校邮收件测试…' : '正在核验邮件回执码…', 'muted');
    try {
      const reply = await ctx.api('/api/admin/access/mailbox' + (send ? '' : '/confirm'), { method: 'POST', body });
      if (!section.isConnected || (draft && revision !== smtpFormRevision)) return;
      if (draft) section.querySelector('[data-cm-mailbox]').innerHTML = smtpDraftMailbox(data.access, ctx.escape, reply.smtpReadiness);
      else {
        data.access.smtpReadiness = reply.smtpReadiness;
        refreshSmtpOverview();
        section.querySelector('[data-cm-mailbox]').innerHTML = smtpMailbox(data.access, ctx.escape);
      }
      smtpStatus(feedback, send ? '测试邮件已发送。请在对应邮箱查看回执码。' :
        draft ? '新配置的收件已确认。请在 30 分钟内保存，并保留本次确认的邮箱。' :
          data.access.mode === 'test' ? '校邮收件已确认。保留当前配置和回执邮箱，即可切换正式模式。' : '校邮收件已确认。', 'passed');
      if (send) section.querySelector('input[name="code"]')?.focus();
      else feedback.focus({ preventScroll: true });
    } catch (error) {
      if (section.isConnected && (!draft || revision === smtpFormRevision)) {
        smtpStatus(feedback, error.message, 'failed');
        code?.focus();
      }
    } finally { controls.forEach(item => { if (item.isConnected) item.disabled = false; }); }
  }

  async function perform(button, endpoint, body = {}) {
    if (!button || button.disabled) return;
    const repairMessage = button.form?.querySelector('[data-cm-repair-message]');
    const feedbackMessage = button.form?.querySelector('[data-cm-feedback-error]');
    const versionMessage = button.form?.querySelector('[data-cm-forum-conflict], [data-cm-notice-conflict]');
    const noticeEdit = endpoint === '/api/admin/notices';
    const originalLabel = repairMessage && button.textContent;
    let repairSaved = false;
    let versionSaved = false;
    let versionStale = false;
    button.disabled = true;
    if (repairMessage) {
      repairMessage.hidden = true;
      button.textContent = '正在保存…';
    }
    if (feedbackMessage) feedbackMessage.hidden = true;
    if (versionMessage) versionMessage.hidden = true;
    try {
      const result = await ctx.api(endpoint, { method: 'POST', body });
      if (result.result?.removed !== undefined) {
        const { removed, alreadyMissing, failed, heldForCourseReview, heldForTeamReview } = result.result;
        ctx.notice([
          '已清理 ' + removed + ' 个视频',
          alreadyMissing && '核对原件已缺失 ' + alreadyMissing + ' 个',
          heldForCourseReview && '课程待审保留 ' + heldForCourseReview + ' 个',
          heldForTeamReview && '备赛待审保留 ' + heldForTeamReview + ' 个',
          failed && failed + ' 个稍后重试',
        ].filter(Boolean).join('，'));
      }
      else if (endpoint === '/api/admin/lab-location') ctx.notice(body.action === 'reset' ? '已恢复部署配置' : '签到位置已保存');
      else if (endpoint === '/api/admin/access' && result.reauthRequired) {
        ctx.notice(body.mode === 'email' ? '已启用正式模式，请使用武大邮箱重新登录' : '已启用测试模式，请重新选择身份');
        await ctx.reload();
        if (body.mode === 'email') ctx.openAccount();
        return;
      } else if (endpoint === '/api/admin/awards') {
        activeTabs.set('editAward', result.id);
        ctx.notice(body.published ? '竞赛成果已发布' : '竞赛成果已保存为草稿');
      } else if (endpoint === '/api/admin/tracks') {
        activeTabs.set('editTrack', result.id);
        ctx.notice('赛项与关卡顺序已保存');
      } else if (endpoint === '/api/community/feedback') {
        ctx.notice('反馈已提交，可在此查看处理进展');
        ctx.navigate('community', { tab: 'feedback', feedback: result.id });
        return;
      } else if (endpoint.startsWith('/api/admin/feedback/')) {
        const query = new URLSearchParams(ctx.params);
        query.set('tab', 'points');
        query.set('feedback', result.id);
        query.delete('focus');
        query.delete('feedbackState');
        ctx.notice('回复已保存');
        ctx.navigate('admin', Object.fromEntries(query));
        return;
      } else if (current === 'points' && endpoint.startsWith('/api/admin/wallet/')) {
        const id = endpoint.split('/')[4];
        activeTabs.set('walletRequest', id);
        activeTabs.set('walletRequestFocus', id);
        ctx.notice(endpoint.endsWith('/claim') ? '已接单并锁定回购金额' : endpoint.endsWith('/release') ? '已释放回购申请' :
          body.paidOffline ? '已登记线下付款' : '已保存申请处理结果');
      } else if (endpoint === '/api/lab/card' && body.action === 'reconcile') {
        ctx.notice('已登记内存卡归还');
      } else if (endpoint === '/api/lab/booking' && body.action === 'interrupt') {
        const outstanding = result.interruption?.openLoanCount;
        ctx.notice(outstanding ? '已登记实训中止，' + numberText(outstanding) + ' 张内存卡仍待归还' : '已登记实训中止');
      } else if (repairMessage) {
        repairSaved = true;
        activeTabs.set('openRepair', repairMessage.closest('[data-cm-repair]').dataset.cmRepair);
        ctx.notice('已保存报修处理结果');
      } else if (endpoint.startsWith('/api/admin/reviews/')) {
        ctx.notice(body.status === 'rejected' ? '已退回，学生可按补测要求重新提交' : '审核已保存');
      } else if (versionMessage) {
        versionSaved = true;
        if (noticeEdit) {
          activeTabs.set('editNotice', result.id);
          ctx.notice('通知已保存');
        } else ctx.notice(result.changed ? result.effective ? '已认定为有效经验' : '已撤回有效经验认定' : '认定状态已核对');
      } else if (endpoint === '/api/admin/schedules') {
        activeTabs.set('editSchedule', result.id);
        ctx.notice(body.id ? '培训排班已更新' : '培训排班已发布');
      } else if (/^\/api\/admin\/schedules\/[^/]+\/(cancel|complete|reward)$/.test(endpoint)) {
        if (endpoint.split('/')[4] === activeTabs.get('editSchedule')) activeTabs.delete('editSchedule');
        if (endpoint.endsWith('/reward')) ctx.notice(result.rewardAdded ? '已发放指导奖励 ' + numberText(result.reward) + ' 币' : '本次指导奖励已发放');
        else if (endpoint.endsWith('/cancel')) ctx.notice('培训排班已取消');
        else ctx.notice(result.rewardAdded ? '培训已完成，指导奖励已发放' : '已登记本次培训完成');
      } else ctx.notice('已保存');
      await ctx.reload();
    } catch (error) {
      if (versionMessage?.isConnected) {
        versionStale = error.status === 409;
        versionMessage.querySelector('[role="status"]').textContent = versionSaved ? (noticeEdit ? '通知' : '认定') + '已保存。刷新后可查看最新记录。' : error.message;
        versionMessage.hidden = false;
        versionMessage.querySelector('button').hidden = !versionSaved && !versionStale;
      } else if (feedbackMessage?.isConnected) {
        feedbackMessage.textContent = error.message;
        feedbackMessage.hidden = false;
        button.form.querySelector('[data-cm-refresh-feedback]').hidden = error.status !== 409;
      } else if (repairMessage?.isConnected) {
        repairMessage.textContent = repairSaved ? '处理结果已保存。刷新页面可查看最新记录。' : error.message;
        repairMessage.hidden = false;
      } else if (endpoint === '/api/admin/access' && button.isConnected) {
        const feedback = button.form.querySelector('[data-cm-access-save-error]');
        smtpStatus(feedback, error.message, 'failed');
        feedback.focus();
        if (error.status === 409) {
          const latest = await ctx.api('/api/admin/access').catch(() => null);
          if (latest && button.isConnected && latest.mode === data.access.mode) {
            data.access = latest;
            refreshSmtpOverview();
            const mailbox = root.querySelector('[data-cm-mailbox]');
            if (mailbox) mailbox.innerHTML = smtpMailbox(data.access, ctx.escape);
          }
        }
      } else ctx.notice(error.message, 'error');
    } finally {
      button.disabled = repairSaved || versionSaved || versionStale;
      if (repairMessage) button.textContent = originalLabel;
    }
  }
  root.addEventListener('change', event => {
    invalidateSmtpPreview(event.target);
    const walletFilter = event.target.closest('[data-cm-wallet-filter]');
    if (walletFilter) filterWalletHistory(walletFilter);
    else if (event.target.matches('[data-cm-track-select]')) refreshTrackSequence(event.target.closest('[data-cm-track-sequence]'));
    else if (event.target.name === 'cmTrackFilter') ctx.navigate(view, { tab: current, track: event.target.value });
    else if (event.target.name === 'mentorId') {
      const mentor = data.mentors.find(item => item.id === event.target.value);
      const track = event.target.form.elements.trackId;
      const mentorTrack = mentor?.trackId || mentor?.track;
      if (!track.value && [...track.options].some(item => item.value === mentorTrack)) track.value = mentorTrack;
      syncFormControls();
    } else syncFormControls();
  });
  root.addEventListener('input', event => {
    invalidateSmtpPreview(event.target);
    const awardForm = event.target.closest('[data-cm-mode="award"]');
    if (awardForm && event.target.name === 'organizerUrl') {
      const original = awardForm.querySelector('[data-cm-award-source-original]').value;
      const prior = awardForm.dataset.cmAwardOrganizerUrl ?? original;
      const next = event.target.value.trim();
      if (prior !== next) {
        if (prior) awardForm.elements.organizerScope.value = '';
        awardForm.dataset.cmAwardOrganizerUrl = next;
        delete awardForm.dataset.cmAwardScopeEntered;
        awardForm.querySelector('[data-cm-award-source-review]').hidden = !original || original === next;
      }
    } else if (awardForm && event.target.name === 'organizerScope') {
      awardForm.dataset.cmAwardScopeEntered = awardForm.elements.organizerUrl.value.trim();
    }
    if (event.target.name === 'amount' && event.target.form?.dataset.cmMode === 'wallet-request') syncWalletRequest(event.target.form, data);
    if (event.target.form?.dataset.cmMode === 'repair' && event.target.name === 'note') event.target.setCustomValidity('');
    if (event.target.name === 'smtpUser') syncFormControls();
    const trackForm = event.target.closest('[data-cm-mode="track"]');
    if (trackForm && ['rulesUrl', 'rulesVersion', 'ruleScope'].includes(event.target.name)) {
      trackForm.elements.rulesStatus.value = 'unverified';
      syncFormControls();
    }
  });
  root.addEventListener('invalid', event => {
    const editor = event.target.closest('[data-cm-mode="track"] details');
    if (editor) editor.open = true;
  }, true);
  root.addEventListener('toggle', event => {
    const item = event.target.dataset?.cmQuestion;
    const review = event.target.dataset?.cmReview;
    const experience = event.target.dataset?.cmForumExperience;
    if (item && event.target.open) activeTabs.set('openQuestion', item);
    if (review && event.target.open) activeTabs.set('openReview', review);
    if (experience && event.target.open) activeTabs.set('openForumExperience', experience);
    if (event.target.dataset?.cmWalletRequest && event.target.open) activeTabs.set('walletRequest', event.target.dataset.cmWalletRequest);
  }, true);
  root.addEventListener('submit', event => {
    if (event.target.matches('[data-cm-wallet-report-filter]')) {
      event.preventDefault();
      const params = new URLSearchParams(ctx.params);
      params.delete('focus');
      for (const [key, value] of new FormData(event.target)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      ctx.navigate('admin', Object.fromEntries(params));
      return;
    }
    if (event.target.matches('[data-cm-mailbox-action]')) {
      event.preventDefault();
      void runMailbox(event.target, event.submitter || event.target.querySelector('button[type="submit"]'));
      return;
    }
    if (event.target.matches('[data-cm-filter]')) {
      event.preventDefault();
      const params = Object.fromEntries(new FormData(event.target));
      ctx.navigate(view, { tab: current, ...params });
      return;
    }
    const formElement = event.target.closest('[data-cm-endpoint]');
    if (!formElement) return;
    event.preventDefault();
    const question = formElement.closest('[data-cm-question]');
    if (question) activeTabs.set('openQuestion', question.dataset.cmQuestion);
    const payload = pack(formElement);
    if (formElement.dataset.cmMode === 'repair') {
      payload.note = payload.note.trim();
      if (!payload.note) {
        formElement.elements.note.setCustomValidity('请填写处理说明。');
        formElement.elements.note.reportValidity();
        return;
      }
    }
    if (formElement.dataset.cmMode === 'review' && payload.status === 'rejected') payload.archived = false;
    if (formElement.dataset.cmMode === 'access' && payload.mode !== data.access?.mode) {
      if (payload.mode === 'email' && syncSmtpTransition(formElement)?.blocked) {
        formElement.querySelector('[data-cm-access-transition]').focus();
        return;
      }
      const message = payload.mode === 'email' ? '启用正式模式后，本机测试会话将结束。请使用管理员武大邮箱接收验证码并重新登录。继续切换？' :
        '启用测试模式后，当前会话将结束。继续切换？';
      if (!window.confirm(message)) return;
    }
    void perform(event.submitter, formElement.dataset.cmEndpoint, payload);
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-cm-refresh-feedback')) {
      const link = button.closest('[data-cm-feedback]')?.querySelector('.cm-feedback-link');
      if (link?.hash && link.hash !== location.hash) location.hash = link.hash;
      else void ctx.reload().catch(error => ctx.notice(error.message, 'error'));
      return;
    }
    if (button.matches('[data-cm-forum-refresh], [data-cm-notice-refresh]')) {
      button.disabled = true;
      void ctx.reload().catch(error => {
        button.disabled = false;
        ctx.notice(error.message, 'error');
      });
      return;
    }
    if (button.dataset.cmAutoAnswer) { void loadAutoAnswer(button); return; }
    if (button.dataset.cmTrackStepAction) return changeTrackSequence(button, data, ctx.escape);
    const { cmAuth, cmTeamGate, cmEndpoint, cmConfirm, cmState, cmEditTrack, cmEditNotice, cmEditAward, cmEditDevice, cmEditMentor, cmEditSchedule } = button.dataset;
    if (cmAuth !== undefined) return ctx.openAccount();
    if (button.dataset.cmExport) return downloadReport(button.dataset.cmExport, data);
    if (button.dataset.cmSmtpTest !== undefined) { void checkSmtp(button); return; }
    if (button.dataset.cmAccessModeFocus !== undefined) return root.querySelector('[data-cm-mode="access"] [name="mode"]')?.focus();
    if (cmTeamGate !== undefined) {
      const gate = [...panel.querySelectorAll('[data-team-gate]')].find(item => item.dataset.teamGate === cmTeamGate);
      if (gate) {
        gate.open = true;
        gate.querySelector('summary').focus({ preventScroll: true });
        gate.scrollIntoView({ block: 'start' });
      }
      return;
    }
    if (cmEditSchedule !== undefined) {
      activeTabs.set('editSchedule', cmEditSchedule);
      paint();
      root.querySelector('[data-cm-mode="schedule"] select[name="mentorId"]')?.focus();
      return;
    }
    for (const [key, value, selector] of [['editTrack', cmEditTrack, 'tracks'], ['editNotice', cmEditNotice, 'notices'],
      ['editAward', cmEditAward, 'awards'], ['editDevice', cmEditDevice, 'devices'], ['editMentor', cmEditMentor, 'mentors']]) {
      if (value === undefined) continue;
      activeTabs.set(key, value);
      paint();
      root.querySelector('form[data-cm-endpoint="/api/admin/' + selector + '"] input:not([type="hidden"])')?.focus();
      return;
    }
    if (!cmEndpoint || (cmConfirm && !window.confirm(cmConfirm))) return;
    const question = button.closest('[data-cm-question]');
    if (question) activeTabs.set('openQuestion', question.dataset.cmQuestion);
    void perform(button, cmEndpoint, cmState ? { status: cmState } : {});
  });
  try {
    if (view === 'admin' && current === 'auto-attempts') {
      const endpoint = '/api/admin/auto-attempts';
      const attempt = ctx.params.get('attempt');
      if (attempt) {
        const detail = await ctx.api(endpoint + '/' + encodeURIComponent(attempt)).catch(error => {
          if (error.status === 404) return null;
          throw error;
        });
        data = { detail };
      } else data = await ctx.api(endpoint + '?' + autoAttemptQuery(ctx.params));
    } else if (view === 'admin' && current === 'teaching-progress') {
      data = await loadTeachingProgress(ctx);
    } else if (view === 'admin' && current === 'operation-stations') {
      data = await ctx.api('/api/admin/operation-stations');
    } else if (view === 'admin' && current === 'materials') {
      const query = new URLSearchParams(ctx.params);
      query.delete('tab');
      data = await ctx.api('/api/admin/materials?' + query.toString());
    } else if (view === 'admin' && current === 'points') {
      const [points, report] = await Promise.all([
        ctx.api('/api/admin?section=points'),
        ctx.api(walletReportPath(ctx.params)).then(walletReport => ({ walletReport })).catch(error => ({ walletReportError: error.message })),
      ]);
      data = { ...points, ...report };
    } else if (view === 'admin' && current === 'settings') {
      const [admin, access, location, retention] = await Promise.all([
        ctx.api('/api/admin?section=settings'),
        ctx.api('/api/admin/access').then(value => ({ access: value })).catch(error => ({ accessError: error.message })),
        ctx.api('/api/admin/lab-location').then(value => ({ labLocation: value })).catch(error => ({ labLocationError: error.message })),
        ctx.api('/api/admin/videos/retention').then(value => ({ videoRetention: value })).catch(error => ({ videoRetentionError: error.message })),
      ]);
      data = { ...admin, ...access, ...location, ...retention };
    } else if (view === 'admin') {
      const query = new URLSearchParams({ section: current });
      if (ctx.params.get('days')) query.set('days', ctx.params.get('days'));
      if (current === 'lessons' && ctx.params.get('create') !== '1') {
        const lessonId = ctx.params.get('lessonId') || ctx.data.catalog.lessons[0]?.id;
        if (lessonId) query.set('lessonId', lessonId);
      }
      data = await ctx.api('/api/admin?' + query.toString());
    } else data = await ctx.api('/api/' + view);
    paint();
    if (current === 'auto-attempts' && Object.hasOwn(data, 'detail')) {
      if (!panel.isConnected) return;
      if (data.detail) {
        const record = panel.querySelector('[data-cm-auto-attempt]');
        showAutoAnswer(record.querySelector('.cm-auto-source'), data.detail);
        record.querySelector('summary').focus();
      } else panel.querySelector('[data-cm-auto-missing]')?.focus();
      return;
    }
    const focus = ctx.params.get('focus');
    const feedbackFocus = ((view === 'community' && current === 'feedback') || (view === 'admin' && current === 'points')) && ctx.params.get('feedback');
    const walletFocus = view === 'admin' && current === 'points' && (activeTabs.get('walletRequestFocus') || ctx.params.get('request'));
    if (feedbackFocus) {
      const ticket = [...panel.querySelectorAll('[data-cm-feedback]')].find(item => item.dataset.cmFeedback === feedbackFocus);
      (ticket?.querySelector('summary, h3') || panel.querySelector('[data-cm-focus="feedback"]'))?.focus();
    } else if (walletFocus) {
      activeTabs.delete('walletRequestFocus');
      const selected = [...panel.querySelectorAll('[data-cm-wallet-request]')].find(item => item.dataset.cmWalletRequest === walletFocus);
      (selected?.querySelector('summary') || panel.querySelector('[data-cm-focus="requests"]'))?.focus();
    } else if (['repairs', 'requests', 'feedback', 'access-settings', 'lab-location', 'video-retention', 'forum'].includes(focus)) {
      const target = panel.querySelector('[data-cm-focus="' + focus + '"]');
      target?.focus();
    }
  } catch (error) {
    if (!panel.isConnected) return;
    panel.removeAttribute('aria-busy');
    panel.innerHTML = empty(ctx.escape(error.message));
  }
}

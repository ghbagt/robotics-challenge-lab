const statuses = [
  ['not-started', '未开始'], ['started', '学习中'], ['pending', '待审核'], ['rejected', '需补交'], ['passed', '已通过'],
];
const statusLabel = new Map(statuses);
const teamState = { closed: '（已关闭招募）', disbanded: '（已解散）' };
const tab = 'teaching-progress';
const endpoint = '/api/admin/teaching-progress';

export async function loadTeachingProgress(ctx) {
  const query = new URLSearchParams(ctx.params);
  query.delete('tab');
  for (const key of ['lesson', 'team', 'status', 'q']) {
    if (query.getAll(key).length === 1 && query.get(key) === '') query.delete(key);
  }
  try {
    return await ctx.api(endpoint + '?' + query);
  } catch (error) {
    if (error.status === 400) return { filterError: error.message };
    throw error;
  }
}

function progressLink(ctx, query) {
  return '#/admin?' + ctx.escape(new URLSearchParams({ tab, ...query }).toString());
}

function choice(e, label, name, values, current) {
  return '<label class="field"><span>' + label + '</span><select name="' + name + '">' +
    values.map(({ id, title }) => '<option value="' + e(id) + '"' + (id === current ? ' selected' : '') +
      '>' + e(title) + '</option>').join('') + '</select></label>';
}

export function renderTeachingProgress(ctx, data) {
  const e = ctx.escape;
  const sectionTitle = '<div class="cm-workspace-title"><div><h2 id="tp-heading">关卡进度</h2>' +
    '<p class="muted">按赛道、训练关卡和队伍查看学生当前验收状态。</p></div></div>';
  if (data.filterError) return sectionTitle + '<div class="card tp-empty"><p role="alert">' + e(data.filterError) +
    '</p><a class="btn" href="' + progressLink(ctx, {}) + '">重置筛选</a></div>';
  if (!data.track) return sectionTitle + '<p class="empty">暂无已发布的赛道关卡。</p>';

  const query = { track: data.track.id, lesson: data.lesson.id };
  if (data.team) query.team = data.team.id;
  if (data.search) query.q = data.search;
  const countLinks = [['all', '全部', data.cohort], ...statuses.map(([id, label]) => [id, label, data.counts[id]])];
  const filters = '<form class="card tp-filters" data-teaching-progress-filters data-cm-filter aria-label="筛选关卡进度">' +
    choice(e, '培训赛道', 'track', data.tracks, data.track.id) +
    choice(e, '训练关卡', 'lesson', data.lessons.map(lesson =>
      ({ id: lesson.id, title: lesson.title + (lesson.required ? '' : '（选修）') })), data.lesson.id) +
    choice(e, '参赛队伍', 'team', [{ id: '', title: '赛道全部学生' }, ...data.teams.map(team =>
      ({ id: team.id, title: team.title + (teamState[team.status] || '') }))], data.team?.id || '') +
    '<label class="field"><span>学生姓名或学号</span><input name="q" maxlength="120" value="' + e(data.search) + '"></label>' +
    '<input type="hidden" name="status" value="' + e(data.status) + '"><button type="submit" class="btn btn-primary">筛选</button>' +
    (data.team || data.search || data.status !== 'all' ? '<a class="tp-filter-reset" href="' +
      progressLink(ctx, { track: query.track, lesson: query.lesson }) + '">清除筛选</a>' : '') +
    '</form>';
  const counts = '<nav class="tp-status-counts" aria-label="关卡状态">' + countLinks.map(([id, name, number]) =>
    '<a href="' + progressLink(ctx, { ...query, status: id }) + '"' + (id === data.status ? ' aria-current="page"' : '') +
    '><span>' + name + '</span><strong>' + e(number) + '</strong></a>').join('') + '</nav>';
  const lessonUrl = '#/training?' + e(new URLSearchParams({ track: query.track, lesson: query.lesson }).toString());
  const rosterNote = data.team
    ? (data.team.status === 'disbanded' ? '显示解散时保留的名单及学生当前通关状态。' : '显示该队伍现有的已核验学生。')
    : '按学习路线记录、赛道专属关卡或队伍名单归属。';
  const rows = data.rows.map(row => '<li class="tp-student">' +
    '<div class="tp-identity"><strong>' + e(row.name || '姓名待登记') + '</strong><small>' + e(row.studentId || '学号未登记') +
    '</small></div><div class="tp-team"><small>所属队伍</small><span>' +
    (row.teams.length ? row.teams.map(team => e(team.title + (teamState[team.status] || ''))).join('、') : '暂无队伍') +
    '</span></div><div class="tp-lesson-state"><span class="tp-status" data-status="' + e(row.status) + '">' + e(statusLabel.get(row.status)) +
    '</span></div><div class="tp-route-total"><small>赛道必过</small><span>' + (data.required
      ? '<strong>' + e(row.passed) + '</strong> / ' + e(data.required) : '无必过关卡') + '</span></div></li>').join('');
  const pageLink = (number, label, rel) => '<a class="btn" rel="' + rel + '" href="' +
    progressLink(ctx, { ...query, status: data.status, page: number }) + '">' + label + '</a>';
  const page = data.pages > 1 ? '<nav class="tp-pagination" aria-label="关卡进度分页">' +
    (data.page > 1 ? pageLink(data.page - 1, '上一页', 'prev') : '') + '<span>第 ' + data.page + ' / ' + data.pages +
    ' 页</span>' + (data.page < data.pages ? pageLink(data.page + 1, '下一页', 'next') : '') + '</nav>' : '';
  return sectionTitle + filters + '<section class="card tp-results" aria-labelledby="tp-results-title"><header class="tp-results-header">' +
    '<div><h3 id="tp-results-title">' + e(data.lesson.title + (data.lesson.required ? '' : '（选修）')) + '</h3><p class="muted">' + e(data.team?.title || data.track.title) +
    ' · ' + e(rosterNote) + '</p></div><a class="btn" href="' + lessonUrl + '">查看课程</a></header>' +
    (data.lesson.models.length ? '<p class="tp-models">实机验收按本赛道机型统计 · ' + e(data.lesson.models.join('、')) + '</p>' : '') +
    counts + '<p role="status" class="tp-total muted">显示 ' + e(data.total) + ' / ' + e(data.cohort) + ' 名学生</p>' +
    (rows ? '<ul class="tp-students">' + rows + '</ul>' : '<p class="empty">' +
      (data.cohort ? '该关卡没有符合所选状态的学生。' : '当前范围没有匹配的已核验学生。') + '</p>') + page + '</section>';
}

export function bindTeachingProgress(panel, ctx) {
  const form = panel.querySelector('[data-teaching-progress-filters]');
  form?.elements.track.addEventListener('change', () => {
    const { track, q } = form.elements;
    ctx.navigate('admin', { tab, track: track.value, ...(q.value.trim() ? { q: q.value.trim() } : {}) });
  });
}

const endpoint = '/api/admin/operation-stations';
const lessonNames = { ssh: 'SSH 登录练习', vpn: 'VPN 连接验证' };
const stateNames = { active: '有效', expired: '已到期', revoked: '已撤销', replaced: '已更换', inactive: '环境已停用' };
const chinaTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });
const date = value => value && Number.isFinite(new Date(value).getTime()) ? chinaTime.format(new Date(value)) : '—';
const pill = (label, state) => '<span class="cm-tag cm-tag-' + (state ? 'green' : 'neutral') + '">' + label + '</span>';
const field = (label, markup) => '<label class="field"><span>' + label + '</span>' + markup + '</label>';
const write = (name, label, value, limit, e, settings = '') =>
  field(label, '<input name="' + name + '" value="' + e(value ?? '') + '" maxlength="' + limit + '" ' + settings + ' required>');
const choose = (name, label, options, current, e, empty) => field(label,
  '<select name="' + name + '" required>' + (empty ? '<option value="">' + empty + '</option>' : '') +
  options.map(([id, title]) => '<option value="' + e(id) + '"' + (current === id ? ' selected' : '') + '>' + e(title) + '</option>').join('') + '</select>');
const check = (name, label, checked) => '<label class="cm-check"><input type="checkbox" name="' + name + '"' +
  (checked ? ' checked' : '') + '> ' + label + '</label>';
const detailsFields = {
  ssh: [['host', '课程练习主机名或地址', 253], ['port', '端口', 5, 'type="number" min="1" max="65535"'],
    ['accountAlias', '练习账号标识', 64], ['practicePath', '练习文件相对路径', 180], ['hostFingerprint', '主机指纹（SHA256）', 50]],
  vpn: [['profileName', '官方网络或配置名称', 100], ['targetUrl', '授权核验页（HTTPS）', 512, 'type="url"'],
    ['expectedVisible', '接入后可核对的页面文字', 250]],
};

function stationDetails(lessonId, details, e) {
  return detailsFields[lessonId].map(([key, label, limit, settings]) =>
    write(key, label, details[key] ?? (key === 'port' ? 22 : ''), limit, e, settings)).join('');
}

function trainingMode(ctx) {
  return ctx.data.access?.testAvailable
    ? '<p>本机测试使用独立试用数据。先在另一窗口创建测试学生，再在此录入测试环境并明确分配；学生返回对应关卡领取核验任务。</p>'
    : '<p>先核对课程授权环境，再向指定学生分配。账号凭证与联网配置由组织者按实验室流程发放。</p>';
}

function policiesBlock(data, e) {
  return '<section class="card op-station-policy"><h3>领取要求</h3>' +
    '<p class="muted">开启后，学生需要有本关有效分配才能领取核验任务。启用前先配置环境并分配学生。</p>' +
    data.policies.map(item => '<form class="op-station-policy-row" data-op-form="policy" data-op-lesson="' + e(item.lessonId) + '">' +
      check('required', e(lessonNames[item.lessonId]) + '须先分配环境', item.required) +
      '<button type="submit" class="btn">保存</button></form>').join('') + '</section>';
}

function inventoryRows(data, e, lessonFilter) {
  const items = data.stations.filter(station => !lessonFilter || station.lessonId === lessonFilter);
  if (!items.length) return '<p class="empty">当前范围暂无训练环境。</p>';
  return items.map(item => {
    const host = item.details.host;
    const connected = item.lessonId === 'ssh' ? (host.includes(':') ? '[' + host + ']' : host) + ':' + item.details.port : item.details.targetUrl;
    const technical = item.lessonId === 'ssh'
      ? [['练习账号标识', item.details.accountAlias], ['练习文件相对路径', item.details.practicePath], ['主机指纹', item.details.hostFingerprint]]
      : [['网络配置', item.details.profileName], ['授权核验页', item.details.targetUrl], ['接入后页面文字', item.details.expectedVisible]];
    const detail = '<details><summary>连接参数</summary><dl class="cm-dl">' + technical.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl></details>';
    return '<article class="op-station-row"><div><strong>' + e(item.label) + '</strong><p class="muted">' +
      e(lessonNames[item.lessonId]) + ' · ' + e(connected) + '</p><p class="muted">' +
      (item.lessonId === 'ssh' ? e(item.details.practicePath) : e(item.details.profileName)) + '</p></div>' +
      '<div class="op-station-state">' + pill(item.active ? '已启用' : '已停用', item.active) +
      (item.receiptRequired ? '<span class="pill">' + (item.signingConfigured ? '签名回执已配置' : '待配置回执密钥') + '</span>' : '') + '</div><div class="op-station-actions">' +
      '<button type="button" class="btn" data-op-edit="' + e(item.id) + '">编辑</button>' +
      '<button type="button" class="btn" data-op-toggle="' + e(item.id) + '">' + (item.active ? '停用' : '启用') + '</button>' +
      (item.active ? '<button type="button" class="btn" data-op-allocate="' + e(item.id) + '">分配学生</button>' : '') + '</div>' + detail + '</article>';
  }).join('');
}

function assignmentsRows(data, e, { lessonFilter = '', stateFilter = '', search = '' } = {}) {
  const term = search.trim().toLowerCase();
  const items = data.assignments.filter(item => (!lessonFilter || item.lessonId === lessonFilter) &&
    (!stateFilter || item.state === stateFilter) && (!term || [item.name, item.studentId, item.label]
      .some(value => String(value || '').toLowerCase().includes(term))));
  if (!items.length) return '<p class="empty">当前筛选下暂无分配记录。</p>';
  return items.map(item => '<article class="op-station-row" data-op-assignment-row="' + e(item.id) +
    '"><div><strong>' + e(item.name || item.userId) + '</strong><p class="muted">学号 ' + e(item.studentId || '—') +
    '</p><p>' + e(lessonNames[item.lessonId]) + ' · ' + e(item.label) + '</p><p class="muted">来源　管理员分配</p>' +
    (item.accountAlias ? '<p class="muted">分配账号 ' + e(item.accountAlias) + '</p>' : '') + '</div>' +
    '<div class="op-station-state">' + pill(e(stateNames[item.state] || item.state), item.state === 'active') +
    '<p class="muted">生效 ' + e(date(item.assignedAt)) + '</p><p class="muted">到期 ' + e(date(item.expiresAt)) + '</p>' +
    (item.endedAt ? '<p class="muted">结束 ' + e(date(item.endedAt)) + '</p>' : '') + '</div>' +
    '<div class="op-station-actions">' +
    (data.students.some(student => student.id === item.userId) && data.stations.some(station => station.active && station.lessonId === item.lessonId)
      ? '<button type="button" class="btn" data-op-reassign="' + e(item.id) + '">重新分配</button>' : '') +
    (item.state === 'active' ? '<button type="button" class="btn" data-op-revoke="' + e(item.id) + '">撤销</button>' : '') +
    '</div></article>').join('');
}

function stationForm(station, e, fallbackLesson = 'ssh') {
  const lessonId = station?.lessonId || fallbackLesson;
  return '<form class="cm-form" data-op-form="station"><h3>' + (station ? '编辑环境' : '新建环境') + '</h3>' +
    (station ? '<input type="hidden" name="id" value="' + e(station.id) + '"><input type="hidden" name="lessonId" value="' +
      e(lessonId) + '"><p class="muted">' + e(lessonNames[lessonId]) + '</p>' :
      choose('lessonId', '适用关卡', Object.entries(lessonNames), lessonId, e)) +
    write('label', '环境名称', station?.label, 100, e) +
    '<div class="op-station-fields" data-op-details>' + stationDetails(lessonId, station?.details || {}, e) + '</div>' +
    check('active', '环境已启用，可分配给学生', station?.active ?? true) +
    check('receiptRequired', '领取任务后须提交此环境发出的核验回执', station?.receiptRequired ?? false) +
    '<p class="muted">仅对已接入签名回执的课程环境启用回执。凭证、签名密钥、二维码和配置文件通过实验室专用渠道管理。</p>' +
    '<div class="op-station-actions"><button type="submit" class="btn btn-primary">保存环境</button>' +
    (station ? '<button type="button" class="btn" data-op-new>新建其他环境</button>' : '') + '</div></form>';
}

function allocationForm(data, selection, e, prior = null) {
  const available = data.stations.filter(item => item.active);
  if (!available.length || !data.students.length) {
    return '<p class="empty">分配前先启用训练环境，并确保学生已进入平台完成身份核验。</p>';
  }
  const stationOptions = available.map(item => [item.id, lessonNames[item.lessonId] + ' · ' + item.label]);
  const studentOptions = data.students.map(item => [item.id, item.name + ' · ' + (item.studentId || '—')]);
  return '<form class="cm-form" data-op-form="assignment">' +
    choose('stationId', '启用的训练环境', stationOptions, selection, e, '请选择环境') +
    choose('userId', '分配给学生', studentOptions, prior?.userId || '', e, '请选择学生') +
    '<div data-op-alias hidden>' + field('本次 SSH 练习账号（可选）',
      '<input name="accountAlias" maxlength="64" value="' + e(prior?.accountAlias || '') + '" disabled>') + '</div>' +
    write('minutes', '有效时长（分钟）', 60, 4, e, 'type="number" min="5" max="1440" step="1"') +
    '<p class="muted">自保存起生效，时间按北京时间显示。重新分配同一关会更新该学生的在用分配。</p>' +
    '<button type="submit" class="btn btn-primary">确认分配</button></form>';
}

export function renderOperationStations(ctx, data) {
  const e = ctx.escape;
  const enabled = data.stations.filter(item => item.active).length;
  const active = data.assignments.filter(item => item.state === 'active').length;
  return '<section class="op-station-page" data-op-page><div class="cm-workspace-title"><div><h2>训练连接环境</h2>' +
    '<p class="muted">管理 SSH 与 VPN 练习入口、适用关卡和学生分配。</p></div>'+ 
    '<div class="cm-workspace-actions op-station-header-actions">' + 
    choose('inventoryLesson', '查看范围', [['', '全部关卡'], ...Object.entries(lessonNames)], '', e) + 
    '<button type="button" class="btn" data-op-refresh>刷新</button></div></div>' +
    '<dl class="op-station-counts"><div class="card"><dt>已启用环境</dt><dd>' + enabled + '</dd></div>' +
    '<div class="card"><dt>当前有效分配</dt><dd>' + active + '</dd></div></dl>' +
    '<aside class="cm-field-note op-station-help">' + trainingMode(ctx) + '</aside>' + policiesBlock(data, e) +
    '<div class="op-station-layout"><section class="card op-station-inventory"><h3>训练环境</h3>' +
    '<div class="op-station-list" data-op-inventory>' + inventoryRows(data, e, '') + '</div></section>' +
    '<section class="card op-station-edit" data-op-edit-panel>' + stationForm(null, e) + '</section></div>' +
    '<div class="op-station-layout"><section class="card op-station-inventory"><h3>学生分配记录</h3>' +
    '<div class="op-station-fields">' + field('查找学生或环境', '<input type="search" name="assignmentSearch" maxlength="80">') +
    choose('assignmentStatus', '分配状态', [['', '全部状态'], ...Object.entries(stateNames)], '', e) +
    '</div><div class="op-station-list" data-op-assignments>' + assignmentsRows(data, e) + '</div></section>' +
    '<section class="card op-station-allocate" data-op-allocate-panel><h3>分配训练环境</h3><div data-op-allocation>' +
    allocationForm(data, '', e) + '</div></section></div>' +
    '<p data-op-feedback class="op-station-feedback muted" role="status" hidden></p></section>';
}

function requestValues(form) {
  const raw = Object.fromEntries(new FormData(form));
  const type = form.dataset.opForm;
  if (type === 'policy') return { lessonId: form.dataset.opLesson, required: form.elements.required.checked };
  if (type === 'assignment') return { stationId: raw.stationId, userId: raw.userId, minutes: Number(raw.minutes),
    ...(raw.accountAlias?.trim() ? { accountAlias: raw.accountAlias.trim() } : {}) };
  const { id, lessonId, label } = raw;
  const details = Object.fromEntries(detailsFields[lessonId].map(([key]) => [key, key === 'port' ? Number(raw[key]) : raw[key].trim()]));
  return { ...(id ? { id } : {}), lessonId, label: label.trim(), active: form.elements.active.checked,
    receiptRequired: form.elements.receiptRequired.checked, details };
}

export function bindOperationStations(root, ctx, data) {
  const area = root.querySelector('[data-op-page]');
  if (!area) return;
  const e = ctx.escape;
  const edit = area.querySelector('[data-op-edit-panel]');
  const allocation = area.querySelector('[data-op-allocation]');
  const feedback = area.querySelector('[data-op-feedback]');
  const inventoryFilter = area.querySelector('[name="inventoryLesson"]');
  const statusFilter = area.querySelector('[name="assignmentStatus"]');
  const search = area.querySelector('[name="assignmentSearch"]');
  let busy = false;

  function filter() {
    area.querySelector('[data-op-inventory]').innerHTML = inventoryRows(data, e, inventoryFilter.value);
    area.querySelector('[data-op-assignments]').innerHTML = assignmentsRows(data, e, { lessonFilter: inventoryFilter.value,
      stateFilter: statusFilter.value, search: search.value });
  }

  async function save(button, path, body, message) {
    if (busy) return;
    busy = true;
    button.disabled = true;
    try {
      await ctx.api(endpoint + path, { method: 'POST', body });
      ctx.notice(message);
      await ctx.reload();
    } catch (error) {
      if (area.isConnected) {
        feedback.hidden = false;
        feedback.textContent = error.message;
        ctx.notice(error.message, 'error');
      }
    } finally {
      if (button.isConnected) button.disabled = false;
      busy = false;
    }
  }

  function openEdit(station) {
    edit.innerHTML = stationForm(station, e, inventoryFilter.value || 'ssh');
    edit.querySelector('[name="label"]').focus();
  }

  function updateAlias(form) {
    if (!form) return;
    const station = data.stations.find(item => item.id === form.elements.stationId.value);
    const block = form.querySelector('[data-op-alias]');
    const input = form.elements.accountAlias;
    block.hidden = station?.lessonId !== 'ssh';
    input.disabled = block.hidden;
    input.placeholder = station?.details.accountAlias || '';
  }

  function openAllocation(stationId, prior) {
    allocation.innerHTML = allocationForm(data, stationId, e, prior);
    const form = allocation.querySelector('[data-op-form="assignment"]');
    updateAlias(form);
    form?.elements.userId.focus();
  }

  area.addEventListener('input', (event) => { if (event.target === search) filter(); });
  area.addEventListener('change', (event) => {
    const input = event.target;
    if (input === inventoryFilter || input === statusFilter) return filter();
    if (input.name === 'stationId' && input.form?.dataset.opForm === 'assignment') updateAlias(input.form);
    if (input.name === 'lessonId' && input.form?.dataset.opForm === 'station') {
      input.form.querySelector('[data-op-details]').innerHTML = stationDetails(input.value, {}, e);
    }
  });
  area.addEventListener('submit', (event) => {
    const form = event.target;
    const type = form.dataset.opForm;
    if (!type) return;
    event.preventDefault();
    const [path, message] = { station: ['', '训练环境已保存'], assignment: ['/assignments', '已分配训练环境'],
      policy: ['/policies', '领取要求已保存'] }[type];
    const button = event.submitter || form.querySelector('button[type="submit"]');
    void save(button, path, requestValues(form), message);
  });
  area.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    const tags = button.dataset;
    if (tags.opRefresh !== undefined) { void ctx.reload(); return; }
    if (tags.opNew !== undefined) return openEdit(null);
    if (tags.opEdit) return openEdit(data.stations.find(item => item.id === tags.opEdit));
    if (tags.opAllocate) return openAllocation(tags.opAllocate);
    if (tags.opReassign) {
      const prior = data.assignments.find(item => item.id === tags.opReassign);
      const alternatives = data.stations.filter(item => item.active && item.lessonId === prior.lessonId);
      const station = alternatives.find(item => item.id === prior.stationId) || alternatives[0];
      return openAllocation(station?.id, prior);
    }
    if (tags.opToggle) {
      const station = data.stations.find(item => item.id === tags.opToggle);
      if (station.active && !window.confirm('停用此环境？学生将按更新后的环境状态领取任务。')) return;
      const { id, lessonId, label, active, receiptRequired, details } = station;
      void save(button, '', { id, lessonId, label, active: !active, receiptRequired, details }, active ? '训练环境已停用' : '训练环境已启用');
    }
    if (tags.opRevoke && window.confirm('撤销该学生的分配？')) {
      void save(button, '/assignments/' + encodeURIComponent(tags.opRevoke) + '/revoke', {}, '已撤销学生分配');
    }
  });
}

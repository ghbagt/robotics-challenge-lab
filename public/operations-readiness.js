const formatter = new Intl.NumberFormat('zh-CN');
const count = value => Number.isSafeInteger(value) && value >= 0 ? formatter.format(value) : '—';
const assessmentNames = { disabled: '未启用', wasm: 'WebAssembly', docker: 'Docker' };
const graderStates = { passed: '自检通过', failed: '自检未通过', unavailable: '评测环境不可用', disabled: '评测已停用' };

function metrics(values, e) {
  return '<dl class="cm-readiness-metrics">' + values.map(([label, value]) =>
    '<div><dt>' + e(label) + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl>';
}

function connection(item, label, date, e) {
  if (!item) return '<section><h4>' + label + '</h4><p class="muted">暂无状态。</p></section>';
  return '<section><h4>' + label + '</h4>' + metrics([
    ['工位', count(item.activeStations) + ' 个启用 · ' + (item.assignmentRequired ? '须先分配' : '未强制预分配')],
    ['已配签名密钥', count(item.signingConfiguredStations) + ' / ' + count(item.receiptStations) + ' 个要求回执的工位'],
    ['已核验回执', count(item.verifiedReceipts) + ' 条' + (item.lastVerifiedAt ? ' · 最近 ' + date(item.lastVerifiedAt) : '')]
  ], e) + '</section>';
}

function routeKitMismatches(items, e) {
  if (!items?.length) return '';
  return '<section class="cm-readiness-route-gaps"><h4>必修关卡的机型覆盖缺口</h4><ul>' + items.map(item => {
    const link = '#/kits-admin?' + new URLSearchParams({ lessonId: item.lessonId });
    return '<li><a href="' + e(link) + '">' + e(item.trackTitle + ' · ' + item.lessonTitle) + '</a><p>' +
      e('当前缺少 ' + (item.missingModels || item.expectedModels).join('、') +
        (item.currentVersion ? ' · 当前版本 ' + item.currentVersion : ' · 暂无公开版本')) + '</p></li>';
  }).join('') + '</ul></section>';
}

function graderCheckMarkup(check, e, date) {
  if (!check) return '<p class="muted">尚无管理员自检记录。</p>';
  const trace = [
    [check.backend === 'docker' ? '镜像 ID' : 'WebAssembly 组件', check.artifactSha256],
    ['预编译产物', check.runtimeSha256], ['评测脚本', check.runnerSha256],
  ].filter(([, digest]) => /^[a-f0-9]{64}$/.test(digest || ''));
  const cases = check.checks.map(item => (item.id === 'correct' ? '正确样例' : '错误样例') +
    ' · ' + (item.passed ? (item.id === 'correct' ? '通过' : '已拒绝') : '判定异常') + ' · ' + count(item.cases) + ' 个用例');
  return '<p class="muted"><strong>' + e(graderStates[check.status] || '有自检记录') + '</strong> · ' + e(date(check.checkedAt)) +
    ' · ' + e(check.currentProcess ? '本次服务启动后' : '此前启动记录') + '</p>' +
    (cases.length ? '<ul class="cm-grader-cases">' + cases.map(item => '<li>' + e(item) + '</li>').join('') + '</ul>' : '') +
    (trace.length ? '<details class="cm-grader-digests"><summary>查看运行摘要</summary><dl>' + trace.map(([label, digest]) =>
      '<div><dt>' + e(label) + '</dt><dd><code>' + e(digest) + '</code></dd></div>').join('') + '</dl></details>' : '');
}

function fieldEvidenceMarkup(report, e, date) {
  const fieldLink = (item, title) => '<a href="' + e('#/field?' + new URLSearchParams({
    lessonId: item.lessonId, packageSha256: item.packageSha256
  })) + '">' + e(title) + '</a>';
  const evidence = report.evidenceGaps || [];
  const gaps = report.routeGaps || [];
  return '<p class="muted">本次核验于 ' + e(date(report.checkedAt)) + ' 完成。</p>' + metrics([
    ['原件完整且设备可预约', count(report.readyPackages) + ' 个 ZIP · ' + count(report.readyAssets) + ' 台'],
    ['原件完整、设备维护中', count(report.maintenanceAssets) + ' 台'],
    ['原件核验未通过', count(report.needsEvidence) + ' 条登记']
  ], e) + (evidence.length ? '<details class="cm-readiness-route-gaps" open><summary>查看核验未通过的放行</summary><ul>' +
    evidence.map(item => '<li>' + fieldLink(item, item.lessonTitle + ' · ' + item.version) + '<p>' + count(item.count) +
      ' 条登记需核对</p></li>').join('') + '</ul></details>' : '') +
    (gaps.length ? '<details class="cm-readiness-route-gaps"><summary>查看 ' + count(gaps.length) + ' 项必修课待就绪机型</summary><ul>' +
      gaps.map(item => '<li>' + fieldLink(item, item.trackTitle + ' · ' + item.lessonTitle) + '<p>' +
        e(item.missingModels.join('、')) + '</p></li>').join('') + '</ul></details>' : '');
}

export function bindOperationsReadiness(root, ctx, date) {
  const fieldCheck = root.querySelector('[data-cm-field-check]');
  const fieldOutput = root.querySelector('[data-cm-field-check-result]');
  fieldCheck?.addEventListener('click', async () => {
    if (fieldCheck.disabled) return;
    fieldCheck.disabled = true;
    fieldOutput.textContent = '正在核对当前版本已登记的放行原件…';
    try {
      const report = await ctx.api('/api/admin/field-readiness', { method: 'POST', body: {} });
      if (fieldOutput.isConnected) fieldOutput.innerHTML = fieldEvidenceMarkup(report, ctx.escape, date);
    } catch (error) {
      if (fieldOutput.isConnected) fieldOutput.textContent = error.message || '暂时无法核对放行原件。';
    } finally {
      fieldCheck.disabled = false;
    }
  });

  const button = root.querySelector('[data-cm-grader-check]');
  const output = root.querySelector('[data-cm-grader-check-result]');
  if (!button) return;
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    const previous = button.textContent;
    button.textContent = '正在自检…';
    output.textContent = '正在隔离环境运行固定样例。';
    try {
      const result = await ctx.api('/api/admin/grader/self-check', { method: 'POST', body: {} });
      if (output.isConnected) output.innerHTML = graderCheckMarkup(result, ctx.escape, date);
    } catch (error) {
      if (output.isConnected) output.textContent = error.message || '暂时无法读取自检结果。';
    } finally {
      button.textContent = previous;
      button.disabled = false;
    }
  });
}

export function renderOperationsReadiness(readiness, e, date) {
  if (!readiness || !['test', 'email'].includes(readiness.mode)) return '';
  const { mode, mail = {}, location = {}, grading = {}, connections = [], hardware = {} } = readiness;
  const byLesson = new Map(connections.map(item => [item.lessonId, item]));
  const card = (title, link, label, content, className = '') => '<article class="cm-readiness-card ' + className + '">' +
    '<header><h3>' + title + '</h3><a href="' + link + '">' + label + '<span aria-hidden="true"> →</span></a></header>' +
    content + '</article>';
  const backend = grading.configured ? assessmentNames[grading.backend] || '已选择评测环境' : assessmentNames.disabled;
  const positioning = location.configured
    ? ['已配置', { override: '后台设置', environment: '部署参数' }[location.source]].filter(Boolean).join(' · ')
    : '待配置';
  const emailCard = card('校邮登录', '#/admin?tab=settings&amp;focus=access-settings', '管理校邮', metrics([
    ['发信配置', mail.configured ? '配置项已齐备' : '待配置'],
    ['收件回执', mail.confirmedAt ? '已确认 · ' + date(mail.confirmedAt) : '待确认']
  ], e));
  const locationCard = card('签到定位', '#/admin?tab=settings&amp;focus=lab-location', '设置位置', metrics([
    ['签到参数', positioning],
    ['按现参数签到', count(location.checkins) + ' 次'],
    ['同参数完成实训', count(location.completedSessions) + ' 次' + (location.lastCompletedAt ? ' · 最近 ' + date(location.lastCompletedAt) : '')],
  ], e) + '<p class="muted">按当前地点、半径和定位精度统计。' + (location.completedSessions ?
    ' <a href="#/admin?tab=practice&amp;status=completed">查看实训记录</a>' : '') + '</p>');
  const gradingCard = card('Python 自动评测', '#/admin?tab=auto-attempts', '查看评测记录', metrics([
    ['当前配置', backend],
    ['历史通过记录', count(grading.passingRecords) + ' 次']
  ], e) + '<button type="button" class="btn" data-cm-grader-check' + (grading.configured ? '' : ' disabled') +
    '>运行评测自检</button><div data-cm-grader-check-result role="status" aria-live="polite">' +
    graderCheckMarkup(grading.selfCheck, e, date) + '</div>');
  const connectionsCard = card('训练连接环境', '#/admin?tab=operation-stations', '管理工位', '<div class="cm-readiness-connections">' +
    connection(byLesson.get('ssh'), 'SSH', date, e) + connection(byLesson.get('vpn'), 'VPN', date, e) +
    '</div>', 'cm-readiness-connection-card');
  const hardwareCard = card('真机实训', '#/field', '查看真机复测', metrics([
    ['在用真机 ZIP', count(hardware.publishedPackages) + ' 个'],
    ['适配设备可用', count(hardware.availableAssets) + ' 台'],
    ['已有放行登记', count(hardware.recordedApprovalPackages) + ' 个 ZIP · ' +
      count(hardware.recordedApprovalAssets) + ' 台 · ' + count(hardware.recordedApprovals) + ' 条']
  ], e) + '<button type="button" class="btn" data-cm-field-check>核验放行原件</button>' +
    '<div data-cm-field-check-result aria-live="polite"><p class="muted">按当前版本检查原件和设备状态。</p></div>' +
    routeKitMismatches(hardware.routeMismatches, e));
  return '<section class="card cm-dashboard-card cm-readiness" data-cm-readiness aria-labelledby="cm-readiness-title">' +
    '<header class="cm-dashboard-card-head"><h2 id="cm-readiness-title">运行准备</h2>' +
    '<span class="pill">' + (mode === 'test' ? '本机测试环境' : '正式校邮环境') + '</span></header>' +
    '<p class="muted">工位、评测和实训统计取自当前环境，校邮配置与收件回执在两种模式间共用。</p>' +
    '<div class="cm-readiness-grid">' + emailCard + locationCard + gradingCard + connectionsCard + hardwareCard + '</div></section>';
}

const previousStatus = { approved: '已通过复核', rejected: '已退回', revoked: '已撤销' };
const reviewTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium' });

export function renderFieldComparison(comparison, e, { printable = false } = {}) {
  const { previous, changes = [], historicalArchive } = comparison || {};
  if (!previous && !historicalArchive) return '';
  const reviewed = previous?.reviewedAt ? new Date(previous.reviewedAt) : null;
  const reviewDate = reviewed && Number.isFinite(reviewed.getTime()) ? reviewTime.format(reviewed) : '';
  const oldStatus = previousStatus[previous?.status];
  const previousLabel = previous ? [previous.version || '版本未登记', oldStatus, reviewDate && '复核 ' + reviewDate].filter(Boolean).join(' · ') : '';
  const heading = previous ? '上一版实测对照' : '历史赛场参考';
  const source = historicalArchive?.sourceUrl;
  const link = !printable && typeof source === 'string' &&
    /^\/api\/learn\/kits\/[a-z0-9_-]+\/files\/[a-z0-9_-]+\?release=[a-f0-9]{64}$/i.test(source)
    ? '<a href="' + e(source) + '" target="_blank" rel="noopener">查看历史来源</a>' : '';
  const previousDetails = previous ? '<div class="field-comparison-previous">' +
    '<p><strong>上一版 ZIP</strong> ' + e(previousLabel) +
    (previous.occurredOn ? ' · 实测 ' + e(previous.occurredOn) : '') + '</p>' +
    '<code class="field-digest" aria-label="上一版 ZIP SHA-256">' + e(previous.packageSha256) + '</code>' +
    '<p class="muted">' + (previous.currentlyUsable ? '此记录仍是旧版的有效证据。' : '此记录当前缺少有效放行依据。') + '</p>' +
    (printable && previous.id ? '<p class="muted">历史记录编号 <code>' + e(previous.id) + '</code></p>' : '') +
    (!printable && previous.id ? '<button type="button" class="btn" data-field-record="' + e(previous.id) + '">查看上一版记录</button>' : '') + '</div>' : '';
  const changeTable = changes.length ? '<table class="field-comparison-table">' +
    '<thead><tr><th scope="col">环境项目</th><th scope="col">历史实测</th><th scope="col">当前登记</th></tr></thead><tbody>' +
    changes.map(({ label, previous, current, changed }) =>
      '<tr><th scope="row">' + e(label) + '</th><td>' + e(previous || '未登记') + '</td><td>' +
      e(current || '待现场登记') + (changed === true ? '<small class="field-comparison-changed">有变更</small>' : '') + '</td></tr>'
    ).join('') + '</tbody></table>' : '';
  const archiveDetails = historicalArchive ? '<div class="field-comparison-archive"><h4>' + e(historicalArchive.title) + '</h4>' +
    (historicalArchive.date ? '<p class="muted">归档日期 ' + e(historicalArchive.date) + '</p>' : '') +
    (historicalArchive.limits?.length ? '<ul>' + historicalArchive.limits.map(item => '<li>' + e(item) + '</li>').join('') + '</ul>' : '') +
    (historicalArchive.actions?.length ? '<p><strong>本轮核对</strong></p><ul>' +
      historicalArchive.actions.map(item => '<li>' + e(item) + '</li>').join('') + '</ul>' : '') + link + '</div>' : '';
  const body = '<div class="field-comparison-content"><p>历史资料仅供对照。本轮须按当前 ZIP、设备及实测环境单独复测。</p>' +
    previousDetails + changeTable + archiveDetails + '</div>';
  return printable
    ? '<section class="field-paper-history"><h3>' + heading + '</h3>' + body + '</section>'
    : '<details class="field-coverage-history"><summary><strong>' + heading + '</strong>' +
      (previousLabel ? '<span>' + e(previousLabel) + '</span>' : '') + '</summary>' + body + '</details>';
}

// Mirrors the field-validation-form.md sections with the selected package and device.
export function renderFieldSheet({ row, kit, lesson, batch }, e) {
  const assignee = batch?.assigneeName || '';
  const metadata = [
    ['关卡', kit.lessonTitle || kit.lessonId], ['教学工程', kit.title || kit.id], ['ZIP 版本', kit.version],
    ['机型', row.model], ['设备台账编号', row.assetId], ['台账工位', row.station || '待现场登记'],
  ];
  if (lesson?.assessmentVersion) metadata.push(['课程验收版本', lesson.assessmentVersion]);
  if (batch) metadata.push(['复测批次', batch.title], ['计划日期', batch.scheduledOn], ['负责老师', assignee || '—']);
  const rubric = (lesson?.rubric || []).filter(Boolean);
  const criteria = rubric.length ? rubric : (lesson?.steps || []).flatMap(step => step.expected ? [step.expected] : []);
  function entry(label, multiline = false, value = '') {
    const input = multiline
      ? '<textarea rows="2" maxlength="5000" data-field-sheet-entry>' + e(value) + '</textarea>'
      : '<input maxlength="200" value="' + e(value) + '" data-field-sheet-entry>';
    return '<label class="field field-paper-entry' + (multiline ? ' field-paper-wide' : '') + '"><span>' + label + '</span>' +
      input + '<span class="field-paper-value" aria-hidden="true">' + e(value) + '</span></label>';
  }
  return '<header class="field-paper-header"><p>武汉大学动力与机械学院实验中心</p><h2 id="field-sheet-title" tabindex="-1">实机复测记录单</h2>' +
    '<p>到场后核对设备编号、现场规程与 ZIP 摘要，再确认本次通过判据。</p></header>' +
    '<dl class="field-paper-meta">' + metadata.map(([key, value]) =>
      '<div><dt>' + key + '</dt><dd>' + e(value) + '</dd></div>').join('') +
    '<div class="field-paper-wide"><dt>实机 ZIP SHA-256</dt><dd><code>' + e(kit.sha256) + '</code></dd></div></dl>' +
    renderFieldComparison(row.comparison, e, { printable: true }) +
    '<div class="field-paper-fields">' +
    entry('固件版本') + entry('系统与镜像版本') + entry('ROS 版本或未使用说明') + entry('实测工位', false, row.station) +
    entry('实测日期（北京时间）') + entry('实测操作者', false, assignee) + entry('观察员（选填）') + entry('场地、设备状态与试验条件', true) +
    '</div><section class="field-paper-criteria"><h3>' + (rubric.length ? '课程验收量表' : '课程预期结果') + '</h3>' +
    (criteria.length ? '<ol>' + criteria.map(item => '<li>' + e(item) + '</li>').join('') + '</ol>' :
      '<p>依据现场规程、机型手册及当届赛事要求填写通过判据。</p>') +
    (lesson?.deliverable ? '<p><strong>课程交付物</strong> ' + e(lesson.deliverable) + '</p>' : '') + '</section>' +
    '<div class="field-paper-fields">' +
    entry('事前确认的通过判据与阈值', true) + entry('操作及采样顺序', true) +
    entry('各轮实测结果与结论（通过、未通过或中止）', true) + entry('异常、排查与重试', true) +
    entry('停机、复位与现场交还', true) + entry('原始证据文件名与 SHA-256', true) +
    entry('教师或管理员复核结论', true) + '</div>' +
    '<aside class="field-paper-help"><h3>生成清单与提交原件</h3><p>按本次实机 ZIP 的 <code>hardware/README.md</code> 运行采集工具。' +
    '现场无法运行工具时，可在后台上传本轮原件后下载预填 JSON 清单，核对实际操作者和日期，并填写本轮现场结论。</p>' +
    '<p>分别上传清单和本轮全部原件，保留原文件名和内容。录像要能核对设备编号、操作过程与结果。' +
    '教师按同一 ZIP、设备和验收判据复核。</p>' +
    '<p>Windows <code>Get-FileHash .\\课件.zip -Algorithm SHA256</code><br>Linux <code>sha256sum ./课件.zip</code></p></aside>';
}

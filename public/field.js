import { renderFieldComparison, renderFieldSheet } from './field-sheet.js';
import { fieldKitSourceLink } from './lesson-kits.js';

const displayDate = (value) => value ? new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short'
}).format(new Date(value)) : '—';
const displaySize = (bytes) => bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
const adminRole = (member) => member && (member.role === 'admin' || member.role === 'teacher' || member.canReview);
const visibilityName = { published: '课程在用版本', staged: '后台暂存版本', candidate: '候选版本', unavailable: '历史记录' };
const coverageStates = {
  missing_asset: '缺台账设备', untested: '待现场复测', draft: '待补材料', pending: '待复核',
  approved: '实机已放行', rejected: '已退回', revoked: '已撤销', evidence_issue: '证据需复核',
};
const integrityName = { verified: '摘要相符', unchecked: '下载时核对', mismatch: '摘要不一致', missing: '文件缺失' };
const outcomeName = { passed: '现场记录为通过', failed: '现场记录为未通过', aborted: '现场记录为中止' };
const evidenceExtensions = '.mp4,.mov,.webm,.png,.jpg,.jpeg,.pdf,.log,.txt,.csv,.json,.jsonl,.yaml,.yml';
const fields = [
  ['firmware', '固件版本', '填写实机固件标识', 150],
  ['systemVersion', '系统版本', '填写系统与镜像版本', 150],
  ['rosVersion', 'ROS 环境', '填写 ROS 版本或未使用说明', 150],
  ['station', '实测工位', '填写实测场地编号或名称', 200]
];

export function renderField(ctx) {
  const access = !ctx.user
    ? '<p>请以教师或管理员账号登录后进入实机放行管理。</p><button type="button" class="btn btn-primary" data-field-signin>去登录</button>'
    : !adminRole(ctx.user)
      ? '<p>此工作台向获得实机复核权限的教师与管理员开放。</p>'
      : '<p role="status">正在读取实机放行记录……</p>';
  return '<section class="container field-page" data-field-root><header class="section-head"><div><h1>实机验证与放行</h1>' +
    '<p>按关卡和代码包版本登记真实测试，保留原始证据并明确记录复核决定。</p></div><a class="btn" href="#/admin">返回管理后台</a></header>' +
    '<div class="field-content" data-field-content>' + access + '</div>' +
    '<dialog class="field-sheet" aria-labelledby="field-sheet-title" data-field-sheet><article data-field-sheet-content></article>' +
    '<div class="field-paper-actions"><form method="dialog"><button type="submit" class="btn">关闭</button></form>' +
    '<button type="button" class="btn btn-primary" data-field-sheet-print>打印或保存 PDF</button></div></dialog></section>';
}
function packageTitle(item) {
  return (item.title || item.id) + ' · ' + (item.lessonTitle || item.lessonId) + (item.version ? ' · ' + item.version : '');
}
function recordStatus(record, e) {
  return '<span class="pill field-state field-state-' + e(record.status) + '">' + e(record.statusLabel) + '</span>';
}
function renderCoverage(rows, e, tracks) {
  if (!rows.length) return '<p class="empty">当前筛选下没有实机复测项。</p>';
  return '<div class="field-coverage-list">' + rows.map(row => {
    const { kit, index, state, assetId } = row;
    const hash = kit.sha256;
    const downloadable = '/api/learn/kits/' + encodeURIComponent(kit.lessonId) + '/download?variant=hardware&release=' +
      encodeURIComponent(kit.releaseSha256);
    const canRegister = assetId && ['untested', 'rejected', 'revoked'].includes(state);
    const action = (label, key, value) => '<button type="button" class="btn" data-field-' + key + '="' + e(value) + '">' + label + '</button>';
    return '<article class="field-coverage-row" data-field-coverage-row data-field-state="' + e(state) +
      '"><div><strong>' + e(kit.lessonTitle || kit.lessonId) + '</strong><p class="field-coverage-meta">' +
      e((kit.title || kit.id) + ' · ' + kit.version) + ' · ' + e(visibilityName[kit.visibility]) + '</p>' +
      '<code class="field-digest" title="SHA-256 ' + e(hash) + '">' + e(hash.slice(0, 12)) + '…</code></div>' +
      '<div class="field-coverage-asset"><strong>' + e(row.model) + '</strong><p>' +
      (assetId ? e(row.assetLabel && row.assetLabel !== assetId ? row.assetLabel + ' · ' + assetId : assetId) : '尚无台账设备') + '</p>' +
      (row.station ? '<p class="field-coverage-meta">' + e(row.station) + '</p>' : '') + '</div>' +
      '<div class="field-coverage-state"><span class="pill field-state-' + e(state) + '">' + e(coverageStates[state]) + '</span>' +
      (row.reason ? '<p>' + e(row.reason) + '</p>' : '') + '</div>' +
      '<div class="field-coverage-actions"><a class="btn" href="' + e(downloadable) + '">下载 ZIP</a>' +
      fieldKitSourceLink(tracks, kit, row.model, e) +
      (assetId ? action('复测记录单', 'open-sheet', index) : '') +
      (row.recordId ? action('查看记录', 'record', row.recordId) : '') +
      (canRegister ? action('登记实测', 'select', index) : '') + '</div>' +
      renderFieldComparison(row.comparison, e) + '</article>';
  }).join('') + '</div>';
}

function renderCoverageOverview(data, rows, filters, e) {
  const approved = rows.filter(row => row.state === 'approved').length;
  const missing = rows.filter(row => row.state === 'missing_asset').length;
  const counts = [
    ['复测项目', rows.length], ['实机已放行', approved], ['待处理', rows.length - approved - missing], ['缺台账设备', missing],
  ];
  const choices = (key, label, empty, options) =>
    '<label class="field">' + label + '<select data-field-filter="' + key + '"><option value="">' + empty + '</option>' +
    options.map(([value, text]) => '<option value="' + e(value) + '"' + (value === filters[key] ? ' selected' : '') + '>' +
      e(text) + '</option>').join('') + '</select></label>';
  const lessons = [...new Map(data.packages.map(item => [item.lessonId, item.lessonTitle || item.lessonId]))];
  const versions = [...new Set(data.packages.map(item => item.version).filter(Boolean))].map(value => [value, value]);
  const models = [...new Set(rows.map(row => row.model))].map(value => [value, value]);
  return '<dl class="field-coverage-metrics">' + counts.map(([name, value]) =>
    '<div class="card"><dt>' + name + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>' +
    '<section class="card field-coverage"><div class="section-head"><div><h2>机型与设备复测</h2>' +
    '<p>按关卡、ZIP 摘要、机型和设备编号追踪复测。新 ZIP 需要单独验证。</p></div></div>' +
    '<div class="field-filters"><label class="field">查找复测项<input type="search" data-field-filter="q" maxlength="120"' +
    ' value="' + e(filters.q) + '" placeholder="关卡、设备编号或 ZIP 摘要"></label>' +
    choices('lesson', '关卡', '全部关卡', lessons) + choices('version', 'ZIP 版本', '全部版本', versions) +
    choices('model', '机型', '全部机型', models) + choices('state', '复测状态', '全部状态', Object.entries(coverageStates)) + '</div>' +
    '<div class="field-coverage-context"><p class="muted" data-field-result role="status"></p>' +
    '<div class="field-coverage-exact" data-field-exact' + (filters.hash ? '' : ' hidden') +
    '><span>指定 ZIP <code title="' + e(filters.hash) + '">' + e(filters.hash.slice(0, 12)) + '…</code></span>' +
    '<button type="button" class="btn" data-field-clear-exact>清除摘要筛选</button></div></div>' +
    '<div data-field-coverage></div><nav class="field-coverage-pagination" aria-label="复测清单分页" data-field-pagination hidden></nav></section>';
}

function renderForm(data, e) {
  if (!data.packages.length || !data.devices.length) {
    return '<p class="empty">登记实机放行前，需要有可验证的代码包以及设备台账中的实际设备。</p>';
  }
  return '<form class="field-record-form" data-field-create>' +
    '<input type="hidden" name="batchItemId"><div class="field-check-note" data-field-register-context hidden>' +
    '<p data-field-register-title></p><button type="button" class="btn" data-field-register-unlink>改为独立登记</button></div>' +
    '<label class="field">代码包和关卡<select name="package" required><option value="">请选择</option>' + data.packages.map((item) =>
      '<option value="' + e(item.lessonId + '|' + item.sha256) + '">' + e(packageTitle(item) + ' · ' + visibilityName[item.visibility]) + '</option>').join('') + '</select></label>' +
    '<div class="field-form-grid"><label class="field">实际设备<select name="assetId" required><option value="">请先选择代码包</option></select></label>' +
    '<label class="field">实测日期<input type="date" name="occurredOn" required></label>' + fields.map(([name, label, placeholder, max]) =>
      '<label class="field">' + label + '<input name="' + name + '" placeholder="' + placeholder + '" maxlength="' + max + '" required></label>').join('') + '</div>' +
    '<label class="field">实测条件<textarea name="conditions" maxlength="5000" placeholder="场地、网络、控制模式、限幅、次数、设备状态等" required></textarea></label>' +
    '<label class="field">验收判据和实测结果<textarea name="criteria" maxlength="5000" placeholder="按关卡列出实测判据、记录和偏差" required></textarea></label>' +
    '<button type="submit" class="btn btn-primary">创建实测记录</button></form>';
}

function evidenceGuide(record, kit, supportsManifest, e) {
  const download = kit ? '/api/learn/kits/' + encodeURIComponent(kit.lessonId) +
    '/download?' + new URLSearchParams({ variant: 'hardware', release: kit.releaseSha256 }) : '';
  const originals = record.evidence.filter(file => !file.isDescriptor);
  const templateReady = originals.length > 0 && originals.length <= 7 && originals.every(file => file.integrity === 'verified');
  const templateHint = originals.length > 7 ? '预填清单最多包含 7 份原件。请在本轮记录保留实际参与复核的原件。' :
    originals.length ? '请核对或重新上传摘要异常的原件，再下载预填 JSON 清单。' : '上传本轮原件后，可下载预填 JSON 清单。';
  return '<details class="field-check-note" data-field-evidence-guide><summary><strong>如何采集并提交放行材料</strong></summary><ol>' +
    '<li>核对关卡、设备编号、环境版本和实机 ZIP 的完整 SHA-256。解压与本次记录对应的实机包，按 <code>hardware/README.md</code> 的工位步骤测试。</li>' +
    '<li>优先按该版本的说明运行采集工具，生成记录清单。保留实际运行的日志、测量表、照片或视频及原文件名。</li>' +
    (supportsManifest ? '<li>现场无法运行采集工具时，先上传本轮原件，再下载预填的 JSON 模板。核对测试日期、实际操作者、环境、条件和判据，填写本轮现场结论，保留文件名与摘要。</li>' : '') +
    '<li>把 UTF-8 JSON 清单和清单列出的每个原件分别上传。本轮参与复核的全部原件均须列入清单。结果可记为 <code>passed</code>、<code>failed</code> 或 <code>aborted</code>。</li></ol>' +
    (download ? '<a class="btn" href="' + e(download) + '">下载本次实机 ZIP</a>' : '') +
    '<p>原件供授权的教师与管理员在后台复核。</p></details>' +
    (supportsManifest ? templateReady
      ? '<div class="field-form-actions"><a class="btn" data-field-manifest-template href="/api/admin/field/' +
        e(encodeURIComponent(record.id)) + '/manifest-template">下载预填 JSON 清单</a></div>'
      : '<p class="muted">' + templateHint + '</p>' : '');
}

function manifestSummary(record, supportsManifest, e) {
  const report = record.evidenceManifest;
  const fields = report ? [
    ['实测操作者', report.operator], ['记录日期或时间', report.recordedAt],
    ['固件版本', report.firmware], ['系统版本', report.os], ['ROS 环境', report.ros], ['实测工位', report.station],
  ] : [];
  return '<div class="field-check-note" data-field-manifest-status>' +
    (record.evidenceOutcome ? '<strong>' + e(outcomeName[record.evidenceOutcome]) + '</strong>' : '<strong>现场结论待登记</strong>') +
    (supportsManifest ? '<p><span class="pill field-state-' + (record.evidenceManifestComplete ? 'approved' : 'pending') + '">' +
      (record.evidenceManifestComplete ? '清单字段已齐全' : '清单缺失或字段待补') + '</span></p>' : '') +
    (record.unmatchedEvidence.length ? '<p>请上传清单所列原件，文件名和摘要须相符。</p><ul>' + record.unmatchedEvidence.map(item =>
      '<li>' + e(item.name) + '<code class="field-digest">SHA-256 ' + e(item.sha256) + '</code></li>').join('') + '</ul>' :
      record.evidenceOutcome ? '<p>清单列出的原件已对照。</p>' : '') +
    (record.unlistedEvidence?.length ? '<p>以下已上传的原件需补入清单。</p><ul class="field-evidence-list">' +
      record.unlistedEvidence.map(name => '<li>' + e(name) + '</li>').join('') + '</ul>' : '') +
    (record.evidenceApprovalIssue ? '<p data-field-approval-issue>' + e(record.evidenceApprovalIssue) + '</p>' : '') +
    (report ? '<details><summary>查看清单记载的实测信息</summary><dl class="field-details">' + fields.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl><p class="field-preserve"><strong>实测条件</strong>\n' +
      e(report.conditions) + '</p><p class="field-preserve"><strong>验收判据</strong>\n' + e(report.criteria) + '</p></details>' : '') + '</div>';
}

function evidenceRecovery(item, draft, e) {
  const restore = !draft && ['missing', 'mismatch'].includes(item.integrity) ?
    '<details class="field-evidence-restore"><summary>从备份恢复原件</summary><form data-field-restore="' + e(item.url + '/restore') + '">' +
    '<label class="field">选择完全一致的备份<input type="file" name="evidence" required></label>' +
    '<p class="muted">系统会核对原登记的长度和 SHA-256，并保留原审核记录。</p>' +
    '<button type="submit" class="btn">核验并恢复</button><p role="status" data-field-restore-status></p></form></details>' : '';
  const history = item.restorations?.length ? '<details class="field-evidence-restore" data-field-restoration-history><summary>原件恢复记录（' +
    item.restorations.length + '）</summary><ol>' + item.restorations.map(entry => '<li>' + e(entry.actorName) + ' · ' +
      e(displayDate(entry.createdAt)) + ' · 恢复前 ' + e(integrityName[entry.previousState]) + '</li>').join('') + '</ol></details>' : '';
  return restore + history;
}

function renderRecord(record, data, e) {
  const initial = record.status === 'draft';
  const pending = record.status === 'pending';
  const published = record.status === 'approved';
  const packageAvailable = record.packageVisibility !== 'unavailable';
  const supportsManifest = Object.hasOwn(record, 'evidenceManifestComplete');
  const canApprove = packageAvailable && record.evidenceCanApprove;
  const suspended = published && !canApprove;
  const kit = data.packages.find(item => item.lessonId === record.lessonId && item.sha256 === record.packageSha256);
  const submitLabel = supportsManifest ? (canApprove ? '提交放行复核' : '提交诊断复核') : '提交复核';
  const fileList = record.evidence.length ? '<ul class="field-evidence-list">' + record.evidence.map((item) =>
    '<li>' + (item.available ? '<a href="' + e(item.url) + '">' + e(item.name) + '</a>' : '<span>' + e(item.name) + '</span>') +
    '<span class="muted">' + e(displaySize(item.bytes)) + ' · ' + e(displayDate(item.uploadedAt)) +
    '</span><div class="field-form-actions"><span class="pill field-state-' + (item.integrity === 'verified' ? 'approved' : 'pending') + '">' +
    e(integrityName[item.integrity]) + '</span>' + (item.isDescriptor ? '<span class="pill">实测 JSON 清单</span>' : '') +
    (item.available && item.isText ? '<button type="button" class="btn" data-field-preview="' + e(item.url) + '" aria-expanded="false">预览文本</button>' : '') +
    (initial ? '<button type="button" class="btn" data-field-remove="' + e(item.url) + '" data-field-name="' + e(item.name) + '">移除</button>' : '') +
    '</div><code class="field-digest">SHA-256 ' + e(item.sha256) + '</code>' + evidenceRecovery(item, initial, e) + '<div data-field-text hidden></div></li>').join('') + '</ul>'
    : '<p class="muted">尚未上传实测原始材料。</p>';
  const descriptor = supportsManifest || record.evidenceOutcome ? manifestSummary(record, supportsManifest, e) : '';
  const interrupted = suspended ? '<p class="field-check-note" role="status">历史审批记录仍可查看，学生端已暂停本次放行。' +
    (packageAvailable ? '找到原件备份后可按原摘要恢复。原件无法恢复时，可撤销并安排复测。' : '请核对同一摘要的实机 ZIP 是否仍在部署中。') + '</p>' : '';
  const timeline = '<ol class="field-timeline">' + record.events.map((item) =>
    '<li>' + e(displayDate(item.createdAt)) + ' · ' + e(item.operator) + ' · ' + e(item.statusLabel) +
    (item.note ? '<p>' + e(item.note) + '</p>' : '') + '</li>').join('') + '</ol>';
  const upload = initial ? evidenceGuide(record, kit, supportsManifest, e) +
    '<p class="muted">上传现场日志、记录清单、视频、图片或 PDF。文本须用 UTF-8，单个上限 ' + e(data.maxTextMB) +
    ' MB。其余文件单个上限 ' + e(data.maxVideoMB) + ' MB。</p><form class="field-evidence-form" data-field-evidence="' + e(record.id) +
    '"><label class="field">添加原件或清单<input name="evidence" type="file" accept="' + evidenceExtensions + '" required></label>' +
    '<button type="submit" class="btn">上传材料</button></form>' +
    (supportsManifest ? '<p class="muted">提交后材料锁定。原件可先提交用于诊断。申请放行时，请在提交前备齐结构化清单与本轮原件。</p>' : '') +
    '<button type="button" class="btn btn-primary" data-field-submit="' + e(record.id) +
    '"' + (packageAvailable && record.evidenceReady ? '' : ' disabled') + '>' +
    submitLabel + '</button>' : '';
  const controls = (pending || published) ? '<form class="field-record-form field-review-form" data-field-review="' + e(record.id) +
    '"><label class="field">复核意见<textarea name="decision" maxlength="2000" required></textarea></label>' +
    (pending ? '<label class="field-confirm"><input name="confirmed" type="checkbox"' + (canApprove ? '' : ' disabled') +
      '>已查看清单与实际原件，并按关卡判据核对本 ZIP 和设备的实测结果。</label>' : '') +
    (pending && supportsManifest && !canApprove ? '<p class="muted">请在复核意见写明诊断或补测要求。退回后可另建记录，保留本轮原件。</p>' : '') +
    '<div class="field-form-actions">' + (pending
      ? '<button type="submit" name="action" value="approve" class="btn btn-primary" data-field-approval-ready="' +
        String(Boolean(canApprove)) + '" disabled>批准实机放行</button>' +
        '<button type="submit" name="action" value="reject" class="btn">退回</button>'
      : '<button type="submit" name="action" value="revoke" class="btn btn-danger">撤销放行</button>') + '</div></form>' : '';
  const details = [
    ['关卡', record.lessonTitle || record.lessonId], ['包版本', record.packageSha256],
    ['设备编号', record.assetId], ['机型', record.model], ['固件版本', record.firmware],
    ['系统版本', record.systemVersion], ['ROS 环境', record.rosVersion], ['实测工位', record.station],
    ['实测日期', record.occurredOn], ['复测批次', record.batch?.title], ['登记人', record.author], ['复核人', record.reviewer],
    ['复核时间', record.reviewedAt ? displayDate(record.reviewedAt) : null]
  ].filter(([, value]) => Boolean(value));
  return '<details class="card field-record" data-field-record-id="' + e(record.id) + '"' + (initial || pending ? ' open' : '') + '><summary>' +
    '<strong>' + e(record.lessonTitle || record.lessonId) + ' · ' + e(record.model) + ' · ' + e(record.assetId) +
    '</strong>' + (suspended ? '<span class="pill field-state-evidence_issue">历史放行 · 学生端暂停</span>' : recordStatus(record, e)) +
    '<span class="pill">' + e(visibilityName[record.packageVisibility]) + '</span>' +
    '</summary><dl class="field-details">' + details.map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + e(value) +
      '</dd></div>').join('') + '</dl><h3>实测条件</h3><p class="field-preserve">' + e(record.conditions) +
    '</p><h3>验收判据和结果</h3><p class="field-preserve">' + e(record.criteria) + '</p><h3>原始材料</h3>' +
    fileList + descriptor + interrupted + upload + controls + '<h3>状态与复核记录</h3>' + timeline + '</details>';
}
function renderDashboard(data, rows, filters, e, batchMarkup) {
  return (batchMarkup ? '<div data-field-batch-panel>' + batchMarkup + '</div>' : '') + renderCoverageOverview(data, rows, filters, e) +
    '<div class="field-layout"><section class="card"><h2>登记实测记录</h2>' + renderForm(data, e) + '</section>' +
    '<section class="field-records"><div class="section-head"><div><h2>原始材料与复核决定</h2>' +
    '<p>历史包和撤销决定随原始记录保存。</p></div></div>' +
    (data.records.length ? data.records.map((item) => renderRecord(item, data, e)).join('') :
      '<p class="empty">尚无教师提交的实机验证记录。</p>') + '</section></div>';
}

export function bindField(root, ctx) {
  const page = root.matches('[data-field-root]') ? root : root.querySelector('[data-field-root]');
  if (!page) return;
  page.querySelector('[data-field-signin]')?.addEventListener('click', () => ctx.requireUser());
  if (!adminRole(ctx.user)) return;
  const content = page.querySelector('[data-field-content]');
  const filters = {
    q: '', lesson: ctx.params?.get('lessonId') || '', version: '', model: '', state: '', hash: ctx.params?.get('packageSha256') || '',
  };
  const linkedRecord = ctx.params?.get('record') ?? null;
  const linkedLesson = filters.lesson;
  const linkedHash = filters.hash;
  let latest;
  let coverage = [];
  let pageNumber = 1;
  const sheet = page.querySelector('[data-field-sheet]');
  const alert = (message, type) => ctx.notice(message, type);
  const post = (path, data) => ctx.api(path, { method: 'POST', body: data });

  function devices(form) {
    const [lesson, hash] = form.elements.package.value.split('|');
    const item = latest?.packages.find((pkg) => pkg.lessonId === lesson && pkg.sha256 === hash);
    const norm = (str) => str.trim().toLowerCase().replace(/\s+/g, '');
    const matches = item ? latest.devices.filter((entry) => item.models.some((model) => norm(model) === norm(entry.model))) : [];
    form.elements.assetId.replaceChildren(
      new Option(item ? (matches.length ? '选择实际设备' : '台账无适用设备') : '请先选择代码包', ''),
      ...matches.map((entry) => new Option(entry.id + ' · ' + entry.model + (entry.location ? ' · ' + entry.location : ''), entry.id))
    );
  }

  function filterCoverage({ moveFocus = false } = {}) {
    const term = filters.q.toLowerCase().trim();
    const size = 12;
    const rows = coverage.filter(row => (!filters.lesson || row.lessonId === filters.lesson) &&
      (!filters.hash || row.packageSha256 === filters.hash) && (!filters.version || row.kit.version === filters.version) &&
      (!filters.model || row.model === filters.model) && (!filters.state || row.state === filters.state) &&
      (!term || [packageTitle(row.kit), row.lessonId, row.packageSha256, row.model, row.assetId, row.assetLabel, row.station]
        .some(value => String(value ?? '').toLowerCase().includes(term))));
    const pages = Math.max(1, Math.ceil(rows.length / size));
    pageNumber = Math.min(pageNumber, pages);
    const start = (pageNumber - 1) * size;
    content.querySelector('[data-field-result]').textContent = rows.length ? '第 ' + (start + 1) + '–' +
      Math.min(start + size, rows.length) + ' 项，共 ' + rows.length + ' 项' : '共 0 项';
    content.querySelector('[data-field-coverage]').innerHTML = renderCoverage(rows.slice(start, start + size), ctx.escape, ctx.data.catalog.tracks);
    const navigation = content.querySelector('[data-field-pagination]');
    navigation.hidden = pages <= 1;
    const pageButton = (label, target, unavailable) => '<button type="button" class="btn" data-field-coverage-page="' +
      target + '"' + (unavailable ? ' disabled' : '') + '>' + label + '</button>';
    navigation.innerHTML = pageButton('上一页', pageNumber - 1, pageNumber === 1) + '<span>第 ' + pageNumber + ' / ' + pages + ' 页</span>' +
      pageButton('下一页', pageNumber + 1, pageNumber === pages);
    if (moveFocus) navigation.querySelector('button:not(:disabled)')?.focus();
  }

  async function reload() {
    const data = await ctx.api('/api/admin/field');
    const batchUI = Array.isArray(data.batches) ? await import('./field-batches.js') : null;
    if (!page.isConnected) return;
    latest = data;
    const packages = new Map(data.packages.map(kit => [kit.lessonId + '|' + kit.sha256, kit]));
    coverage = data.coverage.flatMap(row => {
      const kit = packages.get(row.lessonId + '|' + row.packageSha256);
      return kit ? [{ ...row, kit }] : [];
    }).map((row, index) => ({ ...row, index }));
    content.innerHTML = renderDashboard(data, coverage, filters, ctx.escape, batchUI?.renderFieldBatches(data, ctx));
    if (batchUI) batchUI.bindFieldBatches(content.querySelector('[data-field-batch-panel]'), {
      ctx, data, onReload: reload, onRegister: register, onRecord: showRecord,
      onSheet: (item, batch) => {
        const kit = packages.get(item.lessonId + '|' + item.packageSha256);
        const coverageRow = coverage.find(row => row.lessonId === item.lessonId &&
          row.packageSha256 === item.packageSha256 && row.assetId === item.assetId);
        if (kit) showSheet({ ...coverageRow, ...item, kit, station: batch?.station || item.station || coverageRow?.station }, batch);
      }
    });
    filterCoverage();
    if (linkedRecord !== null) {
      const record = data.records.find(item => item.id === linkedRecord &&
        (!linkedLesson || item.lessonId === linkedLesson) && (!linkedHash || item.packageSha256 === linkedHash));
      if (record) showRecord(record.id);
      else {
        const message = document.createElement('p');
        message.className = 'field-check-note';
        message.setAttribute('role', 'status');
        message.tabIndex = -1;
        message.textContent = '当前链接找不到对应的实机放行记录。';
        content.prepend(message);
        message.focus();
      }
    }
  }

  function showSheet(row, batch) {
    const lesson = ctx.data.catalog.lessons.find(item => item.id === row.lessonId);
    sheet.querySelector('[data-field-sheet-content]').innerHTML = renderFieldSheet({ row, kit: row.kit, lesson, batch }, ctx.escape);
    sheet.showModal();
    sheet.querySelector('#field-sheet-title').focus({ preventScroll: true });
    sheet.scrollTop = 0;
  }

  function showRecord(id) {
    const record = [...content.querySelectorAll('[data-field-record-id]')].find(item => item.dataset.fieldRecordId === id);
    if (!record) return;
    record.open = true;
    record.querySelector('summary').focus({ preventScroll: true });
    record.scrollIntoView({ block: 'start' });
  }

  function setRegisterContext(form, item, batch) {
    form.elements.batchItemId.value = batch ? item.id : '';
    form.elements.package.disabled = Boolean(batch);
    form.elements.assetId.disabled = Boolean(batch);
    const box = form.querySelector('[data-field-register-context]');
    box.hidden = !batch;
    box.querySelector('[data-field-register-title]').textContent = batch ? '登记到复测批次 ' + batch.title : '';
  }

  function register(row, batch) {
    const form = content.querySelector('[data-field-create]');
    if (!form || !row) return;
    const selection = row.lessonId + '|' + row.packageSha256;
    const scopeChanged = form.elements.package.value !== selection || form.elements.assetId.value !== row.assetId ||
      form.elements.batchItemId.value !== (batch ? row.id : '');
    if (scopeChanged) {
      const draftFields = ['occurredOn', 'firmware', 'systemVersion', 'rosVersion', 'conditions', 'criteria'];
      if (draftFields.some(name => form.elements[name].value) && !window.confirm('切换复测任务会清除尚未提交的实测草稿。确认切换？')) return;
      form.reset();
    }
    form.elements.package.value = selection;
    devices(form);
    form.elements.assetId.value = row.assetId;
    if (!form.elements.package.value || !form.elements.assetId.value) {
      setRegisterContext(form, null, null);
      alert('找不到此项对应的源码包或设备，请核对台账和部署版本。', 'error');
      return;
    }
    setRegisterContext(form, row, batch);
    form.elements.station.value = batch?.station || row.station || '';
    (batch ? form.elements.occurredOn : form.elements.assetId).focus();
  }

  async function perform(button, action, success, after) {
    if (!button) return;
    button.disabled = true;
    try {
      const result = await action();
      await reload();
      after?.(result);
      alert(success);
    } catch (error) { alert(error.message, 'error'); }
    finally { if (button.isConnected) button.disabled = false; }
  }

  async function recoverFile(form, button, file) {
    const status = form.querySelector('[data-field-restore-status]');
    button.disabled = true;
    status.textContent = '正在核对备份文件…';
    let saved;
    try {
      saved = await ctx.api(form.dataset.fieldRestore, { method: 'POST', body: file,
        headers: { 'Content-Type': 'application/octet-stream' } });
      await reload();
      showRecord(saved.releaseId);
      alert(saved.integrity !== 'verified' ? '已登记还原，原件状态正在变化，请刷新核对。' :
        saved.restored ? '备份原件的摘要一致，恢复记录已保存。' : '原件已存在且摘要相符。');
    } catch (error) {
      if (status.isConnected) status.textContent = saved ? '恢复记录已保存。请刷新页面核对状态。' : error.message;
      else alert(error.message, 'error');
    } finally { if (button.isConnected) button.disabled = false; }
  }
  async function preview(button) {
    const panel = button.closest('li').querySelector('[data-field-text]');
    if (!panel.hidden) {
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.textContent = '预览文本';
      return;
    }
    button.disabled = true;
    try {
      const data = await ctx.api(button.dataset.fieldPreview + '?preview=1');
      const text = document.createElement('pre');
      text.tabIndex = 0;
      text.textContent = data.content;
      panel.replaceChildren(text);
      if (data.truncated) {
        const notice = document.createElement('p');
        notice.textContent = '此处显示前 64 KB。可下载原件查看全文。';
        panel.append(notice);
      }
      panel.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      button.textContent = '收起预览';
    } catch (error) { alert(error.message, 'error'); }
    finally { button.disabled = false; }
  }
  function updateFilter(target) {
    const key = target.dataset.fieldFilter;
    if (!key) return;
    filters[key] = target.value;
    pageNumber = 1;
    filterCoverage();
  }
  page.addEventListener('input', (event) => {
    const input = event.target;
    if (input.matches('[data-field-filter="q"]')) updateFilter(input);
    if (input.matches('[data-field-sheet-entry]')) input.nextElementSibling.textContent = input.value;
  });
  page.addEventListener('change', (event) => {
    if (event.target.matches('[data-field-create] [name="package"]')) devices(event.target.form);
    if (event.target.matches('select[data-field-filter]')) updateFilter(event.target);
    if (event.target.matches('[data-field-review] [name="confirmed"]')) {
      const approve = event.target.form.querySelector('[data-field-approval-ready]');
      approve.disabled = approve.dataset.fieldApprovalReady !== 'true' || !event.target.checked;
    }
  });
  page.addEventListener('submit', (event) => {
    const form = event.target;
    if (!form.matches('[data-field-create], [data-field-evidence], [data-field-restore], [data-field-review]')) return;
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const button = event.submitter || form.querySelector('button[type="submit"]');
    if (form.matches('[data-field-create]')) {
      const [lessonId, packageSha256] = form.elements.package.value.split('|');
      values.assetId = form.elements.assetId.value;
      if (!values.batchItemId) delete values.batchItemId;
      delete values.package;
      void perform(button, () => post('/api/admin/field', { ...values, lessonId, packageSha256 }),
        '已创建实测记录，请继续上传原始材料', result => showRecord(result.id));
    } else if (form.matches('[data-field-evidence]')) {
      const file = values.evidence;
      if (!file?.size) return alert('请选择真实的实测材料文件', 'error');
      const path = '/api/admin/field/' + encodeURIComponent(form.dataset.fieldEvidence) + '/evidence?name=' + encodeURIComponent(file.name);
      void perform(button, () => ctx.api(path, { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } }), '原始材料已保存');
    } else if (form.matches('[data-field-restore]')) {
      if (!values.evidence?.size) form.querySelector('[data-field-restore-status]').textContent = '请选择包含原始内容的备份文件。';
      else if (button && !button.disabled) void recoverFile(form, button, values.evidence);
    } else {
      const action = button?.value;
      if (!['approve', 'reject', 'revoke'].includes(action)) return;
      if (action === 'approve' && values.confirmed !== 'on') return alert('请先确认已核对原始材料与实机验收判据', 'error');
      const path = '/api/admin/field/' + encodeURIComponent(form.dataset.fieldReview) + '/' + action;
      const message = { approve: '此关卡和包版本已放行', reject: '记录已退回', revoke: '实机放行已撤销' }[action];
      void perform(button, () => post(path, { decision: values.decision, confirmed: values.confirmed === 'on' }), message);
    }
  });
  page.addEventListener('click', (event) => {
    const unlink = event.target.closest('[data-field-register-unlink]');
    if (unlink) {
      const form = unlink.closest('form');
      setRegisterContext(form, null, null);
      form.elements.package.focus();
      return;
    }
    const previewButton = event.target.closest('[data-field-preview]');
    if (previewButton) { void preview(previewButton); return; }
    const removeButton = event.target.closest('[data-field-remove]');
    if (removeButton) {
      if (window.confirm('从待补材料记录中移除「' + removeButton.dataset.fieldName + '」？')) {
        void perform(removeButton, () => ctx.api(removeButton.dataset.fieldRemove, { method: 'DELETE' }), '已移除待补材料');
      }
      return;
    }
    const coverageButton = event.target.closest('[data-field-open-sheet], [data-field-select], [data-field-record], [data-field-coverage-page], [data-field-clear-exact], [data-field-sheet-print]');
    if (coverageButton?.hasAttribute('data-field-sheet-print')) { window.print(); return; }
    if (coverageButton?.hasAttribute('data-field-clear-exact')) {
      filters.hash = '';
      content.querySelector('[data-field-exact]').hidden = true;
      pageNumber = 1;
      filterCoverage();
      content.querySelector('[data-field-filter="q"]').focus();
      return;
    }
    if (coverageButton?.dataset.fieldCoveragePage) {
      pageNumber = Number(coverageButton.dataset.fieldCoveragePage);
      filterCoverage({ moveFocus: true });
      return;
    }
    if (coverageButton?.dataset.fieldRecord) { showRecord(coverageButton.dataset.fieldRecord); return; }
    if (coverageButton?.dataset.fieldSelect) { register(coverage[Number(coverageButton.dataset.fieldSelect)]); return; }
    if (coverageButton?.dataset.fieldOpenSheet) {
      showSheet(coverage[Number(coverageButton.dataset.fieldOpenSheet)]);
      return;
    }
    const button = event.target.closest('[data-field-submit]');
    if (!button) return;
    void perform(button, () => post('/api/admin/field/' + encodeURIComponent(button.dataset.fieldSubmit) + '/submit', {}), '已送交实机复核');
  });
  void reload().catch((error) => {
    if (page.isConnected) content.innerHTML = '<p class="empty">' + ctx.escape(error.message) + '</p>';
  });
}

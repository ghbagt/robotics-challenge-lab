import { renderLessonAuthoringPreview } from './training.js';

const endpoint = '/api/admin/lessons';
const materialOptions = '/api/admin/materials/lesson-options';
const materialLimit = 12;
const groups = [['basic', '基本信息'], ['visual', '原理与图示'], ['practice', '实操步骤'], ['review', '验收要求']];
const previewGroups = [['materials', '原理与资料'], ['practice', '动手实操'], ['review', '提交与验收']];
const kinds = [['read', '阅读学习'], ['auto', '自动验收'], ['operation', '操作凭证审核'], ['video', '实机视频审核']];
const rows = {
  nodes: ['原理图节点', '添加节点', [['title', '节点标题', 100], ['detail', '说明', 450, 'area']]],
  steps: ['操作步骤', '添加步骤', [['title', '步骤名称', 100], ['action', '操作方法', 450, 'area'], ['expected', '预期结果', 450, 'area']]],
  figures: ['资料配图', '添加配图', [['src', '项目图片', 240, 'asset'], ['title', '图题', 100], ['alt', '替代文字', 250], ['caption', '图注', 500, 'area'], ['source', '素材来源', 550]]],
  sources: ['参考资料', '添加参考资料', [['title', '资料名称', 170], ['url', 'HTTPS 链接', 750, 'url']]],
  questions: ['情境题', '添加题目', [['id', '题目编号', 80], ['prompt', '题目', 900, 'area'], ['options', '选项，每行一个', 1800, 'area'],
    ['correct', '正确答案，填写完整选项', 500], ['feedback', '答错后的提示', 800, 'area']]],
};
const formatTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });
const escapeRoute = (params, e) => '#/admin?' + e(new URLSearchParams({ tab: 'lessons', ...params }).toString());
const listLimit = { sources: 20, questions: 16 };
const array = (value) => Array.isArray(value) ? value : [];
const lines = (text) => String(text || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean);
const fieldsText = (value) => Array.isArray(value) ? value.join('\n') : value || '';
const caption = (label, content) => '<label class="field"><span>' + label + '</span>' + content + '</label>';
const writeField = (name, label, value, limit, e, { area = false, type = 'text', row = false } = {}) => {
  const key = row ? ' data-lesson-value="' + name + '"' : ' name="' + name + '"';
  return caption(label, area ? '<textarea rows="3" maxlength="' + limit + '"' + key + '>' + e(value || '') + '</textarea>' :
    '<input type="' + type + '" maxlength="' + limit + '"' + key + ' value="' + e(value || '') + '">');
};
const pick = (label, name, selected, choices, e, row = false) =>
  caption(label, '<select ' + (row ? 'data-lesson-value' : 'name') + '="' + name + '">' +
    choices.map(([value, text]) => '<option value="' + e(value) + '"' + (selected === value ? ' selected' : '') + '>' + e(text) +
      '</option>').join('') + '</select>');
const listActions = '<div class="lesson-row-actions"><button type="button" class="btn" data-lesson-row-action="up">上移</button>' +
  '<button type="button" class="btn" data-lesson-row-action="down">下移</button>' +
  '<button type="button" class="btn" data-lesson-row-action="remove">移除</button></div>';

function editorModel(data, params) {
  const requested = params.get('lessonId');
  const create = params.get('create') === '1';
  const id = create ? '' : requested || data.lessons[0]?.id || data.drafts[0]?.id || '';
  const published = data.lessons.find(item => item.id === id);
  const draft = data.drafts.find(item => item.id === id);
  const current = { ...published, ...(draft?.payload || {}), id };
  return { id, published, draft, current };
}

function assetChoice(name, label, value, data, e, row = false) {
  const available = [['', '选择项目资料图片'], ...data.figureAssets.map(item => [item.src, item.label])];
  if (value && !available.some(([src]) => src === value)) available.push([value, '已引用的图片']);
  return pick(label, name, value || '', available, e, row);
}

function rowMarkup(list, data, value, e) {
  const fields = rows[list][2];
  return '<div class="lesson-authoring-row" data-lesson-row><div class="lesson-authoring-row-fields">' +
    fields.map(([name, label, limit, type]) => type === 'asset' ? assetChoice(name, label, value[name], data, e, true) :
      writeField(name, label, fieldsText(value[name]), limit, e, { area: type === 'area', type: type === 'url' ? 'url' : 'text', row: true }))
      .join('') + '</div>' + listActions + '</div>';
}

function listMarkup(key, data, values, e, hint = '') {
  const [label, add] = rows[key];
  return '<fieldset class="lesson-authoring-list" data-lesson-list="' + key + '"><legend>' + label + '</legend>' +
    (hint ? '<p class="muted">' + hint + '</p>' : '') + '<div data-lesson-rows>' +
    array(values).map(row => rowMarkup(key, data, row, e)).join('') + '</div>' +
    '<button type="button" class="btn" data-lesson-row-action="add">' + add + '</button></fieldset>';
}

function materialItem({ item, id, action, label, disabled = false, showDescription = false }, e) {
  const name = item?.title || '资料状态待核对';
  const status = item?.downloadReady === true ? '<span class="cm-tag cm-tag-green">已发布</span>' : item?.downloadReady === false ?
    '<span class="cm-tag cm-tag-amber">暂不可下载</span>' : '<span class="cm-tag cm-tag-neutral">待核对</span>';
  const metadata = [item?.category, item?.model, item?.version].filter(Boolean);
  if (item?.publishedAt && Number.isFinite(Date.parse(item.publishedAt))) {
    metadata.push((item.downloadReady ? '发布于 ' : '上次发布于 ') + formatTime.format(new Date(item.publishedAt)));
  }
  return '<li class="lesson-material-item" tabindex="-1"><div><div class="lesson-material-item-title"><strong>' + e(name) + '</strong>' + status + '</div>' +
    (metadata.length ? '<p class="muted">' + e(metadata.join(' · ')) + '</p>' : '') +
    (showDescription && item?.description ? '<p class="muted">' + e(item.description) + '</p>' : '') + '</div>' +
    '<button type="button" class="btn" data-lesson-material-' + action + '="' + e(id) + '" aria-label="' + e(label + ' ' + name) + '"' +
    (disabled ? ' disabled' : '') + '>' + label + '</button></li>';
}

function linkedMaterialsMarkup(ids, records, e) {
  return ids.length ? '<ul class="lesson-material-list">' + ids.map(id => materialItem({ id, item: records.get(id), action: 'remove', label: '解除关联' }, e)).join('') + '</ul>' :
    '<p class="muted">本关卡尚未关联校内原件。</p>';
}

function localMaterialsMarkup(data, current, e) {
  const ids = array(current.localMaterialIds);
  const records = new Map(array(data.localMaterialLinks).map(item => [item.id, item]));
  return '<fieldset class="lesson-authoring-list lesson-material-links" data-lesson-materials><legend>校内原件</legend>' +
    '<p class="muted">关联资料库中已发布的原件。关卡发布后，具备课程资料访问权限的学生可从本关打开原件。</p>' +
    '<div class="lesson-material-linked"><h4 tabindex="-1" data-lesson-material-selected-heading>已关联原件 ' + ids.length + '/' + materialLimit + '</h4>' +
    '<div data-lesson-material-selected>' + linkedMaterialsMarkup(ids, records, e) + '</div>' +
    '<p class="lesson-material-message" data-lesson-material-message role="status"></p></div>' +
    '<div class="lesson-material-search">' + caption('查找已发布资料', '<input type="search" maxlength="120" data-lesson-material-query placeholder="输入名称、机型或版本">') +
    '<button type="button" class="btn" data-lesson-material-search>查找</button></div>' +
    '<p class="lesson-material-message" data-lesson-material-search-status role="status" tabindex="-1"></p>' +
    '<div data-lesson-material-results></div></fieldset>';
}

function bindLocalMaterials(area, ctx, data, current) {
  const field = area.querySelector('[data-lesson-materials]');
  const input = field.querySelector('[data-lesson-material-query]');
  const status = field.querySelector('[data-lesson-material-search-status]');
  const message = field.querySelector('[data-lesson-material-message]');
  const results = field.querySelector('[data-lesson-material-results]');
  const heading = field.querySelector('[data-lesson-material-selected-heading]');
  const selectedList = field.querySelector('[data-lesson-material-selected]');
  const selected = new Set(array(current.localMaterialIds));
  const records = new Map(array(data.localMaterialLinks).map(item => [item.id, item]));
  const e = ctx.escape;
  let request = 0;
  let found;
  let adding;

  function showMessage(text, failure = false) {
    message.textContent = text;
    message.dataset.failure = String(failure);
  }

  function drawSelected() {
    heading.textContent = '已关联原件 ' + selected.size + '/' + materialLimit;
    selectedList.innerHTML = linkedMaterialsMarkup([...selected], records, e);
  }

  function drawResults() {
    if (!found?.items.length) {
      results.replaceChildren();
      return;
    }
    const rows = found.items.map(item => {
      const linked = selected.has(item.id);
      const checking = item.id === adding;
      const label = linked ? '已关联' : checking ? '核对中…' : item.downloadReady !== true ? '暂不可关联' : '关联此原件';
      return materialItem({ id: item.id, item, action: 'add', label, showDescription: true,
        disabled: linked || Boolean(adding) || selected.size >= materialLimit || item.downloadReady !== true }, e);
    });
    const paging = found.pages > 1 ? '<nav class="lesson-material-pages" aria-label="校内原件搜索分页">' +
      '<button type="button" class="btn" data-lesson-material-page="' + (found.page - 1) + '"' + (found.page === 1 ? ' disabled' : '') + '>上一页</button>' +
      '<span>第 ' + found.page + ' / ' + found.pages + ' 页</span>' +
      '<button type="button" class="btn" data-lesson-material-page="' + (found.page + 1) + '"' + (found.page === found.pages ? ' disabled' : '') + '>下一页</button></nav>' : '';
    results.innerHTML = '<ul class="lesson-material-list">' + rows.join('') + '</ul>' + paging;
  }

  async function search(page = 1, focusResults = false) {
    const pending = ++request;
    const query = input.value.trim();
    status.dataset.failure = 'false';
    status.textContent = '正在查找已发布资料…';
    if (focusResults) status.focus();
    found = undefined;
    drawResults();
    try {
      const response = await ctx.api(materialOptions + '?' + new URLSearchParams({ q: query, page }));
      if (!field.isConnected || pending !== request) return;
      found = response;
      status.textContent = found.total ? '找到 ' + found.total + ' 份已发布资料。' : '未找到符合条件的已发布资料。';
      drawResults();
    } catch (error) {
      if (!field.isConnected || pending !== request) return;
      status.textContent = error.message || '查找失败，请重试。';
      status.dataset.failure = 'true';
    }
  }

  async function add(id) {
    if (adding || selected.has(id) || selected.size >= materialLimit || !found?.items.some(item => item.id === id && item.downloadReady === true)) return;
    const focusResult = () => {
      const button = [...results.querySelectorAll('[data-lesson-material-add]')].find(button => button.dataset.lessonMaterialAdd === id);
      const target = button?.disabled ? button.closest('li') : button;
      target?.focus({ preventScroll: true });
    };
    adding = id;
    showMessage('正在核对原件发布状态…');
    drawResults();
    focusResult();
    try {
      const response = await ctx.api(materialOptions + '?' + new URLSearchParams({ id }));
      if (!field.isConnected) return;
      const item = response.items.find(item => item.id === id && item.downloadReady === true);
      if (!item) {
        const stale = found?.items.find(item => item.id === id);
        if (stale) stale.downloadReady = false;
        showMessage('这份原件当前不可下载，请选择其他资料。', true);
        return;
      }
      selected.add(id);
      records.set(id, item);
      drawSelected();
      showMessage('已关联《' + item.title + '》。' + (selected.size >= materialLimit ? '已达到 ' + materialLimit + ' 份原件的关联上限。' : ''));
    } catch (error) {
      if (!field.isConnected) return;
      showMessage(error.message || '发布状态核对失败，请重试。', true);
    } finally {
      adding = undefined;
      if (field.isConnected) {
        const inResults = results.contains(document.activeElement);
        drawResults();
        if (inResults) focusResult();
      }
    }
  }

  input.addEventListener('input', () => {
    request++;
    found = undefined;
    status.textContent = '';
    drawResults();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    void search();
  });
  field.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const tags = button.dataset;
    if (tags.lessonMaterialSearch !== undefined) void search();
    if (tags.lessonMaterialPage) void search(Number(tags.lessonMaterialPage), true);
    if (tags.lessonMaterialAdd) void add(tags.lessonMaterialAdd);
    if (tags.lessonMaterialRemove && selected.delete(tags.lessonMaterialRemove)) {
      drawSelected();
      drawResults();
      showMessage('已解除关联。');
      heading.focus({ preventScroll: true });
    }
  });

  return { ids: () => [...selected], pending: () => Boolean(adding), focus: () => heading.focus() };
}

function assessmentMarkup(lesson, published, data, e) {
  const assessment = lesson.assessment;
  const type = assessment?.type || 'multi_choice';
  const quiz = type === 'multi_choice' ? listMarkup('questions', data, assessment?.questions || [], e,
    '每题填写唯一编号、选项、正确答案和答错后的反馈。') : type === 'json'
      ? writeField('autoRulesJson', '样例与结果 JSON', lesson.autoRulesJson || JSON.stringify(
        { cases: assessment.cases || [], expected: assessment.expected || {} }, null, 2), 32000, e, { area: true })
      : type === 'choice' ? writeField('choiceOptions', '选项，每行一个', lesson.choiceOptions || fieldsText(assessment?.options), 2000, e, { area: true }) +
        writeField('correctChoice', '正确答案', lesson.correctChoice || assessment?.correct, 200, e) :
        '<p class="cm-field-note">此关的运行规则由课程程序提供。可编辑题目说明和交付物。</p>';
  return '<div data-lesson-manual hidden>' +
    writeField('rubric', '逐项验收标准，每行一项', fieldsText(lesson.rubric), 3000, e, { area: true }) +
    writeField('manualPrompt', '提交说明', lesson.manualPrompt ?? lesson.prompt, 900, e, { area: true }) + '</div>' +
    '<div data-lesson-auto hidden><input type="hidden" name="autoType" value="' + e(type) + '">' +
    writeField('autoPrompt', '题目说明', lesson.autoPrompt ?? lesson.prompt, 900, e, { area: true }) + quiz + '</div>' +
    (published?.assessmentVersion ? '<p class="muted">当前在用验收版本 ' + e(published.assessmentVersion) + '</p>' : '');
}

function publicationHistory(history, currentRevision, e) {
  if (!history?.length) return '';
  return '<details class="card lesson-publication-history"><summary><strong>发布记录</strong></summary><ol>' +
    history.map(item => '<li><div><strong>' + (item.revision === currentRevision ? '学生在用版本' : '历史版本') + '</strong>' +
      '<p class="muted">' + e(formatTime.format(new Date(item.publishedAt))) + (item.editor ? ' · ' + e(item.editor) : '') + '</p>' +
      '<p class="muted">验收版本 ' + e(item.assessmentVersion) + '</p><code title="' + e(item.revision) + '">' + e(item.revision.slice(0, 12)) +
      '…</code></div><button type="button" class="btn" data-lesson-history="' + e(item.revision) + '">预览版本</button></li>').join('') + '</ol></details>';
}

export function renderLessonEditor(ctx, data) {
  const e = ctx.escape;
  const { id, published, draft, current } = editorModel(data, ctx.params);
  const outline = current.diagram || {};
  const names = new Map(data.lessons.map(item => [item.id, item.title]));
  for (const item of data.drafts) {
    const name = names.get(item.id) || item.payload?.title || item.id;
    names.set(item.id, name + ' · 草稿');
  }
  const track = data.tracks.find(item => item.published !== false &&
    [...array(item.lessons), ...array(item.requiredLessons)].includes(published?.id));
  const online = track ? '<a class="btn" href="#/training?' +
    e(new URLSearchParams({ track: track.id, lesson: id }).toString()) + '">查看已发布关卡</a>' : '';
  const saved = draft?.updatedAt && Number.isFinite(Date.parse(draft.updatedAt)) ?
    '<p class="muted">草稿保存于 ' + e(formatTime.format(new Date(draft.updatedAt))) +
    (draft.editor ? ' · ' + e(draft.editor) : '') + '。课程仍使用已发布版本。</p>' :
    '<p class="muted">' + (published ? '发布后学生看到新版本。草稿仅在管理后台可见。' : '发布后可在赛项编辑中把关卡加入学习路线。') + '</p>';
  const stage = (key, heading, content) => '<section class="lesson-editor-stage" id="lesson-edit-' + key + '" data-lesson-stage="' + key +
    '"' + (key === 'basic' ? '' : ' hidden') + '><h3>' + heading + '</h3>' + content + '</section>';
  return '<section class="lesson-authoring" data-lesson-authoring><div class="cm-workspace-title"><div><h2>关卡教案</h2>' +
    '<p class="muted">编辑课程图文、实操与验收。在发布前对照学生预览。</p></div><div class="cm-workspace-actions">' +
    online + '<a class="btn" href="' + escapeRoute({ create: '1' }, e) + '">新建关卡</a></div></div>' +
    '<div class="card lesson-authoring-card"><div class="lesson-authoring-top">' +
    pick('打开教案', 'editorLesson', id, [['', '新建关卡'], ...names], e) + saved + '</div>' +
    '<nav class="lesson-editor-tabs" aria-label="教案编辑分区">' + groups.map(([key, text]) =>
      '<button type="button" class="btn" data-lesson-group="' + key + '" aria-controls="lesson-edit-' + key +
      '" aria-pressed="' + (key === 'basic') + '">' + text + '</button>').join('') + '</nav>' +
    '<form class="cm-form lesson-authoring-form" data-lesson-form novalidate>' +
    stage('basic', '学习导入', (id ? '<input type="hidden" name="id" value="' + e(id) + '">' :
      writeField('id', '关卡编号，使用字母、数字、连字符或下划线', '', 80, e)) +
      writeField('title', '关卡名称', current.title, 100, e) + writeField('description', '关卡摘要', current.description, 250, e) +
      (published ? '<input type="hidden" name="kind" value="' + e(published.kind) + '"><p class="cm-field-note">验收方式　' +
        e(kinds.find(([kind]) => kind === published.kind)?.[1]) + '</p>' : pick('验收方式', 'kind', current.kind || 'read', kinds, e)) +
      writeField('summary', '学习导入', current.summary, 600, e, { area: true }) +
      writeField('body', '学习与原理说明', Array.isArray(current.body) ? current.body.join('\n\n') : current.body, 6000, e, { area: true }) +
      writeField('objectives', '本关目标，每行一项', fieldsText(current.objectives), 3000, e, { area: true })) +
    stage('visual', '原理图与课程资料', '<fieldset class="lesson-authoring-list"><legend>原理图</legend>' +
      writeField('diagramTitle', '图题', outline.title, 100, e) + writeField('diagramAlt', '替代文字', outline.alt, 240, e) +
      writeField('diagramCaption', '图注', outline.caption, 450, e, { area: true }) +
      assetChoice('diagramSrc', '原理图图片', outline.src, data, e) +
      listMarkup('nodes', data, outline.nodes, e, '从输入、处理到输出填写，也可注明判断与停止条件。') + '</fieldset>' +
      listMarkup('figures', data, current.figures, e, '选择项目图片，按课件原件填写素材来源。') +
      listMarkup('sources', data, current.sources, e) + localMaterialsMarkup(data, current, e)) +
    stage('practice', '动手实操', listMarkup('steps', data, current.steps, e, '每步填写动作与可观察的预期结果。') +
      writeField('checklist', '动手前自查，每行一项', fieldsText(current.checklist), 3000, e, { area: true }) +
      writeField('mistakes', '排查要点，每行一项', fieldsText(current.mistakes), 3000, e, { area: true })) +
    stage('review', '提交与验收', writeField('deliverable', '交付物', current.deliverable, 1000, e, { area: true }) +
      assessmentMarkup(current, published, data, e)) +
    '<p class="lesson-authoring-status" data-lesson-status role="status"></p><div class="lesson-authoring-actions">' +
    '<button type="button" class="btn" data-lesson-preview>预览学生页面</button>' +
    '<button type="submit" class="btn" value="draft">保存草稿</button>' +
    '<button type="submit" class="btn btn-primary" value="publish">发布关卡</button>' +
    (draft ? '<button type="submit" class="btn" value="discard">丢弃草稿</button>' : '') + '</div></form></div>' +
    publicationHistory(data.history, published?.authoringRevision, e) +
    '<dialog class="lesson-authoring-preview" data-lesson-dialog aria-labelledby="lesson-preview-heading">' +
    '<header><div><h2 id="lesson-preview-heading">学生页面预览</h2><p class="muted" data-lesson-preview-context>显示本次编辑内容。</p></div>' +
    '<form method="dialog"><button class="btn" type="submit">关闭</button></form></header>' +
    '<nav class="lesson-editor-tabs" aria-label="预览内容">' + previewGroups.map(([key, text]) =>
      '<button type="button" class="btn" data-lesson-preview-section="' + key + '">' + text + '</button>').join('') +
    '</nav><nav class="lesson-editor-tabs" aria-label="预览宽度">' +
    '<button class="btn" type="button" data-lesson-preview-size="desktop">桌面</button><button class="btn" type="button" data-lesson-preview-size="mobile">手机</button></nav>' +
    '<div class="training-view lesson-authoring-paper" data-lesson-preview-paper></div></dialog></section>';
}

export function bindLessonEditor(root, ctx, data) {
  const area = root.querySelector('[data-lesson-authoring]');
  if (!area) return;
  const { published, draft, current } = editorModel(data, ctx.params);
  const form = area.querySelector('[data-lesson-form]');
  const localMaterials = bindLocalMaterials(area, ctx, data, current);
  const dialog = area.querySelector('[data-lesson-dialog]');
  const status = area.querySelector('[data-lesson-status]');
  const setStatus = (message, failure = false) => {
    status.textContent = message;
    status.dataset.failure = String(failure);
  };
  const get = (name) => form.elements.namedItem(name)?.value?.trim() || '';
  let previewSection = 'materials';
  let previewSize = 'desktop';
  let previewSnapshot;

  function showStage(stage) {
    for (const panel of form.querySelectorAll('[data-lesson-stage]')) panel.hidden = panel.dataset.lessonStage !== stage;
    for (const button of area.querySelectorAll('[data-lesson-group]')) button.setAttribute('aria-pressed', String(button.dataset.lessonGroup === stage));
  }
  function updateKind() {
    const kind = get('kind');
    form.querySelector('[data-lesson-manual]').hidden = !['operation', 'video'].includes(kind);
    form.querySelector('[data-lesson-auto]').hidden = kind !== 'auto';
  }
  function syncRows(list) {
    const items = [...list.querySelectorAll('[data-lesson-row]')];
    for (const [index, item] of items.entries()) {
      item.querySelector('[data-lesson-row-action="up"]').disabled = index === 0;
      item.querySelector('[data-lesson-row-action="down"]').disabled = index === items.length - 1;
    }
    list.querySelector('[data-lesson-row-action="add"]').disabled = items.length >= (listLimit[list.dataset.lessonList] || 12);
  }
  const readRows = (key) => [...form.querySelectorAll('[data-lesson-list="' + key + '"] [data-lesson-row]')].map(row =>
    Object.fromEntries([...row.querySelectorAll('[data-lesson-value]')].map(input => [input.dataset.lessonValue, input.value.trim()])));
  function payload() {
    const kind = get('kind');
    const diagram = {
      title: get('diagramTitle'), caption: get('diagramCaption'), alt: get('diagramAlt'),
      src: get('diagramSrc'), nodes: readRows('nodes'),
    };
    if (current.diagram?.layout) diagram.layout = current.diagram.layout;
    const result = {
      id: get('id'), kind, title: get('title'), description: get('description'), summary: get('summary'),
      body: get('body'), deliverable: get('deliverable'), diagram, steps: readRows('steps'), figures: readRows('figures'),
      sources: readRows('sources'), localMaterialIds: localMaterials.ids(), objectives: lines(get('objectives')),
      checklist: lines(get('checklist')), mistakes: lines(get('mistakes')),
    };
    if (['video', 'operation'].includes(kind)) Object.assign(result, { rubric: get('rubric'), manualPrompt: get('manualPrompt') });
    if (kind === 'auto') {
      const type = get('autoType');
      result.autoPrompt = get('autoPrompt');
      if (type === 'multi_choice') result.assessment = { type, questions: readRows('questions').map(question => ({ ...question, options: lines(question.options) })) };
      if (type === 'choice') Object.assign(result, { prompt: result.autoPrompt, choiceOptions: get('choiceOptions'), correctChoice: get('correctChoice') });
      if (type === 'json') {
        const raw = get('autoRulesJson');
        result.autoRulesJson = raw;
        try {
          const { cases, expected } = JSON.parse(raw);
          result.assessment = { type, cases, expected };
        } catch { /* The text stays available for correction. */ }
      }
    }
    return result;
  }
  function validate(data, action) {
    if (!/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(data.id)) return ['basic', 'id', '请填写有效的关卡编号。'];
    if (action !== 'publish') return;
    for (const [field, label] of [['title', '关卡名称'], ['description', '关卡摘要'], ['body', '学习与原理说明']]) {
      if (!data[field]) return ['basic', field, '请填写' + label + '。'];
    }
    const { diagram } = data;
    if ((diagram.nodes.length || diagram.src || diagram.caption || diagram.alt) && !diagram.title) return ['visual', 'diagramTitle', '请填写原理图图题。'];
    if (diagram.nodes.length === 1 || diagram.nodes.some(node => !node.title || !node.detail)) return ['visual', 'nodes', '原理图至少需两个完整节点。'];
    if (data.steps.some(step => !step.title || !step.action || !step.expected)) return ['practice', 'steps', '请补齐每一步的名称、操作方法和预期结果。'];
    if (data.figures.some(item => !item.src || !item.alt || !item.source)) return ['visual', 'figures', '请为每张配图选择图片并填写替代文字和来源。'];
    if (data.sources.some(item => !item.title || !/^https:\/\//i.test(item.url))) return ['visual', 'sources', '请填写资料名称及 HTTPS 链接。'];
    if (get('autoType') === 'json' && data.kind === 'auto' && !data.assessment) return ['review', 'autoRulesJson', '样例与结果须为有效的 JSON。'];
    const questions = data.assessment?.questions;
    if (questions && (!questions.length || new Set(questions.map(question => question.id)).size !== questions.length || questions.some(question =>
      !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(question.id) || !question.prompt || question.options.length < 2 || question.options.length > 8 ||
      new Set(question.options).size !== question.options.length || !question.options.includes(question.correct)))) {
      return ['review', 'questions', '请为每道情境题填写唯一编号、题目及 2 至 8 个不同选项。正确答案须与其中一个选项一致。'];
    }
  }
  function updatePreview() {
    const changes = previewSnapshot ? null : payload();
    const lesson = previewSnapshot || { ...current, ...changes, rubric: lines(changes.rubric),
      prompt: changes.manualPrompt ?? changes.autoPrompt ?? current.prompt };
    const paper = dialog.querySelector('[data-lesson-preview-paper]');
    paper.dataset.size = previewSize;
    paper.innerHTML = '<header class="lesson-preview-head"><strong>' + ctx.escape(lesson.title || '未命名关卡') + '</strong><p>' +
      ctx.escape(lesson.description) + '</p></header>' + renderLessonAuthoringPreview(lesson, previewSection, ctx.escape);
    for (const button of dialog.querySelectorAll('[data-lesson-preview-section]')) button.setAttribute('aria-pressed', String(button.dataset.lessonPreviewSection === previewSection));
    for (const button of dialog.querySelectorAll('[data-lesson-preview-size]')) button.setAttribute('aria-pressed', String(button.dataset.lessonPreviewSize === previewSize));
  }
  async function showVersion(button) {
    button.disabled = true;
    try {
      const response = await ctx.api(endpoint + '/' + encodeURIComponent(current.id) + '/versions/' +
        encodeURIComponent(button.dataset.lessonHistory));
      if (!button.isConnected) return;
      previewSnapshot = response.snapshot;
      dialog.querySelector('[data-lesson-preview-context]').textContent = '发布记录 · 验收版本 ' + response.assessmentVersion;
      updatePreview();
      dialog.showModal();
    } catch (error) { if (button.isConnected) ctx.notice(error.message, 'error'); }
    finally { button.disabled = false; }
  }

  area.addEventListener('change', (event) => {
    if (event.target.name === 'editorLesson') {
      ctx.navigate('admin', { tab: 'lessons', ...(event.target.value ? { lessonId: event.target.value } : { create: '1' }) });
    } else if (event.target.name === 'kind') updateKind();
  });
  area.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const tags = button.dataset;
    if (tags.lessonGroup) return showStage(tags.lessonGroup);
    if (tags.lessonHistory) { void showVersion(button); return; }
    if (tags.lessonPreview !== undefined) {
      previewSnapshot = undefined;
      dialog.querySelector('[data-lesson-preview-context]').textContent = '显示本次编辑内容。';
      updatePreview();
      dialog.showModal();
      return;
    }
    if (tags.lessonPreviewSection) { previewSection = tags.lessonPreviewSection; updatePreview(); return; }
    if (tags.lessonPreviewSize) { previewSize = tags.lessonPreviewSize; updatePreview(); return; }
    const action = tags.lessonRowAction;
    if (!action) return;
    const list = button.closest('[data-lesson-list]');
    const body = list.querySelector('[data-lesson-rows]');
    const row = button.closest('[data-lesson-row]');
    if (action === 'add') {
      body.insertAdjacentHTML('beforeend', rowMarkup(list.dataset.lessonList, data, {}, ctx.escape));
      body.lastElementChild.querySelector('input,select,textarea')?.focus();
    } else if (action === 'remove') {
      row.remove();
      list.querySelector('[data-lesson-row-action="add"]').focus();
    } else if (action === 'up' && row.previousElementSibling) {
      body.insertBefore(row, row.previousElementSibling);
      row.querySelector('input,select,textarea')?.focus();
    } else if (action === 'down' && row.nextElementSibling) {
      body.insertBefore(row.nextElementSibling, row);
      row.querySelector('input,select,textarea')?.focus();
    }
    syncRows(list);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const action = event.submitter?.value || 'draft';
    if (action !== 'discard' && localMaterials.pending()) {
      showStage('visual');
      setStatus('正在核对待关联原件，请稍后保存。', true);
      localMaterials.focus();
      return;
    }
    if (action === 'discard' && !window.confirm('丢弃此教案草稿？')) return;
    const change = action === 'discard' ? { id: get('id') } : payload();
    const invalid = validate(change, action);
    if (invalid) {
      const [stage, field, message] = invalid;
      showStage(stage);
      setStatus(message, true);
      const target = form.elements.namedItem(field) || form.querySelector('[data-lesson-list="' + field + '"] input, [data-lesson-list="' + field + '"] button');
      target?.focus();
      return;
    }
    Object.assign(change, { action, expectedDraftRevision: draft?.revision ?? null,
      expectedRevision: draft?.baseRevision ?? published?.authoringRevision ?? null });
    form.querySelectorAll('button[type="submit"]').forEach(button => { button.disabled = true; });
    try {
      const result = await ctx.api(endpoint, { method: 'POST', body: change });
      const message = { draft: '草稿已保存', publish: '关卡已发布', discard: '草稿已丢弃' }[action];
      ctx.notice(message);
      const id = result.id || change.id;
      if (action === 'discard' && !published) ctx.navigate('admin', { tab: 'lessons', create: '1' });
      else if (ctx.params.get('lessonId') !== id) ctx.navigate('admin', { tab: 'lessons', lessonId: id });
      else await ctx.reload();
    } catch (error) { setStatus(error.message, true); }
    finally { form.querySelectorAll('button[type="submit"]').forEach(button => { button.disabled = false; }); }
  });
  for (const list of form.querySelectorAll('[data-lesson-list]')) syncRows(list);
  updateKind();
}

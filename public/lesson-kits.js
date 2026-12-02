import { renderKitMarkdown } from './kit-markdown.js';
import { requiredLessons } from './learning-progress.js';

const asList = (input) => Array.isArray(input) ? input : [];
const robotModelKey = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, '') : '';
const textList = (values, esc, ordered = false) => {
  if (!asList(values).length) return '';
  const tag = ordered ? 'ol' : 'ul';
  return '<' + tag + '>' + values.map(item => '<li>' + esc(item) + '</li>').join('') + '</' + tag + '>';
};
const kitUrl = (lessonId) => '/api/learn/kits/' + encodeURIComponent(lessonId);

export function fieldKitSourceLink(tracks, kit, model, e) {
  const routes = asList(tracks).filter(track => asList(track.lessons).includes(kit.lessonId) || requiredLessons(track).includes(kit.lessonId));
  const track = routes.find(track => asList(track.models).some(value => robotModelKey(value) === robotModelKey(model))) || routes[0];
  if (!track || !model || !/^[a-f0-9]{64}$/.test(kit.releaseSha256)) return '';
  const query = new URLSearchParams({ track: track.id, lesson: kit.lessonId, section: 'source', kitRelease: kit.releaseSha256, kitModel: model });
  return '<a class="btn" data-field-kit-source href="' + e('#/training?' + query) +
    '" target="_blank" rel="noopener">阅读本版现场教程</a>';
}
function kitQuery(model, release) {
  const parameters = new URLSearchParams();
  if (model) { parameters.set('variant', 'hardware'); parameters.set('model', model); }
  if (release) parameters.set('release', release);
  return parameters.size ? '?' + parameters.toString() : '';
}

export function kitPanel(hasKit) {
  return hasKit
    ? '<div id="learning-kit" class="kit-browser" aria-live="polite"><p class="muted">等待加载课程工程。</p></div>'
    : '<p class="empty">本关的图文和验收在其他标签页可查看。</p>';
}
export function fieldPracticePanel() {
  return '<section id="learning-hardware" class="kit-hardware" aria-live="polite"></section>';
}
export function fieldAttemptSelector(required) {
  return required ? `<fieldset class="kit-field-attempt"><legend>关联真机实训</legend>
    <label class="field">我的已签退预约<select name="fieldBooking" required disabled><option value="">等待检索可用预约</option></select></label>
    <p data-field-upload-status class="muted" role="status"></p>
    <div class="kit-field-actions"><button class="btn" type="button" data-field-refresh="review">刷新可用预约</button>
      <div data-field-upload-actions></div></div></fieldset>` : '';
}

function section(title, content, e) {
  return content ? `<section class="kit-part"><h3>${e(title)}</h3>${content}</section>` : '';
}
function downloadUrl(url, model, release) {
  return url + '/download' + kitQuery(model, release);
}

function readableImageSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  const [value, unit] = bytes >= 1024 * 1024 ? [bytes / (1024 * 1024), 'MB'] :
    bytes >= 1024 ? [bytes / 1024, 'KB'] : [bytes, 'B'];
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value) + ' ' + unit;
}

export function bindLessonKits(root, ctx, lesson) {
  const e = ctx.escape;
  const source = root.querySelector('#learning-kit');
  const field = root.querySelector('#learning-hardware');
  const select = root.querySelector('[name="fieldBooking"]');
  const uploadForm = select?.form;
  const uploadInput = uploadForm?.elements.namedItem('video');
  const uploadButton = uploadForm?.querySelector('[type="submit"]');
  const url = kitUrl(lesson.id);
  let loading;
  let loaded;
  let fileVersion = 0;
  let sourceVersion = 0;
  let bookingPromise;
  let fieldRequest;
  let sourceReady = false;
  let sourceModel = ctx.params?.get('kitModel') || '';
  let sourceRelease = ctx.params?.get('kitRelease') || '';
  let sourcePath = ctx.params?.get('kitFile') || '';
  let fieldReady = false;
  let previewContent = '';
  const requestedBooking = ctx.params?.get('booking');
  const requestedPackage = ctx.params?.get('package');
  const requestedValue = requestedBooking && requestedPackage ? requestedBooking + ':' + requestedPackage : '';
  let selectionFromLink = requestedValue;

  async function getKit() {
    if (!loading) loading = ctx.api(url).catch(error => { loading = undefined; throw error; });
    return loading;
  }

  function getFieldProgress() {
    if (!fieldRequest) {
      const params = new URLSearchParams({ lessonId: lesson.id, trackId: root.dataset.trackId });
      fieldRequest = ctx.api('/api/field?' + params).catch(error => {
        fieldRequest = undefined;
        throw error;
      });
    }
    return fieldRequest;
  }

  function practiceLink(label) {
    return '<button type="button" class="btn" data-learning-open="practice">' + label + '</button>';
  }

  function waitingActions() {
    return '<div class="kit-field-actions"><button type="button" class="btn" data-kit-variant="" data-learning-open="source">先做本机或仿真实验</button>' +
      '<a class="btn" href="#/community?tab=mentors">查看近期实训指导</a></div>';
  }

  function approvedEquipment(records) {
    if (!records.length) {
      return '<section class="kit-field-guidance"><h3>等待现场复测期间</h3><p>可先跑通本机工程，再联系指导人员确认本关的现场安排。</p>' +
        waitingActions() + '</section>';
    }
    const equipment = new Map(asList(ctx.data.catalog?.devices).map(device => [device.id, device]));
    const activeBookings = asList(ctx.data.lab?.bookings).filter(booking => ['booked', 'checked_in'].includes(booking.status));
    const cards = records.map(record => {
      const asset = equipment.get(record.assetId);
      const sameModel = !asset || robotModelKey(asset.model) === robotModelKey(record.model);
      const available = sameModel && asset?.status === 'available';
      const params = new URLSearchParams({ device: record.assetId, track: root.dataset.trackId, lesson: lesson.id });
      const hasBooking = activeBookings.some(booking => booking.deviceId === record.assetId);
      const station = [record.station, asset?.location].filter((name, index, all) => name && all.indexOf(name) === index).join(' · ');
      return '<li><div><strong>' + e(record.model) + ' · ' + e(record.assetId) + '</strong>' +
        (station ? '<p>' + e(station) + '</p>' : '') + '</div>' +
        (sameModel && (available || hasBooking) ? '<a class="btn" href="#/lab?' + e(params.toString()) + '">' +
          (hasBooking ? '查看我的实训' : '预约此设备') + '</a>' :
          '<span class="muted">' + (!sameModel ? '台账机型已调整，等待复测' :
            asset?.status === 'maintenance' ? '设备维护中' : '设备当前未开放预约') + '</span>') +
        '</li>';
    });
    return '<section class="kit-field-guidance"><h3>本版本已放行的设备</h3>' +
      '<p>选择对应编号的设备，现场按该课程教程操作，完成签到、签退后提交视频。</p><ul class="kit-field-assets">' + cards.join('') + '</ul></section>';
  }
  function definitionPairs(values, e) {
    return values.map(({ name, meaning }) =>
      '<div><dt>' + e(name) + '</dt><dd>' + e(meaning) + '</dd></div>').join('');
  }

  function sourceParams(path, release, model, keepContext = false) {
    const current = new URLSearchParams(keepContext ? location.hash.split('?')[1] : undefined);
    current.set('track', root.dataset.trackId);
    current.set('lesson', lesson.id);
    current.set('section', 'source');
    for (const [key, value] of [['kitFile', path], ['kitRelease', release], ['kitModel', model]]) {
      if (value) current.set(key, value);
      else current.delete(key);
    }
    return '#/training?' + current;
  }

  function pinSource(path = '', release = '', model = '') {
    sourcePath = path;
    sourceRelease = release;
    sourceModel = model;
    const href = sourceParams(path, release, model, true);
    if (href !== location.hash) history.replaceState(history.state, '', href);
  }

  function filePermalink(path) {
    return `<a class="btn" data-kit-permalink href="${e(sourceParams(path, loaded.releaseSha256, sourceModel))}"
      target="_blank" rel="noopener">本文件链接</a>`;
  }

  function imageFigure(file, alt, inGuide = false) {
    const label = alt || file.label || file.path;
    const title = file.description && file.description !== label ? file.description : '';
    const size = readableImageSize(file.bytes);
    const src = url + '/image/' + encodeURIComponent(file.id) + kitQuery(sourceModel, loaded?.releaseSha256);
    return `<figure class="kit-image-figure">
      <button type="button" class="kit-image-frame" data-learning-enlarge="${e(src)}" data-alt="${e(label)}"
        data-caption="${e(label)}" aria-label="${e('放大 ' + label)}">
        <img data-kit-image src="${e(src)}" alt="${e(label)}" decoding="async"${inGuide ? ' loading="lazy"' : ''}>
        <span aria-hidden="true">放大</span>
      </button>
      <p class="muted kit-image-error" role="status" hidden>图片暂时无法显示，请重新打开该文件或下载工程查看。</p>
      <figcaption><div><strong>${e(label)}</strong>${title ? `<p>${e(title)}</p>` : ''}</div>
        ${size ? `<span>${e(size)}</span>` : ''}</figcaption>
    </figure>`;
  }

  function filterFiles(imagesOnly) {
    for (const option of source.querySelectorAll('[data-kit-file-filter]')) {
      option.setAttribute('aria-pressed', String((option.dataset.kitFileFilter === 'images') === imagesOnly));
    }
    for (const button of source.querySelectorAll('[data-kit-file]')) {
      button.hidden = imagesOnly && !button.hasAttribute('data-kit-image-file');
    }
  }

  async function showFile(fileId, { focus = false, remember = true } = {}) {
    const view = source?.querySelector('[data-kit-preview]');
    const item = asList(loaded?.files).find(file => file.id === fileId);
    if (!view || (!item?.preview && !item?.image)) return;
    if (remember) pinSource(item.path, loaded.releaseSha256, sourceModel);
    const seq = ++fileVersion;
    for (const button of source.querySelectorAll('[data-kit-file]')) {
      const selected = button.dataset.kitFile === fileId;
      if (selected && button.hidden) filterFiles(false);
      button.setAttribute('aria-pressed', String(selected));
    }
    if (item.image) {
      previewContent = '';
      view.innerHTML = `<header class="kit-preview-toolbar"><div><strong tabindex="-1" data-kit-file-title>${e(item.path)}</strong></div>
        <div class="kit-preview-actions">${filePermalink(item.path)}</div></header>
        ${imageFigure(item)}`;
      if (focus) view.querySelector('[data-kit-file-title]').focus();
      return;
    }
    view.innerHTML = '<p class="muted">正在读取源文件…</p>';
    try {
      const file = await ctx.api(url + '/files/' + encodeURIComponent(fileId) + kitQuery(sourceModel, loaded?.releaseSha256));
      if (seq !== fileVersion || !view.isConnected) return;
      previewContent = typeof file.content === 'string' ? file.content : '';
      const markdown = /\.md$/i.test(file.path);
      const lines = previewContent.replace(/\r\n?/g, '\n').split('\n');
      const teaching = file.teaching;
      view.innerHTML = `<header class="kit-preview-toolbar"><div><strong tabindex="-1" data-kit-file-title>${e(file.path)}</strong><small>${e(file.description || '')}</small></div>
        <div class="kit-preview-actions">${markdown ? `<div role="group" aria-label="讲义显示方式" class="kit-preview-toggle">
          <button type="button" class="btn" data-kit-mode="reading" aria-pressed="true">阅读</button>
          <button type="button" class="btn" data-kit-mode="raw" aria-pressed="false">原文件</button></div>` : ''}
          <button type="button" class="btn" data-kit-copy="preview">${markdown ? '复制原文' : '复制源码'}</button>${filePermalink(file.path)}</div></header>
        ${markdown ? `<article class="kit-guide" data-kit-view="reading">${renderKitMarkdown(previewContent, file.path, asList(loaded?.files), {
          renderImage: (image, alt) => imageFigure(image, alt, true)
        })}</article>` : ''}
        ${teaching ? `<details class="kit-source-notes"><summary>逐行讲解</summary><p>${e(teaching.overview)}</p>
          <dl>${teaching.lines.map(([first, last, note]) => `<dt><button type="button" class="btn" data-kit-goto-line="${first}">第 ${first}${first === last ? '' : '–' + last} 行</button></dt><dd>${e(note)}</dd>`).join('')}</dl></details>
          <p class="kit-source-selection" data-kit-line-note role="status" hidden></p>` : ''}
        <pre tabindex="0" data-kit-view="raw"${markdown ? ' hidden' : ''} aria-label="${e(file.path)} 完整源码"><code>${lines.map((line, index) =>
          '<span class="kit-code-line" data-kit-line="' + (index + 1) + '"><span aria-hidden="true">' + (index + 1) + '</span><span>' + e(line) + '</span></span>').join('')}</code></pre>`;
      if (focus) view.querySelector('[data-kit-file-title]').focus();
    } catch (error) {
      if (seq === fileVersion && view.isConnected) view.innerHTML = '<p class="empty">' + e(error.message) +
        '</p><button type="button" class="btn" data-kit-current>打开当前发布版本</button>';
    }
  }

  async function renderSource() {
    if (!source || sourceReady) return;
    sourceReady = true;
    const version = ++sourceVersion;
    source.innerHTML = '<p class="muted">正在读取课程工程与源码目录…</p>';
    try {
      const model = sourceModel;
      const release = sourceRelease || (model ? (await getKit()).releaseSha256 : '');
      const kit = release || model ? await ctx.api(url + kitQuery(model, release)) : await getKit();
      if (!source.isConnected || version !== sourceVersion) return;
      loaded = kit;
      const commands = asList(kit.commands).join('\n');
      const allFiles = asList(kit.files);
      const imageFiles = allFiles.filter(file => file.image);
      const entry = model ? kit.hardware?.entry || kit.entry : kit.entry;
      const availableFile = path => allFiles.find(file => file.path === path && file.preview);
      const highlighted = asList(kit.highlighted).map(availableFile).filter(Boolean);
      const lessonGuide = availableFile('guide/' + lesson.id + '.md') || highlighted.find(file => /^guide\/.+\.md$/i.test(file.path));
      const guide = (model && availableFile('hardware/README.md')) || lessonGuide;
      const entryFile = availableFile(entry);
      const sourceFile = entryFile && !/\.md$/i.test(entryFile.path) ? entryFile : [...highlighted, ...allFiles].find(file =>
        file.preview && /(?:Dockerfile|Makefile|\.(?:py|js|mjs|sh|ps1|launch))$/i.test(file.path));
      const priority = guide || entryFile || sourceFile || allFiles.find(file => file.preview) || imageFiles[0];
      const requested = sourcePath && allFiles.find(file => file.path === sourcePath && (file.preview || file.image));
      const firstImage = asList(kit.highlighted).map(path => imageFiles.find(file => file.path === path)).find(Boolean) || imageFiles[0];
      source.innerHTML = `<header class="kit-summary"><div><span class="pill">${kit.mode === 'hardware' ? '真机工程 · ' + e(model) : kit.mode === 'simulation' ? '仿真实验' : '本机实验'}</span>
          <h3>${e(kit.title)}</h3><p>${e(kit.description || kit.summary || '')}</p></div>
          <div class="kit-summary-actions"><a class="btn btn-primary" href="${downloadUrl(url, model, kit.releaseSha256)}">下载完整工程 ZIP</a>
          ${guide ? `<button type="button" class="btn" data-kit-file-link="${e(guide.id)}">${model ? '阅读现场讲义' : '阅读本关讲义'}</button>` : ''}
          ${firstImage ? `<button type="button" class="btn" data-kit-open-images="${e(firstImage.id)}">查看工程配图</button>` : ''}
          ${sourceFile ? `<button type="button" class="btn" data-kit-file-link="${e(sourceFile.id)}">${sourceFile === entryFile ? '查看入口源码' : '查看主要源码'}</button>` :
            '<button type="button" class="btn" data-kit-jump>浏览源码</button>'}</div></header>
        ${model ? '<p><button type="button" class="btn" data-kit-variant="">返回本机工程</button></p>' : ''}
        <div class="kit-version"><span>版本 ${e(kit.version)}${kit.visibility === 'preview' ? ' · 教师版本预览' : ''}</span><span>入口 <code>${e(entry || 'README.md')}</code></span>
          <details><summary>SHA‑256</summary><code>${e(kit.sha256)}</code></details></div>
        ${section('运行命令', commands ? `<div class="kit-command"><pre tabindex="0" aria-label="运行命令"><code>${e(commands)}</code></pre><button type="button" class="btn" data-kit-copy="commands">复制命令</button></div>` : '', e)}
        ${asList(kit.commandNotes).length ? `<details class="kit-command-notes"><summary>运行位置、命令参数与输出</summary><dl>${kit.commandNotes.map(note =>
          `<dt><code>${e(note.command)}</code></dt><dd><p>${e(note.where)}</p><p>${e(note.arguments)}</p><p>${e(note.result)}</p></dd>`).join('')}</dl></details>` : ''}
        <div class="kit-io">
          ${section('输入', textList(kit.inputs, e), e)}${section('输出', textList(kit.outputs, e), e)}
        </div>
        ${section('关键参数', asList(kit.parameters).length ? '<dl class="kit-parameters">' + definitionPairs(kit.parameters, e) + '</dl>' : '', e)}
        ${section('预期结果', kit.expected ? '<p>' + e(Array.isArray(kit.expected) ? kit.expected.join('；') : kit.expected) + '</p>' : '', e)}
        <section class="kit-worktree"><h3>工程目录与逐文件讲解</h3>
          ${firstImage ? `<div class="kit-tree-filters" role="group" aria-label="工程目录筛选">
            <button type="button" class="btn" data-kit-file-filter="all" aria-pressed="true">全部文件</button>
            <button type="button" class="btn" data-kit-file-filter="images" data-kit-first-image="${e(firstImage.id)}" aria-pressed="false">配图 ${imageFiles.length} 张</button>
          </div>` : ''}
          <div class="kit-worktree-layout"><nav aria-label="工程文件">
          ${allFiles.map(file => `<button type="button" data-kit-file="${e(file.id)}" aria-pressed="false"${file.image ? ' data-kit-image-file' : ''}${file.preview || file.image ? '' : ' disabled'}>
            <strong>${e(file.path)}</strong><small>${e(file.label || file.description || '源码包文件')}${file.guided ? ' · 有行号讲解' : ''}</small></button>`).join('')}</nav>
          <div class="kit-preview" data-kit-preview></div></div></section>`;
      if (requested) await showFile(requested.id, { focus: true });
      else if (sourcePath) source.querySelector('[data-kit-preview]').innerHTML =
        '<p class="empty">该版本中找不到链接指定的文件。请从工程目录选择文件。</p>';
      else if (priority) await showFile(priority.id, { remember: false });
    } catch (error) {
      if (version !== sourceVersion) return;
      loading = undefined;
      sourceReady = false;
      source.innerHTML = '<p class="empty">' + e(error.message) + '</p><button type="button" class="btn" data-kit-retry>重试</button>' +
        (sourceRelease || sourceModel || sourcePath ? ' <button type="button" class="btn" data-kit-current>打开当前发布版本</button>' : '');
    }
  }

  async function renderHardware() {
    if (!field || fieldReady || !lesson.hasKit) return;
    fieldReady = true;
    try {
      const kit = await getKit();
      const { hardware, releaseSha256 } = kit;
      if (!hardware || !field.isConnected) return;
      const { packages } = await getFieldProgress();
      if (!field.isConnected) return;
      const records = asList(asList(packages).find(item => item.sha256 === hardware.sha256)?.records);
      const routeModels = ctx.data.routeProgress?.[root.dataset.trackId]?.[lesson.id]?.models;
      const models = asList(hardware.models).filter(model => !routeModels?.length || routeModels.some(value => robotModelKey(value) === robotModelKey(model)));
      const verified = models.filter(model => records.some(record => robotModelKey(record.model) === robotModelKey(model)));
      const choices = models.filter(model => hardware.educator || verified.includes(model));
      if (!models.length) {
        field.innerHTML = '<p class="muted">当前源码版本尚无适用于本路线机型的真机工程。</p>';
        return;
      }
      const environment = [hardware.environment, hardware.station].map(item => Array.isArray(item) ? item.join('、') : item)
        .filter(Boolean).map(value => `<p>${e(value)}</p>`).join('');
      field.innerHTML = `<header class="kit-summary"><div><span class="pill">${models.some(model => verified.includes(model)) ? '有已复测机型' : '待现场复测'}</span>
          <h3>真机现场教程</h3><p>适用机型 ${e(models.join('、'))}</p>${environment}</div></header>
        <div class="kit-field-versions"><strong>本任务发布状态</strong><ul>${models.map(model => '<li>' + e(model) + ' · ' +
          (verified.includes(model) ? '真机已验证' : '待现场复测') + '</li>').join('')}</ul></div>
        ${approvedEquipment(records)}
        ${section('只读预检与场地准备', textList(hardware.preflight, e, true), e)}
        ${section('现场操作', textList(hardware.procedure, e, true), e)}
        ${section('观测与通过判据', textList(hardware.observation, e), e)}
        ${section('停机、复位及收尾', textList(hardware.shutdown, e, true), e)}
        ${section('需要录制或保存的证据', textList(hardware.evidence, e), e)}
        ${choices.length ? `<div class="kit-hardware-downloads">${choices.map(model =>
          `<a class="btn" href="${downloadUrl(url, model, releaseSha256)}">${e(model)} ${verified.includes(model) ? '下载已验证真机包' : '下载教师复测包'}</a>
          <button type="button" class="btn" data-kit-variant="${e(model)}" data-learning-open="source">查看 ${e(model)} 真机教程与源码</button>`).join('')}</div>` : ''}
        ${hardware.educator ? '<p><a href="#/field">打开真机复测与发布台 →</a></p>' : ''}`;
    } catch (error) {
      fieldReady = false;
      if (field.isConnected) field.innerHTML = '<p class="empty">' + e(error.message) +
        '</p><button class="btn" type="button" data-field-refresh="practice">重新读取实机状态</button>';
    }
  }

  function syncUploadAccess() {
    if (!select || uploadForm.getAttribute('aria-busy') === 'true') return;
    const disabled = select.disabled || !select.value;
    uploadInput.disabled = disabled;
    uploadButton.disabled = disabled;
  }

  function showBookingSelection() {
    if (!select || select.disabled) return;
    const status = root.querySelector('[data-field-upload-status]');
    status.textContent = !select.value ? '选择一项预约后即可上传，提交将绑定设备和工程版本。' :
      select.selectedOptions[0]?.dataset.historical === 'true' ? '已选择此前完成的实训。上传视频将沿用签到时的真机包版本。' :
      select.value === requestedValue ? '已选择实训记录中的预约。可选择视频并提交，也可更换预约。' :
        '已选择预约。上传视频后，验收记录将绑定所选设备和工程版本。';
  }

  async function loadBookings() {
    if (!select || bookingPromise) return;
    const status = root.querySelector('[data-field-upload-status]');
    const actions = root.querySelector('[data-field-upload-actions]');
    const refresh = root.querySelector('[data-field-refresh="review"]');
    const previous = select.value;
    select.disabled = true;
    refresh.disabled = true;
    syncUploadAccess();
    status.textContent = '正在核对实机包和预约…';
    bookingPromise = getFieldProgress().then(({ eligibleBookings, packages }) => {
      if (!select.isConnected) return;
      select.replaceChildren(new Option('选择已完成的预约和真机包', ''));
      for (const item of asList(eligibleBookings)) {
        const version = item.packageVersion ? (item.historical ? '历史实训包 ' : '真机包 ') + item.packageVersion : '';
        const label = [version, item.model, item.assetId, new Date(item.checkedOutAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })]
          .filter(Boolean).join(' · ');
        const option = new Option(label, item.bookingId + ':' + item.packageSha256);
        if (item.historical) option.dataset.historical = 'true';
        select.add(option);
      }
      const hasBookings = select.options.length > 1;
      select.disabled = !hasBookings;
      const choices = [...select.options].slice(1);
      const preserved = choices.some(option => option.value === previous) ? previous : '';
      const fromLink = selectionFromLink && choices.some(option => option.value === selectionFromLink) ? selectionFromLink : '';
      select.value = preserved || fromLink;
      selectionFromLink = '';
      syncUploadAccess();
      const currentPackages = asList(packages);
      const released = currentPackages.some(item => asList(item.records).length > 0);
      const incompatible = currentPackages.length > 0 && currentPackages.every(item => !asList(item.models).length);
      if (hasBookings) showBookingSelection();
      else status.textContent =
        released ? '暂无符合要求的预约。请在本版本和这台设备放行后完成签到、实操和签退。' :
          incompatible ? '本关当前版本没有适用于本赛道机型的真机工程。可先完成本机练习，并查看近期指导安排。' :
            '本关当前版本暂无已放行设备。可先练习并查看近期指导安排。';
      actions.innerHTML = hasBookings ? '' : released ? practiceLink('查看本关已放行设备') : waitingActions();
    }).catch(error => {
      bookingPromise = undefined;
      if (status.isConnected) {
        status.textContent = error.message;
        actions.replaceChildren();
      }
    }).finally(() => { if (refresh.isConnected) refresh.disabled = false; });
    await bookingPromise;
  }

  select?.addEventListener('change', () => {
    syncUploadAccess();
    showBookingSelection();
  });

  root.addEventListener('error', event => {
    if (!event.target.hasAttribute?.('data-kit-image')) return;
    const figure = event.target.closest('.kit-image-figure');
    figure.querySelector('.kit-image-frame').hidden = true;
    figure.querySelector('.kit-image-error').hidden = false;
  }, true);

  root.addEventListener('click', async event => {
    const refreshField = event.target.closest('[data-field-refresh]');
    if (refreshField && uploadForm?.getAttribute('aria-busy') !== 'true') {
      fieldRequest = undefined;
      fieldReady = false;
      bookingPromise = undefined;
      if (refreshField.dataset.fieldRefresh === 'review') await loadBookings();
      else await renderHardware();
      return;
    }
    const variant = event.target.closest('[data-kit-variant]');
    if (variant) {
      const model = variant.dataset.kitVariant;
      const entering = Boolean(variant.dataset.learningOpen);
      pinSource('', entering ? '' : sourceRelease || loaded?.releaseSha256, model);
      sourceReady = false;
      sourceVersion++;
      fileVersion++;
      if (!variant.dataset.learningOpen) void renderSource();
      return;
    }
    if (event.target.closest('[data-kit-current]')) {
      pinSource();
      loading = undefined;
      sourceReady = false;
      sourceVersion++;
      fileVersion++;
      void renderSource();
      return;
    }
    const retry = event.target.closest('[data-kit-retry]');
    if (retry) return void renderSource();
    const openImages = event.target.closest('[data-kit-open-images]');
    if (openImages) {
      filterFiles(true);
      void showFile(openImages.dataset.kitOpenImages);
      source.querySelector('[data-kit-file-filter="images"]').focus({ preventScroll: true });
      source.querySelector('.kit-worktree').scrollIntoView({ block: 'start' });
      return;
    }
    const filter = event.target.closest('[data-kit-file-filter]');
    if (filter) {
      const imagesOnly = filter.dataset.kitFileFilter === 'images';
      filterFiles(imagesOnly);
      if (imagesOnly && !source.querySelector('[data-kit-image-file][aria-pressed="true"]')) {
        void showFile(filter.dataset.kitFirstImage);
      }
      return;
    }
    const fileLink = event.target.closest('[data-kit-file-link]');
    if (fileLink) return void showFile(fileLink.dataset.kitFileLink, { focus: true });
    const button = event.target.closest('[data-kit-file]');
    if (button) return void showFile(button.dataset.kitFile);
    const mode = event.target.closest('[data-kit-mode]');
    const jumpLine = event.target.closest('[data-kit-goto-line]');
    if (jumpLine) {
      const view = jumpLine.closest('[data-kit-preview]');
      const line = view.querySelector(`[data-kit-line="${jumpLine.dataset.kitGotoLine}"]`);
      if (!line) return;
      view.querySelector('.kit-code-line.is-current')?.classList.remove('is-current');
      line.classList.add('is-current');
      line.tabIndex = -1;
      const activeNote = view.querySelector('[data-kit-line-note]');
      activeNote.textContent = jumpLine.textContent + ' · ' + jumpLine.closest('dt').nextElementSibling.textContent;
      activeNote.hidden = false;
      const code = line.closest('pre');
      code.scrollTop += line.getBoundingClientRect().top - code.getBoundingClientRect().top - code.clientHeight / 2;
      line.focus({preventScroll:true});
      activeNote.scrollIntoView({block:'start'});
      return;
    }
    if (mode) {
      const view = mode.closest('[data-kit-preview]');
      for (const toggle of view.querySelectorAll('[data-kit-mode]')) toggle.setAttribute('aria-pressed', String(toggle === mode));
      for (const panel of view.querySelectorAll('[data-kit-view]')) panel.hidden = panel.dataset.kitView !== mode.dataset.kitMode;
      return;
    }
    if (event.target.closest('[data-kit-jump]')) {
      const first = source?.querySelector('[data-kit-file]:not(:disabled)');
      first?.focus({ preventScroll: true });
      source?.querySelector('.kit-worktree')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const copy = event.target.closest('[data-kit-copy], [data-kit-copy-block]');
    if (!copy) return;
    const block = copy.closest('.kit-fence');
    const content = block ? block.querySelector('code').textContent :
      copy.dataset.kitCopy === 'commands' ? asList(loaded?.commands).join('\n') : previewContent;
    try { await navigator.clipboard.writeText(content); ctx.notice('已复制到剪贴板。'); }
    catch { ctx.notice('浏览器未授权复制，可选择文本后手动复制。', 'error'); }
  });

  return (section) => {
    if (section === 'source') void renderSource();
    if (section === 'practice') void renderHardware();
    if (section === 'review') void loadBookings();
  };
}

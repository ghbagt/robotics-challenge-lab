const formatDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short'
});
const actionLabels = { stage: '暂存版本', publish: '发布版本', default: '恢复默认' };
const shorten = (sha256) => sha256.slice(0, 12);
const recordedAt = (value) => formatDate.format(new Date(value));

export function renderKitReleases(ctx) {
  const authorized = ctx.user?.role === 'admin';
  const content = !ctx.user
    ? '<p>请用管理员账号登录并管理课程源码版本。</p><button type="button" class="btn btn-primary" data-release-signin>登录</button>'
    : authorized ? '<p class="muted" role="status">正在读取关卡与已部署版本……</p>'
      : '<p>该工作台向管理员开放。可以在对应关卡查看课程源码。</p>';
  return `<section class="container kit-releases" data-release-root>
    <header class="section-head"><div><h1>课程源码版本</h1><p>选定已部署的完整工程版本，核对文件摘要，再决定是否向学生开放。</p></div>
      <div class="section-actions"><a class="btn" href="#/field">实机验证</a><a class="btn" href="#/admin">返回管理后台</a></div>
    </header>
    <div data-release-content>${content}</div>
    <dialog data-release-dialog aria-labelledby="kit-release-preview-title">
      <article><header><h2 id="kit-release-preview-title">版本预览</h2>
        <form method="dialog"><button type="submit" class="btn" aria-label="关闭版本预览">关闭</button></form></header>
        <div data-release-preview-content></div>
      </article>
    </dialog>
  </section>`;
}

function badge(lesson) {
  if (!lesson.available) return '<span class="pill kit-release-state kit-release-missing">版本缺失</span>';
  return lesson.visibility === 'published'
    ? '<span class="pill kit-release-state kit-release-published">学生可见</span>'
    : '<span class="pill kit-release-state kit-release-staged">暂存</span>';
}

function layout(data) {
  const published = data.lessons.filter(lesson => lesson.available && lesson.visibility === 'published').length;
  return `<dl class="kit-release-metrics">
    <div><dt>配置源码包的关卡</dt><dd>${data.lessons.length}</dd></div>
    <div><dt>学生可见</dt><dd>${published}</dd></div>
    <div><dt>暂存或版本缺失</dt><dd>${data.lessons.length - published}</dd></div>
  </dl>
  <div class="kit-release-layout">
    <nav class="kit-release-pane kit-release-lessons" aria-label="选择关卡">
      <label class="field">查找关卡<input data-release-search type="search" placeholder="关卡标题或课程标识"></label>
      <div data-release-lessons></div>
    </nav>
    <section class="kit-release-pane kit-release-detail" aria-label="关卡源码版本" data-release-detail></section>
  </div>`;
}

function lessonLinks(lessons, selectedId, query, e) {
  const filtered = lessons.filter(({ lessonId, lessonTitle }) =>
    (lessonId + ' ' + lessonTitle).toLowerCase().includes(query.trim().toLowerCase()));
  if (!filtered.length) return '<p class="muted">没有符合搜索条件的关卡。</p>';
  return filtered.map(lesson => `<button type="button" class="kit-release-lesson" data-release-lesson="${e(lesson.lessonId)}"
    ${lesson.lessonId === selectedId ? 'aria-current="true"' : ''}><span>${e(lesson.lessonTitle)}</span>${badge(lesson)}</button>`).join('');
}

function historyView(history, e) {
  if (!history.length) return '<p class="muted">尚无版本发布操作，当前使用部署时的默认版本。</p>';
  return `<ol class="kit-release-history">${history.map(item =>
    `<li><strong>${e(actionLabels[item.action] || item.action)}</strong>
      <code title="${e(item.sha256)}">${e(shorten(item.sha256))}</code>
      <time datetime="${e(item.createdAt)}">${e(recordedAt(item.createdAt))}</time>
      <span>${e(item.actor)}</span></li>`).join('')}</ol>`;
}

function detailView(lesson, history, e) {
  if (!lesson) return '<p>没有可管理的课程源码版本。</p>';
  const selected = lesson.releases.find(item => item.sha256 === lesson.sha256);
  const deployedDefault = lesson.releases.find(item => item.isDefault);
  return `<header class="section-head"><div><h2>${e(lesson.lessonTitle)}</h2><p><code>${e(lesson.lessonId)}</code></p></div>
    ${badge(lesson)}</header>
    <p class="muted">当前版本 ${e(selected?.version || '已从部署中移除')}${lesson.updatedAt ? ' · 更新于 ' + e(recordedAt(lesson.updatedAt)) : ''}</p>
    <p class="kit-release-summary"><span>当前版本摘要</span><code>${e(lesson.sha256)}</code></p>
    ${deployedDefault && deployedDefault.sha256 !== lesson.sha256 ? `<p class="kit-release-summary"><span>部署默认版本 ${e(deployedDefault.version)}</span><code>${e(deployedDefault.sha256)}</code></p>` : ''}
    ${lesson.available ? '' : '<p class="empty">无法取得当前源码文件。请选择已部署版本重新发布，或恢复默认版本。</p>'}
    <form data-release-form>
      <label class="field">已部署版本<select name="sha256" required>
        ${lesson.releases.map(item => `<option value="${e(item.sha256)}" ${item.sha256 === lesson.sha256 ? 'selected' : ''}>
          ${e(item.version)} · ${e(shorten(item.sha256))}${item.isDefault ? ' · 默认' : ''}</option>`).join('')}
      </select></label>
      <section class="kit-release-coverage" aria-labelledby="kit-release-coverage-heading" data-release-coverage hidden>
        <h3 id="kit-release-coverage-heading">路线工程适配</h3>
        <p class="muted">按路线要求和工程声明的机型核对。设备能否在课程中使用，请查看下方的实机放行状态。</p>
        <div data-release-route-list role="status"></div>
      </section>
      <section class="kit-release-impact" aria-label="真机复测与设备放行">
        <h3 data-release-hardware-heading hidden>真机复测与设备放行</h3>
        <div data-release-models></div>
        <div data-release-impact role="status"></div>
        <p class="muted" data-release-restore hidden></p>
      </section>
      <div class="kit-release-actions">
        <button type="button" class="btn" data-release-preview>预览工程</button>
        <button type="button" class="btn" data-release-action="stage">暂存所选版本</button>
        <button type="button" class="btn btn-primary" data-release-action="publish">发布所选版本</button>
        <button type="button" class="btn" data-release-action="default">恢复默认</button>
      </div>
    </form>
    <p class="kit-release-note">暂存后，学生暂时无法读或下载这一关的源码。恢复默认将发布当前部署的默认版本，并保存准确摘要。真机包按 ZIP 摘要独立复核。</p>
    <h3>发布历史</h3>
    <div data-release-history>${historyView(history, e)}</div>`;
}

function hardwareLink(lessonId, sha256, e) {
  const query = new URLSearchParams({ lessonId, packageSha256: sha256 });
  return `<a class="btn" href="#/field?${e(query.toString())}">查看此 ZIP 的复测进度</a>`;
}

function routeCoverageView(rows, currentVisible, e) {
  const results = (label, models, expected, available = true) => {
    const missing = expected.filter(model => !models.includes(model));
    const summary = available ? models.join('、') || '暂无适配工程' : '暂无学生可见版本';
    return `<div><dt>${label}</dt><dd>${e(summary)}${available && missing.length
      ? `<small class="kit-release-route-missing">缺兼容工程 · ${e(missing.join('、'))}</small>` : ''}</dd></div>`;
  };
  return `<ul class="kit-release-route-list">${rows.map(row => `<li>
    <div class="kit-release-route-title"><strong>${e(row.title)}</strong><span>${row.required ? '必修关卡' : '选修关卡'}</span></div>
    <dl class="kit-release-route-models">
      <div><dt>路线要求机型</dt><dd>${e(row.expectedModels.join('、'))}</dd></div>
      ${results('当前学生可见工程', row.currentModels, row.expectedModels, currentVisible)}
      ${results('所选版本工程 · 比较', row.targetModels, row.expectedModels)}
    </dl></li>`).join('')}</ul>`;
}

function impactView({ current, target, removedAssets, removedModels }, e) {
  const describe = item => item ? `${item.approvedModels.length} / ${item.models.length} 个机型已复测，${item.approvedAssets.length} 台设备已放行` : '无真机包';
  const missing = target?.models.filter(model => !target.approvedModels.includes(model)) || [];
  return `<dl class="kit-release-impact-counts">
    <div><dt>当前学生可用</dt><dd>${e(describe(current))}</dd></div>
    <div><dt>发布所选版本后</dt><dd>${e(describe(target))}</dd></div>
  </dl>
  ${missing.length ? `<p class="muted">所选 ZIP 待补复测机型 ${e(missing.join('、'))}</p>` : ''}
  ${removedAssets.length ? `<p class="kit-release-impact-loss">切换后，${e(removedAssets.map(({ assetId, model }) => `${assetId}（${model}）`).join('、'))} 现有真机资格将停止用于新提交。${removedModels.length ? `以下机型暂时无法下载真机包：${e(removedModels.join('、'))}。` : ''}</p>` : ''}`;
}

function previewView(kit, sourceURL, query, e) {
  return `<h3>${e(kit.title)} · ${e(kit.version)}</h3><p>${e(kit.summary || '')}</p>
    <p class="kit-release-summary"><span>ZIP 摘要</span><code>${e(kit.sha256)}</code></p>
    <div class="kit-release-actions"><a class="btn btn-primary" href="${e(sourceURL + '/download?' + query)}">下载本机 ZIP</a>
      ${kit.hardware ? `<a class="btn" href="${e(sourceURL + '/download?' + query + '&variant=hardware')}">下载候选现场 ZIP</a>` : ''}</div>
    <h3>工程文件</h3>
    <ul class="kit-release-preview-files">${kit.files.map(file => `<li>
      ${file.preview ? `<button type="button" class="btn btn-text" data-release-file="${e(file.id)}"><code>${e(file.path)}</code></button>` : `<code>${e(file.path)}</code>`}
      <span>${e(file.label || file.description || '')}</span></li>`).join('')}</ul>
    <pre hidden tabindex="0" aria-label="源码正文" data-release-preview-source></pre>`;
}

export async function bindKitReleases(app, ctx) {
  const root = app.querySelector('[data-release-root]');
  if (!root) return;
  root.querySelector('[data-release-signin]')?.addEventListener('click', () => ctx.requireUser());
  if (ctx.user?.role !== 'admin') return;
  const content = root.querySelector('[data-release-content]');
  const dialog = root.querySelector('[data-release-dialog]');
  const previewContent = dialog.querySelector('[data-release-preview-content]');
  const e = ctx.escape;
  let data, selectedId, search = '', busy = false, preview, impactRequest;
  const endpoint = '/api/admin/kits';
  try { data = await ctx.api(endpoint); }
  catch (error) {
    if (root.isConnected) content.innerHTML = '<p class="empty">' + e(error.message) + '</p>';
    return;
  }
  if (!root.isConnected) return;
  const desired = ctx.params?.get('lessonId');
  selectedId = data.lessons.find(lesson => lesson.lessonId === desired)?.lessonId || data.lessons[0]?.lessonId;
  function current() { return data.lessons.find(lesson => lesson.lessonId === selectedId); }
  function compare(lessonId, compareRelease) {
    return ctx.api(endpoint + '?' + new URLSearchParams({ lessonId, compareRelease }));
  }
  function modelFlags() {
    const details = content.querySelector('[data-release-detail]');
    const sha = details.querySelector('[name=sha256]')?.value;
    const lesson = current();
    const release = lesson?.releases.find(item => item.sha256 === sha);
    const request = { lessonId: lesson?.lessonId, sha };
    impactRequest = request;
    if (!release) return;
    const output = details.querySelector('[data-release-impact]');
    const restore = details.querySelector('[data-release-restore]');
    const coverage = details.querySelector('[data-release-coverage]');
    const routeList = coverage.querySelector('[data-release-route-list]');
    details.querySelector('[data-release-models]').innerHTML = release.hasHardware
      ? `<p class="kit-release-summary"><span>真机 ZIP 摘要</span><code>${e(release.hardwareSha256)}</code></p>${hardwareLink(lesson.lessonId, release.hardwareSha256, e)}`
      : '<p class="muted">所选版本提供本机实验。</p>';
    restore.hidden = true;
    const currentHardware = lesson.releases.find(item => item.sha256 === lesson.sha256)?.hasHardware;
    const fieldLesson = ctx.data.catalog.lessons.find(item => item.id === lesson.lessonId)?.fieldRequired;
    const showImpact = Boolean(release.hasHardware || currentHardware || fieldLesson);
    details.querySelector('[data-release-hardware-heading]').hidden = !showImpact;
    output.textContent = showImpact ? '正在核对真机复测记录…' : '';
    coverage.hidden = !fieldLesson;
    routeList.textContent = fieldLesson ? '正在读取路线工程适配情况…' : '';
    if (showImpact) {
      void compare(lesson.lessonId, sha).then(result => {
        if (impactRequest !== request || !output.isConnected) return;
        if (showImpact) output.innerHTML = impactView(result, e);
        const rows = result.routeCoverage || [];
        coverage.hidden = rows.length === 0;
        routeList.innerHTML = rows.length ? routeCoverageView(rows, lesson.available && lesson.visibility === 'published', e) : '';
      }).catch(error => {
        if (impactRequest !== request || !output.isConnected) return;
        if (showImpact) output.textContent = '暂时无法读取真机复测状态。' + error.message;
        if (fieldLesson) routeList.textContent = '暂时无法读取路线工程适配情况。';
      });
    }
    if (lesson.visibility === 'published' && currentHardware && lesson.defaultSha256 !== lesson.sha256 && lesson.defaultSha256 !== sha) {
      void compare(lesson.lessonId, lesson.defaultSha256).then(result => {
        if (impactRequest !== request || !restore.isConnected || !result.removedAssets.length) return;
        restore.textContent = '恢复默认版本后，需要复测才可继续用于本关的设备 ' + result.removedAssets.map(item => item.assetId).join('、');
        restore.hidden = false;
      }).catch(() => {});
    }
  }
  function drawList() {
    content.querySelector('[data-release-lessons]').innerHTML = lessonLinks(data.lessons, selectedId, search, e);
  }
  function drawDetail() {
    content.querySelector('[data-release-detail]').innerHTML = detailView(current(),
      data.history.filter(item => item.lessonId === selectedId), e);
    modelFlags();
  }
  function refresh() {
    content.innerHTML = layout(data);
    content.querySelector('[data-release-search]').value = search;
    drawList();
    drawDetail();
  }
  refresh();
  async function showPreview(lessonId, sha256) {
    const sourceURL = '/api/learn/kits/' + encodeURIComponent(lessonId);
    const query = new URLSearchParams({ release: sha256 }).toString();
    const request = { lessonId, sourceURL, query };
    preview = request;
    previewContent.textContent = '正在核对版本文件……';
    if (!dialog.open) dialog.showModal();
    try {
      const kit = await ctx.api(sourceURL + '?' + query);
      if (preview === request && root.isConnected) previewContent.innerHTML = previewView(kit, sourceURL, query, e);
    } catch (error) {
      if (preview === request && root.isConnected) previewContent.textContent = error.message;
    }
  }
  root.addEventListener('input', (event) => {
    if (!event.target.matches('[data-release-search]')) return;
    search = event.target.value;
    drawList();
  });
  root.addEventListener('change', (event) => {
    if (event.target.matches('[data-release-form] [name=sha256]')) modelFlags();
  });
  root.addEventListener('submit', (event) => {
    if (event.target.matches('[data-release-form]')) event.preventDefault();
  });
  root.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    const { releaseLesson, releaseFile, releaseAction } = button.dataset;
    if (releaseLesson) {
      selectedId = releaseLesson;
      drawList();
      drawDetail();
      const chosen = selectedId;
      content.querySelector('[data-release-lesson][aria-current=true]')?.focus();
      try {
        const latest = await ctx.api(endpoint + '?lessonId=' + encodeURIComponent(chosen));
        if (root.isConnected && selectedId === chosen) {
          data.history = data.history.filter(item => item.lessonId !== chosen).concat(latest.history);
          content.querySelector('[data-release-history]').innerHTML = historyView(latest.history, e);
        }
      } catch (error) { ctx.notice(error.message, 'error'); }
      return;
    }
    if (releaseFile && preview) {
      const request = preview;
      const output = previewContent.querySelector('[data-release-preview-source]');
      if (!output) return;
      output.hidden = false;
      output.textContent = '正在读取源码……';
      try {
        const file = await ctx.api(request.sourceURL + '/files/' + encodeURIComponent(releaseFile) + '?' + request.query);
        if (preview === request && output.isConnected) {
          output.textContent = file.content;
          output.focus();
        }
      } catch (error) {
        if (preview === request && output.isConnected) output.textContent = error.message;
      }
      return;
    }
    const controls = button.closest('[data-release-form]');
    if (!controls || !current()) return;
    const lessonId = selectedId;
    const sha256 = controls.elements.namedItem('sha256').value;
    if (button.hasAttribute('data-release-preview')) {
      await showPreview(lessonId, sha256);
      return;
    }
    if (!releaseAction) return;
    busy = true;
    controls.querySelectorAll('button').forEach(item => { item.disabled = true; });
    try {
      const payload = { action: releaseAction, lessonId, ...(releaseAction === 'default' ? { expectedDefaultSha256: current().defaultSha256 } : { sha256 }) };
      const result = await ctx.api(endpoint, { method: 'POST', body: payload });
      const index = data.lessons.findIndex(item => item.lessonId === lessonId);
      data.lessons[index] = result.lesson;
      data.history = data.history.filter(item => item.lessonId !== lessonId).concat(result.history);
      const lesson = ctx.data.catalog.lessons.find(item => item.id === lessonId);
      if (lesson) lesson.hasKit = result.lesson.available;
      if (root.isConnected) {
        refresh();
        content.querySelector('[data-release-action="' + releaseAction + '"]')?.focus();
        ctx.notice(actionLabels[releaseAction] + '成功');
      }
    } catch (error) {
      if (error.status === 409 && releaseAction === 'default') {
        try {
          data = await ctx.api(endpoint);
          if (root.isConnected) refresh();
        } catch { /* The original response still explains why restoration paused. */ }
      }
      if (root.isConnected) ctx.notice(error.message, 'error');
    } finally {
      busy = false;
      if (controls.isConnected) controls.querySelectorAll('button').forEach(item => { item.disabled = false; });
    }
  });
}


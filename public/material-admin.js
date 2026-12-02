const visibilityLabels = { verified: '已核对目录', review: '待复核或内部受限' };
const releaseLabels = { publish: '已复核发布', legacy: '沿用原开放配置', withdraw: '已撤回下载', unpublished: '待开放下载' };
const filters = ['q', 'source', 'visibility', 'release'];
const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });
let openedMaterial;
let focusMaterial;

const materialURL = id => '/api/admin/materials/' + encodeURIComponent(id);
const date = value => Number.isFinite(Date.parse(value)) ? clock.format(Date.parse(value)) : '—';
const textFileSize = value => {
  if (!Number.isFinite(value)) return '—';
  if (value < 1024) return value + ' B';
  const unit = value < 1024 ** 2 ? [1024, 'KB'] : [1024 ** 2, 'MB'];
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value / unit[0]) + ' ' + unit[1];
};

function options(e, choices, current, initial) {
  return `<option value="">${initial}</option>${choices.map(([value, label]) =>
    `<option value="${e(value)}"${current === value ? ' selected' : ''}>${e(label)}</option>`).join('')}`;
}

function metadataFields(item, e) {
  const values = item.metadata || (item.visibility === 'verified' ? item : {});
  return `<fieldset class="material-admin-meta">
    <legend>学生资料卡</legend>
    <div class="material-admin-grid">
      <label class="field">公开名称<input name="title" value="${e(values.title || '')}" maxlength="160" required></label>
      <label class="field">资料类别<input name="category" value="${e(values.category || '')}" maxlength="80" required></label>
      <label class="field">适用机型<input name="model" value="${e(values.model || '')}" maxlength="80"></label>
      <label class="field">资料版本<input name="version" value="${e(values.version || '')}" maxlength="80"></label>
      <label class="field material-admin-wide">公开说明<textarea name="description" maxlength="1000" rows="3">${e(values.description || '')}</textarea></label>
    </div></fieldset>`;
}

function publishPanel(item, e) {
  const url = materialURL(item.id);
  return `<div class="material-admin-review">
    <div class="material-admin-actions">
      <button type="button" class="btn" data-material-prepare>读取原件摘要</button>
      <a class="btn" href="${e(url + '/file')}" target="_blank" rel="noopener" data-material-file hidden>下载原件复核</a>
    </div>
    <section class="material-admin-fingerprint" data-material-fingerprint hidden aria-label="本次核对的原件"></section>
    <p class="material-admin-message muted" data-material-prepare-note role="status">先读取 SHA-256，再下载该摘要对应的原件。</p>
    <form class="cm-form material-admin-form" data-material-action="publish">
      ${metadataFields(item, e)}
      <label class="field">复核备注<input name="note" maxlength="280"></label>
      <label class="cm-check"><input type="checkbox" name="confirmed" disabled>我已复核此 SHA-256 对应的原件，确认可用于课程。</label>
      <button type="submit" class="btn btn-primary" disabled>${item.release === 'publish' ? '保存发布版本' : '确认发布资料'}</button>
    </form></div>`;
}

function materialCard(item, sourceTitle, e) {
  const internal = item.visibility !== 'verified' && !item.release;
  const title = internal ? '内部受限资料' : item.metadata?.title || item.reviewName || item.title;
  const state = internal ? '仅供内部管理' : releaseLabels[item.release] || visibilityLabels[item.visibility];
  const path = materialURL(item.id);
  const current = ['publish', 'legacy'].includes(item.release);
  const enhanced = Object.hasOwn(item, 'releaseId');
  const details = !internal && item.release ? `<details class="material-admin-detail" data-material-panel="${e(item.id)}"
    ${openedMaterial === item.id ? ' open' : ''}>
    <summary>原件复核与发布记录</summary>
    ${item.sha256 ? `<p class="muted">最近发布摘要 <code class="material-admin-sha">${e(item.sha256)}</code></p>` : ''}
    ${item.releaseDate ? `<p class="muted">最近操作 ${date(item.releaseDate)}${item.releaseNote ? ' · ' + e(item.releaseNote) : ''}</p>` : ''}
    ${enhanced && item.canReview ? publishPanel(item, e) : item.canReview
      ? `<p class="muted">更新服务后可复核摘要并登记发布。</p><a class="btn" href="${e(path + '/file')}" target="_blank" rel="noopener">下载原件复核</a>`
      : `<p class="muted">${item.sourceConfigured ? '当前原件不可复核，请核对文件类型和收录范围。' : '服务器尚未配置这个来源目录。'}</p>`}
    ${current && enhanced ? `<details class="material-admin-withdraw"><summary>撤回学生下载</summary>
      <form class="cm-form" data-material-action="withdraw">
        <label class="field">撤回原因<input name="note" maxlength="280" required></label>
        <button type="submit" class="btn">确认撤回</button></form></details>` : ''}
    <p class="material-admin-message" data-material-save-note role="status" hidden></p>
    <section class="material-admin-audit" aria-label="发布历史"><h4>发布历史</h4><div data-material-history role="status"></div></section>
  </details>` : '';
  const rowInfo = internal ? sourceTitle : [sourceTitle, item.metadata?.category || item.category, item.metadata?.model || item.model,
    item.metadata?.version || item.version].filter(Boolean).join(' · ');
  return `<article class="card cm-item material-admin-card">
    <div class="cm-row"><h3>${e(title)}</h3><span class="pill" data-material-state="${e(internal ? 'internal' : item.release || '')}">${e(state || '待复核')}</span></div>
    <p class="muted">${e(rowInfo)}</p>
    ${internal ? '' : `<p class="muted">文件编号 <code>${e(item.id)}</code></p>`}${details}
  </article>`;
}

export function renderAdminMaterials(ctx, data) {
  const e = ctx.escape;
  const values = Object.fromEntries(filters.map(key => [key, ctx.params.get(key) || '']));
  const sources = new Map(data.sources.map(item => [item.id, item.title]));
  const link = (page, label) => `<a class="btn" href="#/admin?${e(new URLSearchParams({ tab: 'materials', ...values, page }))}">${label}</a>`;
  return `<section data-material-admin aria-labelledby="material-admin-title">
    <h2 id="material-admin-title">资料发布</h2>
    <form class="card cm-material-search" data-material-filter>
      <label class="field">查找资料<input type="search" name="q" value="${e(values.q)}" maxlength="120" placeholder="文件编号、名称、机型或版本"></label>
      <label class="field">资料来源<select name="source">${options(e, data.sources.map(item => [item.id, item.title + '（' + item.files + '）']), values.source, '全部来源')}</select></label>
      <label class="field">目录状态<select name="visibility">${options(e, Object.entries(visibilityLabels), values.visibility, '全部状态')}</select></label>
      <label class="field">发布状态<select name="release">${options(e, Object.entries(releaseLabels), values.release, '全部状态')}</select></label>
      <button type="submit" class="btn btn-primary">搜索</button>
    </form>
    <p class="cm-material-count muted" role="status">共 ${e(data.total)} 条</p>
    <div class="cm-stack">${data.items.map(item => materialCard(item, sources.get(item.source) || item.source, e)).join('') ||
      '<p class="empty">没有符合条件的资料。</p>'}</div>
    ${data.pages > 1 ? `<nav class="cm-actions" aria-label="资料分页">${data.page > 1 ? link(data.page - 1, '上一页') : ''}
      <span class="muted">第 ${e(data.page)} / ${e(data.pages)} 页</span>${data.page < data.pages ? link(data.page + 1, '下一页') : ''}</nav>` : ''}</section>`;
}

export function bindAdminMaterials(root, ctx, data) {
  const region = root.querySelector('[data-material-admin]');
  if (!region) return;
  const e = ctx.escape;
  const entries = new Map(data.items.map(item => [item.id, item]));
  const prepared = new WeakMap();
  const busy = new WeakSet();

  function note(panel, type, message, error = false) {
    const target = panel.querySelector('[data-material-' + type + '-note]');
    target.textContent = message;
    target.hidden = !message;
    target.dataset.error = String(error);
  }

  async function loadHistory(panel) {
    const list = panel.querySelector('[data-material-history]');
    if (list.dataset.loaded) return;
    list.dataset.loaded = 'true';
    list.textContent = '正在读取发布记录…';
    try {
      const { history } = await ctx.api(materialURL(panel.dataset.materialPanel) + '/history');
      if (!list.isConnected) return;
      list.innerHTML = history.length ? `<ol class="material-admin-history">${history.map(item => {
        const meta = item.metadata;
        return `<li><strong>${item.action === 'publish' ? '发布' : '撤回'}</strong> · ${date(item.createdAt)} · ${e(item.actorName)}
          ${item.note ? `<p class="cm-pre">${e(item.note)}</p>` : ''}
          ${item.sha256 ? `<p class="muted">SHA-256 <code class="material-admin-sha">${e(item.sha256)}</code></p>` : ''}
          ${meta ? `<p>${e([meta.title, meta.category, meta.model, meta.version].filter(Boolean).join(' · '))}</p>
            ${meta.description ? `<p class="cm-pre muted">${e(meta.description)}</p>` : ''}` : ''}</li>`;
      }).join('')}</ol>` : '<p class="muted">暂无后台发布记录。</p>';
    } catch (error) {
      delete list.dataset.loaded;
      list.textContent = error.message;
    }
  }

  function syncPublish(panel) {
    const form = panel.querySelector('[data-material-action="publish"]');
    if (!form) return;
    const snapshot = prepared.get(panel);
    form.elements.confirmed.disabled = !snapshot || busy.has(panel);
    form.querySelector('[type="submit"]').disabled = !snapshot || !form.elements.confirmed.checked || busy.has(panel);
  }

  function showFingerprint(panel, snapshot) {
    const box = panel.querySelector('[data-material-fingerprint]');
    box.hidden = !snapshot;
    panel.querySelector('[name="confirmed"]').checked = false;
    const download = panel.querySelector('[data-material-file]');
    download.hidden = !snapshot;
    download.href = materialURL(panel.dataset.materialPanel) + '/file' +
      (snapshot ? '?' + new URLSearchParams({ identity: snapshot.identity }) : '');
    if (snapshot) {
      const state = panel.closest('article').querySelector('[data-material-state]');
      const release = entries.get(panel.dataset.materialPanel).release;
      state.dataset.materialState = snapshot.sourceChanged ? 'changed' : release;
      state.textContent = snapshot.sourceChanged ? '原件已变化' : releaseLabels[release];
    }
    if (snapshot) prepared.set(panel, snapshot);
    else prepared.delete(panel);
    box.innerHTML = snapshot ? `<p><strong>待复核原件</strong> ${e(snapshot.basename)} · ${textFileSize(snapshot.bytes)}</p>
      <p class="muted">SHA-256 <code class="material-admin-sha">${e(snapshot.sha256)}</code></p>
      ${snapshot.sourceChanged ? '<p class="material-admin-source-changed">原件已变化。学生下载暂停，核对当前文件并重新发布后可恢复。</p>' : ''}` : '';
    syncPublish(panel);
  }

  async function prepare(panel, button) {
    if (busy.has(panel)) return;
    busy.add(panel);
    button.disabled = true;
    showFingerprint(panel, null);
    note(panel, 'prepare', '正在读取原件并计算摘要…');
    try {
      const snapshot = await ctx.api(materialURL(panel.dataset.materialPanel) + '/prepare');
      if (!/^[a-f0-9]{64}$/.test(snapshot.sha256) || !snapshot.identity) throw new Error('无法确认当前原件摘要。');
      if (!panel.isConnected) return;
      if (snapshot.releaseId !== entries.get(panel.dataset.materialPanel).releaseId) {
        throw new Error('发布记录已更新。请刷新页面查看最近公开信息后再复核。');
      }
      showFingerprint(panel, snapshot);
      note(panel, 'prepare', '请下载并核对上方摘要所对应的原件。');
      note(panel, 'save', '');
    } catch (error) {
      if (panel.isConnected) note(panel, 'prepare', error.message, true);
    } finally {
      busy.delete(panel);
      if (panel.isConnected) {
        button.disabled = false;
        syncPublish(panel);
      }
    }
  }

  async function save(panel, form) {
    if (busy.has(panel)) return;
    const action = form.dataset.materialAction;
    const fields = Object.fromEntries(new FormData(form));
    const value = fields.note.trim();
    const item = entries.get(panel.dataset.materialPanel);
    const snapshot = prepared.get(panel);
    const button = form.querySelector('[type="submit"]');
    let body = { action, note: value, expectedReleaseId: item.releaseId };
    if (action === 'publish') {
      if (!snapshot || !form.elements.confirmed.checked) return;
      const metadata = Object.fromEntries(['title', 'category', 'model', 'version', 'description'].map(key => [key, fields[key].trim()]));
      if (!metadata.title || !metadata.category) return note(panel, 'save', '请输入公开名称和资料类别。', true);
      body = { ...body, expectedSha256: snapshot.sha256, expectedIdentity: snapshot.identity, expectedReleaseId: snapshot.releaseId, metadata };
    } else if (!value) return note(panel, 'save', '请填写撤回原因。', true);
    busy.add(panel);
    button.disabled = true;
    syncPublish(panel);
    note(panel, 'save', '正在保存…');
    let saved = false;
    try {
      const result = await ctx.api(materialURL(item.id), { method: 'POST', body });
      saved = true;
      openedMaterial = item.id;
      focusMaterial = item.id;
      await ctx.reload();
      ctx.notice(result.message);
    } catch (error) {
      if (!panel.isConnected) return;
      if (!saved && error.status === 409 && snapshot && action === 'publish') showFingerprint(panel, null);
      const message = saved ? '操作已保存。刷新页面可查看最新记录。' : error.message +
        (error.status === 409 && action === 'publish' ? ' 请重新读取原件摘要。' : '');
      note(panel, 'save', message, true);
    } finally {
      busy.delete(panel);
      button.disabled = saved;
      if (!saved) syncPublish(panel);
    }
  }

  region.addEventListener('toggle', event => {
    if (!event.target.hasAttribute('data-material-panel') || !event.target.open) return;
    openedMaterial = event.target.dataset.materialPanel;
    void loadHistory(event.target);
  }, true);
  region.addEventListener('click', event => {
    const button = event.target.closest('[data-material-prepare]');
    if (button) void prepare(button.closest('[data-material-panel]'), button);
  });
  region.addEventListener('change', event => {
    if (event.target.name === 'confirmed') syncPublish(event.target.closest('[data-material-panel]'));
  });
  region.addEventListener('submit', event => {
    if (event.target.matches('[data-material-filter]')) {
      event.preventDefault();
      ctx.navigate('admin', { tab: 'materials', ...Object.fromEntries(new FormData(event.target)) });
    } else if (event.target.matches('[data-material-action]')) {
      event.preventDefault();
      void save(event.target.closest('[data-material-panel]'), event.target);
    }
  });
  region.querySelectorAll('[data-material-panel][open]').forEach(panel => void loadHistory(panel));
  if (focusMaterial) {
    const active = [...region.querySelectorAll('[data-material-panel]')].find(node => node.dataset.materialPanel === focusMaterial);
    (active?.querySelector('summary') || region.querySelector('input[name="q"]'))?.focus();
    focusMaterial = undefined;
  }
}

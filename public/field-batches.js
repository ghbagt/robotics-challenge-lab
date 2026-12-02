import { fieldKitSourceLink } from './lesson-kits.js';

const endpoint = '/api/admin/field/batches';
const statuses = { planned: '待开始', active: '复测中', completed: '已结束', cancelled: '已取消' };
const results = { untested: '待实测', draft: '待补材料', pending: '待复核', approved: '已放行', rejected: '已退回',
  revoked: '已撤销', evidence_issue: '曾放行 · 证据需复核' };
const events = { created: '创建批次', edited: '调整安排', started: '开始复测', completed: '结束批次',
  handed_off: '复测交接', cancelled: '取消批次', attempt_attached: '登记实测记录' };
const actions = { start: '开始复测', complete: '结束批次', handoff: '交接复测', cancel: '取消批次' };
const savedMessage = { start: '已开始本批次复测。', complete: '已结束本批次复测。', handoff: '已保存复测交接。', cancel: '已取消本批次复测。' };
const reviewed = new Set(['approved', 'rejected', 'revoked']);
const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });

const packageKey = (lesson, sha) => lesson + '|' + sha;
const itemKey = item => packageKey(item.lessonId, item.packageSha256) + '|' + item.assetId;
const byDate = (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
const time = value => Number.isFinite(Date.parse(value)) ? clock.format(Date.parse(value)) : '—';
const disabled = value => value ? ' disabled' : '';
const isReviewed = item => reviewed.has(item.status) && Boolean(item.latestAttempt?.reviewedAt);
const needsEvidence = record => record?.status === 'approved' && record.evidenceCanApprove === false;
const canFollowUp = batch => ['completed', 'cancelled'].includes(batch.status);
const staffLabel = (name, id, disambiguate) => name + (disambiguate ? ' · 编号尾号 ' + id.slice(-6) : '');

function staffOptions(people, selected, e) {
  return people.map(person => {
    const label = staffLabel(person.name, person.id, people.some(other => other.id !== person.id && other.name === person.name));
    return `<option value="${e(person.id)}"${person.id === selected ? ' selected' : ''}>${e(label)}</option>`;
  }).join('');
}

function catalog(data, tracks) {
  const packages = new Map(data.packages.map(kit => [packageKey(kit.lessonId, kit.sha256), kit]));
  const devices = new Map(data.devices.map(device => [device.id, device]));
  const attempts = new Map();
  const choices = new Map();
  const placements = new Map();
  for (const record of data.records) {
    if (!record.batch) continue;
    const entry = attempts.get(record.batch.itemId) || [];
    entry.push(record);
    attempts.set(record.batch.itemId, entry);
  }
  for (const row of data.coverage) {
    const key = packageKey(row.lessonId, row.packageSha256);
    const device = devices.get(row.assetId);
    if (!device || !packages.has(key) || device.status === 'pending') continue;
    const item = { ...row, location: device.location, assetStatus: device.status || row.assetStatus || 'available' };
    const entries = choices.get(key) || [];
    entries.push(item);
    choices.set(key, entries);
    placements.set(itemKey(item), item);
  }
  return { packages, choices, placements, attempts, tracks };
}

function available(c, item) {
  return c.placements.get(itemKey(item))?.assetStatus === 'available';
}

function fileLink(kit, e) {
  const url = '/api/learn/kits/' + encodeURIComponent(kit.lessonId) + '/download?' +
    new URLSearchParams({ variant: 'hardware', release: kit.releaseSha256 });
  return `<a class="btn" href="${e(url)}">下载实机 ZIP</a>`;
}

function pills(status, map, e) {
  return `<span class="pill" data-fb-status="${e(status)}">${e(map[status] || status)}</span>`;
}

function button(label, key, value, e, blocked = false) {
  return `<button type="button" class="btn" data-fb-${key}="${e(value)}"${disabled(blocked)}>${label}</button>`;
}

function attemptRows(item, c, e) {
  const rows = c.attempts.get(item.id) || (item.latestAttempt ? [item.latestAttempt] : []);
  if (!rows.length) return '';
  return `<details class="field-batch-attempts"><summary>历次实测（${item.attemptCount}）</summary>
    <ol>${[...rows].sort(byDate).map(row => `<li><div><span>${e(needsEvidence(row) ? results.evidence_issue : results[row.status] || row.status)}</span>
      <time datetime="${e(row.createdAt)}">${time(row.createdAt)}</time></div>
      ${row.decision ? `<p>${e(row.decision)}</p>` : ''}${button('查看证据与记录', 'record', row.id, e)}</li>`).join('')}</ol></details>`;
}

function planItem(item, batch, c, e) {
  const kit = c.packages.get(packageKey(item.lessonId, item.packageSha256));
  const placement = c.placements.get(itemKey(item));
  const canRegister = batch.status === 'active' && batch.canManage && placement &&
    (item.status === 'untested' || isReviewed(item));
  const latest = c.attempts.get(item.id)?.find(record => record.id === item.latestAttempt?.id);
  const state = pills(needsEvidence(latest) ? 'evidence_issue' : item.status, results, e);
  return `<li class="field-batch-item" data-fb-item="${e(item.id)}">
    <div class="field-batch-item-head"><strong>${e(kit?.lessonTitle || item.lessonId)}</strong>${state}</div>
    <p class="muted">${e(item.model)} · ${e(item.assetId)}${placement?.assetStatus === 'maintenance' ? ' · 维护中' : ''}
      ${!placement ? ' · 无可用的当前台账匹配' : ''}</p>
    <p class="muted">ZIP ${e(kit?.version || '历史版本')} <code class="field-digest" title="${e(item.packageSha256)}">${e(item.packageSha256)}</code></p>
    <div class="field-batch-actions">${kit ? fileLink(kit, e) + fieldKitSourceLink(c.tracks, kit, item.model, e) + button('打印记录单', 'sheet', item.id, e) : ''}
      ${canRegister ? button(item.attemptCount ? '登记本次复测' : '登记实测', 'register', item.id, e) : ''}
      ${item.latestAttempt ? button('查看最近记录', 'record', item.latestAttempt.id, e) : ''}</div>
    ${attemptRows(item, c, e)}</li>`;
}

function revisionDetails(snapshot, c, e) {
  if (!snapshot) return '';
  if (snapshot.kind === 'handoff') {
    const { from, to } = snapshot;
    const sameName = from.assigneeName === to.assigneeName && from.assigneeId !== to.assigneeId;
    const label = item => e(staffLabel(item.assigneeName, item.assigneeId, sameName)) + ' · ' + e(item.station);
    return `<dl class="field-batch-handoff" data-fb-handoff-history><div><dt>交接前</dt><dd>${label(from)}</dd></div>
      <div><dt>交接后</dt><dd>${label(to)}</dd></div></dl>`;
  }
  if (snapshot.kind === 'completion') {
    return `<details class="field-batch-conclusion" data-fb-completion-history><summary>查看结批时的结果（${snapshot.items.length} 项）</summary>
      <p>${e(snapshot.assigneeName)} · ${e(snapshot.station)}</p><ul>${snapshot.items.map(item => {
        const kit = c.packages.get(packageKey(item.lessonId, item.packageSha256));
        return `<li><strong>${e(kit?.lessonTitle || item.lessonId)} · ${e(item.assetId)} · ${e(item.model)}</strong>
          ${pills(item.status, results, e)}<code class="field-digest">${e(item.packageSha256)}</code>
          <p class="muted">复核 ${e(item.reviewerName || '—')} · <time datetime="${e(item.reviewedAt)}">${time(item.reviewedAt)}</time></p>
          ${item.decision ? `<p>${e(item.decision)}</p>` : ''}${button('查看此轮原件', 'record', item.releaseId, e)}</li>`;
      }).join('')}</ul></details>`;
  }
  if (snapshot.releaseId) return button('查看实测记录', 'record', snapshot.releaseId, e);
  if (!Array.isArray(snapshot.items)) return '';
  const origin = snapshot.origin;
  const previous = origin ? `<details data-fb-origin-snapshot><summary>查看接续时的上一批结果（${origin.items.length} 项）</summary>
    <p>${e(origin.title)} · 第 ${e(origin.revision)} 版安排</p><ul>${origin.items.map(item => {
      const kit = c.packages.get(packageKey(item.lessonId, item.packageSha256));
      return `<li>${e(kit?.lessonTitle || item.lessonId)} · ${e(item.assetId)} ${pills(item.status, results, e)}
        <code class="field-digest">${e(item.packageSha256)}</code>
        ${item.releaseId ? button('查看上一批原件', 'record', item.releaseId, e) : ''}</li>`;
    }).join('')}</ul></details>` : '';
  return `<details><summary>查看该版安排（${snapshot.items.length} 项）</summary>
    <p>${e(snapshot.title)} · ${e(snapshot.scheduledOn)} · ${e(snapshot.station)}${snapshot.assigneeName ? ' · 负责人 ' + e(snapshot.assigneeName) : ''}</p>
    ${snapshot.notes ? `<p>${e(snapshot.notes)}</p>` : ''}
    <ul>${snapshot.items.map(item => {
      const kit = c.packages.get(packageKey(item.lessonId, item.packageSha256));
      return `<li>${e(kit?.lessonTitle || item.lessonId)} · ${e(item.assetId)}
        <code class="field-digest">${e(item.packageSha256)}</code></li>`;
    }).join('')}</ul>${previous}</details>`;
}

function batchCard(batch, c, e) {
  const ready = batch.items.filter(isReviewed).length;
  const blocked = batch.items.filter(item => !available(c, item)).length;
  const planned = batch.status === 'planned';
  const active = batch.status === 'active';
  const edit = batch.canManage && planned ? button('编辑安排', 'edit', batch.id, e) : '';
  const state = batch.canManage && (planned || active) ? `<div class="field-batch-actions">${edit}
    ${planned ? button(actions.start, 'start', batch.id, e, blocked > 0) : button(actions.complete, 'complete', batch.id, e, ready !== batch.items.length)}
    ${active ? button(actions.handoff, 'handoff', batch.id, e) : ''}
    ${button(actions.cancel, 'cancel', batch.id, e)}</div>` : canFollowUp(batch)
    ? `<div class="field-batch-actions">${button('安排下一批复测', 'followup', batch.id, e)}</div>` : '';
  const lineage = batch.origin || batch.followups?.length ? `<div class="field-batch-lineage">
    ${batch.origin ? `<p>接续第 ${e(batch.origin.revision)} 版安排 ${button(e(batch.origin.title), 'jump', batch.origin.id, e)}</p>` : ''}
    ${batch.followups?.length ? `<p>后续批次</p><ul>${batch.followups.map(item => `<li>${button(e(item.title), 'jump', item.id, e)}
      <span class="muted">${e(item.scheduledOn)} · ${e(statuses[item.status])}</span></li>`).join('')}</ul>` : ''}</div>` : '';
  const log = batch.events.length ? `<details class="field-batch-history"><summary>批次历史（${batch.events.length}）</summary>
    <ol>${batch.events.map(event => `<li><strong>${e(events[event.action] || event.action)}</strong>
      <span class="muted">${e(event.actorName)} · <time datetime="${e(event.createdAt)}">${time(event.createdAt)}</time></span>
      ${event.reason ? `<p>${e(event.reason)}</p>` : ''}${revisionDetails(event.snapshot, c, e)}</li>`).join('')}</ol></details>` : '';
  return `<article class="field-batch-card" data-fb-batch="${e(batch.id)}" data-fb-state="${e(batch.status)}">
    <div class="field-batch-item-head"><h3 tabindex="-1">${e(batch.title)}</h3>${pills(batch.status, statuses, e)}</div>
    <p class="field-batch-metadata muted"><time datetime="${e(batch.scheduledOn)}">${e(batch.scheduledOn)}</time>
      <span>${e(batch.station)}</span><span>负责人 ${e(batch.assigneeName)}</span></p>
    ${batch.notes ? `<p class="field-batch-notes">${e(batch.notes)}</p>` : ''}
    ${state}${lineage}${planned && blocked ? `<p class="field-batch-hint">有 ${blocked} 项设备当前无法上机，设备恢复后可开始批次。</p>` : ''}
    ${active && ready < batch.items.length ? `<p class="field-batch-hint">全部项目完成复核后，可结束批次。退回或撤销结果也会保留。</p>` : ''}
    <details class="field-batch-plan"><summary>查看 ${batch.items.length} 项任务 · ${ready} 项已复核</summary>
      <ul class="field-batch-items">${batch.items.map(item => planItem(item, batch, c, e)).join('')}</ul></details>${log}</article>`;
}

export function renderFieldBatches(data, ctx) {
  if (!Array.isArray(data.batches)) return '';
  const e = ctx.escape;
  const c = catalog(data, ctx.data.catalog.tracks);
  return `<section class="card field-batches" data-field-batches aria-labelledby="field-batches-title">
    <header class="section-head"><div><h2 id="field-batches-title">现场复测批次</h2>
      <p>按关卡、ZIP 摘要和设备排任务，保留每次实测和复核结果。</p></div>
      <button type="button" class="btn btn-primary" data-fb-create${disabled(c.choices.size === 0)}>新建批次</button></header>
    ${!c.choices.size ? `<div class="field-batch-hint">登记适用机型的设备后，可编排复测批次。${data.currentOperator?.role === 'admin' ?
      ' <a href="#/admin?tab=practice">打开设备台账</a>' : ''}</div>` : ''}
    ${data.batches.length ? `<label class="field field-batch-filter">批次状态<select data-fb-filter>
      <option value="">全部状态</option>${Object.entries(statuses).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}
      </select></label><p class="muted" data-fb-count role="status"></p>
      <div class="field-batch-list">${data.batches.map(batch => batchCard(batch, c, e)).join('')}</div>`
      : '<p class="empty">暂无现场复测批次。</p>'}
    <dialog class="field-batch-dialog" data-fb-dialog aria-labelledby="field-batch-editor-title"></dialog></section>`;
}

function planForm(batch, data, c, e, origin, prefilled) {
  const operator = data.currentOperator;
  const selected = batch?.assigneeId || operator.id;
  const people = data.assignees.filter(person => operator.role === 'admin' || person.id === selected);
  if (!people.some(person => person.id === selected)) people.push({ id: selected, name: batch?.assigneeName || operator.name });
  const lessons = [...new Map([...c.choices.keys()].map(key => {
    const kit = c.packages.get(key);
    return [kit.lessonId, kit.lessonTitle || kit.lessonId];
  }))];
  const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const nextTitle = origin ? ('复测接续 · ' + origin.title).slice(0, 120) : '';
  const followupHelp = prefilled ? `已预填 ${prefilled} 项待复测任务，可改选 ZIP 或设备。` : '请选择本轮的 ZIP 和设备。';
  return `<form data-fb-plan-form>
    <header><h2 id="field-batch-editor-title">${batch ? '编辑现场复测安排' : origin ? '安排下一批复测' : '新建现场复测批次'}</h2></header>
    ${origin ? `<p class="field-batch-hint" data-fb-followup-source>上一批 ${e(origin.title)}。${followupHelp}</p>` : ''}
    <div class="field-form-grid field-batch-form-fields">
      <label class="field">批次名称<input name="title" value="${e(batch?.title || nextTitle)}" required maxlength="120"></label>
      <label class="field">计划日期（北京时间）<input type="date" name="scheduledOn" value="${e(batch?.scheduledOn || today)}" required></label>
      <label class="field">实训工位<input name="station" value="${e(batch?.station || origin?.station || '')}" required maxlength="200"></label>
      <label class="field">负责人<select name="assigneeId" required${disabled(operator.role !== 'admin')}>
        ${staffOptions(people, selected, e)}
      </select></label>
      <label class="field field-batch-wide">现场安排<textarea name="notes" maxlength="4000" rows="2">${e(batch?.notes || '')}</textarea></label>
    </div>
    <fieldset class="field-batch-picker">
      <legend>添加准确的复测项目</legend>
      <div class="field-batch-picker-fields">
        <label class="field">关卡<select data-fb-select="lesson"><option value="">选择关卡</option>
          ${lessons.map(([id, label]) => `<option value="${e(id)}">${e(label)}</option>`).join('')}</select></label>
        <label class="field">ZIP 版本<span class="muted">与摘要</span><select data-fb-select="zip" disabled><option value="">请先选关卡</option></select></label>
        <label class="field">设备编号<select data-fb-select="asset" disabled><option value="">请先选 ZIP</option></select></label>
      </div>
      <button type="button" class="btn" data-fb-add disabled>加入批次</button>
    </fieldset>
    <p class="field-batch-hint" data-fb-message role="status" hidden></p><div data-fb-plan-items></div>
    <footer class="field-batch-dialog-footer"><button type="button" class="btn" data-fb-close>关闭</button>
      <button type="submit" class="btn btn-primary">保存批次</button></footer></form>`;
}

function transitionForm(action, batch, data, e) {
  const help = { start: '核对设备和 ZIP 后，可登记已经完成的现场实测。', complete: '平台会保存结束时逐项采用的实测原件、结果和审核说明。',
    handoff: '之后新登记的实测将预填交接后的工位。既有实测保留原工位和原件。', cancel: '填写取消原因。已经登记的实测与复核记录将保留。' };
  const required = action === 'cancel' || action === 'handoff';
  let assignment = '';
  if (action === 'handoff') {
    const people = data.assignees;
    const operator = data.currentOperator;
    const assignee = operator.role === 'admin' ? `<label class="field">负责人<select name="assigneeId" required>
      ${people.some(person => person.id === batch.assigneeId) ? '' : '<option value="">请选择当前有权限的人员</option>'}
      ${staffOptions(people, batch.assigneeId, e)}
      </select></label>` : `<p class="muted">负责人 ${e(batch.assigneeName)}。人员变更由管理员登记。</p>`;
    assignment = `<label class="field">复测工位<input name="station" value="${e(batch.station)}" required maxlength="200"></label>${assignee}`;
  }
  return `<form data-fb-transition>
    <header><h2 id="field-batch-editor-title">${actions[action]}</h2><p>${e(batch.title)}</p></header><p>${help[action]}</p>
    ${assignment}<label class="field">${action === 'handoff' ? '交接原因' : action === 'cancel' ? '取消原因' : '说明（可选）'}
      <textarea name="reason" rows="3" maxlength="2000"${required ? ' required' : ''}></textarea></label>
    <p class="field-batch-hint" data-fb-message role="status" hidden></p>
    <footer class="field-batch-dialog-footer"><button type="button" class="btn" data-fb-close>关闭</button>
      <button type="submit" class="btn btn-primary">确认${actions[action]}</button></footer></form>`;
}

export function bindFieldBatches(scope, { ctx, data, onReload, onRegister, onRecord, onSheet }) {
  const region = scope?.matches('[data-field-batches]') ? scope : scope?.querySelector('[data-field-batches]');
  if (!region) return;
  const host = scope.parentElement;
  const e = ctx.escape;
  const c = catalog(data, ctx.data.catalog.tracks);
  const dialog = region.querySelector('[data-fb-dialog]');
  const batches = new Map(data.batches.map(batch => [batch.id, batch]));
  let plan;
  let editing;
  let origin;
  let transition;
  let saving = false;

  function inform(message) {
    const target = dialog.querySelector('[data-fb-message]');
    target.hidden = !message;
    target.textContent = message;
  }

  function drawPlan() {
    const target = dialog.querySelector('[data-fb-plan-items]');
    target.innerHTML = `<p class="muted">已选 ${plan.length} / 64 项设备任务</p>${plan.length ? `<ul class="field-batch-selection">${plan.map((item, index) => {
      const kit = c.packages.get(packageKey(item.lessonId, item.packageSha256));
      return `<li><div><strong>${e(kit?.lessonTitle || item.lessonId)} · ${e(item.assetId)}</strong>
        <span class="muted">${e(item.model)} · ${e(kit?.version || '历史版本')}${available(c, item) ? '' : ' · 待核对设备状态'}</span>
        <code class="field-digest">${e(item.packageSha256)}</code></div>${button('移除', 'remove', index, e)}</li>`;
    }).join('')}</ul>` : ''}`;
    dialog.querySelector('button[type=submit]').disabled = !plan.length;
  }

  function selectMenu(kind) {
    return dialog.querySelector('[data-fb-select="' + kind + '"]');
  }

  function setOptions(menu, label, options) {
    menu.replaceChildren(new Option(label, ''), ...options);
    menu.disabled = options.length === 0;
  }

  function syncPicker(kind) {
    const zip = selectMenu('zip');
    const asset = selectMenu('asset');
    if (kind === 'lesson') {
      const id = selectMenu('lesson').value;
      const options = [...c.choices.keys()].filter(key => c.packages.get(key).lessonId === id).map(key => {
        const kit = c.packages.get(key);
        return new Option(kit.version + ' · ' + kit.sha256.slice(0, 12), key);
      });
      setOptions(zip, id ? '选择 ZIP 版本' : '请先选关卡', options);
    }
    if (kind !== 'asset') {
      const options = (c.choices.get(zip.value) || []).map(item => new Option(
        [item.assetId, item.model, item.location, item.assetStatus === 'maintenance' ? '维护中' : ''].filter(Boolean).join(' · '), item.assetId));
      setOptions(asset, zip.value ? '选择设备编号' : '请先选 ZIP', options);
    }
    dialog.querySelector('[data-fb-add]').disabled = !asset.value || plan.length >= 64;
  }

  function openPlan(batch, from) {
    if (batch && (!batch.canManage || batch.status !== 'planned')) return;
    if (from && !canFollowUp(from)) return;
    editing = batch;
    origin = from;
    transition = undefined;
    plan = [...(batch?.items || from?.items.filter(item => {
      const latest = c.attempts.get(item.id)?.find(record => record.id === item.latestAttempt?.id);
      return c.placements.has(itemKey(item)) && (item.status !== 'approved' || needsEvidence(latest));
    }) || [])];
    dialog.innerHTML = planForm(batch, data, c, e, from, plan.length);
    drawPlan();
    dialog.showModal();
  }

  function applyFilter() {
    const filter = region.querySelector('[data-fb-filter]');
    const count = region.querySelector('[data-fb-count]');
    if (!filter || !count) return;
    let visible = 0;
    for (const article of region.querySelectorAll('[data-fb-batch]')) {
      article.hidden = Boolean(filter.value && article.dataset.fbState !== filter.value);
      if (!article.hidden) visible++;
    }
    count.textContent = visible ? '共 ' + visible + ' 个批次' : '当前状态下没有批次。';
  }

  region.addEventListener('change', event => {
    if (event.target.matches('[data-fb-filter]')) applyFilter();
    if (event.target.dataset.fbSelect) {
      inform('');
      syncPicker(event.target.dataset.fbSelect);
    }
  });

  region.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || saving) return;
    if (target.hasAttribute('data-fb-create')) return openPlan();
    if (target.hasAttribute('data-fb-close')) return dialog.close();
    if (target.dataset.fbEdit) return openPlan(batches.get(target.dataset.fbEdit));
    if (target.dataset.fbFollowup) return openPlan(null, batches.get(target.dataset.fbFollowup));
    if (target.dataset.fbJump) {
      const article = [...region.querySelectorAll('[data-fb-batch]')].find(item => item.dataset.fbBatch === target.dataset.fbJump);
      if (!article) return;
      const filter = region.querySelector('[data-fb-filter]');
      if (article.hidden && filter) { filter.value = ''; applyFilter(); }
      article.querySelector('h3').focus();
      article.scrollIntoView({ block: 'start' });
      return;
    }
    if (target.hasAttribute('data-fb-add')) {
      const item = (c.choices.get(selectMenu('zip').value) || []).find(row => row.assetId === selectMenu('asset').value);
      if (!item || plan.length >= 64) return;
      if (plan.some(row => itemKey(row) === itemKey(item))) return inform('这个关卡、ZIP 和设备已加入批次。');
      plan.push(item);
      drawPlan();
      syncPicker('asset');
      inform('已加入 ' + item.assetId + '。');
      return;
    }
    if (target.dataset.fbRemove !== undefined) {
      plan.splice(Number(target.dataset.fbRemove), 1);
      drawPlan();
      syncPicker('asset');
      inform('已移除。');
      selectMenu('lesson').focus();
      return;
    }
    if (target.dataset.fbRecord) return onRecord(target.dataset.fbRecord);
    const batch = batches.get(target.closest('[data-fb-batch]')?.dataset.fbBatch);
    if (!batch) return;
    const itemId = target.dataset.fbRegister || target.dataset.fbSheet;
    if (itemId) {
      const item = batch.items.find(row => row.id === itemId);
      if (item) return target.dataset.fbRegister ? onRegister(item, batch) : onSheet(item, batch);
      return;
    }
    const action = Object.keys(actions).find(key => target.hasAttribute('data-fb-' + key));
    if (!action) return;
    editing = batch;
    origin = undefined;
    transition = action;
    dialog.innerHTML = transitionForm(action, batch, data, e);
    dialog.showModal();
  });

  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving) return;
    const form = event.target;
    const submit = form.querySelector('button[type=submit]');
    let body;
    if (transition) {
      const reason = form.elements.reason.value.trim();
      if (transition === 'cancel' && !reason) return inform('请填写取消原因。');
      body = { revision: editing.revision, reason };
      if (transition === 'handoff') {
        if (!reason) return inform('请填写交接原因。');
        body.station = form.elements.station.value.trim();
        if (form.elements.assigneeId) body.assigneeId = form.elements.assigneeId.value;
      }
    } else {
      const { title, scheduledOn, station, assigneeId, notes } = form.elements;
      if (!plan.length || !title.value.trim() || !station.value.trim()) return inform('请填写批次名称、工位，并加入至少一项设备任务。');
      body = { title: title.value.trim(), scheduledOn: scheduledOn.value, station: station.value.trim(),
        assigneeId: assigneeId.value, notes: notes.value.trim(), items: plan.map(({ lessonId, packageSha256, assetId }) =>
          ({ lessonId, packageSha256, assetId })), ...(editing ? { revision: editing.revision } : {}),
        ...(origin ? { sourceBatchId: origin.id, sourceRevision: origin.revision } : {}) };
    }
    saving = true;
    submit.disabled = true;
    inform('正在保存…');
    let saved = false;
    try {
      const before = [...region.querySelectorAll('[data-fb-batch]')].find(card => card.dataset.fbBatch === editing?.id);
      const showingPlan = before?.querySelector('.field-batch-plan').open;
      const showingHistory = before?.querySelector('.field-batch-history')?.open;
      const result = await ctx.api(endpoint + (editing ? '/' + encodeURIComponent(editing.id) + '/' + (transition || 'edit') : ''),
        { method: 'POST', body });
      saved = true;
      await onReload();
      if (dialog.isConnected) dialog.close();
      const card = [...host.querySelectorAll('[data-fb-batch]')].find(item => item.dataset.fbBatch === result.batch.id);
      if (card) {
        card.querySelector('.field-batch-plan').open = Boolean(showingPlan);
        const history = card.querySelector('.field-batch-history');
        if (history) history.open = Boolean(showingHistory);
        card.querySelector('h3').focus();
      }
      ctx.notice(transition ? savedMessage[transition] : editing ? '已保存复测安排。' : origin ? '已创建后续复测批次。' : '已创建复测批次。');
    } catch (error) {
      const message = saved ? '已保存。刷新工作台后可查看最新记录。' : (error.status === 409 ? error.message + ' 可刷新工作台核对最新状态。' : error.message);
      if (dialog.isConnected) inform(message);
      else ctx.notice(message, 'error');
    } finally {
      saving = false;
      submit.disabled = saved;
    }
  });
  applyFilter();
}

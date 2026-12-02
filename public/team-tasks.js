const statuses = { todo: '待开始', doing: '进行中', blocked: '遇到阻碍', done: '已完成', archived: '已归档' };
const reviewStatuses = { pending: '待教师审核', approved: '教师已通过', returned: '教师要求补测' };
const changes = { created: '新建任务', edited: '调整分工', updated: '更新进度' };
const statusTone = { doing: 'pending', blocked: 'returned', done: 'success' };
const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });
const dayClock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });

const date = value => Number.isFinite(Date.parse(value)) ? clock.format(Date.parse(value)) : '—';
const option = (value, label, current, e) => `<option value="${e(value)}"${current === value ? ' selected' : ''}>${e(label)}</option>`;
const badge = (status, e) => `<span class="prep-badge prep-badge-${statusTone[status] || 'neutral'}" data-task-status="${e(status)}">${e(statuses[status] || status)}</span>`;
const button = (label, name, value, e) => `<button class="btn" type="button" data-task-${name}="${e(value)}">${label}</button>`;
const recordLink = (label, id, recordHref, e) => `<a class="btn" href="${e(recordHref(id))}" data-task-record="${e(id)}">${label}</a>`;

function stageNames(data) {
  return new Map(data.stages.map(stage => [stage.id, stage.title]));
}

function taskHistory(task, stage, recordHref, e) {
  if (!task.history.length) return '';
  return `<details class="prep-task-history" data-task-history><summary>变更记录（${task.history.length}）</summary>
    <ol>${task.history.map(item => {
      const snapshot = item.snapshot;
      return `<li><div class="prep-task-history-stamp"><strong>${e(changes[item.action] || item.action)}</strong>
        <span class="muted">${e(item.actorName)} · <time datetime="${e(item.createdAt)}">${date(item.createdAt)}</time> · 第 ${e(item.revision)} 版</span>
        ${badge(item.status, e)}</div>
        ${item.note ? `<p class="prep-text">${e(item.note)}</p>` : ''}
        ${snapshot ? `<details class="prep-task-snapshot"><summary>查看该版任务</summary>
          <p><strong>${e(snapshot.title)}</strong> · ${e(stage.get(snapshot.stageId) || snapshot.stageId)} · ${e(snapshot.assigneeName || '未分配')}</p>
          ${snapshot.dueOn ? `<p class="muted">截止 ${e(snapshot.dueOn)}</p>` : ''}
          <p class="prep-text">${e(snapshot.description)}</p><p class="prep-text">完成标准 · ${e(snapshot.criteria)}</p>
          ${snapshot.record ? `<p>当时关联的演练 · ${e(snapshot.record.title)} · ${e(reviewStatuses[snapshot.record.status] || snapshot.record.status)}</p>
            ${recordLink('查看该演练记录', snapshot.record.id, recordHref, e)}` : ''}</details>` : ''}</li>`;
    }).join('')}</ol></details>`;
}

function taskCard(task, data, stage, recordHref, today, e) {
  const urgent = task.dueOn && !['done', 'archived'].includes(task.status) && task.dueOn <= today;
  const deadline = urgent ? `<small class="prep-task-deadline" data-overdue="${task.dueOn < today}">${task.dueOn < today ? '已逾期' : '今日到期'}</small>` : '';
  return `<article class="prep-task-card" data-team-task="${e(task.id)}" data-task-stage="${e(task.stageId)}" data-task-state="${e(task.status)}">
    <header class="prep-team-row"><div><h3 tabindex="-1">${e(task.title)}</h3><p class="muted">${e(stage.get(task.stageId) || task.stageId)}</p></div>
      ${badge(task.status, e)}</header>
    <dl class="prep-task-meta"><div><dt>负责人</dt><dd>${e(task.assigneeName || '未分配')}${task.assigneeId && !task.assigneeActive ? '（已离队）' : ''}</dd></div>
      <div><dt>截止日期</dt><dd>${task.dueOn ? `<time datetime="${e(task.dueOn)}">${e(task.dueOn)}</time>${deadline}` : '未设置'}</dd></div></dl>
    <div class="prep-task-content"><p class="prep-text">${e(task.description)}</p><p class="prep-text"><strong>完成标准</strong> · ${e(task.criteria)}</p></div>
    ${task.note ? `<div class="prep-task-note"><strong>最近进度说明</strong><p class="prep-text">${e(task.note)}</p></div>` : ''}
    ${task.record ? `<div class="prep-task-record"><div><strong>关联演练</strong><p>${e(task.record.title)} · ${e(reviewStatuses[task.record.status] || task.record.status)}</p></div>
      ${recordLink('查看演练记录', task.record.id, recordHref, e)}</div>` : ''}
    ${data.canManageTasks || task.canUpdate ? `<div class="prep-inline prep-task-actions">
      ${data.canManageTasks ? button('编辑分工', 'edit', task.id, e) : ''}
      ${task.canUpdate ? button(task.status === 'archived' ? '恢复任务' : '更新进度', 'update', task.id, e) : ''}</div>` : ''}
    ${taskHistory(task, stage, recordHref, e)}</article>`;
}

export function renderTeamTasks(data, e, recordHref) {
  if (!Array.isArray(data.tasks)) return '';
  const stage = stageNames(data);
  const today = dayClock.format(new Date());
  return `<section class="card prep-task-workbench" data-team-tasks aria-labelledby="prep-task-title">
    <header class="section-head"><div><h2 id="prep-task-title">队伍分工</h2>
      <p>按备赛阶段分派任务、记录进展。演练的教师审核结果随关联记录展示。</p></div>
      ${data.canManageTasks ? '<button class="btn btn-primary" type="button" data-task-create>新建任务</button>' : ''}</header>
    ${data.tasks.length ? `<div class="prep-task-filters">
      <label class="field">备赛阶段<select data-task-filter="stage"><option value="">所有阶段</option>
        ${[...stage].map(([id, label]) => option(id, label, '', e)).join('')}</select></label>
      <label class="field">进度状态<select data-task-filter="status"><option value="">全部状态</option>
        ${Object.entries(statuses).map(([key, label]) => option(key, label, '', e)).join('')}</select></label>
    </div><p class="muted prep-task-count" data-task-count role="status"></p>
    <div class="prep-task-list">${data.tasks.map(task => taskCard(task, data, stage, recordHref, today, e)).join('')}</div>` :
      '<p class="empty">队伍还没有分工任务。</p>'}
    <dialog class="prep-task-dialog" data-task-dialog aria-labelledby="prep-task-dialog-title"></dialog></section>`;
}

function assignmentForm(data, task, e) {
  const stage = task?.stageId || '';
  const assigned = task?.assigneeId || '';
  const roster = [...data.roster];
  if (assigned && !roster.some(person => person.id === assigned)) roster.push({ id: assigned, name: (task.assigneeName || '原负责人') + '（已离队）' });
  return `<form class="prep-form" data-task-form><h2 id="prep-task-dialog-title">${task ? '编辑分工' : '新建分工任务'}</h2>
    <div class="prep-fields">
      <label class="field">备赛阶段<select name="stageId" required${task?.recordId ? ' disabled' : ''}><option value="">选择阶段</option>
        ${data.stages.map(item => option(item.id, item.title, stage, e)).join('')}</select></label>
      <label class="field">任务负责人<select name="assigneeId"><option value="">暂不分配</option>
        ${roster.map(item => option(item.id, item.name, assigned, e)).join('')}</select></label>
      <label class="field">任务标题<input name="title" required maxlength="100" value="${e(task?.title || '')}"></label>
      <label class="field">截止日期（北京时间）<input type="date" name="dueOn" value="${e(task?.dueOn || '')}"></label>
    </div>
    ${task?.recordId ? '<p class="muted">先在「更新进度」取消演练关联，再更换备赛阶段。</p>' : ''}
    ${assigned && !task.assigneeActive ? '<p class="muted">原负责人已离队。请重新选择队员，或选择「暂不分配」。</p>' : ''}
    <label class="field">工作内容<textarea name="description" rows="3" required maxlength="3000">${e(task?.description || '')}</textarea></label>
    <label class="field">完成标准<textarea name="criteria" rows="3" required maxlength="2000">${e(task?.criteria || '')}</textarea></label>
    ${dialogFooter('保存分工')}</form>`;
}

function progressForm(data, task, e) {
  const status = task.status === 'archived' ? 'todo' : task.status;
  const records = data.records.filter(item => item.stageId === task.stageId);
  if (task.record && !records.some(item => item.id === task.recordId)) records.push(task.record);
  return `<form class="prep-form" data-task-form><header><h2 id="prep-task-dialog-title">${task.status === 'archived' ? '恢复任务' : '更新任务进度'}</h2>
    <p class="muted">${e(task.title)}</p></header>
    <label class="field">队伍内部进度<select name="status" required>
      ${Object.entries(statuses).filter(([key]) => data.canManageTasks || key !== 'archived').map(([key, label]) => option(key, label, status, e)).join('')}</select></label>
    <label class="field">同阶段的演练记录（选填）<select name="recordId"><option value="">不关联演练</option>
      ${records.map(record => option(record.id, record.title + ' · ' + (reviewStatuses[record.status] || record.status), task.recordId, e)).join('')}</select></label>
    <label class="field">进度说明<textarea name="note" rows="4" maxlength="2400">${e(task.note || '')}</textarea></label>
    <p class="muted" data-task-done-hint${status === 'done' ? '' : ' hidden'}>完成任务时，请关联一份同阶段演练，或填写至少 5 个文字或数字的实际进展。</p>
    ${dialogFooter('保存进度')}</form>`;
}

function dialogFooter(label) {
  return `<p class="prep-form-status" data-task-message role="status"></p>
    <footer class="prep-task-dialog-footer"><button class="btn" type="button" data-task-close>关闭</button>
      <button class="btn btn-primary" type="submit">${label}</button></footer>`;
}

export function bindTeamTasks(scope, { ctx, path, data, onReload }) {
  const region = scope?.matches('[data-team-tasks]') ? scope : scope?.querySelector('[data-team-tasks]');
  if (!region) return;
  const host = region.closest('[data-prep-content]') || region.parentElement;
  const e = ctx.escape;
  const tasks = new Map(data.tasks.map(task => [task.id, task]));
  const dialog = region.querySelector('[data-task-dialog]');
  let action;
  let selected;
  let saving = false;

  function showMessage(message, error = false) {
    const output = dialog.querySelector('[data-task-message]');
    output.textContent = message;
    output.dataset.error = String(error);
  }

  function filterTasks() {
    const count = region.querySelector('[data-task-count]');
    if (!count) return;
    const stage = region.querySelector('[data-task-filter="stage"]').value;
    const status = region.querySelector('[data-task-filter="status"]').value;
    let visible = 0;
    for (const card of region.querySelectorAll('[data-team-task]')) {
      card.hidden = Boolean((stage && card.dataset.taskStage !== stage) || (status && card.dataset.taskState !== status));
      if (!card.hidden) visible++;
    }
    count.textContent = visible ? '共 ' + visible + ' 项任务' : '当前筛选下没有任务。';
  }

  function openEditor(next, task) {
    if (next === 'task-update' ? !task?.canUpdate : !data.canManageTasks) return;
    action = next;
    selected = task;
    dialog.innerHTML = next === 'task-update' ? progressForm(data, task, e) : assignmentForm(data, task, e);
    dialog.showModal();
  }

  region.addEventListener('change', event => {
    if (event.target.matches('[data-task-filter]')) filterTasks();
    if (event.target.name === 'status' && event.target.closest('[data-task-form]')) {
      dialog.querySelector('[data-task-done-hint]').hidden = event.target.value !== 'done';
    }
  });
  region.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || saving) return;
    if (target.hasAttribute('data-task-close')) return dialog.close();
    if (target.hasAttribute('data-task-create')) return openEditor('task-create');
    if (target.dataset.taskEdit) return openEditor('task-edit', tasks.get(target.dataset.taskEdit));
    if (target.dataset.taskUpdate) return openEditor('task-update', tasks.get(target.dataset.taskUpdate));
  });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving) return;
    const fields = event.target.elements;
    const button = event.target.querySelector('[type="submit"]');
    const body = selected ? { action, taskId: selected.id, revision: selected.revision } : { action };
    if (action === 'task-update') {
      Object.assign(body, { status: fields.status.value, note: fields.note.value.trim(), recordId: fields.recordId.value || null });
      if (body.status === 'done' && !body.recordId && (body.note.match(/[\p{L}\p{N}]/gu) || []).length < 5) {
        return showMessage('请填写实际完成情况，或关联一份同阶段演练。', true);
      }
    } else {
      Object.assign(body, { stageId: fields.stageId.value, title: fields.title.value.trim(), description: fields.description.value.trim(),
        criteria: fields.criteria.value.trim(), assigneeId: fields.assigneeId.value || null, dueOn: fields.dueOn.value || null });
      if (!body.title || !body.description || !body.criteria) return showMessage('请填写标题、工作内容和完成标准。', true);
      if (body.assigneeId && !data.roster.some(person => person.id === body.assigneeId)) {
        return showMessage('请选择当前队员，或选择「暂不分配」。', true);
      }
    }
    saving = true;
    button.disabled = true;
    showMessage('正在保存…');
    let saved = false;
    try {
      const previous = [...region.querySelectorAll('[data-team-task]')].find(card => card.dataset.teamTask === selected?.id);
      const historyOpen = previous?.querySelector('[data-task-history]')?.open;
      const { task } = await ctx.api(path, { method: 'POST', body });
      saved = true;
      await onReload();
      if (dialog.isConnected) dialog.close();
      const card = [...(host?.querySelectorAll('[data-team-task]') || [])].find(item => item.dataset.teamTask === task.id);
      if (card) {
        const history = card.querySelector('[data-task-history]');
        if (history) history.open = Boolean(historyOpen);
        card.querySelector('h3').focus();
      }
      ctx.notice(action === 'task-create' ? '已新建分工任务。' : action === 'task-edit' ? '已更新分工。' : '已保存任务进度。');
    } catch (error) {
      if (!dialog.isConnected) return;
      showMessage(saved ? '已保存。刷新页面可查看最新任务。' : error.message, true);
    } finally {
      saving = false;
      button.disabled = saved;
    }
  });
  filterTasks();
}

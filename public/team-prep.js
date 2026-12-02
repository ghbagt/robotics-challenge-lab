const endpoint = '/api/team-prep';
const workspace = '#/team-prep';
const teamsPage = '#/community?tab=teams';
const dateFormat = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });
const teamTitles = { open: '招募中', closed: '已停止招募', disbanded: '已解散' };
const recordTitles = { pending: '等待审核', approved: '已通过', returned: '需补测' };
const taskStatusLabels = { todo: '待开始', doing: '进行中', blocked: '受阻', done: '已完成' };
const evidenceTitles = { physical: '关联实训的凭证', course: '课程验收', video: '已审核视频' };

const date = value => Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '—';
const workspaceUrl = (team, params = {}) => workspace + '?' + new URLSearchParams({ team: team.id, ...params });
const courseUrl = (team, lessonId, params = {}) => '#/training?' +
  new URLSearchParams({ track: team.trackId, ...(lessonId ? { lesson: lessonId } : {}), ...params });
const ownerEvidenceUrl = (team, item) => courseUrl(team, item.lessonId, { section: 'review', attempt: item.id });

function safeRulesUrl(rules) {
  if (rules?.status !== 'confirmed' || !rules.version) return '';
  try {
    const url = new URL(rules.url);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function renderRules(rules, e, current = false) {
  const url = safeRulesUrl(rules);
  if (!url) return `<p class="muted">${current ? '当前赛规来源待确认。' : '提交时赛规来源待确认。'}</p>`;
  return `<p><a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(rules.version)} · ${rules.scope === 'historical' ? '历史赛规参考' : '赛规来源'}</a></p>`;
}

function badge(status, e) {
  const shade = status === 'approved' ? 'success' : status === 'pending' ? 'pending' : status === 'returned' ? 'returned' : 'neutral';
  return `<span class="prep-badge prep-badge-${shade}">${e(recordTitles[status] || '待提交')}</span>`;
}

export function renderTeamPrep(ctx) {
  const test = ctx.data.access?.testAvailable;
  const access = ctx.user ? '<p class="muted" role="status">正在读取备赛记录…</p>' :
    `<div class="card prep-empty"><p>${test ? '选择测试身份后可查看队伍记录或进入教师审核。' : '校邮核验后可查看自己的队伍备赛记录，教师可进入审核。'}</p><button class="btn btn-primary" type="button" data-prep-sign-in>${test ? '选择测试身份' : '登录'}</button></div>`;
  return `<section class="container team-prep" data-team-prep><header class="prep-heading">
    <nav class="prep-crumb" aria-label="当前位置"><a href="${teamsPage}">竞赛组队</a><span aria-hidden="true">/</span><span>备赛工作台</span></nav>
    <div class="section-head"><div><h1>队伍备赛</h1><p>记录开发进展、提交演练成果，查看教师的审核和补测要求。</p></div></div>
  </header><div data-prep-content${ctx.user ? ' aria-busy="true"' : ''}>${access}</div></section>`;
}

function overview(data, e) {
  const teams = [...data.teams];
  if (data.reviewer) teams.sort((left, right) => Number(right.pendingCount) - Number(left.pendingCount));
  const all = teams.reduce((count, team) => count + (Number(team.pendingCount) || 0), 0);
  return `<section aria-labelledby="prep-list-heading">
    <div class="section-head"><div><h2 id="prep-list-heading">${data.reviewer ? '待指导队伍' : '我的备赛队伍'}</h2>
      ${data.reviewer ? `<p>${teams.length} 支队伍 · ${all} 条待审核</p>` : ''}</div>
      <a class="btn" href="${data.reviewer ? '#/admin' : teamsPage + '&amp;filter=mine'}">${data.reviewer ? '返回管理后台' : '查看我的队伍'}</a></div>
    ${teams.length ? `<form class="card prep-filter" data-prep-filter>
      <label class="field">队伍或赛道<input name="q" type="search" autocomplete="off" placeholder="查找队伍" maxlength="120"></label>
      ${data.reviewer ? '<label class="prep-check"><input type="checkbox" name="pending">仅显示待审核</label>' : ''}
    </form><p class="muted prep-result" data-prep-filter-status aria-live="polite">${teams.length} 支队伍</p>
    <ul class="prep-team-list">${teams.map(team => `<li class="card prep-team-card" data-prep-team-search="${e(team.title + ' ' + team.trackTitle)}" data-prep-team-pending="${e(team.pendingCount)}">
      <div class="prep-team-row"><div><h3><a href="${e(workspaceUrl(team))}">${e(team.title)}</a></h3><p class="muted">${e(team.trackTitle)} · ${e(team.memberCount)} 人</p></div>
      <span class="pill">${e(teamTitles[team.status] || '队伍已登记')}</span></div>
      <dl class="prep-counts"><div><dt>当前阶段通过</dt><dd>${e(team.approvedCount)} / ${e(team.stageCount)}</dd></div><div><dt>等待审核</dt><dd>${e(team.pendingCount)}</dd></div></dl>
      <a class="btn" href="${e(workspaceUrl(team, data.reviewer && team.pendingCount ? { pending: '1' } : {}))}">${data.reviewer && team.pendingCount ? '查看待审记录' : '进入备赛'}</a>
    </li>`).join('')}</ul><p class="empty" data-prep-filter-empty hidden>没有符合条件的队伍。</p>` :
    `<div class="card prep-empty"><p>${data.reviewer ? '尚无可审核的备赛队伍。' : '通过赛道规定关卡并加入队伍后，可进入备赛工作台。'}</p>
      <a class="btn btn-primary" href="${data.reviewer ? '#/admin' : teamsPage}">${data.reviewer ? '返回管理后台' : '前往竞赛组队'}</a></div>`}
  </section>`;
}

function evidenceLabel(item) {
  return [item.lessonTitle || item.lessonId, evidenceTitles[item.level], item.model, item.gradingVersion].filter(Boolean).join(' · ');
}

function evidenceCard(item, recordId, data, e) {
  if (!item) return '';
  const id = encodeURIComponent(item.id);
  const file = item.hasFile && (data.reviewer || item.own) ?
    `<a class="btn" href="${data.reviewer ? '/api/admin/video/' : '/api/learn/files/'}${e(id)}">下载关联视频</a>` : '';
  const answer = item.hasAnswer && (data.reviewer || item.own) ? `<button class="btn" type="button" data-prep-answer="${e(recordId)}" aria-expanded="false">查看课程提交内容</button>` : '';
  const ownerLink = item.own ? `<a class="btn" href="${e(ownerEvidenceUrl(data.team, item))}" data-prep-evidence-review>查看我的课程提交</a>` : '';
  const staffUrl = data.reviewer && item.kind === 'auto' ? '#/admin?' + new URLSearchParams({ tab: 'auto-attempts', attempt: item.id }) : '';
  const staffLink = staffUrl ? `<a class="btn" href="${e(staffUrl)}" data-prep-evidence-auto>查看自动评测记录</a>` : '';
  return `<section class="prep-evidence" aria-label="关联的课程凭证"><strong>关联凭证</strong><p>${e(evidenceLabel(item))}</p>
    ${item.assetId ? `<p class="muted">设备 ${e(item.assetId)}${item.packageSha256 ? ' · 包摘要 ' + e(item.packageSha256) : ''}</p>` : ''}
    ${item.kind === 'video' && !item.hasFile ? '<p class="muted">现可查看该凭证的审核摘要。</p>' : ''}
    <div class="prep-inline"><a href="${e(courseUrl(data.team, item.lessonId))}">查看课程</a>${ownerLink}${staffLink}${file}${answer}</div>
    ${answer ? '<pre data-prep-answer-result tabindex="0" hidden></pre>' : ''}</section>`;
}

function reviewForm(record, e) {
  return `<form class="prep-form prep-review" data-prep-review="${e(record.id)}">
    <fieldset><legend>逐项核对</legend>${record.rubric.map((item, index) =>
      `<label class="prep-check"><input name="checks" type="checkbox" value="${index}">${e(item)}</label>`).join('')}</fieldset>
    <label class="field">审核意见<textarea name="feedback" rows="3" maxlength="2400" placeholder="通过说明或需补测的项目"></textarea></label>
    <div class="prep-inline"><button class="btn btn-primary" type="submit" name="status" value="approved">确认通过</button>
      <button class="btn" type="submit" name="status" value="returned">退回补测</button></div><p data-prep-form-status class="prep-form-status" role="status"></p>
  </form>`;
}

function stageTaskSnapshot(tasks, e) {
  if (!tasks?.length) return '';
  return `<details class="prep-task-snapshot"><summary>提交时的任务分工（${tasks.length}）</summary><ul>${tasks.map(task =>
    `<li><div><strong>${e(task.title)}</strong><span class="pill">${e(taskStatusLabels[task.status] || task.status)}</span></div>
      <p class="muted">${e(task.assigneeName || '待分配')}${task.dueOn ? ` · 截止 ${e(task.dueOn)}` : ''}</p>
      ${task.criteria ? `<p class="prep-text">验收判据 · ${e(task.criteria)}</p>` : ''}
      ${task.note ? `<p class="prep-text">进展 · ${e(task.note)}</p>` : ''}</li>`).join('')}</ul></details>`;
}

function recordView(record, data, e, expanded) {
  const selected = new Set(record.checks || []);
  const rubric = record.rubric || [];
  return `<details class="prep-record" data-prep-record-id="${e(record.id)}"${expanded ? ' open' : ''}>
    <summary><span><strong>${e(record.title)}</strong><small>${e(record.author)} · ${e(date(record.createdAt))}</small></span>${badge(record.status, e)}</summary>
    <div class="prep-record-body">
      <dl class="prep-evidence-fields"><div><dt>版本</dt><dd>${e(record.version)}</dd></div>
        <div><dt>运行或演练条件</dt><dd>${e(record.conditions)}</dd></div><div><dt>记录结果</dt><dd>${e(record.result)}</dd></div></dl>
      ${renderRules(record.rules, e)}${evidenceCard(record.evidence, record.id, data, e)}
      ${stageTaskSnapshot(record.taskSnapshot, e)}
      ${record.status === 'pending' && data.reviewer ? reviewForm({ ...record, rubric }, e) : ''}
      ${record.status !== 'pending' ? `<section class="prep-decision"><h4>审核结论</h4>
        <p class="muted">${e(record.reviewer)} · ${e(date(record.reviewedAt))}</p>
        ${record.feedback ? `<p class="prep-text">${e(record.feedback)}</p>` : ''}
        ${rubric.length ? `<ul>${rubric.map((item, index) => `<li><strong>${selected.has(index) ? '已确认' : '需补测'}</strong> · ${e(item)}</li>`).join('')}</ul>` : ''}
      </section>` : ''}
    </div></details>`;
}

function submitForm(stage, data, current, e) {
  const choices = data.evidence || [];
  if (!data.canSubmit || stage.canSubmit === false || current?.status === 'pending') return '';
  if (!choices.length && stage.needsEvidence) return `<p class="muted">本阶段需要关联一份已通过的课程或实训凭证。</p><a class="btn" href="${e(courseUrl(data.team))}">查看赛道课程</a>`;
  return `<form class="prep-form" data-prep-submit="${e(stage.id)}">
    <div class="prep-fields"><label class="field">记录标题<input name="title" required maxlength="100" placeholder="如 固定场地基线复跑"></label>
    <label class="field">工程或规则版本<input name="version" required maxlength="160" placeholder="填写 Git 提交号、ZIP 摘要或规则版本"></label></div>
    <label class="field">运行或演练条件<textarea name="conditions" required rows="3" maxlength="3000" placeholder="输入、设备、场地、轮次或测试条件"></textarea></label>
    <label class="field">结果与下一步<textarea name="result" required rows="3" maxlength="4000" placeholder="记录实际输出、耗时、失败现象及预期修正"></textarea></label>
    ${choices.length ? `<label class="field">${stage.needsEvidence ? '关联已通过的凭证' : '关联凭证（选填）'}<select name="evidenceId" data-prep-evidence-choice${stage.needsEvidence ? ' required' : ''}>
      <option value="">${stage.needsEvidence ? '选择凭证' : '暂不关联'}</option>
      ${choices.map(item => `<option value="${e(item.id)}" data-prep-proof-url="${e(ownerEvidenceUrl(data.team, item))}">${e(evidenceLabel(item))} · ${e(date(item.createdAt))} · 凭证 ${e(item.id.slice(-8))}</option>`).join('')}
    </select></label><a class="btn" target="_blank" rel="noopener" data-prep-review-choice hidden>核对所选凭证（新标签页）</a>` : ''}
    <button class="btn btn-primary" type="submit">${current?.status === 'returned' ? '提交补测记录' : current?.status === 'approved' ? '提交新一轮记录' : '提交阶段记录'}</button>
    <p data-prep-form-status class="prep-form-status" role="status"></p>
  </form>`;
}

function teamWorkspace(data, e, { focusStage, focusRecord, message }, taskBoard) {
  const { team, stages } = data;
  const records = Map.groupBy(data.records, record => record.stageId);
  const last = stage => records.get(stage.id)?.[0];
  return `<div class="prep-workspace">
    <article class="card prep-summary"><div class="prep-team-row"><div><h2>${e(team.title)}</h2><p class="muted">${e(team.trackTitle)} · ${e(team.memberCount)} 人</p></div>
      <span class="pill">${e(teamTitles[team.status] || '队伍已登记')}</span></div>
      <dl class="prep-counts"><div><dt>当前阶段通过</dt><dd>${e(team.approvedCount)} / ${e(team.stageCount)}</dd></div>
      <div><dt>等待审核</dt><dd>${e(team.pendingCount)}</dd></div></dl>
      <div class="prep-meta"><section><h3>赛规</h3>${renderRules(team.rules, e, true)}</section>
       <nav class="prep-inline" aria-label="备赛服务"><a class="btn" href="${e(courseUrl(team))}">赛道课程</a>
       <a class="btn" href="${e('#/community?' + new URLSearchParams({ tab: 'mentors', track: team.trackId }))}">指导安排</a>
       <a class="btn" href="${e(endpoint + '/' + encodeURIComponent(team.id) + '/export')}" download>下载备赛记录</a>
       <a class="btn" href="${workspace}">返回队伍列表</a></nav></div>
      ${message ? `<p class="prep-focus-message" role="status">${e(message)}</p>` : ''}
    </article>
    ${taskBoard ? `<div data-team-task-panel>${taskBoard}</div>` : ''}
    <aside class="card prep-stage-nav"><h3>备赛阶段</h3><ul>${stages.map(stage => `<li><button type="button" data-prep-stage-link="${e(stage.id)}"><strong>${e(stage.title)}</strong>${badge(last(stage)?.status, e)}</button></li>`).join('')}</ul></aside>
    <section class="prep-stages" aria-label="阶段与提交记录">${stages.map(stage => {
      const entries = records.get(stage.id) || [];
      const current = entries[0];
      const expanded = focusStage ? focusStage === stage.id : !message && (current?.status === 'pending' || current?.status === 'returned' || stages[0]?.id === stage.id);
      return `<details class="card prep-stage" data-prep-stage="${e(stage.id)}"${expanded ? ' open' : ''}>
        <summary><strong class="prep-stage-title">${e(stage.title)}</strong>${badge(current?.status, e)}</summary>
        <div class="prep-stage-body"><p>${e(stage.prompt)}</p>
          <details class="prep-rubric"><summary>验收要求</summary><ul>${stage.rubric.map(item => `<li>${e(item)}</li>`).join('')}</ul></details>
          ${current?.status === 'returned' && current.feedback ? `<p class="prep-retest">补测要求 · ${e(current.feedback)}</p>` : ''}
          ${submitForm(stage, data, current, e)}
          ${entries.length ? `<h4>提交与审核记录</h4>${entries.map((record, index) => recordView(record, data, e, focusRecord ? record.id === focusRecord : index === 0)).join('')}` : '<p class="muted">尚无阶段提交。</p>'}
        </div></details>`;
    }).join('')}</section>
  </div>`;
}

export async function bindTeamPrep(app, ctx) {
  const root = app.querySelector('[data-team-prep]');
  if (!root) return;
  root.querySelector('[data-prep-sign-in]')?.addEventListener('click', ctx.openAccount);
  if (!ctx.user) return;
  const content = root.querySelector('[data-prep-content]');
  const teamId = ctx.params.get('team');
  const requestedRecord = ctx.params.get('record');
  const requestedPending = ctx.params.get('pending') === '1';
  const valid = teamId === null || /^[a-z0-9-]{1,120}$/i.test(teamId);
  const path = teamId ? endpoint + '/' + encodeURIComponent(teamId) : endpoint;
  const e = ctx.escape;
  let saving = false;

  async function paint({ focusStage, recordId, fromRoute = false } = {}) {
    const data = await ctx.api(path);
    const taskBoard = teamId && Array.isArray(data.tasks) ? await import('./team-tasks.js') : null;
    if (!root.isConnected) return;
    const fromQueue = fromRoute && requestedRecord === null && requestedPending && data.reviewer;
    let selected;
    let message = '';
    if (teamId) {
      const exactId = fromRoute ? requestedRecord : recordId;
      const candidate = exactId != null ? data.records.find(record => record.id === exactId) :
        fromQueue && data.records.find(record => record.status === 'pending');
      if (candidate && data.stages.some(stage => stage.id === candidate.stageId)) selected = candidate;
      if (!selected && fromRoute) {
        if (requestedRecord !== null) message = '当前队伍中没有找到可查看的这条演练记录。';
        else if (fromQueue) message = '当前没有等待审核的演练记录。';
      }
    }
    content.innerHTML = teamId ? teamWorkspace(data, e, { focusStage: selected?.stageId || focusStage, focusRecord: selected?.id, message },
      taskBoard?.renderTeamTasks(data, e, id => workspaceUrl(data.team, { record: id }))) : overview(data, e);
    if (taskBoard) taskBoard.bindTeamTasks(content.querySelector('[data-team-task-panel]'), {
      ctx, path, data,
      onReload: () => paint({ focusStage: content.querySelector('[data-prep-stage][open]')?.dataset.prepStage })
    });
    content.removeAttribute('aria-busy');
    if (selected) {
      const record = [...content.querySelectorAll('[data-prep-record-id]')].find(item => item.dataset.prepRecordId === selected.id);
      if (fromQueue) history.replaceState(history.state, '', workspaceUrl(data.team, { record: selected.id }));
      record.dataset.prepFocus = 'true';
      record.querySelector('summary').focus({ preventScroll: true });
      record.scrollIntoView({ block: 'start' });
    }
  }

  function filter(form) {
    const query = form.elements.q.value.trim().toLowerCase();
    const pending = Boolean(form.elements.pending?.checked);
    let count = 0;
    for (const item of content.querySelectorAll('[data-prep-team-search]')) {
      item.hidden = !item.dataset.prepTeamSearch.toLowerCase().includes(query) || (pending && Number(item.dataset.prepTeamPending) < 1);
      if (!item.hidden) count++;
    }
    content.querySelector('[data-prep-filter-status]').textContent = `${count} 支队伍`;
    content.querySelector('[data-prep-filter-empty]').hidden = count !== 0;
  }

  content.addEventListener('input', event => {
    const form = event.target.closest('[data-prep-filter]');
    if (form) filter(form);
  });
  content.addEventListener('change', event => {
    const select = event.target.closest('[data-prep-evidence-choice]');
    if (!select) return;
    const link = select.form.querySelector('[data-prep-review-choice]');
    const url = select.selectedOptions[0]?.dataset.prepProofUrl;
    link.hidden = !url;
    if (url) link.href = url;
    else link.removeAttribute('href');
  });
  content.addEventListener('click', async event => {
    const stageLink = event.target.closest('[data-prep-stage-link]');
    if (stageLink) {
      const section = [...content.querySelectorAll('[data-prep-stage]')].find(item => item.dataset.prepStage === stageLink.dataset.prepStageLink);
      if (section) {
        section.open = true;
        section.querySelector('summary').focus({ preventScroll: true });
        section.scrollIntoView({ block: 'start' });
      }
      return;
    }
    const answer = event.target.closest('[data-prep-answer]');
    if (!answer) return;
    const result = answer.closest('.prep-evidence').querySelector('[data-prep-answer-result]');
    result.hidden = !result.hidden;
    answer.setAttribute('aria-expanded', String(!result.hidden));
    if (result.hidden || result.dataset.loaded) return;
    answer.disabled = true;
    result.textContent = '正在读取提交内容…';
    try {
      const body = await ctx.api(path + '/evidence/' + encodeURIComponent(answer.dataset.prepAnswer));
      result.textContent = body.answer;
      result.dataset.loaded = 'true';
    } catch (error) { result.textContent = error.message; }
    finally { answer.disabled = false; }
  });
  content.addEventListener('submit', async event => {
    const form = event.target;
    if (form.matches('[data-prep-filter]')) { event.preventDefault(); filter(form); return; }
    if (!form.matches('[data-prep-submit], [data-prep-review]')) return;
    event.preventDefault();
    if (saving) return;
    const values = new FormData(form);
    const stageId = form.closest('[data-prep-stage]').dataset.prepStage;
    const review = form.hasAttribute('data-prep-review');
    const status = event.submitter?.value;
    const feedback = String(values.get('feedback') || '').trim();
    const output = form.querySelector('[data-prep-form-status]');
    if (review && status === 'returned' && !feedback) {
      output.textContent = '请填写具体的补测要求。';
      form.elements.feedback.focus();
      return;
    }
    const body = review ? { action: 'review', recordId: form.dataset.prepReview, status, feedback, checks: values.getAll('checks').map(Number) } :
      { action: 'submit', stageId, ...Object.fromEntries(values) };
    const buttons = [...form.querySelectorAll('button[type="submit"]')];
    saving = true;
    buttons.forEach(button => { button.disabled = true; });
    output.textContent = '正在保存…';
    let committed = false;
    try {
      await ctx.api(path, { method: 'POST', body });
      committed = true;
      const keepRecord = review && form.closest('[data-prep-focus]') ? form.dataset.prepReview : undefined;
      await paint({ focusStage: stageId, recordId: keepRecord });
      const next = [...content.querySelectorAll('[data-prep-stage]')].find(item => item.dataset.prepStage === stageId);
      if (!keepRecord) next?.querySelector('summary')?.focus({ preventScroll: true });
      ctx.notice(review ? '审核结论已保存' : '阶段记录已提交');
    } catch (error) { output.textContent = committed ? '已保存。重新打开工作台可读取最新记录。' : error.message; }
    finally {
      saving = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  });

  try {
    if (!valid || teamId === '') throw Error('队伍地址无效');
    await paint({ fromRoute: true });
  } catch (error) {
    if (root.isConnected) {
      content.removeAttribute('aria-busy');
      content.innerHTML = `<div class="card prep-empty"><p role="alert">${e(error.message)}</p><a class="btn" href="${workspace}">返回队伍列表</a></div>`;
    }
  }
}

export const usesConnectionStation = id => id === 'ssh' || id === 'vpn';

export function operationTaskMarkup(lessonId) {
  return `<section class="learning-deliverable" aria-label="本次操作核验">
    <h3>本次核验任务</h3>${usesConnectionStation(lessonId) ? '<div data-operation-assignment aria-live="polite"><p class="muted">正在读取我的课程环境…</p></div><button type="button" class="btn" data-operation-refresh>刷新课程环境</button>' : ''}
    <button type="button" class="btn" id="training-challenge"${usesConnectionStation(lessonId) ? ' disabled' : ''}>获取本次核验任务</button>
    <div id="training-challenge-result" class="training-copy" aria-live="polite"></div>
  </section>`;
}

export function operationReceiptMarkup(lessonId) {
  return usesConnectionStation(lessonId) ? `<label class="field" data-operation-receipt hidden>课程环境签名回执
    <textarea name="receipt" rows="2" maxlength="2600" spellcheck="false" autocomplete="off" disabled></textarea>
  </label>` : '';
}

function assignmentMarkup({ state, station, expiresAt, inactiveReason, receiptReady }, e, displayTime) {
  if (state === 'assignment_required') {
    const reason = { expired:'你的课程环境分配已到期。', revoked:'你的课程环境分配已撤销。', inactive:'你获分配的课程环境已停用。' };
    return '<p>' + (reason[inactiveReason] || '你目前没有有效的课程环境分配。') + '请联系任课教师或助教，并在重新分配后点击「刷新课程环境」。</p>';
  }
  if (!station) return '<p>本关采用操作记录审核。请在老师提供的练习环境中按课件操作，并记录可复核的结果。</p>';
  const details = station.details || {};
  const ssh = station.lessonId === 'ssh';
  const entries = ssh ? [
    ['课程主机', details.host], ['SSH 端口', details.port], ['课程账号别名', details.accountAlias],
    ['练习文件相对路径', details.practicePath], ['主机公钥指纹', details.hostFingerprint]
  ] : [['课程 VPN 配置', details.profileName], ['课程核验页', details.targetUrl]];
  const command = ssh && details.host && details.accountAlias && details.port
    ? `ssh -p ${details.port} -l ${details.accountAlias} ${details.host}` : '';
  return `<p><strong>${e(station.label)}</strong>${expiresAt ? ` · 分配有效至 ${e(displayTime(expiresAt))}` : ''}</p>
    <dl class="training-operation-params">${entries.map(([name, value]) => `<div><dt>${e(name)}</dt><dd><code>${e(value)}</code></dd></div>`).join('')}</dl>
    ${ssh ? `<p>初次连接时，对照这里的完整主机指纹。进入分配的个人练习目录后读取指定文件。</p>
      ${command ? `<div class="training-operation-command"><code>${e(command)}</code><button type="button" class="btn" data-operation-copy="${e(command)}">复制命令</button></div>` : ''}`
      : `<p><a class="btn" href="${e(details.targetUrl)}" target="_blank" rel="noopener noreferrer">打开授权核验页</a></p>
        <p>分别记录接入前后的核验页状态，再说明页面出现的课程提示。</p>`}
    ${receiptReady === false ? '<p>此环境的签名回执尚未启用。请联系任课教师或助教，配置完成后刷新课程环境。</p>' :
      station.receiptRequired ? '<p>领取任务后，将任务串交给课程环境签发回执，并在验收表粘贴回执。</p>' : ''}`;
}

export function bindOperationTraining(root, ctx, lesson, trackId, displayTime) {
  const challenge = root.querySelector('#training-challenge');
  if (!challenge) return;
  const panel = root.querySelector('[data-operation-assignment]');
  const refresh = root.querySelector('[data-operation-refresh]');
  const resultArea = root.querySelector('#training-challenge-result');
  const form = root.querySelector('#training-answer-form');
  const receipt = form?.querySelector('[data-operation-receipt]');
  const submit = form?.querySelector('button[type=submit]');
  const e = ctx.escape;
  let blocked = Boolean(panel);
  let requesting = false;
  let current;

  function render(status) {
    blocked = status.state === 'assignment_required' || status.receiptReady === false;
    const next = JSON.stringify(status);
    if (current && next !== current) {
      resultArea.replaceChildren();
      if (receipt) receipt.querySelector('textarea').value = '';
    }
    current = next;
    if (panel) panel.innerHTML = assignmentMarkup(status, e, displayTime);
    challenge.disabled = blocked || requesting;
    if (submit) submit.disabled = blocked;
    if (receipt) {
      const required = !blocked && status.station?.receiptRequired === true;
      const input = receipt.querySelector('textarea');
      receipt.hidden = !required;
      input.disabled = !required;
      input.required = required;
    }
  }

  async function loadAssignment() {
    if (!root.isConnected || refresh.disabled) return;
    refresh.disabled = true;
    blocked = challenge.disabled = true;
    if (submit) submit.disabled = true;
    const query = new URLSearchParams({ lessonId: lesson.id, trackId });
    try {
      const status = await ctx.api('/api/learn/operation-station?' + query);
      if (root.isConnected) render(status);
    } catch (error) {
      if (root.isConnected) panel.textContent = error.message + ' 请点击「刷新课程环境」重试。';
    } finally { refresh.disabled = false; }
  }

  if (panel) {
    refresh.addEventListener('click', () => void loadAssignment());
    void loadAssignment();
  }

  challenge.addEventListener('click', async () => {
    if (requesting || blocked) return;
    if (!ctx.data.progress?.[lesson.id]) return ctx.notice('请先点击开始学习，再获取核验任务。', 'error');
    requesting = true;
    challenge.disabled = true;
    if (refresh) refresh.disabled = true;
    let refreshAfter = false;
    try {
      const item = await ctx.api('/api/learn/challenge', { method: 'POST',
        body: { lessonId: lesson.id, trackId, assessmentVersion: lesson.assessmentVersion } });
      if (!root.isConnected) return;
      if (item.station?.receiptRequired && receipt) {
        receipt.hidden = false;
        receipt.querySelector('textarea').disabled = false;
        receipt.querySelector('textarea').required = true;
      }
      if (receipt) receipt.querySelector('textarea').value = '';
      resultArea.innerHTML = `<p>${e(item.instructions)}</p><p><strong>本次核验码</strong> <code data-operation-code>${e(item.code)}</code>
        <span class="muted">有效至 ${e(displayTime(item.expiresAt))}</span></p>
        ${item.proofTask ? `<div class="training-operation-command"><span>回执任务串</span><input type="text" aria-label="回执任务串" readonly value="${e(item.proofTask)}">
          <button type="button" class="btn" data-operation-copy="${e(item.proofTask)}">复制任务串</button></div>` : ''}
        <button type="button" class="btn" data-operation-insert="${e(item.code)}">将核验码写入提交框</button>`;
    } catch (error) {
      ctx.notice(error.message, 'error');
      refreshAfter = panel && (error.status === 409 || error.status === 503);
    } finally {
      requesting = false;
      if (refresh) refresh.disabled = false;
      if (root.isConnected) challenge.disabled = blocked;
      if (refreshAfter) void loadAssignment();
    }
  });

  root.addEventListener('click', async event => {
    const copy = event.target.closest('[data-operation-copy]');
    const insert = event.target.closest('[data-operation-insert]');
    if (copy) {
      try { await navigator.clipboard.writeText(copy.dataset.operationCopy); ctx.notice('已复制'); }
      catch { ctx.notice('请选中内容后手动复制。', 'error'); }
    }
    if (insert) {
      const answer = form?.querySelector('textarea[name=answer]');
      if (!answer) return;
      const code = insert.dataset.operationInsert;
      if (!answer.value.includes(code)) answer.value = `核验码 ${code}\n` + answer.value;
      answer.focus();
    }
  });
}

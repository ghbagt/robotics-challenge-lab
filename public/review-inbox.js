const reviewLabels = { pending: '待审核', rejected: '需补交', passed: '已通过' };
const reviewTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short'
});

export function renderReviewInbox() {
  return `<section class="profile-reviews" aria-labelledby="profile-reviews-title">
    <div class="profile-review-heading"><h3 id="profile-reviews-title">验收进度</h3>
      <button type="button" class="btn" data-review-refresh>刷新审核状态</button></div>
    <p class="muted" data-review-refresh-error role="status" hidden></p>
    <div data-review-inbox aria-live="polite" aria-busy="true"><p class="muted">正在读取审核结果…</p></div>
  </section>`;
}

function reviewActions(item, trackId, e, older = false) {
  const target = trackId && new URLSearchParams({ track: trackId, lesson: item.lessonId, section: 'review', attempt: item.id });
  const lesson = target ? `<a href="#/training?${e(target.toString())}">${older ? '查看该次退回记录' :
    item.status === 'rejected' ? '查看意见与补交' : '查看提交记录'}</a>` : '';
  const video = item.hasFile ? `<a href="/api/learn/files/${encodeURIComponent(item.id)}">下载${older ? '上次' : '本次'}视频</a>` : '';
  const material = !target && item.hasAnswer ? `<details class="profile-review-prior" data-review-answer="${e(item.id)}">
    <summary>查看核验材料</summary><pre></pre></details>` : '';
  return (lesson || video ? `<div class="profile-review-links">${lesson}${video}</div>` : '') + material;
}

function returnDetails(item, title, e) {
  return `${item.feedback ? `<p class="profile-review-feedback">${e(item.feedback)}</p>` : ''}
    ${item.unchecked?.length ? `<div class="profile-review-checklist"><strong>${title}</strong><ul>${
      item.unchecked.map(text => `<li>${e(text)}</li>`).join('')}</ul></div>` : ''}`;
}

function reviewRows(items, e) {
  return `<ul class="profile-review-list">${items.map(item => {
    const time = item.reviewedAt || item.createdAt;
    const extras = [item.trackTitle, item.model, item.kind === 'video' ? '视频验收' : '操作核验'].filter(Boolean).join(' · ');
    const statusLabel = item.historyOnly ? { passed:'历史通过', rejected:'历史退回', pending:'历史待审核' }[item.status] : reviewLabels[item.status];
    const prior = item.priorReturn;
    return `<li class="profile-review-item">
      <div class="profile-review-heading"><strong>${e(item.lessonTitle)}</strong>
        <span class="profile-review-status" data-review-status="${e(item.status)}">${e(statusLabel)}</span></div>
      <div class="profile-review-meta">${e(extras)}
        ${Number.isFinite(Date.parse(time)) ? `<time datetime="${e(time)}">${e(reviewTime.format(new Date(time)))}</time>` : ''}
      </div>
      ${item.gradingVersion ? `<small class="muted">验收版本 ${e(item.gradingVersion)}</small>` : ''}
      ${item.status === 'rejected' ? returnDetails(item, item.historyOnly ? '该次未确认项' : '待补的验收项', e) :
        item.status === 'passed' && item.feedback ? `<p class="profile-review-feedback">${e(item.feedback)}</p>` : ''}
      ${item.historyOnly ? '<p class="profile-review-meta">历史记录 · 暂无适用的当前路线</p>' : ''}
      ${item.kind === 'video' && !item.hasFile ? '<p class="profile-review-meta">视频原件当前不可下载。</p>' : ''}
      ${reviewActions(item, item.trackId, e)}
      ${prior ? `<details class="profile-review-prior"><summary>上次退回意见</summary>
        ${prior.gradingVersion ? `<small class="muted">上次验收版本 ${e(prior.gradingVersion)}</small>` : ''}
        ${returnDetails(prior, '上次未确认项', e)}${reviewActions(prior, item.trackId, e, true)}</details>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

export function bindReviewInbox(root, ctx, refreshSummary) {
  const panel = root.querySelector('[data-review-inbox]');
  if (!panel) return;
  const refresh = root.querySelector('[data-review-refresh]');
  const errorStatus = root.querySelector('[data-review-refresh-error]');
  const endpoint = '/api/learn/review-inbox?' + new URLSearchParams({ learnerId: ctx.user.id });
  async function load(refreshing = false) {
    if (refresh.disabled) return;
    const page = root.ownerDocument;
    const focused = page.activeElement === refresh;
    refresh.disabled = true;
    errorStatus.hidden = true;
    panel.setAttribute('aria-busy', 'true');
    try {
      const [{ items }, next] = await Promise.all([ctx.api(endpoint), refreshing ? ctx.api('/api/bootstrap') : null]);
      if (!panel.isConnected) return;
      if (refreshing && !refreshSummary(next)) {
        panel.replaceChildren();
        errorStatus.textContent = '当前登录身份已变化，请重新打开个人中心。';
        errorStatus.hidden = false;
        return;
      }
      const e = ctx.escape;
      const first = items.slice(0, 6);
      const rest = items.slice(6);
      panel.innerHTML = first.length
        ? reviewRows(first, e) + (rest.length ? `<details class="profile-review-more">
            <summary>更多验收记录（${rest.length} 项）</summary>${reviewRows(rest, e)}
          </details>` : '')
        : '<p class="muted">提交视频或操作凭证后，可在这里跟进审核结果。</p>';
    } catch (error) {
      if (!panel.isConnected) return;
      const message = error.status ? error.message : '暂时无法读取审核结果，请刷新后重试。';
      if (refreshing) {
        if (error.status === 401 || error.status === 409) panel.replaceChildren();
        errorStatus.textContent = message;
        errorStatus.hidden = false;
      } else panel.innerHTML = `<p class="muted">${ctx.escape(message)}</p>`;
    } finally {
      refresh.disabled = false;
      panel.removeAttribute('aria-busy');
      if (focused && refresh.isConnected && page.activeElement === page.body) refresh.focus({ preventScroll: true });
    }
  }
  refresh.addEventListener('click', () => { void load(true); });
  panel.addEventListener('toggle', async event => {
    const detail = event.target;
    if (!detail.open || !detail.dataset.reviewAnswer || detail.dataset.loaded) return;
    detail.dataset.loaded = 'yes';
    const text = detail.querySelector('pre');
    text.textContent = '正在读取提交内容…';
    try {
      const { answer } = await ctx.api('/api/learn/attempts/' + encodeURIComponent(detail.dataset.reviewAnswer));
      if (detail.isConnected) text.textContent = answer;
    } catch (error) {
      delete detail.dataset.loaded;
      if (detail.isConnected) text.textContent = error.status ? error.message : '暂时无法读取材料，重新打开后可重试。';
    }
  }, true);
  void load();
}

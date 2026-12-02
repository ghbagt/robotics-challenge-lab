const endpoint = '/api/learning-coins/review';
const roles = ['teacher','admin'];

export function renderCoinExchange(ctx) {
  return '<div class="container page-shell exam-page"><div class="exam-heading"><h1>学习币兑换</h1><a href="#/wallet">学习币</a></div>' +
    (roles.includes(ctx.user?.role) ? '<div data-coin-review><p role="status">正在读取申请…</p></div>' : '<p>请用教师账号进入兑换审核。</p>') + '</div>';
}

function requestCard(item, ctx) {
  const e = ctx.escape;
  const amount = (item.amount * item.centsPerCoin / 100).toFixed(2);
  const owned = item.processorId === ctx.user.id;
  const id = e(item.id);
  const enter = '<button class="btn btn-primary" type="submit">';
  const form = (op, inputs, label) => '<form class="training-form" data-coin-id="' + id + '" data-coin-action="' + op + '">' +
    inputs + enter + label + '</button></form>';
  return '<article class="card exam-question"><h2>' + e(item.name) + '</h2><p>' + item.amount +
    ' 币 · ¥' + amount + ' · ' + (item.state === 'processing' ? '待线下结算' : '待接单') + '</p>' +
    (item.details ? '<p>' + e(item.details) + '</p>' : '') + (item.processor ? '<p>接单老师 ' + e(item.processor) + '</p>' : '') +
    (owned ? '<details><summary>登记线下付款</summary>' + form('pay',
      '<label class="field">实付金额（元）<input name="paidAmount" value="' + amount + '" inputmode="decimal" required></label>' +
      '<label class="field">经费来源<select name="fundingSource" required><option value="">请选择</option>' +
      '<option>学院学生助管费</option><option>公牛基金赞助</option></select></label>' +
      '<label class="field">线下付款日期<input name="offlinePaidOn" type="date"></label>' +
      '<label class="field">付款凭证编号（选填）<input name="offlineReference" maxlength="120"></label>' +
      '<label class="training-checkbox"><input name="paidOffline" type="checkbox" required>已向申请人线下付款</label>', '登记并扣除学习币') +
      '</details><details><summary>释放申请</summary>' + form('release',
      '<label class="field">释放原因<input name="reason" maxlength="1000" required></label>' +
      '<label class="training-checkbox"><input name="unpaid" type="checkbox" required>尚未付款</label>', '退回待接单') + '</details>'
      : item.state === 'pending' ? form('claim','','接单') + '<details><summary>退回申请</summary>' +
      form('reject','<label class="field">退回原因<input name="decision" maxlength="1000" required></label>','退回申请') + '</details>' : '') +
    '</article>';
}

export async function bindCoinExchange(app, ctx) {
  const root = app.querySelector('[data-coin-review]');
  if (!root) return;
  async function load(message='') {
    try {
      const {requests} = await ctx.api(endpoint);
      if (!root.isConnected) return;
      root.innerHTML = '<p role="status" data-coin-review-status>' + ctx.escape(message) +
        '</p><button type="button" class="btn" data-coin-refresh>刷新申请</button><div class="exam-list">' +
        (requests.length ? requests.map(item=>requestCard(item,ctx)).join('') : '<p>暂无待处理的兑换申请。</p>') + '</div>';
    } catch (error) { if (root.isConnected) root.textContent = error.message; }
  }
  root.addEventListener('click', event => {
    if (event.target.closest('[data-coin-refresh]')) void load();
  });
  root.addEventListener('submit', async event => {
    const form = event.target.closest('[data-coin-action]');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const action = form.dataset.coinAction;
    if (button.disabled || action === 'pay' && !confirm('确认这笔线下付款，并从学习币账本扣除对应币数？')) return;
    button.disabled = true;
    const fields = Object.fromEntries(new FormData(form));
    const payload = action === 'pay' ? {...fields,state:'approved',paidOffline:form.elements.paidOffline.checked} :
      action === 'reject' ? {...fields,state:'rejected'} : action === 'release' ? {...fields,unpaid:form.elements.unpaid.checked} : {};
    const tail = ['claim','release'].includes(action) ? '/' + action : '';
    try {
      await ctx.api(endpoint + '/' + encodeURIComponent(form.dataset.coinId) + tail, {method:'POST', body:payload});
      await load('已登记处理结果。');
    } catch (error) {
      root.querySelector('[data-coin-review-status]').textContent = error.message;
    } finally { button.disabled = false; }
  });
  await load();
}

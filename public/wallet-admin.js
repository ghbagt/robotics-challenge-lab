const endpoint = '/api/admin/wallet/report';
const filterKeys = ['from', 'to', 'funding'];
const fundingNames = ['学院学生助管费', '公牛基金赞助'];
export const walletFundingOptions = fundingNames.map(name => [name, name]);
const states = { pending: '待接单', processing: '待结算', approved: '已结算' };
const bases = { offline_paid: '实际付款日', recorded: '后台登记日 · 历史记录', requested: '申请提交日', unavailable: '无可用日期' };
const issueNames = { legacy_date: '沿用登记日期', missing_date: '缺少日期', missing_payment: '缺少实付金额',
  quote_missing: '缺少锁定报价', payment_quote_mismatch: '实付与报价不一致', ledger_missing: '缺少扣币流水',
  ledger_owner_mismatch: '扣币账号不符', ledger_amount_mismatch: '扣币数量不符', unexpected_ledger: '存在意外扣币流水',
  unexpected_payment: '存在异常付款登记', funding_missing: '缺少经费来源', funding_unrecognized: '经费来源与当前分类不符' };

const integer = new Intl.NumberFormat('zh-CN');
const count = value => Number.isSafeInteger(value) ? integer.format(value) : '—';
const yuan = cents => Number.isSafeInteger(cents) ? '¥' + (cents / 100).toFixed(2) : '未登记';

export function walletReportPath(params, format) {
  const query = new URLSearchParams();
  for (const key of filterKeys) {
    const value = params instanceof URLSearchParams ? params.get(key) : params[key];
    if (value) query.set(key, value);
  }
  if (format) query.set('format', format);
  return endpoint + (query.size ? '?' + query : '');
}

function sourceRows(report, e) {
  return report.funding.length ? `<table class="cm-table cm-wallet-sources"><caption>已付款经费明细</caption>
    <thead><tr><th scope="col">经费来源</th><th scope="col">笔数</th><th scope="col">数量（币）</th><th scope="col">实付（元）</th></tr></thead>
    <tbody>${report.funding.map(item => `<tr><th scope="row">${e(item.fundingSource || '未登记')}</th>
      <td>${count(item.paidCount)}</td><td>${count(item.paidCoins)}</td><td>${yuan(item.paidCents)}</td></tr>`).join('')}</tbody></table>` :
    '<p class="muted">当前筛选下没有实付记录。</p>';
}

function requestLink(row, ctx) {
  const params = new URLSearchParams(ctx.params);
  for (const key of ['state', 'page', 'focus']) params.delete(key);
  for (const [key, value] of [['tab','points'], ['q',row.id], ['kind','redeem'], ['request',row.id]]) params.set(key, value);
  return `<a href="#/admin?${ctx.escape(params.toString())}">查看申请</a>`;
}

function reportDetails(report, ctx) {
  if (!report.rows.length) return '';
  const e = ctx.escape;
  return `<details class="cm-wallet-report-details"><summary>报表明细（${count(report.rows.length)} 笔）</summary>
    <div class="cm-wallet-report-scroll" tabindex="0" role="region" aria-label="回购报表明细">
      <table class="cm-table cm-wallet-report-table"><thead><tr><th scope="col">申请人</th><th scope="col">状态及统计日期</th>
        <th scope="col">数量与金额</th><th scope="col">经费及凭据</th><th scope="col">核对结果</th></tr></thead>
      <tbody>${report.rows.map(row => `<tr>
        <th scope="row">${e(row.studentName || '—')}<small>${requestLink(row, ctx)}</small></th>
        <td>${e(states[row.state] || row.state)}<small>${e(row.reportOn || '—')} · ${e(bases[row.dateBasis] || '无可用日期')}</small></td>
        <td>${count(row.coinAmount)} 币<small>${row.state === 'approved' ? '实付 ' + yuan(row.paidCents) : '报价 ' + yuan(row.quotedCents)}</small></td>
        <td>${e(row.fundingSource || '—')}${row.offlineReference ? `<small>登记号 ${e(row.offlineReference)}</small>` : ''}</td>
        <td>${row.issues?.length ? e(row.issues.map(issue => issueNames[issue] || '待核对').join('、')) : '—'}</td>
      </tr>`).join('')}</tbody></table></div></details>`;
}

export function renderWalletReport(ctx, report, error) {
  const e = ctx.escape;
  const selected = report?.filters || Object.fromEntries(filterKeys.map(key => [key, ctx.params.get(key) || '']));
  const summary = report?.summary;
  const choices = [['all', '全部来源'], ...walletFundingOptions, ['unspecified', '未登记来源']];
  return `<section class="card cm-item cm-wallet-report" aria-labelledby="cm-wallet-report-title">
    <header class="cm-row"><h2 id="cm-wallet-report-title">线下回购账目</h2>
      ${report ? `<a class="btn" href="${e(walletReportPath(report.filters, 'csv'))}">下载对账 CSV</a>` : ''}</header>
    <form class="cm-wallet-report-filter" data-cm-wallet-report-filter>
      <label class="field">开始日期<input type="date" name="from" value="${e(selected.from)}"></label>
      <label class="field">结束日期<input type="date" name="to" value="${e(selected.to)}"></label>
      <label class="field">经费来源<select name="funding">${choices.map(([key, label]) =>
        `<option value="${e(key)}"${key === selected.funding ? ' selected' : ''}>${e(label)}</option>`).join('')}</select></label>
      <button type="submit" class="btn btn-primary">查看账目</button></form>
    ${summary ? `<p class="muted">北京时间 ${e(selected.from)} 至 ${e(selected.to)}。实付按付款日期统计，缺付款日期的旧记录沿用后台登记日。未结算申请按提交日期统计。</p>
      ${fundingNames.includes(selected.funding) ? '<p class="muted">待接单或待结算的申请通常尚未登记经费，可筛选「未登记来源」查看。</p>' : ''}
      <dl class="cm-wallet-metrics">
      <div><dt>已登记实付</dt><dd>${yuan(summary.paidCents)}</dd><small>${count(summary.paidCount)} 笔 · ${count(summary.paidCoins)} 币</small></div>
      <div><dt>待接单报价</dt><dd>${yuan(summary.pending.quotedCents)}</dd><small>${count(summary.pending.count)} 笔 · ${count(summary.pending.coins)} 币</small></div>
      <div><dt>已接单待结算</dt><dd>${yuan(summary.processing.quotedCents)}</dd><small>${count(summary.processing.count)} 笔 · ${count(summary.processing.coins)} 币</small></div>
      <div><dt>需要核对</dt><dd>${count(summary.issueCount)} 笔</dd><small>沿用登记日 ${count(summary.legacyDatedCount)} 笔</small></div>
      </dl>${sourceRows(report, e)}${reportDetails(report, ctx)}` :
      `<p class="muted" role="status">${e(error || '暂时无法读取回购账目。')}</p>`}</section>`;
}

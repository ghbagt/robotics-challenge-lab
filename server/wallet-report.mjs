import { writeCsv } from './csv.mjs';
import { chinaDay, chinaMidnight } from './booking-hours.mjs';

const fundingSources = ['学院学生助管费', '公牛基金赞助'];
const activeStates = ['pending', 'processing'];
const stateNames = { approved: '已登记实付', pending: '待接单', processing: '已接单', rejected: '已退回', withdrawn: '已撤回' };
const dateNames = { offline_paid: '线下实付日期', recorded: '历史登记日期', requested: '申请日期', unavailable: '日期缺失' };
const issueNames = {
  legacy_date: '缺少线下实付日期，按历史登记日归集',
  missing_date: '缺少有效的对账日期',
  missing_payment: '缺少有效的实付金额',
  funding_missing: '缺少经费来源',
  funding_unrecognized: '经费来源与当前分类不符',
  quote_missing: '缺少有效的锁定报价',
  payment_quote_mismatch: '实付与锁定报价不一致',
  ledger_missing: '缺少回购扣币流水',
  ledger_owner_mismatch: '扣币流水账号与申请不一致',
  ledger_amount_mismatch: '扣币流水数量与申请不一致',
  unexpected_ledger: '未结算申请出现扣币流水',
  unexpected_payment: '未结算申请出现实付金额'
};

function isDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const midnight = chinaMidnight(day);
  return Number.isFinite(midnight) && chinaDay(midnight) === day;
}

function recordedDay(value) {
  if (isDate(value)) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}[T ].*(?:Z|[+-]\d{2}:\d{2})$/i.test(value) || !isDate(value.slice(0, 10))) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? chinaDay(time) : null;
}

function filterFor(ctx) {
  const query = ctx.url.searchParams;
  const to = query.get('to') || chinaDay();
  const from = query.get('from') || to.slice(0, 7) + '-01';
  const selected = query.get('funding') || 'all';
  const funding = selected === 'legacy' ? 'unspecified' : selected;
  if (!isDate(from) || !isDate(to) || from > to) ctx.fail(400, '请选择有效的北京时间日期范围');
  if (!['all', 'unspecified', ...fundingSources].includes(funding)) ctx.fail(400, '经费来源筛选无效');
  const format = query.get('format') || 'json';
  if (!['json', 'csv'].includes(format)) ctx.fail(400, '报表格式无效');
  return { from, to, funding, format };
}

function positiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function reconciliationRow(row) {
  const paid = row.state === 'approved';
  const coinAmount = positiveInteger(row.amount);
  const centsPerCoin = positiveInteger(row.cents_per_coin);
  const quotedCents = coinAmount && centsPerCoin ? positiveInteger(coinAmount * centsPerCoin) : null;
  const paidCents = positiveInteger(row.amount_paid_cents);
  const fundingSource = fundingSources.includes(row.funding_source) ? row.funding_source : null;
  const offlinePaidOn = paid && isDate(row.offline_paid_on) ? row.offline_paid_on : null;
  const requestedOn = recordedDay(row.created_at);
  const reportOn = paid ? offlinePaidOn || recordedDay(row.resolved_at) : requestedOn;
  const dateBasis = !reportOn ? 'unavailable' : !paid ? 'requested' : offlinePaidOn ? 'offline_paid' : 'recorded';
  const issues = [];
  if (!reportOn) issues.push('missing_date');
  else if (dateBasis === 'recorded') issues.push('legacy_date');
  if (!quotedCents) issues.push('quote_missing');
  if (paid) {
    if (!paidCents) issues.push('missing_payment');
    else if (quotedCents && paidCents !== quotedCents) issues.push('payment_quote_mismatch');
    if (!fundingSource) issues.push(row.funding_source?.trim() ? 'funding_unrecognized' : 'funding_missing');
    if (!row.ledger_id) issues.push('ledger_missing');
    else {
      if (row.ledger_user_id !== row.user_id) issues.push('ledger_owner_mismatch');
      if (coinAmount === null || row.ledger_delta !== -coinAmount) issues.push('ledger_amount_mismatch');
    }
  } else {
    if (row.ledger_id) issues.push('unexpected_ledger');
    if (paidCents) issues.push('unexpected_payment');
  }
  return {
    scopeOn: reportOn || requestedOn,
    value: {
      id: row.id, state: row.state, studentName: row.student_name,
      processorName: row.processor_name, coinAmount, centsPerCoin, quotedCents, paidCents,
      fundingSource,
      offlinePaidOn, offlineReference: row.offline_reference, reportOn, dateBasis,
      createdAt: row.created_at, resolvedAt: row.resolved_at,
      ledgerDelta: Number.isSafeInteger(row.ledger_delta) ? row.ledger_delta : null, issues
    }
  };
}

function add(target, field, value, fail) {
  const total = target[field] + (value ?? 0);
  if (!Number.isSafeInteger(total)) fail(409, '对账合计超过整数金额可表示范围');
  target[field] = total;
}

function buildReport(ctx, filters) {
  const { db, fail } = ctx;
  const summary = {
    paidCount: 0, paidCoins: 0, paidCents: 0, legacyDatedCount: 0, issueCount: 0,
    pending: { count: 0, coins: 0, quotedCents: 0 }, processing: { count: 0, coins: 0, quotedCents: 0 }
  };
  const funding = new Map([...fundingSources, null].map(fundingSource => [
    fundingSource, { fundingSource, paidCount: 0, paidCoins: 0, paidCents: 0 }
  ]));
  const statements = db.prepare(`
    SELECT r.id,r.user_id,r.state,r.amount,r.cents_per_coin,r.amount_paid_cents,r.funding_source,
      r.created_at,r.resolved_at,r.offline_paid_on,r.offline_reference,
      u.name AS student_name,COALESCE(settler.name,processor.name) AS processor_name,
      l.id AS ledger_id,l.delta AS ledger_delta,l.user_id AS ledger_user_id
    FROM community_awards_requests r JOIN users u ON u.id=r.user_id
    LEFT JOIN users settler ON settler.id=r.admin_id LEFT JOIN users processor ON processor.id=r.processing_admin_id
    LEFT JOIN community_ledger l ON l.reference='request:' || r.id
    WHERE r.kind='redeem'
  `);
  const result = [];
  for (const row of statements.iterate()) {
    const { scopeOn, value } = reconciliationRow(row);
    if (scopeOn && (scopeOn < filters.from || scopeOn > filters.to)) continue;
    if (filters.funding !== 'all' && (value.fundingSource ?? 'unspecified') !== filters.funding) continue;
    const outstanding = activeStates.includes(value.state);
    if (value.state !== 'approved' && !outstanding && !row.ledger_id && !value.paidCents) continue;
    result.push(value);
    if (value.issues.length) summary.issueCount++;
    if (value.dateBasis === 'recorded') summary.legacyDatedCount++;
    if (value.state === 'approved' && value.reportOn && value.paidCents) {
      const bucket = funding.get(value.fundingSource);
      for (const collection of [summary, bucket]) {
        collection.paidCount++;
        add(collection, 'paidCoins', value.coinAmount, fail);
        add(collection, 'paidCents', value.paidCents, fail);
      }
    } else if (outstanding && value.reportOn) {
      const bucket = summary[value.state];
      bucket.count++;
      add(bucket, 'coins', value.coinAmount, fail);
      add(bucket, 'quotedCents', value.quotedCents, fail);
    }
  }
  result.sort((a, b) => (b.reportOn || '').localeCompare(a.reportOn || '') ||
    String(b.createdAt).localeCompare(String(a.createdAt)) || a.id.localeCompare(b.id));
  return { filters, summary, funding: [...funding.values()], rows: result };
}

function reportCsv(ctx, report) {
  const header = [
    '申请编号', '申请人', '状态', '经费来源', '对账日期', '日期口径', '线下实付日期', '申请时间', '登记时间',
    '通关币数', '锁定单价（分/币）', '报价（分）', '实付（分）', '账本变化（币）', '处理人', '线下凭证编号', '待核对事项'
  ];
  const rows = report.rows.map(item => [
    item.id, item.studentName, stateNames[item.state] || item.state, item.fundingSource || '未注明',
    item.reportOn, dateNames[item.dateBasis], item.offlinePaidOn, item.createdAt, item.resolvedAt,
    item.coinAmount, item.centsPerCoin, item.quotedCents, item.paidCents, item.ledgerDelta, item.processorName,
    item.offlineReference, item.issues.map(issue => issueNames[issue]).join('；')
  ]);
  const { from, to } = report.filters;
  return writeCsv(ctx, 'buyback-' + from + '-' + to + '.csv', [header, ...rows]);
}
export function readWalletReport(ctx) {
  const { format, ...filters } = filterFor(ctx);
  const report = buildReport(ctx, filters);
  if (format === 'csv') return reportCsv(ctx, report);
  if (ctx.method === 'HEAD' && ctx.res) {
    ctx.res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' });
    return ctx.res.end();
  }
  return ctx.json(report);
}

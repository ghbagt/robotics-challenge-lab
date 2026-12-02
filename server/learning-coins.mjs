export const registrationCoins = 200;
export const exchangeCentsPerCoin = 100;

export function initLearningCoins(db) {
  db.exec('CREATE TABLE IF NOT EXISTS learning_coin_exchange (request_id TEXT PRIMARY KEY REFERENCES community_awards_requests(id))');
}

export function registerCoinExchange(db, requestId) {
  db.prepare('INSERT INTO learning_coin_exchange(request_id) VALUES(?)').run(requestId);
}

export function circulatedCoins(db, userId) {
  const rows = db.prepare([
    'SELECT l.reference,l.delta,c.request_id AS exchangeId FROM community_ledger l',
    "LEFT JOIN learning_coin_exchange c ON l.reference='request:' || c.request_id",
    'WHERE l.user_id=? ORDER BY l.rowid'
  ].join(' ')).iterate(userId);
  const held = new Map();
  let balance = 0;
  let eligible = 0;
  for (const {reference, delta, exchangeId} of rows) {
    const [kind, id] = reference.split(':', 2);
    if (kind === 'bounty-pay') eligible += delta;
    else if (kind === 'bounty-refund') {
      eligible += Math.min(delta, held.get(id) ?? 0);
      held.delete(id);
    } else if (delta < 0) {
      // Spend ordinary coins first. Redemption always consumes already-circulated coins.
      const spent = Math.min(eligible, exchangeId ? -delta : Math.max(0, -delta - (balance - eligible)));
      eligible -= spent;
      if (kind === 'bounty-hold') held.set(id, spent);
    }
    balance += delta;
  }
  const reserved = db.prepare(
    "SELECT coalesce(sum(r.amount),0) AS amount FROM community_awards_requests r JOIN learning_coin_exchange c ON c.request_id=r.id WHERE r.user_id=? AND r.state IN ('pending','processing')"
  ).get(userId).amount;
  return Math.max(0, eligible - reserved);
}

export function learningCoinExchangeQueue(db) {
  return db.prepare([
    'SELECT r.id,r.amount,r.cents_per_coin AS centsPerCoin,r.state,r.details,r.processing_admin_id AS processorId,',
    'r.created_at AS createdAt,u.name,coalesce(p.name,\'\') AS processor',
    'FROM community_awards_requests r JOIN users u ON u.id=r.user_id LEFT JOIN users p ON p.id=r.processing_admin_id',
    "WHERE r.kind='redeem' AND r.state IN ('pending','processing') ORDER BY r.created_at,r.id"
  ].join(' ')).all();
}

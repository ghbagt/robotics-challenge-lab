import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { currentUser } from '../server/auth.mjs';
import { handleCommunity, grantRegistration, initCommunity } from '../server/community.mjs';
import { fail } from '../server/http.mjs';
import { countForumExperiences } from '../server/forum-experiences.mjs';

const accounts = {
  asker: 'asker-test@whu.edu.cn',
  writer: 'writer-test@whu.edu.cn',
  assigned: 'assigned-test@whu.edu.cn',
};

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, student_id TEXT, college TEXT, role TEXT, verified_at TEXT);
    CREATE TABLE sessions (digest TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), expires_at INTEGER);`);
  initCommunity(db);
  const at = new Date().toISOString();
  const cookies = {};
  for (const [id, email] of Object.entries(accounts)) {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)').run(id, email, id, 'TEST-' + id, '测试学院', 'student', at);
    const token = randomBytes(32).toString('hex');
    const digest = createHash('sha256').update(token).digest('hex');
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest, id, Date.now() + 60_000);
    cookies[id] = 'lab_session=' + token;
    grantRegistration(db, id);
  }
  const config = { adminEmails: [], teacherEmails: [] };

  function writerRole(role) {
    config.adminEmails = role === 'admin' ? [accounts.writer] : [];
    db.prepare('UPDATE users SET role=? WHERE id=?').run(role, 'writer');
  }

  async function request(id, path, body) {
    const url = new URL(path, 'http://localhost');
    const user = currentUser({ headers: { cookie: cookies[id] } }, db, config, true);
    let response;
    const ctx = {
      db, user, url, path: url.pathname, method: body ? 'POST' : 'GET', catalog: { tracks: [], mentors: [] }, settings: {},
      body: async () => body, needUser: () => user, fail, json: (data, status = 200) => { response = { data, status }; },
      needAdmin: () => { if (user.role !== 'admin') fail(403, '需要管理员权限'); return user; },
    };
    assert.equal(await handleCommunity(ctx), true);
    return response.data;
  }

  const discussion = async (id, path) => (await request(id, '/api/community')).questions.find(item => item.id === path.split('/').at(-1));
  const ask = async (bounty, extras = {}) => {
    const question = await request('asker', '/api/community/questions', {
      title: '配置问题', details: '请给出独立核验的步骤', bounty, ...extras,
    });
    return '/api/community/questions/' + question.id;
  };
  const balance = async id => (await request(id, '/api/wallet')).balance;
  return { db, writerRole, request, discussion, ask, balance };
}

test('an effective experience requires its accepted answer and preserves audited decisions across stale admin forms', async t => {
  const { db, writerRole, request, discussion, ask } = fixture(t);
  const question = await ask(0);
  const id = question.split('/').at(-1);
  const endpoint = '/api/admin/forum/' + id;
  writerRole('admin');
  await assert.rejects(request('asker',endpoint,{ effective:true, expectedDecisionId:null }),{ status:403 });
  await assert.rejects(request('writer',endpoint,{ effective:true, expectedDecisionId:null }),{ status:409 });
  await request('assigned',question+'/answers',{ details:'使用两种速度对照，保存停车前后的日志。' });
  const answerId = (await discussion('asker',question)).answers[0].id;
  await request('asker',question+'/accept',{ answerId });
  const first = await request('writer',endpoint,{ effective:true, expectedDecisionId:null, note:'后台核对过日志步骤' });
  assert.deepEqual({ answerId:first.decision.answerId, prior:first.decision.priorEffective, effective:first.decision.effective, actor:first.decision.actorName },
    { answerId, prior:false, effective:true, actor:'writer' });
  assert.equal(countForumExperiences(db),1);
  for (const malformed of [{}, {effective:'false'}, {effective:true, expectedDecisionId:'bad'}, {effective:true, note:1}]) {
    await assert.rejects(request('writer',endpoint,malformed),{ status:400 });
  }
  await assert.rejects(request('writer',endpoint,{ effective:false, expectedDecisionId:null }),{ status:409 });
  await assert.rejects(request('writer',endpoint,{ effective:false }),{ status:409 });
  assert.equal((await request('writer',endpoint,{ effective:true })).changed,false);
  assert.equal(countForumExperiences(db),1);
  const visible = await discussion('asker',question);
  assert.equal(visible.effective,true);
  assert.equal(Object.hasOwn(visible,'decisionHistory'),false);
  assert.doesNotMatch(JSON.stringify(visible),/后台核对|writer.*actorName/);
  const next = await request('writer',endpoint,{ effective:false, expectedDecisionId:first.decision.id, note:'已由更完整的实训步骤替代' });
  assert.equal(next.decision.priorEffective,true);
  assert.equal(countForumExperiences(db),0);
  assert.equal((await discussion('asker',question)).effective,false);
  const admin = await request('writer','/api/admin?section=community');
  assert.deepEqual(admin.questions.find(row=>row.id===id).decisionHistory.map(row=>[row.effective,row.answerId,row.note]),
    [[false,answerId,'已由更完整的实训步骤替代'],[true,answerId,'后台核对过日志步骤']]);
  assert.equal((await request('writer',endpoint,{ effective:false, expectedDecisionId:next.decision.id })).changed,false);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM forum_experience_decisions').get().count,2);
});

test('valid prehistory recognition is visible, and orphaned accepted answer references cannot inflate the count', async t => {
  const { db, writerRole, request, discussion, ask } = fixture(t);
  const valid = await ask(0);
  const invalid = await ask(0);
  const validId = valid.split('/').at(-1);
  const invalidId = invalid.split('/').at(-1);
  await request('assigned',valid+'/answers',{ details:'保存模拟场地和期望速度。' });
  const answerId = (await discussion('asker',valid)).answers[0].id;
  await request('asker',valid+'/accept',{ answerId });
  db.prepare('UPDATE community_questions SET effective=1 WHERE id=?').run(validId);
  db.prepare("UPDATE community_questions SET effective=1,status='answered',answer_id=? WHERE id=?").run(answerId,invalidId);
  assert.equal(countForumExperiences(db),1);
  assert.equal((await discussion('asker',valid)).effective,true);
  assert.equal((await discussion('asker',invalid)).effective,false);
  writerRole('admin');
  const view = await request('writer','/api/admin?section=community');
  const previous = view.questions.find(row=>row.id===validId);
  assert.equal(previous.effective,1);
  assert.deepEqual(previous.decisionHistory,[]);
  const orphan = view.questions.find(row=>row.id===invalidId);
  assert.equal(orphan.acceptedAnswerId,null);
  assert.equal(orphan.recordedEffective,1);
  await assert.rejects(request('writer','/api/admin/forum/'+invalidId,{ effective:true }),{ status:409 });
  await request('writer','/api/admin/forum/'+validId,{ effective:false });
  assert.equal(countForumExperiences(db),0);
});

test('forum acceptance honours the authenticated role when each answer was posted', async t => {
  const { writerRole, request, discussion, ask, balance } = fixture(t);
  const studentPath = await ask(3);
  assert.deepEqual((await discussion('asker', studentPath)).settlement, { state: 'held', amount: 3 });
  const heldWallet = await request('asker', '/api/wallet');
  assert.equal(heldWallet.balance, 197);
  assert.equal(heldWallet.ledgerBalance, 197);
  assert.equal(heldWallet.heldBounty, 3);
  assert.equal(heldWallet.ledger[0].kind, 'forum');
  assert.equal(heldWallet.ledger[0].balanceAfter, 197);
  await request('writer', studentPath + '/answers', { details: '学生答疑', freeAdminAnswer: true });
  assert.equal((await discussion('asker', studentPath)).answers[0].staff, false);

  writerRole('admin');
  const restricted = await ask(4, { assigneeEmail: accounts.assigned, shareEmail: true });
  await request('writer', restricted + '/answers', { details: '管理员答疑', freeAdminAnswer: false, shareEmail: true });
  let adminAnswer = (await discussion('asker', restricted)).answers[0];
  assert.equal(adminAnswer.staff, true);
  assert.equal(adminAnswer.contact, undefined);
  assert.equal((await discussion('writer', restricted)).contact, undefined);

  const studentAnswer = (await discussion('asker', studentPath)).answers[0];
  assert.equal(studentAnswer.staff, false);
  await request('asker', studentPath + '/accept', { answerId: studentAnswer.id });
  assert.equal(await balance('writer'), 203);
  const paid = (await discussion('writer', studentPath)).settlement;
  assert.equal(paid.state, 'paid');
  assert.equal(paid.amount, 3);
  assert.ok(Number.isFinite(Date.parse(paid.settledAt)));

  writerRole('student');
  await assert.rejects(request('writer', restricted + '/answers', { details: '此会话已经降权' }), { status: 403 });
  adminAnswer = (await discussion('asker', restricted)).answers[0];
  assert.equal(adminAnswer.staff, true);
  await request('asker', restricted + '/accept', { answerId: adminAnswer.id });
  assert.equal(await balance('asker'), 197);
  const refunded = (await discussion('asker', restricted)).settlement;
  assert.equal(refunded.state, 'refunded');
  assert.equal(refunded.amount, 4);
  assert.equal(refunded.reason, 'free_admin');
  assert.equal((await request('asker', '/api/wallet')).heldBounty, 0);
  assert.equal(await balance('writer'), 203);
  assert.equal((await discussion('asker', restricted)).answers[0].contact, accounts.writer);
  assert.equal((await discussion('writer', restricted)).contact, accounts.asker);
  assert.equal((await discussion('assigned', restricted)).answers[0].contact, undefined);
});

test('closing a forum question releases only its escrow and verifies the refund ledger', async t => {
  const { db, request, discussion, ask } = fixture(t);
  const question = await ask(4);
  const noBounty = await ask(0);
  assert.deepEqual((await discussion('asker', noBounty)).settlement, { state: 'none', amount: 0 });
  await request('asker', question + '/close', {});
  const closed = (await discussion('writer', question)).settlement;
  assert.equal(closed.state, 'refunded');
  assert.equal(closed.reason, 'closed');
  assert.equal(closed.amount, 4);
  const wallet = await request('asker', '/api/wallet');
  assert.equal(wallet.balance, 200);
  assert.equal(wallet.heldBounty, 0);
  assert.deepEqual(wallet.ledger.map(entry => entry.balanceAfter), [200, 196, 200]);
  const id = question.split('/').at(-1);
  db.prepare('DELETE FROM community_ledger WHERE reference=?').run('bounty-refund:' + id);
  assert.deepEqual((await discussion('asker', question)).settlement, { state: 'unverified', amount: 4 });
});

test('legacy forum answers retain the recorded administrator policy when migrated', async t => {
  const { db, writerRole, request, discussion, ask, balance } = fixture(t);
  const question = await ask(4);
  const questionId = question.split('/').at(-1);
  db.exec('ALTER TABLE community_answers DROP COLUMN free_admin_answer');
  const saveLegacy = db.prepare('INSERT INTO community_answers VALUES(?,?,?,?,?,?)');
  writerRole('admin');
  saveLegacy.run('legacy-admin', questionId, 'writer', '旧版管理员答疑', 0, new Date().toISOString());
  saveLegacy.run('legacy-student', questionId, 'assigned', '旧版学生答疑', 0, new Date().toISOString());
  initCommunity(db);
  writerRole('student');
  initCommunity(db);
  const migrated = (await discussion('asker', question)).answers;
  assert.equal(migrated.find(item => item.id === 'legacy-admin').staff, true);
  assert.equal(migrated.find(item => item.id === 'legacy-student').staff, false);
  await request('asker', question + '/accept', { answerId: 'legacy-admin' });
  assert.equal(await balance('asker'), 200);
  assert.equal(await balance('writer'), 200);
});

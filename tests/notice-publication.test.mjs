import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { noticePublicationDate } from '../public/notice-date.js';
import { handleCommunity, initCommunity, mergeCatalog } from '../server/community.mjs';
import { fail } from '../server/http.mjs';
import { readNoticeHistory } from '../server/notice-history.mjs';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL)');
  initCommunity(db);
  const catalog = { notices: [{ id: 'safety', title: '安全公告' }, { id: 'rules', title: '参赛规程' }] };
  const visible = () => mergeCatalog(db, catalog).notices;
  const save = async (id, published, fields = {}) => {
    const url = new URL('/api/admin/notices', 'http://localhost');
    const stored = db.prepare("SELECT value FROM community_entry WHERE kind='notice' AND id=?").get(id);
    const expectedRevision = stored ? JSON.parse(stored.value).revision ?? null : null;
    const payload = { id, title: '隔离公告 ' + id, summary: '合成训练通知', type: 'contest', published, expectedRevision, ...fields };
    let saved;
    assert.equal(await handleCommunity({
      db, catalog: mergeCatalog(db, catalog), url, path: url.pathname, method: 'POST',
      fail, needAdmin: () => ({ id: 'admin', role: 'admin', name:'合成通知管理员' }), body: async () => payload,
      json: (item, status) => { assert.equal(status, 201); saved = item; },
    }), true);
    return saved;
  };
  function seedLegacy(id, date) {
    db.prepare("INSERT INTO community_entry VALUES('notice',?,?)")
      .run(id, JSON.stringify({ id, title: '旧公告', published: true, date }));
  }
  return { visible, save, seedLegacy, history: () => readNoticeHistory(db) };
}

test('notices use genuine publishing chronology, preserve edits and refresh dates when republished', async t => {
  const { visible, save } = fixture(t);
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T15:45:00.000Z') });
  const ids = () => visible().map(item => item.id);
  const draft = await save('call-one', false);
  assert.equal(draft.publishedAt, undefined);
  assert.deepEqual(ids(), ['safety', 'rules']);

  t.mock.timers.setTime(Date.parse('2026-12-01T15:55:00.000Z'));
  const first = await save('call-one', true, { publishedAt: '2070-01-01T00:00:00.000Z' });
  assert.equal(first.publishedAt, '2026-12-01T15:55:00.000Z');
  assert.equal(first.date, '2026-12-01');
  assert.equal(first.createdAt, draft.createdAt);

  t.mock.timers.setTime(Date.parse('2026-12-01T16:07:00.000Z'));
  const newest = await save('call-two', true);
  assert.equal(newest.date, '2026-12-02');
  assert.deepEqual(noticePublicationDate(newest, true), { value: newest.publishedAt, label: '2026年12月2日 00:07' });
  assert.deepEqual(ids(), ['call-two', 'call-one', 'safety', 'rules']);

  t.mock.timers.setTime(Date.parse('2026-12-02T00:09:00.000Z'));
  const edited = await save('call-one', true, { title: '仅修改标题' });
  assert.equal(edited.publishedAt, first.publishedAt);
  assert.equal(edited.correctedAt, '2026-12-02T00:09:00.000Z');
  assert.equal(edited.date, first.date);
  assert.equal(edited.updatedAt, '2026-12-02T00:09:00.000Z');
  assert.deepEqual(ids(), ['call-two', 'call-one', 'safety', 'rules']);

  const withdrawn = await save('call-one', false);
  assert.equal(withdrawn.publishedAt, first.publishedAt);
  assert.deepEqual(ids(), ['call-two', 'safety', 'rules']);
  t.mock.timers.setTime(Date.parse('2026-12-02T01:15:00.000Z'));
  const republished = await save('call-one', true);
  assert.equal(republished.publishedAt, '2026-12-02T01:15:00.000Z');
  assert.equal(republished.correctedAt, null);
  assert.equal(republished.date, '2026-12-02');
  assert.deepEqual(ids(), ['call-one', 'call-two', 'safety', 'rules']);
});

test('legacy notice dates and insertion order remain meaningful without inventing publication times', async t => {
  const { visible, save, seedLegacy, history } = fixture(t);
  seedLegacy('legacy-first', '2026-05-31');
  seedLegacy('legacy-next', '2026-05-31');
  seedLegacy('legacy-older', '2025-04-01');
  const expected = ['legacy-next', 'legacy-first', 'legacy-older', 'safety', 'rules'];
  assert.deepEqual(visible().map(item => item.id), expected);
  assert.deepEqual(noticePublicationDate(visible()[0], true), { value: '2026-05-31', label: '2026-05-31' });
  const legacyEdit = await save('legacy-first', true);
  const staticEdit = await save('rules', true);
  assert.equal(legacyEdit.publishedAt, undefined);
  assert.equal(staticEdit.publishedAt, undefined);
  assert.equal(staticEdit.createdAt, undefined);
  assert.equal(noticePublicationDate(staticEdit), null);
  assert.deepEqual(visible().map(item => item.id), expected);
  const baseline = history()['legacy-first'][1];
  assert.equal(baseline.action,'previous');
  assert.equal(baseline.actorName,null);
  assert.equal(baseline.snapshot.title,'旧公告');
  assert.equal(baseline.snapshot.date,'2026-05-31');
});

test('contest source corrections preserve prior editions and reject overwrites from old forms', async t => {
  const { visible, save, history } = fixture(t);
  const id='contest-rule-update';
  const source = { url:'https://example.test/rules-v1', sourceName:'合成组委会', sourceVersion:'2026 v1', sourceDate:'2026-02-28' };
  await assert.rejects(save(id,true,{ ...source, sourceDate:'2026-02-31' }),{ status:400 });
  await assert.rejects(save(id,true,{ ...source, url:'https://synthetic:fixture@example.test/rules' }),{ status:400 });
  const first = await save(id,true,{ ...source, expectedRevision:undefined });
  const supplement = { ...source, url:'https://example.test/rules-v2', sourceVersion:'2026 v2', sourceDate:'2026-03-01', summary:'现场坐标已更正' };
  const current = await save(id,true,{ ...supplement, expectedRevision:first.revision });
  assert.equal(current.publishedAt,first.publishedAt);
  assert.match(current.correctedAt,/^\d{4}-/);
  assert.notEqual(current.revision,first.revision);
  for (const expectedRevision of [undefined,null,first.revision]) {
    await assert.rejects(save(id,true,{ ...source, expectedRevision }),{ status:409 });
  }
  const noChange = await save(id,true,{ summary:supplement.summary, expectedRevision:undefined });
  assert.equal(noChange.revision,current.revision);
  assert.equal(visible().find(item=>item.id===id).url,supplement.url);
  assert.equal(visible().find(item=>item.id===id).sourceVersion,'2026 v2');
  assert.deepEqual(history()[id].map(row=>[row.action,row.snapshot.url,row.snapshot.sourceDate,row.actorName]),[
    ['correct',supplement.url,supplement.sourceDate,'合成通知管理员'],['publish',source.url,source.sourceDate,'合成通知管理员']
  ]);
  await save(id,false,{ summary:'仅后台撤回后保存草稿', expectedRevision:current.revision });
  assert.equal(visible().some(item=>item.id===id),false);
  assert.deepEqual(history()[id].map(row=>row.action),['withdraw','correct','publish']);
});

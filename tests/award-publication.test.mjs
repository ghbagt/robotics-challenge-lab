import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleCommunity, initCommunity, mergeCatalog } from '../server/community.mjs';
import { fail } from '../server/http.mjs';

const builtIn = {
  id: 'built-in-award', title: '内置成果', year: 2020, competition: '测试样例赛事',
  level: '校级', team: '示例队伍', work: '示例作品', source: '验证数据'
};
const catalog = { tracks: [], lessons: [], notices: [], mentors: [], devices: [], awards: [builtIn] };
const administrator = { id: 'admin', role: 'admin', name: '赛事录入员' };

function fixture(t, source = catalog) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL)');
  db.prepare('INSERT INTO users VALUES(?,?)').run(administrator.id, administrator.name);
  initCommunity(db);
  async function request(path, body, user = administrator) {
    const url = new URL(path, 'http://localhost');
    let response;
    const ctx = {
      db, catalog: mergeCatalog(db, source), settings: {}, url, path: url.pathname, method: body ? 'POST' : 'GET',
      body: async () => body, fail,
      needAdmin: () => { if (user.role !== 'admin') fail(403, '需要管理员权限'); return user; },
      json: (data, status = 200) => { response = { data, status }; }
    };
    assert.equal(await handleCommunity(ctx), true);
    return response;
  }
  return { db, request };
}

test('competition awards support draft, explicit publication, source validation and admin-only editing', async (t) => {
  const { db, request } = fixture(t);
  const draft = { title: '待补佐证的成果', year: 2024, published: false };
  await assert.rejects(request('/api/admin/awards', draft, { role: 'teacher' }), { status: 403 });
  const saved = await request('/api/admin/awards', draft);
  assert.equal(saved.status, 201);
  assert.deepEqual(mergeCatalog(db, catalog).awards, [builtIn]);
  const adminView = (await request('/api/admin?section=publish')).data;
  assert.equal(adminView.awards.find(item => item.id === saved.data.id).published, false);
  assert.equal(adminView.awardChanges[saved.data.id].actor, administrator.name);
  assert.equal(adminView.awardChanges[saved.data.id].action, 'draft');

  const result = {
    ...draft, id: saved.data.id, competition: '竞赛名称', level: '二等奖', team: '学生队伍',
    work: '团队作品', published: true
  };
  await assert.rejects(request('/api/admin/awards', result), { status: 400 });
  await assert.rejects(request('/api/admin/awards', { ...result, sourceUrl: 'http://example.test/report' }), { status: 400 });
  await assert.rejects(request('/api/admin/awards', { ...result, sourceUrl: 'https://user:password@example.test/report' }), { status: 400 });
  await assert.rejects(request('/api/admin/awards', { ...result, organizerUrl: 'http://example.test/awards' }), { status: 400 });
  const published = await request('/api/admin/awards', { ...result, sourceUrl: 'https://example.test/report', organizerUrl: 'https://example.test/awards' });
  assert.equal(published.status, 200);
  const publicAwards = mergeCatalog(db, catalog).awards;
  assert.deepEqual(publicAwards.map(item => item.id), [saved.data.id, builtIn.id]);
  assert.equal(publicAwards[0].sourceUrl, 'https://example.test/report');
  assert.equal(publicAwards[0].organizerUrl, 'https://example.test/awards');
  assert.equal('actor' in publicAwards[0], false);

  await request('/api/admin/awards', { ...result, published: false });
  assert.deepEqual(mergeCatalog(db, catalog).awards, [builtIn]);
  const log = db.prepare('SELECT action,snapshot FROM community_award_history WHERE award_id=? ORDER BY rowid').all(saved.data.id);
  assert.deepEqual(log.map(item => item.action), ['draft', 'published', 'unpublished']);
  assert.equal(JSON.parse(log[1].snapshot).work, result.work);
  assert.equal(JSON.parse(log[2].snapshot).organizerUrl, 'https://example.test/awards');
});

test('editing an existing competition award overlays the built-in record and retains new drafts', async (t) => {
  const { db, request } = fixture(t);
  const update = { ...builtIn, title: '更正后的成果标题', published: true };
  await request('/api/admin/awards', update);
  assert.equal(mergeCatalog(db, catalog).awards[0].title, update.title);
  assert.equal(catalog.awards[0].title, '内置成果');
  await request('/api/admin/awards', { ...update, published: false });
  assert.deepEqual(mergeCatalog(db, catalog).awards, []);
  assert.equal((await request('/api/admin?section=publish')).data.awards[0].id, builtIn.id);
  await assert.rejects(request('/api/admin/awards', { ...update, id: 'not-a-real-record' }), { status: 404 });
});

test('public organizer scope can qualify a source without changing the locally documented result', async t => {
  const { db, request } = fixture(t);
  const { id, ...record } = builtIn;
  const award = { ...record, source: '学院新闻稿记载队伍名次', organizerScope: '组委会公示可核对奖项等级', published: true };
  await assert.rejects(request('/api/admin/awards', award), { status: 400 });
  const organizerUrl = 'https://example.test/official-result';
  const created = (await request('/api/admin/awards', { ...award, organizerUrl })).data;
  assert.equal(created.organizerScope, award.organizerScope);
  assert.equal(created.source, award.source);

  const { organizerScope, ...oldClient } = created;
  await request('/api/admin/awards', { ...oldClient, title: '更正展示标题' });
  const visible = () => mergeCatalog(db, catalog).awards.find(item => item.id === created.id);
  assert.equal(visible().organizerScope, organizerScope);
  assert.equal(visible().organizerUrl, organizerUrl);

  await request('/api/admin/awards', { ...oldClient, organizerUrl: '' });
  assert.equal(visible().organizerScope, undefined);
  assert.equal(visible().source, award.source);
});

test('an organizer scope is associated only with its current document and omitted updates mask catalog inheritance', async t => {
  const oldUrl = 'https://example.test/organizer-v1';
  const newUrl = 'https://example.test/organizer-v2';
  const scope = '组委会公示只可核对奖项等级';
  const seeded = { ...builtIn, organizerUrl:oldUrl, organizerScope:scope };
  const source = { ...catalog, awards:[seeded] };
  const { db, request } = fixture(t, source);
  const endpoint = '/api/admin/awards';
  const visible = () => mergeCatalog(db,source).awards[0];
  const draft = { ...seeded, published:true, organizerUrl:newUrl };
  await assert.rejects(request(endpoint,draft),{ status:409 });
  assert.equal(visible().organizerUrl,oldUrl);
  await assert.rejects(request(endpoint,{ ...draft, organizerScopeFor:oldUrl }),{ status:400 });
  await request(endpoint,{ ...draft, organizerScopeFor:newUrl });
  assert.equal(visible().organizerUrl,newUrl);
  assert.equal(visible().organizerScope,scope);
  const { organizerScope, ...legacyPatch } = draft;
  await request(endpoint,{ ...legacyPatch, organizerUrl:'https://example.test/organizer-v3' });
  assert.equal(visible().organizerScope,undefined);
  await request(endpoint,{ ...legacyPatch, organizerUrl:'https://example.test/organizer-v3',title:'源链接更新后的标题' });
  assert.equal(visible().organizerScope,undefined);
  const snapshots = db.prepare('SELECT snapshot FROM community_award_history WHERE award_id=? ORDER BY rowid').all(seeded.id)
    .map(({ snapshot }) => JSON.parse(snapshot));
  assert.equal(snapshots[0].organizerScope,scope);
  assert.equal(snapshots[2].organizerScope,'');
});

test('a curated photo appears only on the matching event, award year and team', async t => {
  const photo = { src:'/assets/test-competition.jpg', alt:'示例获奖现场', credit:'示例供图', width:600, height:400,
    scope:{ year:builtIn.year,competition:builtIn.competition,team:builtIn.team } };
  const source = { ...catalog, awards:[{ ...builtIn, photo }] };
  const { db, request } = fixture(t, source);
  const current = () => mergeCatalog(db,source).awards[0];
  const edit = updates => request('/api/admin/awards',{ ...builtIn, published:true, ...updates });
  assert.deepEqual(current().photo,photo);
  await edit({ title:'仅更正展示标题',photo:{ src:'https://example.test/injected.png' } });
  assert.deepEqual(current().photo,photo);
  for (const identity of [{ year:2022 },{ competition:'其他赛事' },{ team:'其他队伍' }]) {
    await edit(identity);
    assert.equal(current().photo,undefined);
  }
  await edit({});
  assert.deepEqual(current().photo,photo);
});

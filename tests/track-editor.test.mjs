import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { renderTraining } from '../public/training.js';
import { handleCommunity, initCommunity, mergeCatalog } from '../server/community.mjs';
import { fail } from '../server/http.mjs';
import { requiredRouteLessons, scopedHardwareModels } from '../server/learning-paths.mjs';

const alpha = {
  id: 'route-alpha', title: '赛道甲', category: '竞赛赛道', description: '专项练习', hardware: '小派和扩展附件', software: 'ROS',
  lessons: ['hardware-video', 'second', 'first'], requiredLessons: ['second', 'hardware-video'],
  prerequisites: ['preflight', 'safety'], model: 'Mini Pi+', models: ['Mini Pi+'], teamEligible: true,
};
const legacy = { ...alpha, id: 'route-legacy', title: '旧设备通用路线', model: '', models: [], teamEligible: false };
const catalog = {
  tracks: [alpha, legacy], mentors: [], awards: [], notices: [],
  lessons: ['hardware-video', 'first', 'second', 'safety', 'preflight'].map(id => ({ id, title: id })),
  devices: [{ model: 'Mini Pi+' }, { model: 'ROSMan' }],
};

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL)');
  initCommunity(db);
  const request = async (path, body) => {
    const url = new URL(path, 'http://localhost');
    let result;
    const ctx = {
      db, catalog: mergeCatalog(db, catalog), settings: {}, url, path: url.pathname,
      method: body ? 'POST' : 'GET', fail, body: async () => body,
      needAdmin: () => ({ id: 'admin', role: 'admin' }),
      json: (data, status = 200) => { result = { data, status }; },
    };
    assert.equal(await handleCommunity(ctx), true);
    return result;
  };
  return {
    save: payload => request('/api/admin/tracks', payload).then(result => result.data),
    publishPanel: () => request('/api/admin?section=publish').then(result => result.data),
    current: id => mergeCatalog(db, catalog).tracks.find(track => track.id === id),
  };
}

test('metadata edits preserve ordered route lessons, required lessons, prerequisites and publication', async t => {
  const { save, current, publishPanel } = fixture(t);
  const edited = await save({ id: alpha.id, title: '赛道甲更新' });
  assert.deepEqual(edited.lessons, alpha.lessons);
  assert.deepEqual(edited.requiredLessons, alpha.requiredLessons);
  assert.deepEqual(edited.prerequisites, alpha.prerequisites);
  assert.deepEqual(edited.models, alpha.models);
  assert.equal(edited.published, true);
  assert.equal(edited.teamEligible, true);

  await save({ id: alpha.id, lessons: ['first', 'second', 'hardware-video'], prerequisites: ['safety', 'preflight', 'safety'] });
  const reordered = current(alpha.id);
  assert.deepEqual(reordered.lessons, ['first', 'second', 'hardware-video']);
  assert.deepEqual(reordered.prerequisites, ['safety', 'preflight']);
  assert.deepEqual(reordered.requiredLessons, alpha.requiredLessons);
  assert.deepEqual(requiredRouteLessons(reordered), ['safety', 'second', 'hardware-video', 'preflight']);
  assert.deepEqual((await publishPanel()).trackModels.sort(), ['Mini Pi+', 'ROSMan'].sort());
  await assert.rejects(save({ id: alpha.id, lessons: ['first', 'second'] }), { status: 400, message: /必过/ });
  await assert.rejects(save({ id: alpha.id, prerequisites: ['invented'] }), { status: 400, message: /前置/ });
});

test('route hardware choices are exact and old unscoped records can remain intact', async t => {
  const { save, current } = fixture(t);
  const newRoute = { id: 'new-route', title: '新赛项', category: '竞赛赛道', description: '训练简介', hardware: '需真实设备', requirement: '通过基础赛项' };
  await assert.rejects(save({ ...newRoute, lessons: ['hardware-video'], models: [] }), { status: 400, message: /至少一种机器人机型/ });
  await assert.rejects(save({ ...newRoute, lessons: ['first'], prerequisites: ['hardware-video'], models: [] }), { status: 400 });
  await assert.rejects(save({ ...newRoute, lessons: ['hardware-video'], models: ['ROS man'] }), { status: 400, message: /已登记/ });
  await assert.rejects(save({ id: alpha.id, models: [] }), { status: 400 });
  assert.deepEqual((await save({ id: legacy.id, title: '只维护说明', models: [] })).models, []);

  const created = await save({ ...newRoute, lessons: ['hardware-video'], models: ['ROSMan', 'ROSMan'], published: true });
  assert.deepEqual(created.models, ['ROSMan']);
  assert.equal(created.model, 'ROSMan');
  assert.deepEqual(scopedHardwareModels(current(created.id)), ['ROSMan']);
});

test('contest rule confirmation requires a public HTTPS URL and an explicit version', async t => {
  const { save, current } = fixture(t);
  const rule = { id: alpha.id, rulesUrl: 'https://rules.example.test/official-v2.pdf', rulesVersion: '2026 v2', rulesStatus: 'confirmed' };
  await assert.rejects(save({ ...rule, rulesVersion: '' }), { status: 400 });
  await assert.rejects(save({ ...rule, rulesUrl: 'http://rules.example.test' }), { status: 400 });
  await assert.rejects(save({ ...rule, rulesUrl: 'https:rules.example.test' }), { status: 400 });
  await assert.rejects(save({ ...rule, rulesUrl: 'https://user@rules.example.test' }), { status: 400 });
  await save(rule);
  await save({ id: alpha.id, title: '保持已核验的两项来源' });
  assert.equal(current(alpha.id).rulesStatus, 'confirmed');
  assert.equal(current(alpha.id).ruleScope, '');
  assert.equal(current(alpha.id).rulesUrl, rule.rulesUrl);
  assert.equal(current(alpha.id).rulesVersion, rule.rulesVersion);
  await save({ id: alpha.id, rulesVersion: '2026 v3' });
  assert.equal(current(alpha.id).rulesStatus, 'unverified');
});

test('rule scope persists across unrelated edits and changes require confirmation', async t => {
  const { save, current } = fixture(t);
  await save({ id: alpha.id, rulesUrl: 'https://rules.example.test/archive.pdf', rulesVersion: '2026', rulesStatus: 'confirmed', ruleScope: 'historical' });
  await save({ id: alpha.id, title: '只改赛项名称' });
  assert.equal(current(alpha.id).ruleScope, 'historical');
  assert.equal(current(alpha.id).rulesStatus, 'confirmed');
  await assert.rejects(save({ id: alpha.id, ruleScope: 'upcoming' }), { status: 400 });
  await save({ id: alpha.id, ruleScope: 'current' });
  assert.equal(current(alpha.id).rulesStatus, 'unverified');
  await save({ id: alpha.id, rulesStatus: 'confirmed' });
  assert.equal(current(alpha.id).ruleScope, 'current');
  assert.equal(current(alpha.id).rulesStatus, 'confirmed');
});

test('learner route identifies archived rules as training references', () => {
  const snippet = (ruleScope, rulesStatus = 'confirmed') => renderTraining('training', {
    params: new URLSearchParams({ track: alpha.id }), escape: String, user: null,
    data: { catalog: { ...catalog, tracks: [{ ...alpha, rulesStatus, ruleScope, rulesUrl: 'https://rules.example.test/edition.pdf', rulesVersion: '2026' }] } },
  });
  const archive = snippet('historical');
  assert.match(archive, /<h3>历史赛规<\/h3>/);
  assert.match(archive, /供训练参考/);
  assert.match(archive, /<a href="https:\/\/rules.example.test\/edition.pdf"[^>]*>查看历史赛规/);
  assert.match(snippet('current'), /<h3>当届赛规<\/h3>/);
  assert.match(snippet(''), /查看已核对赛规/);
  assert.doesNotMatch(snippet('historical', 'unverified'), /rules\.example\.test|<h3>历史赛规<\/h3>/);
});

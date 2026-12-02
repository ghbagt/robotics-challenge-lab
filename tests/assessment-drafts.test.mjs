import assert from 'node:assert/strict';
import test from 'node:test';
import { assessmentDraftKey, createAssessmentDraftStore } from '../public/assessment-drafts.js';

function tabStorage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

test('an unpublished answer draft is isolated by tab, account, route, lesson and assessment version', () => {
  const tab = tabStorage();
  const store = createAssessmentDraftStore(() => tab);
  const lesson = { id: 'same-lesson', assessmentVersion: '2026-v2' };
  const key = assessmentDraftKey('owner', 'route-a', lesson);
  const content = 'def move():\n    return 42\n';
  assert.equal(store.write(key, content), true);
  assert.equal(createAssessmentDraftStore(() => tab).read(key), content);
  assert.equal(createAssessmentDraftStore(tabStorage).read(key), null);
  for (const scopedKey of [
    assessmentDraftKey('other-student', 'route-a', lesson),
    assessmentDraftKey('owner', 'route-b', lesson),
    assessmentDraftKey('owner', 'route-a', { ...lesson, id: 'different-lesson' }),
    assessmentDraftKey('owner', 'route-a', { ...lesson, assessmentVersion: '2026-v3' }),
  ]) assert.equal(store.read(scopedKey), null);
});

test('a submission completion clears only its own snapshot and never a newer edit', () => {
  const tab = tabStorage();
  const first = createAssessmentDraftStore(() => tab);
  const second = createAssessmentDraftStore(() => tab);
  const key = assessmentDraftKey('student', 'route-a', { id: 'robot-json', assessmentVersion: 'demo' });
  first.write(key, '{"commands":["wait"]}');
  const sent = first.read(key);
  second.write(key, '{"commands":["stop"]}');
  first.clearIfUnchanged(key, sent);
  assert.equal(first.read(key), '{"commands":["stop"]}');
  first.clearIfUnchanged(key, '{"commands":["stop"]}');
  assert.equal(second.read(key), null);
  assert.equal(tab.getItem(key), null);
});

test('blocked storage degrades to current page memory and oversized values do not survive', () => {
  const unavailable = () => { throw new Error('storage disabled'); };
  const store = createAssessmentDraftStore(unavailable);
  const key = assessmentDraftKey('student', 'route', { id: 'same-lesson' });
  assert.equal(store.write(key, 'local edit'), false);
  assert.equal(store.read(key), 'local edit');
  assert.equal(createAssessmentDraftStore(unavailable).read(key), null);
  assert.equal(store.write(key, 'a'.repeat(16_001)), false);
  assert.equal(store.read(key), null);
  const tab = tabStorage();
  tab.setItem(key, 'not\u0000text');
  assert.equal(createAssessmentDraftStore(() => tab).read(key), null);
});

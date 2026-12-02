import assert from 'node:assert/strict';
import test from 'node:test';
import { recentLearning, resumeCheckpoint } from '../public/learning-progress.js';

const foundations = {
  id: 'foundations', lessons: ['safety', 'linux', 'python-function', 'hidden'], requiredLessons: ['safety', 'linux'],
};
const humanoid = { id: 'rosman', lessons: ['linux', 'hardware-video'], prerequisites: ['safety'] };
const other = { id: 'tonypi', lessons: ['hardware-video'] };
const catalog = {
  tracks: [foundations, humanoid, other],
  lessons: ['safety', 'linux', 'python-function', 'hardware-video', 'hidden'].map(id => ({ id, published: id !== 'hidden' })),
};
const route = (track, lessonId) => ({ trackId: track.id, lessonId });
const state = status => ({ status });

test('the last open optional checkpoint resumes without hiding the required next step', () => {
  const [entry] = recentLearning({
    catalog, learningRoutes: [route(foundations, 'python-function')],
    progress: { 'python-function': state('started') },
  });
  assert.equal(entry.next.id, 'safety');
  assert.equal(entry.total, 2);
  assert.equal(entry.passed, 0);
  assert.deepEqual(resumeCheckpoint(entry), entry.last);
  assert.equal(entry.last.lesson.id, 'python-function');
});

test('a shared physical checkpoint resumes by recorded route and model-scoped status', () => {
  const [lastRoute, olderRoute] = recentLearning({
    catalog, learningRoutes: [route(humanoid, 'hardware-video'), route(other, 'hardware-video')],
    progress: { 'hardware-video': state('passed') },
    routeProgress: {
      rosman: { 'hardware-video': state('rejected') },
      tonypi: { 'hardware-video': state('pending') },
    },
  });
  assert.equal(lastRoute.track.id, 'rosman');
  assert.equal(lastRoute.next.id, 'safety');
  assert.equal(resumeCheckpoint(lastRoute).status, 'rejected');
  assert.equal(resumeCheckpoint(lastRoute).lesson.id, 'hardware-video');
  assert.equal(resumeCheckpoint(olderRoute).status, 'pending');
});

test('a passed checkpoint remains historical and the resume target moves to the next requirement', () => {
  const [entry] = recentLearning({
    catalog, learningRoutes: [route(foundations, 'python-function')],
    progress: { 'python-function': state('passed'), safety: state('passed') },
  });
  assert.equal(entry.last.lesson.id, 'python-function');
  assert.equal(entry.last.status, 'passed');
  assert.equal(resumeCheckpoint(entry).lesson.id, 'linux');
  const [complete] = recentLearning({
    catalog, learningRoutes: [route(foundations, 'linux')],
    progress: { linux: state('passed'), safety: state('passed') },
  });
  assert.equal(complete.passed, complete.total);
  assert.equal(resumeCheckpoint(complete), null);
});

test('unpublished, foreign or legacy missing bookmarks fall back to a valid recommendation', () => {
  for (const lesson of ['hidden', 'hardware-video', undefined]) {
    const [entry] = recentLearning({ catalog, learningRoutes: [route(foundations, lesson)] });
    assert.equal(entry.last, null);
    assert.equal(resumeCheckpoint(entry).lesson.id, 'safety');
  }
  const [inferred] = recentLearning({ catalog, progress: { linux: state('started') } });
  assert.equal(inferred.track.id, 'foundations');
  assert.equal(inferred.last, null);
  assert.equal(resumeCheckpoint(inferred).lesson.id, 'safety');
});

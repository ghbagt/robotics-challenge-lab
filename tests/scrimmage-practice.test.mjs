import assert from 'node:assert/strict';
import test from 'node:test';
import experiment from '../content/kit-releases/competition/1.0.7/fixtures/rookie-scrimmage.json' with { type: 'json' };
import { parseScrimmagePlan, runScrimmage, scrimmagePlanText, stepScrimmage } from '../public/scrimmage-rules.js';
import { handleScrimmagePractice } from '../server/scrimmage-practice.mjs';
import { fail } from '../server/http.mjs';

const parse = value => parseScrimmagePlan(value, experiment.rules.max_commands);

test('scrimmage practice applies the reference controller to three identical starts and only one arena change', () => {
  assert.deepEqual(parse(scrimmagePlanText(experiment.controller)), experiment.controller);
  const rounds = runScrimmage(experiment, experiment.controller);
  const values = rounds.map(({ result }) => [result.status, result.checkpoints, result.elapsed_ms, result.score]);
  assert.deepEqual(values, [['passed', 3, 2500, 9], ['passed', 3, 2500, 9], ['passed', 3, 2500, 9], ['blocked', 1, 1200, 1]]);
  assert.deepEqual(rounds[0].events, rounds[1].events);
  assert.deepEqual(rounds[1].events, rounds[2].events);
  assert.deepEqual(rounds.at(-1).events.find(item => item.event === 'blocked'), {
    event: 'blocked', i: 6, t_ms: 1200, command: 2, cell: [2, 2], attempted_cell: [3, 2], heading: 'E', obstacle: 'wall',
  });
});

test('a replayable detour completes both arenas while early stop, time limit and invalid instructions fail independently', () => {
  const detour = parse('move 2\nturn -90\nmove 2\nturn 90\nmove 2\nturn 90\nmove 2\nturn -90\nmove 2\nstop');
  assert.deepEqual(runScrimmage(experiment, detour).map(({ result }) => [result.status, result.elapsed_ms, result.score]),
    Array.from({ length: 4 }, () => ['passed', 5100, 9]));
  assert.throws(() => parse('move 2\nforward()'), /第 2 行/);
  assert.throws(() => parse('move 0'), /第 1 行/);
  assert.throws(() => parse('stop\n'.repeat(19)), /1 至 18/);
  const { arena, rules } = experiment;
  const early = stepScrimmage(arena, rules, parse('move 2\nstop\nmove 4')).result;
  assert.deepEqual([early.status, early.score], ['invalid_stop', 2]);
  const exact = stepScrimmage(arena, { ...rules, timeout_ms: 2500 }, experiment.controller).result;
  assert.equal(exact.status, 'passed');
  const timeout = stepScrimmage(arena, { ...rules, timeout_ms: 2499 }, experiment.controller).result;
  assert.deepEqual([timeout.status, timeout.elapsed_ms, timeout.score], ['timeout', 2499, 4]);
});

test('classroom fixture uses the signed-in lesson route', () => {
  let payload;
  const ctx = { path: '/api/learn/scrimmage-practice', method: 'GET', needUser: () => ({}),
    catalog: { lessons: [{ id: 'rookie-scrimmage' }] }, json: value => { payload = value; }, fail };
  assert.equal(handleScrimmagePractice(ctx), true);
  assert.deepEqual(payload, { ...experiment, kitVersion: '1.0.7' });
  assert.throws(() => handleScrimmagePractice({ ...ctx, needUser: () => fail(401, '请先登录') }), { status: 401 });
  assert.throws(() => handleScrimmagePractice({ ...ctx, catalog: { lessons: [] } }), { status: 404 });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { embodiedExamples, replayEmbodied } from '../public/embodied-feedback.js';

test('ROSpider requires matching finish evidence before the deadline', () => {
  const input = structuredClone(embodiedExamples[0].input);
  const normal = replayEmbodied(input);
  assert.equal(normal.outcome,'completed');
  assert.match(normal.trace[2].action,/其他请求/);
  input.events[2].t_ms = input.limit_ms;
  assert.equal(replayEmbodied(input).outcome,'timeout');
  input.events[0].success = false;
  assert.equal(replayEmbodied(input).outcome,'rejected');
});

test('SpiderPi distinguishes process exit, parsed direction and observed motion', () => {
  const input = structuredClone(embodiedExamples[1].input);
  assert.equal(replayEmbodied(input).outcome,'completed');
  input.events[2].completed = false;
  assert.equal(replayEmbodied(input).outcome,'running');
  input.events[0].direction = '';
  assert.equal(replayEmbodied(input).outcome,'rejected');
  input.events[0].kind = 'enter_response';
  assert.throws(()=>replayEmbodied(input),/当前机型/);
});

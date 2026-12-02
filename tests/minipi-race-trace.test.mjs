import assert from 'node:assert/strict';
import test from 'node:test';
import { replaySlalom, replaySprint } from '../public/competition-trace.js';

const tick = (t_ms, seq, captured_ms, finish_seen = true) => ({ t_ms, seq, captured_ms, finish_seen });

test('sprint confirmation counts distinct fresh frames and requests zero at the crossing deadline', () => {
  const trace = replaySprint({max_age_ms:100, confirm_frames:2, cross_ms:120, ticks:[
    tick(100,7,80),tick(120,7,80),tick(150,8,147),tick(269,8,147),tick(270,8,147),tick(300,9,275)
  ]});
  assert.deepEqual(trace.map(row=>row.confirmations),[1,1,2,2,2,2]);
  assert.deepEqual(trace.map(row=>row.action),[
    '新终线帧','重复帧，不累加','开始过线窗口','过线窗口','请求零速','请求零速'
  ]);
});

test('sprint rejects inconsistent frames and clears confirmation for stale or negative detections', () => {
  const config = {max_age_ms:100, confirm_frames:2, cross_ms:120};
  const trace = replaySprint({...config,ticks:[
    tick(100,1,0),tick(101,1,0),tick(102,2,102),tick(110,3,110,false),tick(120,4,120)
  ]});
  assert.deepEqual(trace.map(row=>row.confirmations),[1,0,1,0,1]);
  assert.throws(()=>replaySprint({...config,ticks:[tick(100,1,80),tick(120,1,120)]}),/同一个帧/);
  assert.throws(()=>replaySprint({...config,ticks:[tick(100,2,80),tick(120,1,110)]}),/帧序倒退/);
});

test('slalom distinguishes request delay, drive delay, tight clearance and missing evidence', () => {
  const run = (requested_ms,moving_ms,clearance_cm) => ({detected_ms:100,requested_ms,moving_ms,clearance_cm});
  const config = {request_limit_ms:80,drive_limit_ms:50,required_cm:18};
  const trace = replaySlalom({...config,runs:[
    run(180,230,18), run(181,230,22), run(170,221,20), run(181,232,16), run(null,null,null)
  ]});
  assert.deepEqual(trace.diagnostic.map(row=>row.findings),[
    [],['检测到请求偏晚'],['请求到运动偏晚'],['检测到请求偏晚','请求到运动偏晚','净空不足'],['证据不全']
  ]);
  assert.equal(trace.min_clearance_cm,16);
  assert.equal(trace.clearance_complete,false);
  assert.throws(()=>replaySlalom({...config,runs:[run(null,90,20)]}),/顺序倒置/);
});

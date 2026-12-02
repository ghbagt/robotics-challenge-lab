import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.GRADER_BACKEND = 'wasm';
const { grade, pythonGraderStatus } = await import('../server/grade.mjs');
const { wasmRuntime } = await import('../server/python-wasm.mjs');
const travel = { id: 'python-function', assessment: { type: 'python' } };
const decision = { id: 'rookie-decision', assessment: { type: 'python', exercise: 'decision' } };
const solution = 'def travel(speed, time): return speed * time';
assert.ok(wasmRuntime(), '请先构建 Windows x64 评测组件，或用 GRADER_WASM_PROFILE 选择已有构建');
assert.equal(pythonGraderStatus(travel).state, 'unconfirmed');

async function check(label, lesson, source, passed, feedback) {
  const start = performance.now();
  const result = await grade(lesson, source);
  assert.equal(result.passed, passed, `${label}：${JSON.stringify(result)}`);
  assert.match(result.feedback, feedback);
  console.log(`${label} · ${Math.round(performance.now() - start)} ms · ${result.feedback}`);
  return result;
}

await check('正确解含零值与负值', travel, solution, true, /全部通过/);
assert.equal(pythonGraderStatus(travel).state, 'responding');
await check('错误返回值', travel, 'def travel(speed, time): return 0', false, /返回值有误/);
await check('错误语法', travel, 'def travel(speed, time)', false, /程序执行失败/);
const decisionSource = [
  'def decide(visible, offset, distance):',
  '    if not visible: return "search"',
  '    if offset < -0.1: return "turn_left"',
  '    if offset > 0.1: return "turn_right"',
  '    return "forward" if distance > 0.3 else "stop"'
].join('\n');
await check('阈值边界正确', decision, decisionSource, true, /边界值用例全部通过/);
const decisionBoundary = await check('阈值边界错误', decision, decisionSource.replace('offset > 0.1', 'offset >= 0.1'), false, /阈值边界/);
assert.deepEqual(decisionBoundary.checks.filter(item => !item.passed).map(item => item.title), ['右偏移边界']);
await check('计算超时', travel, 'def travel(speed, time): return sum(i*i for i in range(200_000_000))', false, /执行超时/);
await check('超量调试输出', travel, 'def travel(speed, time): print(chr(97) * 9000)', false, /超过限制/);
await check('内存上限', travel, 'def travel(speed, time): return len(bytearray(70_000_000))', false, /程序执行失败/);

const runtime = fileURLToPath(new URL('../.runtime/', import.meta.url));
const verification = await mkdtemp(join(runtime, 'wasm-verify-'));
const marker = join(verification, 'classroom-fixture.txt');
try {
  await writeFile(marker, 'LOCAL-CLASSROOM-FIXTURE', { flag: 'wx' });
  await check('宿主文件不可读', travel, `def travel(speed, time): return len(open(${JSON.stringify(marker)}, "r").read())`, false, /程序执行失败/);
  assert.equal(await readFile(marker, 'utf8'), 'LOCAL-CLASSROOM-FIXTURE');
} finally {
  await unlink(marker).catch(error => { if (error.code !== 'ENOENT') throw error; });
  await rmdir(verification);
}

const gradeModule = new URL('../server/grade.mjs', import.meta.url).href;
const missing = spawnSync(process.execPath, ['--input-type=module', '-e', `
  import assert from 'node:assert/strict';
  import { grade, pythonGraderStatus } from ${JSON.stringify(gradeModule)};
  const lesson = ${JSON.stringify(travel)};
  assert.equal(pythonGraderStatus(lesson).state, 'unavailable');
  assert.equal((await grade(lesson, ${JSON.stringify(solution)})).available, false);
`], { env: { ...process.env, GRADER_WASM_PROFILE: 'python-wasm-candidate-missing-verification-fixture' }, encoding: 'utf8' });
assert.equal(missing.status, 0, missing.stderr);
console.log('缺少运行组件 · 正确报告暂不可用');

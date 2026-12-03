import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isCourseFigurePath } from '../public/course-figure-path.js';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { initKitReleases, loadKits } from '../server/kits.mjs';
import { kitCommandNotes, kitSourceNotes } from '../server/kit-teaching.mjs';
import { parseScrimmagePlan, runScrimmage } from '../public/scrimmage-rules.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8').replace(/^\uFEFF/, ''));
const catalog = json('content/catalog.json');
const route = json('content/field-guide.json');
const lessons = [...route.lessons, ...catalog.lessons];
const visuals = json('content/lesson-visuals.json');
const assessments = json('content/assessment-upgrades.json');
const teaching = json('content/kit-teaching.json');
const materialIds = new Set([...catalog.resources, ...json('content/inventory.json').files].map(item => item.id));
const httpsSource = value => URL.canParse(value) && new URL(value).protocol === 'https:';
const getSteps = (lesson, visual) => lesson.steps?.length ? lesson.steps : visual.steps;
const sourceCount = (lesson, visual) => (lesson.sources?.length || 0) + (lesson.resourceIds?.length || 0) + (visual.figures?.length || 0);
const ids = new Set(lessons.map(lesson => lesson.id));
assert.equal(ids.size, lessons.length, 'duplicate lesson IDs');
const registry = loadKits(join(root, 'content/kits'), ids);
const alternateVersions = new Map();
const db = new DatabaseSync(':memory:');
try {
  initKitReleases(db);
  await registry.handle({
    db, method: 'GET', path: '/api/admin/kits', url: new URL('http://localhost/api/admin/kits'),
    catalog: { lessons }, needAdmin() {},
    json({ lessons: versionedLessons }) {
      for (const lesson of versionedLessons) {
        const alternate = lesson.releases.filter(release => !release.isDefault)
          .map(release => registry.get(lesson.lessonId, db, { privileged: true, releaseSha256: release.sha256 }));
        if (alternate.length) alternateVersions.set(lesson.lessonId, alternate);
      }
    }
  });
} finally {
  db.close();
}
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const runs = new Map();
const hardwareRun = new Map();
const supplemental = new Map();
const teachingInventory = [];
const verifiedTeaching = new Set();
const captures = new Set(['devices@1.0.0', 'devices@1.0.5', 'devices@1.0.6', 'devices@1.0.7',
  'competition@1.0.0', 'competition@1.0.1', 'competition@1.0.8', 'competition@1.0.9']);
const visionSuites = new Set([
  'perception@1.0.1', 'perception@1.0.2', 'perception@1.0.5', 'perception@1.0.6', 'competition@1.0.3', 'competition@1.0.4',
  'competition@1.0.5', 'competition@1.0.6', 'competition@1.0.8', 'competition@1.0.9', 'devices@1.0.4'
]);
const visionScripts = new Set(['pipeline.py', 'infer.py', 'metrics.py', 'line_photo.py', 'hsv_photo.py']);
const localScripts = new Set([
  'lab.py', 'hello.py', 'git_local.py', 'git_snapshot.py', 'oci_lab.py', 'mini_balance_trace.py', 'compare_amp.py', 'analyze_amp.py', 'replay.py', 'vpn_loopback.py',
  'action_preview.py', 'vision_preview.py', 'preflight.py', 'timing.py', 'frame_clock.py', 'goal_review.py',
  'first_twist.py', 'stop_evidence.py', 'support_geometry.py', 'check_travel.py', 'starter/check.py'
]);
const execute = process.argv.includes('--execute');
const report = process.argv.includes('--report');
const runtime = join(root, '.runtime');
const python = process.platform === 'win32' ? ['py', '-3'] : ['python3'];

function kitLabel(variant) {
  return variant.id + '@' + variant.version;
}

function contained(directory, path) {
  const rest = relative(directory, path);
  return rest && !isAbsolute(rest) && rest !== '..' && !rest.startsWith('..' + sep);
}
function filesFrom(zip) {
  const files = new Map();
  let next = 0;
  for (; zip.readUInt32LE(next) === 0x04034b50;) {
    assert.equal(zip.readUInt16LE(next + 8), 0, 'expected stored ZIP method');
    const start = next + 30;
    const nameLength = zip.readUInt16LE(next + 26);
    const content = start + nameLength + zip.readUInt16LE(next + 28);
    const length = zip.readUInt32LE(next + 18);
    const name = zip.subarray(start, start + nameLength).toString();
    const data = zip.subarray(content, content + length);
    assert.equal(crc32(data), zip.readUInt32LE(next + 14), name);
    assert(!files.has(name), 'duplicate ZIP entry');
    files.set(name, data);
    next = content + length;
  }
  assert.equal(zip.readUInt32LE(next), 0x02014b50, 'ZIP central directory is missing');
  return files;
}
function checkedArchive(variant) {
  assert.equal(sha(variant.bytes), variant.sha256, variant.lessonId);
  const bundle = filesFrom(variant.bytes);
  const info = JSON.parse(bundle.get('KIT.json'));
  assert.equal(info.lessonId, variant.lessonId);
  const lines = bundle.get('MANIFEST.sha256').toString().trim().split('\n');
  for (const line of lines) {
    const [digest, path] = line.split('  ');
    assert.equal(sha(bundle.get(path)), digest, path);
  }
  assert.equal(lines.length + 2, bundle.size, 'unlisted ZIP member');
  return bundle;
}

function inspectTeaching(kit, entry, archive) {
  const label = kitLabel(kit);
  const configured = teaching[kit.lessonId]?.[label];
  if (configured) verifiedTeaching.add(`${kit.lessonId}/${label}`);
  const commandNotes = kitCommandNotes(kit, entry.commands);
  assert.equal(commandNotes.length, Object.keys(configured?.commands || {}).length, `${kit.lessonId} ${label} command notes are stale`);
  for (const note of commandNotes) assert.ok(note.where && note.arguments && note.result, `${label} incomplete command notes`);
  const guideFiles = [...new Set([entry.entry, ...(entry.files || []).filter(path => archive.has(path)), ...Object.keys(configured?.files || {})])];
  const sources = guideFiles.filter(path => path && /(?:Dockerfile|Makefile|\.(?:py|js|mjs|sh|ps1|json|jsonl|yaml|yml|csv|tsv|ini|toml|xml|launch|lock|conf|log|txt))$/i.test(path));
  const documentation = ['README.md', ...guideFiles.filter(path => path && path !== 'README.md' && /\.md$/i.test(path))]
    .filter(path => archive.has(path));
  const uncovered = [];
  let full = 0;
  let partial = 0;
  let annotatedLines = 0;
  for (const path of sources) {
    const bytes = archive.get(path);
    assert.ok(bytes, `${label} missing teaching source ${path}`);
    const note = kitSourceNotes(kit, { path, bytes });
    if (!note) {
      assert.ok(!configured?.files?.[path], `${label} ${path} source digest no longer matches the teaching notes`);
      uncovered.push(path);
      continue;
    }
    assert.ok(note.overview && typeof note.full === 'boolean' && note.lines.length, `${label} empty annotations ${path}`);
    const lines = bytes.toString('utf8').replace(/\r\n?/g, '\n').split('\n');
    const covered = new Set();
    let previous = 0;
    for (const [first, last, explanation] of note.lines) {
      assert.ok(Number.isInteger(first) && Number.isInteger(last) && first > previous && last >= first && last <= lines.length && explanation.trim(),
        `${label} invalid annotation ${path}:${first}`);
      for (let line = first; line <= last; line++) if (lines[line - 1].trim()) covered.add(line);
      previous = last;
    }
    const complete = covered.size === lines.filter(line => line.trim()).length;
    assert.equal(note.full, complete, `${label} ${path} annotation coverage mismatch`);
    annotatedLines += covered.size;
    if (complete) full++;
    else partial++;
  }
  teachingInventory.push({ lessonId:kit.lessonId, label, commandNotes:commandNotes.length, commands:entry.commands.length, full,
    partial, annotatedLines, uncovered, documentation, hardware:Boolean(entry.hardware) });
}

function sourceInventoryReport() {
  const total = field => teachingInventory.reduce((sum, row) => sum + row[field], 0);
  const rows = teachingInventory.map(({lessonId, label, commandNotes, commands, full, partial, annotatedLines, uncovered, documentation, hardware}) =>
    `| ${lessonId} | ${label} | ${commandNotes}/${commands} | ${full} / ${partial} | ${annotatedLines} | ${uncovered.map(path => '\x60' + path + '\x60').join('、') || '—'} | ${documentation.map(path => '\x60'+path+'\x60').join('、') || '—'} | ${hardware ? '有' : '—'} |`);
  return '# 课包代码与指令覆盖盘点\n\n' +
    `${lessons.length} 个关卡，${teachingInventory.length} 个关卡版本。现有底稿随实际 ZIP 检查，已登记 ${total('commandNotes')} 条命令讲解、${total('full')} 份覆盖全部非空行的文件、${total('partial')} 份按本关相关范围讲解的共享文件，共 ${total('annotatedLines')} 行。\n\n` +
    '命令列以该版本清单中的快捷命令为分母。源码范围取课包标注的入口、推荐文件及已补讲解的其他文件。讲义与 README 中的命令仍须逐条核对。真机包一列标明存在现场补充文件，教学覆盖和现场通过状态需另行核验。\n\n' +
    '| 关卡 | 课包版本 | 已讲快捷命令 | 整份 / 部分文件 | 已讲非空行 | 待补入口及推荐文件 | 待复核文档 | 真机补充包 |\n' +
    '| --- | --- | ---: | ---: | ---: | --- | --- | --- |\n' + rows.join('\n') + '\n';
}
function launch(command, args, folder, env) {
  return spawnSync(command, args, {
    cwd: folder, timeout: 30_000, maxBuffer: 1_000_000, encoding: 'utf8', windowsHide: true,
    env: { ...(env || process.env), TMPDIR: folder, TEMP: folder, TMP: folder }
  });
}

function checked(call, message) {
  assert.ifError(call.error);
  assert.equal(call.status, 0, message + '\n' + (call.stderr || call.stdout));
  return call;
}

function pythonCall(folder, args, mode) {
  const flags = mode?.dependencyPath ? ['-S'] : mode && !mode.offline ? ['-E', '-s'] : ['-E', '-S'];
  return launch(python[0], [...python.slice(1), ...flags, '-B', ...args], folder, mode?.env);
}

function runPython(folder, args, mode) {
  return checked(pythonCall(folder, args, mode), args.join(' ')).stdout;
}

function unitTests(folder, mode) {
  const result = checked(pythonCall(folder, ['-m', 'unittest', '-q'], mode), folder + ' unittest');
  const counts = result.stderr.match(/Ran (\d+) tests?\b/);
  assert(counts && Number(counts[1]) > 0, folder + ' no tests executed');
  const skipped = Number(result.stderr.match(/^OK \(skipped=(\d+)\)/m)?.[1] || 0);
  return { ran: Number(counts[1]) - skipped, skipped };
}

function installedVision(folder) {
  const configured = process.env.CURRICULUM_VISION_DEPS;
  const mode = {};
  if (configured) {
    const dependencyPath = realpathSync(resolve(root, configured));
    assert(contained(root, dependencyPath) && statSync(dependencyPath).isDirectory(),
      'CURRICULUM_VISION_DEPS must be an existing project-local dependency directory');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('PYTHON')));
    mode.dependencyPath = dependencyPath;
    mode.env = { ...env, PYTHONPATH: dependencyPath };
  }
  const code = [
    'import importlib.metadata as md',
    'import json',
    'try:',
    '    import numpy, cv2',
    '    print(json.dumps([numpy.__version__, cv2.__version__, md.version("opencv-python-headless")]))',
    'except (ImportError, OSError) as error:',
    '    print(json.dumps({"reason": str(error)}))'
  ].join('\n');
  const installed = JSON.parse(runPython(folder, ['-c', code], mode));
  const ready = Array.isArray(installed) && installed[0] === '2.2.6' && installed[1] === '4.11.0' && installed[2] === '4.11.0.86';
  return { mode: ready ? mode : null, message: ready
    ? 'NumPy 2.2.6 / OpenCV 4.11.0.86'
    : '未检测到可用的 NumPy 2.2.6 / OpenCV Headless 4.11.0.86' };
}

function extractArchive(files, folder) {
  mkdirSync(folder);
  for (const [path, content] of files) {
    const output = resolve(folder, path);
    assert(contained(folder, output), 'archive entry escaped scope');
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, content);
  }
}


function readOutput(folder, path) {
  return JSON.parse(readFileSync(join(folder, path), 'utf8'));
}

function checkScrimmageReplay(folder) {
  const experiment = readOutput(folder, 'fixtures/rookie-scrimmage.json');
  const plan = moves => parseScrimmagePlan(moves, experiment.rules.max_commands);
  const cases = [
    ['reference', experiment, experiment.controller],
    ['detour', experiment, plan('move 2\nturn -90\nmove 2\nturn 90\nmove 2\nturn 90\nmove 2\nturn -90\nmove 2\nstop')],
    ['early stop', experiment, plan('move 2\nstop\nmove 4')],
    ['boundary', experiment, plan('move 5\nmove 2\nstop')],
    ['missing stop', experiment, plan('move 2\nmove 4')],
    ['timeout', { ...experiment, rules: { ...experiment.rules, timeout_ms: 2499 } }, experiment.controller],
  ];
  const runs = cases.flatMap(([name, config, moves]) => runScrimmage(config, moves).map(({ id, arena, result, events }) => ({
    title: name + ' / ' + id, expected: [result, events], input: [arena, config.rules, moves],
  })));
  const input = 'audit-browser-replay.json';
  writeFileSync(join(folder, input), JSON.stringify(runs.map(run => run.input)), { flag: 'wx' });
  const script = [
    'import json, sys',
    'from route import simulate',
    'with open(sys.argv[1], encoding="utf-8") as source:',
    '    print(json.dumps([simulate(*case) for case in json.load(source)]))',
  ].join('\n');
  const results = JSON.parse(runPython(folder, ['-c', script, input]));
  assert.equal(results.length, runs.length);
  for (const [index, run] of runs.entries()) assert.deepEqual(results[index], run.expected, run.title);
  return { rounds: runs.length, events: runs.reduce((total, run) => total + run.expected[1].length, 0) };
}

function checkVisionCli(folder, script, args, result) {
  if (script === 'line_photo.py') {
    assert.deepEqual(result, readOutput(folder, 'fixtures/photo-expected.json'));
    assert.equal(result.source_sha256, sha(readFileSync(join(folder, 'fixtures/field-photo.png'))));
    assert.equal(result.cases.local.orientation_deg, 82.053);
    assert.equal(result.cases.expanded.orientation_deg, null);
    const output = args[args.indexOf('--out-dir') + 1];
    assert.deepEqual(readOutput(folder, output + '/report.json'), result);
    for (const name of ['local-mask', 'expanded-mask', 'local-overlay', 'expanded-overlay', 'comparison']) {
      assert.deepEqual(readFileSync(join(folder, output, name + '.png')),
        readFileSync(join(folder, 'figures', 'photo-' + name + '.png')));
    }
  } else if (script === 'hsv_photo.py') {
    assert.deepEqual(result, readOutput(folder, 'fixtures/hsv-photo-expected.json'));
    for (const [name, digest] of Object.entries(result.inputs)) {
      assert.equal(digest, sha(readFileSync(join(folder, 'fixtures/hsv-' + name + '.png'))));
    }
    const output = args[args.indexOf('--out-dir') + 1];
    assert.deepEqual(readOutput(folder, output + '/report.json'), result);
    const artifacts = Object.keys(result.cases).flatMap(name => [name + '-mask', name + '-overlay']);
    for (const name of [...artifacts, 'camera-comparison']) {
      assert.deepEqual(readFileSync(join(folder, output, name + '.png')),
        readFileSync(join(folder, 'figures', 'hsv-' + name + '.png')));
    }
  } else if (script === 'metrics.py') {
    assert.deepEqual(result, readOutput(folder, 'fixtures/demo/metrics.json'));
  } else if (script === 'infer.py') {
    const { model_sha256, scenes } = readOutput(folder, 'fixtures/demo/measurements.json');
    const sample = scenes[args[1].split('/').at(-1).replace(/\.png$/, '')];
    assert.deepEqual(result, { ...sample.result, model_sha256, source_sha256: sample.input_sha256 });
    const output = args[args.indexOf('--out-dir') + 1];
    assert.deepEqual(readOutput(folder, output + '/report.json'), result);
    assert.equal(readFileSync(join(folder, output, 'annotated.png')).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  } else {
    const { source_sha256 } = result;
    assert.equal(source_sha256, sha(readFileSync(join(folder, args[1]))));
    const sample = args[1].split('/').at(-1).replace(/\.png$/, '');
    if (!args.includes('--roi-top')) {
      assert.deepEqual(result, readOutput(folder, 'fixtures/vision/measurements.json')[sample]);
    } else {
      assert.equal(result.line.status, 'high_residual');
      assert.equal(result.line.roi_top_px, 0);
      assert.equal(result.line.orientation_deg, null);
    }
    if (args.includes('--out-dir')) assert.deepEqual(readOutput(folder, args.at(-1) + '/report.json'), result);
  }
}

function verifyLocalCli(lesson, folder, bundle, commands, expected, vision) {
  const result = { ran: 0, vision: 0, starter: false, waiting: new Set() };
  const base = 'py -3 -B lab.py ' + lesson.id;
  for (const command of commands) {
    if (command === base || /^py -3 -B -m unittest(?: -v)?$/.test(command)) continue;
    if (command.startsWith('py -3 -B ')) {
      const args = command.slice('py -3 -B '.length).split(' ');
      const [script] = args;
      if (!localScripts.has(script) && !visionScripts.has(script)) {
        result.waiting.add('未纳入命令检查');
        continue;
      }
      assert(bundle.has(script) && args.every(arg => /^[\w./-]+$/.test(arg) && !arg.startsWith('/') &&
        !arg.split('/').includes('..')), lesson.id + ' invalid learner CLI');
      if ((script === 'preflight.py' && !args.includes('--fixture')) ||
          (script === 'first_twist.py' && args.join(' ') !== 'first_twist.py --motion turn') ||
          (script === 'lab.py' && args.includes('--live'))) {
        result.waiting.add('需要获准工位环境');
        continue;
      }
      const imageCommand = visionScripts.has(script);
      if (imageCommand && !vision.mode) {
        result.waiting.add('缺少锁定视觉依赖');
        continue;
      }
      if (script === 'starter/check.py') {
        const starter = pythonCall(folder, args);
        assert.ifError(starter.error);
        assert.equal(starter.status, 2);
        assert.match(starter.stdout, /Implement the student observation rule/);
        result.starter = true;
        result.ran++;
        continue;
      }
      if (script === 'check_travel.py') {
        assert.deepEqual(args, ['check_travel.py', 'exercises/travel.py']);
        const starter = pythonCall(folder, args);
        assert.ifError(starter.error);
        assert.equal(starter.status, 1);
        const unfinished = JSON.parse(starter.stdout);
        assert.equal(unfinished.scope, 'local_public_examples');
        assert.equal(unfinished.passed_count, 0);
        assert.equal(unfinished.checks.length, 5);
        assert(unfinished.checks.every(item => item.status === 'unfinished'));
        const example = JSON.parse(runPython(folder, ['check_travel.py', 'lab.py']));
        assert.equal(example.passed_count, 5);
        result.starter = true;
        result.ran++;
        continue;
      }
      let mode = imageCommand ? vision.mode : undefined;
      if (['git_local.py', 'git_snapshot.py'].includes(script)) {
        const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')));
        Object.assign(gitEnv, { GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
          GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
        const git = launch('git', ['--version'], folder, gitEnv);
        if (git.error?.code === 'ENOENT') {
          result.waiting.add('缺少 Git 客户端');
          continue;
        }
        checked(git, 'Git deployment');
        mode = { offline: true, env: gitEnv };
      }
      const stdout = runPython(folder, args, mode);
      if (script === 'hello.py') assert.equal(stdout.trim(), 'hello, ' + (args[1] || 'robot lab'));
      else {
        const output = JSON.parse(stdout);
        assert(output && typeof output === 'object', command);
        if (imageCommand) checkVisionCli(folder, script, args, output);
        if (script === 'analyze_amp.py') assert.deepEqual(output, readOutput(folder, 'fixtures/expected-analysis.json'));
        if (script === 'frame_clock.py') assert.deepEqual(output, readOutput(folder, 'fixtures/expected-timing.json'));
        if (script === 'goal_review.py') {
          if (!args.includes('--case')) assert.deepEqual(output, readOutput(folder, 'fixtures/expected-goal.json'));
          else assert.equal(output.independent_observation, 'result_not_established');
        }
        if (script === 'oci_lab.py') {
          assert.deepEqual(output, expected.samples[0]);
          if (args[1] === 'build') assert.deepEqual(readFileSync(join(folder, args.at(-1))), bundle.get('fixtures/baseline.oci.tar'));
        }
        if (script === 'stop_evidence.py') {
          assert.equal(output.comparable, false);
          if (args[1] === '--history') {
            assert.equal(output.stand_report_ms, 32863.747);
            assert.equal(output.rest_confirmed_ms, null);
          } else {
            assert.equal(output.complete_runs, 1);
            assert.equal(output.range, null);
          }
        }
        if (script === 'support_geometry.py') {
          assert.equal(output.field_decision, 'requires_actual_supervised_observation');
          if (args[2] === 'fixtures/support-same-side.json') {
            assert.deepEqual(output.frames.map(frame => frame.signed_distance_mm), [-45, 52, -45, 52]);
          } else if (args[2] === 'fixtures/support-edge.json') {
            assert.deepEqual(output.frames.map(frame => frame.signed_distance_mm), [2, 0, -2]);
            assert(output.frames.every(frame => frame.geometry_evidence === 'within_observation_band'));
          } else if (args[2] === 'fixtures/support-occluded.json') {
            assert.equal(output.frames[1].signed_distance_mm, null);
            assert.equal(output.frames[1].geometry_evidence, 'contact_hidden');
          } else {
            assert.deepEqual(output, readOutput(folder, 'fixtures/expected-support.json'));
          }
        }
        if (script === 'git_local.py') {
          assert.deepEqual(output.staged, ['README.md']);
          assert.deepEqual(output.status, ['M  README.md', '?? ideas.txt']);
        }
        if (script === 'git_snapshot.py') {
          if (!args.includes('--input')) assert.deepEqual(output, readOutput(folder, 'fixtures/expected-snapshots.json'));
          else {
            assert.equal(output.independent_checkout.readme, 'sensor_rate_hz=15');
            assert.equal(output.later_commit.recorded_readme, 'sensor_rate_hz=8');
          }
        }
        if (script === 'lab.py' && args.includes('ssh')) {
          if (args.includes('--public-key')) assert.match(output.fingerprint, /^SHA256:[A-Za-z0-9+/]{43}$/);
          else assert.deepEqual(output, { identity_match: false, may_proceed: false });
        }
        if (script === 'vpn_loopback.py') {
          assert.equal(output.source, 'loopback_fixture');
          assert.equal(output.after.status, 200);
          assert.equal(output.comparison.observed_authorized_access, args.includes('ready'));
        }
        if (script === 'lab.py' && args.includes('vpn')) assert.equal(output.observed_authorized_access, true);
        if (script === 'lab.py' && args.includes('ros')) assert.equal(output.passed, args.includes('--require-pass'));
        if (script === 'lab.py' && args.includes('rookie-message') && bundle.has('fixtures/spin-then-zero.json')) {
          if (args.includes('--require-pass')) assert.deepEqual(output, expected);
          else {
            const [reason, accepted] = args.includes('--without-publisher') ? ['accept_timeout', 0]
              : args.includes('fixtures/wrong-topic.json') ? ['no_matching_topic', 0] : ['missing_stop', 1];
            assert.deepEqual(output, { messages_accepted: accepted, received_zero: false,
              simulator_zeroed: true, passed: false, reason });
          }
        }
        if (script === 'lab.py' && args.includes('rookie-scrimmage')) assert.deepEqual(output, expected);
      }
      result.ran++;
      if (imageCommand) result.vision++;
      continue;
    }
    if (['bash scripts/path_lab.sh', 'bash scripts/setup_practice.sh'].includes(command)) {
      const script = command.slice('bash '.length);
      assert(bundle.has(script));
      let bash = 'bash';
      if (process.platform === 'win32') {
        const gitHome = launch('git', ['--exec-path'], folder);
        bash = gitHome.status === 0 ? resolve(gitHome.stdout.trim(), '..', '..', '..', 'bin', 'bash.exe') : null;
      }
      if (!bash || (process.platform === 'win32' && !existsSync(bash))) {
        result.waiting.add('缺少 Git Bash');
        continue;
      }
      const env = { ...process.env };
      delete env.BASH_ENV;
      const shell = launch(bash, ['--noprofile', '--norc', script], folder, env);
      if (shell.error?.code === 'ENOENT') {
        result.waiting.add('缺少 Bash');
        continue;
      }
      const output = checked(shell, command).stdout;
      if (script === 'scripts/setup_practice.sh') {
        const session = /^session=.*\/(linux-files\.[A-Za-z0-9]+)\s*$/m.exec(output)?.[1];
        assert(session, 'Linux practice script must report its new directory');
        assert.equal(readFileSync(join(folder, session, 'result.txt'), 'utf8'), 'parent archive\n');
        assert.equal(readFileSync(join(folder, session, 'lab-practice/result.txt'), 'utf8'), 'robot ready\n');
        assert.match(readFileSync(join(folder, session, 'lab-practice/bench notes/actions.log'), 'utf8'), /^STOP /m);
        result.ran++;
        continue;
      }
      for (const line of [
        'parent_result=parent archive', 'child_from_parent=robot ready', 'quoted_path=bench note',
        'child_from_child=robot ready', 'parent_from_child=parent archive',
        'current_account_content=robot ready', 'other_account_checked=no'
      ]) assert(output.split(/\r?\n/).includes(line), line);
      assert.match(output, /^wrong_path_exit=[1-9]\d*$/m);
      assert.match(output, /^permission_observation=(mode_matches_requested|mode_differs_from_request|change_unavailable)$/m);
      result.ran++;
    } else if (command === 'ssh -G -F example-ssh.conf training-example') {
      const ssh = launch('ssh', ['-G', '-F', 'example-ssh.conf', 'training-example'], folder);
      if (ssh.error?.code === 'ENOENT') result.waiting.add('缺少 OpenSSH 客户端');
      else {
        const expanded = checked(ssh, command).stdout;
        assert.match(expanded, /^hostname lab\.example\.invalid$/m);
        assert.match(expanded, /^user student-example$/m);
        result.ran++;
      }
    } else if (['cd demo', 'pwd', 'cat notes/run.txt'].includes(command)) {
      if (command.startsWith('cat ')) {
        assert.equal(readFileSync(join(folder, 'demo/notes/run.txt'), 'utf8').trim(), 'clock online\none known observation');
        result.ran++;
      }
    } else if (command.startsWith('docker ')) result.waiting.add(bundle.has('oci_lab.py') ? '可选引擎运行待实测' : '需 Docker 引擎和镜像');
    else if (command.startsWith('ROS_')) result.waiting.add('需实际 ROS 2');
    else if (command.includes('approved-weights')) result.waiting.add('需授权权重和外部样图');
    else if (command.startsWith('Get-FileHash ')) result.waiting.add('需授权设备镜像');
    else if (command.startsWith('git ')) result.waiting.add('需课程指定仓库');
    else result.waiting.add('未纳入命令检查');
  }
  if (lesson.id === 'ssh' || lesson.id === 'vpn') result.waiting.add('教务分配的实际环境待核验');
  if (lesson.id === 'ros') result.waiting.add(bundle.has('examples/ros/listen_velocity.py')
    ? '实际 ROS 1 环境通信另行核验' : '实际 ROS 2 节点通信待核验');
  if (lesson.id === 'minipi-rl') result.waiting.add(bundle.has('analyze_amp.py') ? '独立仿真重跑需可选依赖' : '外部仿真与训练待核验');
  return result;
}

function verifyHardwareTools(root, version, bundle, vision) {
  const label = kitLabel(version);
  const name = label + '-' + version.lessonId;
  const folder = join(root, 'hardware-' + name);
  extractArchive(bundle, folder);
  const tests = unitTests(folder);
  const imageTests = vision.mode && visionSuites.has(label) ? unitTests(folder, vision.mode) : null;
  const didCapture = captures.has(label);
  const result = { label, tests, imageTests, didCapture };
  if (!didCapture) return [name, result];
  const archive = join(folder, 'audit-package.zip');
  const rawName = 'audit-offline.log';
  const raw = 'File generated for offline archive verification. No hardware was used.\n';
  const station = {
    model: version.models[0], asset_id: 'fixture-not-physical', firmware: 'fixture', os: 'fixture', ros: 'fixture',
    controller: 'fixture', station: 'offline audit', recorded_at: '2025-01-01T00:00:00+08:00', operator: 'automated audit',
    conditions: 'No attached hardware', criteria: 'Check evidence file and exact archive digest.', outcome: 'aborted'
  };
  const capture = ['hardware/capture.py', 'station.json', 'audit-package.zip', rawName];
  const evidence = [{ name: rawName, sha256: sha(raw) }];
  if (label === 'devices@1.0.7') {
    station.model = 'ROSpider';
    station.profile = 'rospider-pi5';
    const name = 'audit-preflight.json';
    const observed = JSON.stringify({
      schema: 'sixleg-environment-v1', source: 'device_observation', profile: station.profile,
      model: station.model, prerequisites_detected: false, audit: 'Synthetic adapter input with aborted outcome.'
    });
    writeFileSync(join(folder, name), observed);
    capture.splice(3, 0, name);
    evidence.unshift({ name, sha256: sha(observed) });
  }
  writeFileSync(archive, version.bytes);
  writeFileSync(join(folder, 'station.json'), JSON.stringify(station));
  writeFileSync(join(folder, rawName), raw);
  let descriptor;
  if (['competition@1.0.8','competition@1.0.9'].includes(label)) {
    runPython(folder, [...capture, '--lesson', version.lessonId, '--output', 'evidence.json']);
    descriptor = readOutput(folder, 'evidence.json');
  } else descriptor = JSON.parse(runPython(folder, capture));
  assert.equal(descriptor.package_sha256, version.sha256, name);
  assert.equal(descriptor.outcome, 'aborted', name);
  assert.deepEqual(descriptor.evidence, evidence, name);
  return [name, result];
}

if (execute) mkdirSync(runtime, { recursive: true });
const temporary = execute ? mkdtempSync(join(runtime, 'course-audit-')) : null;
const readingFigures = new Map();
try {
  const vision = temporary ? installedVision(temporary) : null;
  for (const lesson of lessons) {
    const kit = registry.get(lesson.id);
    const visual = visuals[lesson.id];
    if (lesson.kind === 'read' && !kit) {
      const markdown = readFileSync(join(root, 'content/rookie-tutorials', lesson.id + '.md'), 'utf8');
      const sections = markdown.replaceAll('\r\n', '\n').split(/^<!-- (materials|practice|review) -->\s*$/m);
      assert.deepEqual([sections[1], sections[3], sections[5]], ['materials', 'practice', 'review'], lesson.id + ' invalid reading sections');
      assert([2, 4, 6].every(index => sections[index]?.trim()), lesson.id + ' missing reading text');
      const figures = [...markdown.matchAll(/^!\[[^\]]+\]\(([^)\s]+)\)/gm)].map(match => match[1]);
      assert(figures.length && figures.every(src => isCourseFigurePath(src) && existsSync(join(root, 'public', src))),
        lesson.id + ' missing or invalid reading figure');
      readingFigures.set(lesson.id, figures.length);
      continue;
    }
    assert(kit && visual, lesson.id + ' missing material');
    const steps = getSteps(lesson, visual);
    assert(steps.length && steps.every(step => step.title && step.action && step.expected) && visual.checklist.length, lesson.id + ' missing practical steps or expected results');
    assert(sourceCount(lesson, visual) > 0 && (lesson.sources || []).every(source => source.title && httpsSource(source.url)) &&
      (lesson.resourceIds || []).every(id => materialIds.has(id)), lesson.id + ' missing or invalid source');
    assert(existsSync(join(root, 'public', visual.diagram.src)), lesson.id + ' diagram missing');
    for (const image of visual.figures || []) {
      assert(image.source && image.alt && existsSync(join(root, 'public', image.src)), lesson.id + ' source figure missing');
    }
    const assessment = assessments[lesson.id] || lesson.assessment;
    assert(['auto','operation','video','read'].includes(lesson.kind));
    assert(lesson.kind !== 'auto' || assessment, lesson.id + ' missing acceptance');
    assert(!['operation', 'video'].includes(lesson.kind) || (lesson.rubric || visual.checklist).length,
      lesson.id + ' missing review checklist');
    for (const version of [kit, ...(alternateVersions.get(lesson.id) || [])]) {
      const offline = checkedArchive(version.local);
      const label = kitLabel(version.local);
      assert(offline.has(version.entry.entry) && offline.has('lab.py') && offline.has('test_lab.py') && offline.has('fixtures/expected.json') &&
        version.entry.commands?.length && version.entry.expected, lesson.id + ' ' + label + ' missing entry or sample');
      inspectTeaching(version.local, version.entry, offline);
      const hardware = version.hardware && checkedArchive(version.hardware);
      if (!temporary) continue;
      let run = runs.get(label);
      if (!run) {
        const folder = join(temporary, label);
        extractArchive(offline, folder);
        const tests = unitTests(folder);
        const imageTests = vision.mode && visionSuites.has(label) ? unitTests(folder, vision.mode) : null;
        run = { folder, tests, imageTests, expected: JSON.parse(offline.get('fixtures/expected.json')) };
        runs.set(label, run);
      }
      const actual = JSON.parse(runPython(run.folder, ['lab.py', lesson.id]));
      assert.deepEqual(actual, run.expected[lesson.id], lesson.id + ' ' + label + ' fixture differs from recorded output');
      supplemental.set(label + '/' + lesson.id,
        verifyLocalCli(lesson, run.folder, offline, version.entry.commands, run.expected[lesson.id], vision));
      if (hardware) {
        const [name, results] = verifyHardwareTools(temporary, version.hardware, hardware, vision);
        hardwareRun.set(name, results);
      }
    }
  }
  assert.deepEqual([...verifiedTeaching].sort(), Object.entries(teaching).flatMap(([lessonId, editions]) =>
    Object.keys(editions).map(label => `${lessonId}/${label}`)).sort(), 'unused teaching versions');
  const scrimmage = execute ? checkScrimmageReplay(runs.get('competition@1.0.7').folder) : null;
  const testCaption = result => result.ran + ' 项通过' + (result.skipped ? '，' + result.skipped + ' 项跳过' : '');
  function localResult(lessonId, kit) {
    if (!execute) return 'ZIP 校验通过';
    const label = kitLabel(kit);
    const suite = runs.get(label);
    const extra = supplemental.get(label + '/' + lessonId);
    const details = ['基础样例和离线测试通过'];
    if (suite.tests.skipped) details.push('离线跳过 ' + suite.tests.skipped + ' 项');
    if (extra.ran) details.push(extra.ran + ' 条配套命令符合预期' + (extra.vision ? '（含视觉 ' + extra.vision + ' 条）' : ''));
    if (extra.starter) details.push('空白练习会提示学生实现');
    if (extra.waiting.size) details.push(...extra.waiting);
    return details.join('；');
  }
  const executionReport = execute ? '\n## 测试运行明细\n\n' +
    '标准库模式执行基础样例和单元测试。依赖模式只在检测到指定版本的 NumPy 与 OpenCV 时执行。' +
    '依赖模式仍可能跳过仅随真机 ZIP 提供的工具测试。' +
    '外部训练环境、官方仓库、指定 ROS 或 VPN 环境和现场运行的状态在表中单独提示。\n\n' +
    '视觉依赖检测结果为' + vision.message + '。可使用 CURRICULUM_VISION_DEPS 指定项目内已安装的锁定依赖目录。\n\n' +
    `课堂模拟赛网页版与解包后的 Python 工程 1.0.7 逐项比对了 ${scrimmage.rounds} 轮和 ${scrimmage.events} 条事件，` +
    '覆盖示例、绕行、提前停车、越界、缺少停车和超时，事件、位置、时间及分数一致。\n\n' +
    '| 共享工程 | 标准库测试 | 视觉依赖测试 |\n| --- | --- | --- |\n' +
    [...runs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, suite]) =>
      '| ' + label + ' | ' + testCaption(suite.tests) + ' | ' +
      (suite.imageTests ? testCaption(suite.imageTests) : visionSuites.has(label) ? '缺少锁定视觉依赖' : '无此专项') + ' |').join('\n') +
    '\n\n## 真机 ZIP 离线工具检查\n\n' +
    '逐个解包并运行自带测试。采集命令使用本地离线样本生成清单，检查 ZIP 和原件摘要。现场状态由后台实测复核确定。\n\n' +
    '| 关卡和版本 | 标准库测试 | 视觉依赖测试 | 采集命令 |\n| --- | --- | --- | --- |\n' +
    [...hardwareRun.entries()].map(([name, suite]) =>
      '| ' + name + ' | ' + testCaption(suite.tests) + ' | ' +
      (suite.imageTests ? testCaption(suite.imageTests) : visionSuites.has(suite.label) ? '缺少锁定视觉依赖' : '无此专项') +
      ' | ' + (suite.didCapture ? '精确摘要复现' : '验收脚本未直接调用') + ' |').join('\n') + '\n' : '';
  const taskLabels = { choice:'单选', multi_choice:'情境／证据题', json:'结构化结果', python:'隔离 Python 评测',
    robot_route:'路线自动验收', video:'证据视频审核', operation:'操作凭证核验', read:'阅读确认' };
  const table = lessons.map(lesson => {
    const kit = registry.get(lesson.id);
    const visual = visuals[lesson.id];
    const task = assessments[lesson.id]?.type || lesson.assessment?.type || lesson.kind;
    if (readingFigures.has(lesson.id)) {
      return '| ' + lesson.id + ' | ' + lesson.title.replaceAll('|','／') + ' | ' + readingFigures.get(lesson.id) +
        ' | ' + (lesson.sources || []).length + ' | 教程图文 | — | 阅读确认 | 图文引用通过 | — |';
    }
    return '| ' + lesson.id + ' | ' + lesson.title.replaceAll('|','／') + ' | 1＋' + (visual.figures || []).length +
      ' | ' + sourceCount(lesson, visual) + ' | ' + getSteps(lesson, visual).length + ' | ' + kit.local.id + ' ' + kit.local.version + ' | ' + (taskLabels[task] || task) +
      ' | ' + localResult(lesson.id, kit.local) + ' | ' + (kit.hardware ? '需现场复核' : '本机或仿真实验') + ' |';
  }).join('\n');
  const alternates = [...alternateVersions].flatMap(([id, versions]) => versions.map(({ local, hardware }) =>
    '| ' + id + ' | ' + local.id + ' ' + local.version + ' | ' + (hardware?.models.join('、') || '无真机包') +
    ' | ' + localResult(id, local) + ' |'));
  const audit = '# 课程验收矩阵\n\n' + [String(lessons.length) + ' 关', (catalog.tracks.length + 1) + ' 条路线',
    registry.fieldPackages().length + ' 个真机相关关卡'].join('，') +
    '。图示列为自绘原理图加来源图数量。逐关检查图源、参考资料、操作步骤与预期结果、源码入口和验收要求。真机状态以平台正式库中与源码包哈希匹配的复测记录为准。\n\n' +
    (execute ? '已解包检查 ' + hardwareRun.size + ' 个真机 ZIP 的离线工具与测试。矩阵列明基础样例、配套命令及现场步骤各自的检查结果。\n\n' : '') +
    '| ID | 关卡 | 图示 | 资料来源 | 实操步骤 | 工程 | 通关方式 | 工程验证 | 基线真机状态 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n' + table + '\n' +
    (alternates.length ? '\n## 候选源码版本\n\n' +
      '管理员可在源码发布中选择候选版本进行暂存或发布。各版本的真机复测记录按实际使用的包摘要登记。\n\n' +
      '| 关卡 ID | 工程版本 | 真机候选机型 | 工程验证 |\n| --- | --- | --- | --- |\n' + alternates.join('\n') + '\n' : '') + executionReport;
  if (report) {
    const output = join(root, 'reports/curriculum-verification.md');
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, audit);
    writeFileSync(join(root, 'reports/curriculum-source-inventory.md'), sourceInventoryReport());
  }
  console.log('Verified ' + lessons.length + ' lessons, ' + registry.fieldPackages().length + ' baseline field kits, ' +
    alternates.length + ' alternate lesson releases, ' + runs.size + ' local example suites and ' + hardwareRun.size + ' extracted field-tool suites.');
} finally {
  if (temporary && contained(runtime, temporary)) rmSync(temporary, { recursive: true, force: true });
}

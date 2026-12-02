import { randomBytes, randomUUID } from 'node:crypto';
import { chinaDay, chinaMidnight } from './booking-hours.mjs';
import { fieldAttempts } from './field.mjs';
import { assessmentVersion, grade, gradeCompetitionPython, pythonGraderStatus, requireAssessmentVersion, runMotionPlanPractice, runPythonPractice } from './grade.mjs';
import { bashGraderStatus, runBashPractice } from './linux-grade.mjs';
import { runRos1Practice } from './ros1-grade.mjs';
import { text } from './http.mjs';
import { acceptsModel, hardwareProgress, markLearningRoute, readHardwareAttempts, requiredRouteLessons, requiresFieldBooking, routeForLesson, scopedHardwareModels } from './learning-paths.mjs';
import { captureAssessmentRules, storeAssessmentRules } from './lesson-authoring.mjs';
import { videoEvidenceAvailable } from './manual-reviews.mjs';
import { checkOperationReceipt, encodeOperationTask } from './operation-receipts.mjs';
import { bindOperationChallenge, operationStationStatus, operationSubmissionSnapshots, prepareOperationSubmission, recordOperationSubmission } from './operation-stations.mjs';
import { competitionPracticeFor } from '../public/competition-first-task.js';
import { competitionReplayFilename, competitionReplayScript, competitionSourceLimit, competitionTask } from '../public/competition-assessment.js';
import { hasCompetitionPractice } from './competition-python.mjs';
import { evaluateConnection, simulationVersion } from './connection-simulation.mjs';
import { sshWorkshopVersion } from '../public/ssh-workshop-state.js';
import { ampAssessmentVersion, analyzeAmpWindow, evaluateAmpSubmission, parseAmpCommand } from './amp-analysis.mjs';
import { evaluateReproduction, reproductionVersion } from './reproduction-simulation.mjs';
import { evaluateVisionReplay, visionReplayVersion } from './vision-replay-assessment.mjs';
import { devicePracticeLimit, evaluateDevicePractice, hasDevicePractice } from '../public/device-lesson-assessment.js';

const operationInstructions = {
  ssh: '在课程分配的主机上核对主机指纹，进入个人练习目录，读取指定练习文件。提交相对路径、可公开的读取结果及核对主机身份的方法。',
  vpn: '验证课程指定网络和允许访问的测试服务。提交接入前后的可达性与指定页面状态摘要，省去账号、令牌及私有地址。',
  'project-repro': '使用明确的仓库提交和样例输入复现最小结果，再最多改变一个变量。提交提交号、可复查的运行命令、实际输出与对照结论。',
  'minipi-rl': '任选归档复算或独立 MuJoCo 重跑。提交所选路径、厂商提交、实际命令、至少两项带单位的对照指标与可复查输出。归档路径附自选时间窗，独立重跑附原始仿真记录。'
};

const pythonPracticeLessons = new Set(['rookie-first', 'python', 'python-function', 'rookie-python-travel', 'rookie-message', 'rookie-decision']);

const commandAssessments = new Map([
  ['/api/learn/connection-simulation', {
    available:lesson => lesson.kind === 'operation' && ['ssh', 'vpn'].includes(lesson.id),
    evaluate:(commands, lesson) => evaluateConnection(lesson.id, commands),
    version:lesson => lesson.id === 'ssh' ? sshWorkshopVersion : simulationVersion, maxLength:240
  }],
  ['/api/learn/reproduction-simulation', {
    available:lesson => lesson.id === 'project-repro' && lesson.kind === 'operation' ||
      lesson.id === 'rookie-reproduce' && lesson.kind === 'video' && !requiresFieldBooking(lesson),
    evaluate:evaluateReproduction, version:reproductionVersion, maxLength:270
  }],
  ['/api/learn/vision-replay-assessment', {
    available:lesson => lesson.id === 'rookie-vision-record' && lesson.kind === 'video' && !requiresFieldBooking(lesson),
    evaluate:(commands, _, data) => evaluateVisionReplay(commands,
      ['ball-only-missing', 'both-change', 'missing-is-zero'].includes(data.conclusion) ? data.conclusion : null),
    version:visionReplayVersion, maxLength:260
  }]
]);

function synchronizeClock(db, userId, lessonId, requested, now) {
  const clock = db.prepare('SELECT * FROM learning_clocks WHERE user_id=?').get(userId);
  if (clock?.lesson_id !== lessonId) return null;
  const seconds = Math.max(0, Math.min(requested, Math.floor((now - clock.tick_at) / 1000), 60));
  if (!seconds) return { seconds };
  // Retain at most one second of request timing variation and omit unreported idle time.
  const nextTick = Math.max(clock.tick_at + seconds * 1000, now - 1000);
  db.prepare('UPDATE learning_clocks SET tick_at=? WHERE user_id=?').run(nextTick, userId);
  return { seconds, startedAt: nextTick - seconds * 1000, endedAt: nextTick };
}

function creditDailyLearning(db, userId, lessonId, period) {
  const startDay = chinaDay(period.startedAt);
  const endDay = chinaDay(period.endedAt - 1);
  const record = db.prepare(`INSERT INTO learning_daily (user_id,lesson_id,day,seconds) VALUES (?,?,?,?)
    ON CONFLICT(user_id,lesson_id,day) DO UPDATE SET seconds=learning_daily.seconds+excluded.seconds`);
  if (startDay === endDay) {
    record.run(userId, lessonId, startDay, period.seconds);
    return;
  }
  const beforeMidnight = Math.ceil((chinaMidnight(endDay) - period.startedAt) / 1000);
  record.run(userId, lessonId, startDay, beforeMidnight);
  if (beforeMidnight < period.seconds) record.run(userId, lessonId, endDay, period.seconds - beforeMidnight);
}

export function trainingComplete(db, catalog, userId, trackId) {
  const track = catalog.tracks.find((item) => item.id === trackId);
  if (!track) return false;
  const ids = new Set(['safety', ...requiredRouteLessons(track)]);
  const complete = db.prepare("SELECT 1 FROM progress WHERE user_id=? AND lesson_id=? AND status='passed'");
  const lessons = new Map(catalog.lessons.map(lesson => [lesson.id, lesson]));
  let attempts;
  return [...ids].every(id => {
    const lesson = lessons.get(id) || id;
    if (!scopedHardwareModels(track, lesson).length) return Boolean(complete.get(userId, id));
    attempts ??= readHardwareAttempts(db, userId);
    return hardwareProgress(track, attempts, null, lesson).status === 'passed';
  });
}

export function markProgress(db, userId, lessonId, status) {
  db.prepare(`INSERT INTO progress (user_id,lesson_id,status,seconds,updated_at) VALUES (?,?,?,0,?)
    ON CONFLICT(user_id,lesson_id) DO UPDATE SET status=CASE WHEN progress.status='passed' THEN progress.status ELSE excluded.status END, updated_at=excluded.updated_at`)
    .run(userId, lessonId, status, new Date().toISOString());
}

function saveReplayAttempt(ctx, user, lesson, track, result, gradingVersion, now, confirmVersion) {
  const {db, transaction} = ctx;
  const id = randomUUID();
  const {passed, checks, answer, feedback} = result;
  const status = passed ? 'passed' : 'rejected';
  transaction(() => {
    confirmVersion();
    db.prepare(`INSERT INTO submissions (id,user_id,lesson_id,kind,status,answer,feedback,created_at,grading_version,result_checks)
      VALUES(?,?,?,'auto',?,?,?,?,?,?)`).run(id, user.id, lesson.id, status, answer, feedback, now, gradingVersion, JSON.stringify(checks));
    const pendingReview = !passed && db.prepare(`SELECT 1 FROM submissions
      WHERE user_id=? AND lesson_id=? AND kind IN ('operation','video') AND status='pending'`).get(user.id, lesson.id);
    if (!pendingReview) markProgress(db, user.id, lesson.id, status);
    markLearningRoute(db, user.id, track, lesson.id, now);
  });
  return {id, passed, status, feedback, checks, gradingVersion};
}

export async function handleLearning(ctx) {
  const { path, method, db, catalog, json, fail, needUser, body, transaction, url } = ctx;
  if (path === '/api/learn/ros1-practice' && method === 'POST') {
    needUser();
    const { trackId, source } = await body();
    const lesson = catalog.lessons.find(item => item.id === 'ros' && item.assessment?.exercise === 'ros1-publish');
    if (!lesson || typeof trackId !== 'string' || !routeForLesson(catalog, trackId, lesson.id)) fail(404, '该路线没有此 ROS 1 练习');
    if (typeof source !== 'string' || !source.trim() || source.length > 8000) fail(400, '请填写 1–8000 字的 Python 节点');
    const result = await runRos1Practice(source);
    if (result.available === false) fail(503, result.feedback);
    json({ passed: result.passed, checks: result.checks, feedback: result.feedback });
    return true;
  }
  if (path === '/api/learn/bash-practice' && method === 'POST') {
    needUser();
    const { trackId, source } = await body();
    const lesson = catalog.lessons.find(item => item.id === 'linux' && item.assessment?.type === 'bash');
    if (!lesson || typeof trackId !== 'string' || !routeForLesson(catalog, trackId, lesson.id)) fail(404, '该路线没有此 Bash 练习');
    if (typeof source !== 'string' || !source.trim() || source.length > 8000) fail(400, '请填写 1–8000 字的练习脚本');
    const result = await runBashPractice(source);
    if (result.available === false) fail(503, result.feedback);
    json({ passed: result.passed, checks: result.checks, feedback: result.feedback });
    return true;
  }
  if (path === '/api/learn/python-practice' && method === 'POST') {
    needUser();
    const { lessonId, trackId, source, mode } = await body();
    if (typeof trackId !== 'string' || !routeForLesson(catalog, trackId, lessonId)) fail(404, '该路线没有此 Python 练习');
    const contest = Boolean(competitionPracticeFor(trackId, lessonId));
    const stopEvidence = trackId === 'rookie-to-race' && lessonId === 'rookie-physical';
    const lesson = catalog.lessons.find(item => item.id === lessonId && (contest || stopEvidence && item.kind === 'video' || pythonPracticeLessons.has(lessonId) &&
      (item.id === 'rookie-first' || item.assessment?.type === 'python')));
    if (!lesson) fail(404, '该路线没有此 Python 练习');
    if (typeof source !== 'string' || !source.trim() || source.length > 8000) fail(400, '请填写 1–8000 字的练习代码');
    if (mode === 'plan-public') {
      if (lesson.id !== 'python' || lesson.assessment?.exercise !== 'motion-plan') fail(404, '该关没有动作表公开用例');
      const result = await runMotionPlanPractice(source);
      if (result.available === false) fail(503, result.feedback);
      json({ passed: result.passed, checks: result.checks || [], feedback: result.feedback });
      return true;
    }
    const result = await runPythonPractice(source);
    if (result.status === 'busy') fail(429, '练习终端正在处理一份代码，请稍后重试');
    if (result.status === 'unavailable') fail(503, '隔离 Python 练习暂不可用，请联系管理员或稍后重试');
    json(result);
    return true;
  }
  if (path === '/api/learn/operation-station' && method === 'GET') {
    const user = needUser();
    const lessonId = url.searchParams.get('lessonId');
    const trackId = url.searchParams.get('trackId');
    if (!catalog.lessons.some(lesson => lesson.id === lessonId && lesson.kind === 'operation') ||
      (trackId && !routeForLesson(catalog, trackId, lessonId))) fail(404, '找不到该连接实训');
    const status = operationStationStatus(ctx, user, lessonId);
    if (!status) fail(404, '该关卡使用普通操作核验');
    json(status);
    return true;
  }
  const codeType = path === '/api/learn/bash-status' ? 'bash' : path === '/api/learn/python-status' ? 'python' : null;
  if (codeType && method === 'GET') {
    const user = needUser();
    const lesson = catalog.lessons.find(item => item.id === url.searchParams.get('lessonId') && item.kind === 'auto' && item.assessment?.type === codeType);
    if (!lesson) fail(404, '找不到该代码实作');
    const trackId = url.searchParams.get('trackId');
    if (trackId && !routeForLesson(catalog, trackId, lesson.id)) fail(404, '该关卡不属于所选路线');
    const latest = db.prepare(`SELECT status,feedback,created_at AS createdAt,grading_version AS gradingVersion
      FROM submissions WHERE user_id=? AND lesson_id=? AND kind='auto' AND grading_version=?
      ORDER BY created_at DESC,rowid DESC LIMIT 1`).get(user.id, lesson.id, assessmentVersion(lesson));
    const status = codeType === 'bash' ? bashGraderStatus() : pythonGraderStatus(lesson);
    json({ ...status, latest: latest || null });
    return true;
  }
  const savedAttempt = method === 'GET' && /^\/api\/learn\/attempts\/([a-z0-9-]+)$/i.exec(path);
  if (savedAttempt) {
    const owner = needUser();
    const record = db.prepare('SELECT answer,grading_version AS gradingVersion FROM submissions WHERE id=? AND user_id=? AND answer IS NOT NULL')
      .get(savedAttempt[1], owner.id);
    if (!record) fail(404, '找不到这份提交内容');
    json(record);
    return true;
  }
  if (path === '/api/learn/history' && method === 'GET') {
    const user = needUser();
    const lessonId = url.searchParams.get('lessonId');
    if (!catalog.lessons.some((item) => item.id === lessonId)) fail(404, '关卡不存在');
    const trackId = url.searchParams.get('trackId');
    const track = trackId ? routeForLesson(catalog, trackId, lessonId) : null;
    if (trackId && !track) fail(404, '该关卡不属于所选路线');
    const requestedAttempt = url.searchParams.get('attempt') || '';
    const models = scopedHardwareModels(track, catalog.lessons.find(item => item.id === lessonId));
    const attempts = db.prepare(`SELECT id,kind,status,feedback,created_at AS createdAt,reviewed_at AS reviewedAt,
      file_name AS fileName,file_key,deleted_at,archived,grading_version AS gradingVersion,
      result_checks AS resultChecks,rubric_checks AS rubricChecks,rubric_snapshot AS rubricSnapshot,(answer IS NOT NULL AND kind!='read') AS hasAnswer
      FROM submissions WHERE user_id=? AND lesson_id=? ORDER BY (id=?) DESC,created_at DESC,rowid DESC LIMIT 100`)
      .all(user.id, lessonId, requestedAttempt);
    const fieldEvidence = fieldAttempts(db, attempts.map(({ id }) => id));
    const connectionEvidence = operationSubmissionSnapshots(db, attempts.filter(item => item.kind === 'operation').map(({ id }) => id));
    const sshWorkshopPassed = lessonId === 'ssh' ? Boolean(db.prepare(
      "SELECT 1 FROM submissions WHERE user_id=? AND lesson_id=? AND grading_version=? AND status='passed' LIMIT 1"
    ).get(user.id, lessonId, sshWorkshopVersion)) : undefined;
    json({ ...(lessonId === 'ssh' ? {sshWorkshopPassed} : {}), attempts: attempts.map(({ resultChecks, rubricChecks, rubricSnapshot, file_key, deleted_at, ...attempt }) => {
      const checked = new Set(JSON.parse(rubricChecks || '[]'));
      const rubric = ['passed', 'rejected'].includes(attempt.status) && rubricChecks
        ? JSON.parse(rubricSnapshot || '[]').map((title, index) => ({ title, passed: checked.has(index) })) : [];
      return { ...attempt, hasFile: attempt.kind === 'video' && videoEvidenceAvailable(ctx, file_key, deleted_at),
        checks: JSON.parse(resultChecks || '[]'), rubric, field: fieldEvidence[attempt.id] || null,
        ...(connectionEvidence[attempt.id] ? { operation: connectionEvidence[attempt.id] } : {}),
        ...(models.length ? { countsForRoute: acceptsModel(models, fieldEvidence[attempt.id]?.model) } : {}) };
    }) });
    return true;
  }
  if (!path.startsWith('/api/learn/') || method !== 'POST') return false;
  const user = needUser();
  const isVideo = path === '/api/learn/video';
  const data = isVideo ? Object.fromEntries(url.searchParams) : await body();
  if ((path === '/api/learn/start' || path === '/api/learn/time') && data.learnerId !== undefined && data.learnerId !== user.id) {
    fail(409, '登录身份已变化，请重新开始本关计时');
  }
  const findLesson = ctx.findLiveLesson ?? (id => catalog.lessons.find(item => item.id === id));
  const lesson = findLesson(data.lessonId);
  if (!lesson) fail(404, '关卡不存在');
  const confirmActiveVersion = version => {
    const live = findLesson(lesson.id);
    if (!live) fail(409, '关卡已变更。请刷新后重试。');
    requireAssessmentVersion(live, version, fail);
  };
  const track = data.trackId ? routeForLesson(catalog, data.trackId, lesson.id) : null;
  if (data.trackId && !track) fail(404, '该关卡不属于所选路线');
  const started = db.prepare('SELECT status FROM progress WHERE user_id=? AND lesson_id=?').get(user.id, lesson.id);
  const now = new Date().toISOString();
  if (path === '/api/learn/start') {
    transaction(() => {
      if (!started) markProgress(db, user.id, lesson.id, 'started');
      markLearningRoute(db, user.id, track, lesson.id, now);
      db.prepare('INSERT OR REPLACE INTO learning_clocks VALUES (?,?,?)').run(user.id, lesson.id, Date.now());
    });
    json({ ok: true });
    return true;
  }
  if (!started) fail(409, '请先开始学习该关卡');
  const commandAssessment = commandAssessments.get(path);
  if (commandAssessment) {
    const {available, evaluate, version, maxLength} = commandAssessment;
    if (!available(lesson) || !track) fail(404, '该路线没有此模拟验收');
    confirmActiveVersion(data.assessmentVersion);
    const { commands } = data;
    if (!Array.isArray(commands) || !commands.length || commands.length > 60 ||
      commands.some(command => typeof command !== 'string' || !command.trim() || command.length > maxLength || /[\r\n]/.test(command))) {
      fail(400, '请输入 1 至 60 条单行练习命令');
    }
    const result = evaluate(commands, lesson, data);
    json(saveReplayAttempt(ctx, user, lesson, track, result, typeof version === 'function' ? version(lesson) : version, now,
      () => confirmActiveVersion(data.assessmentVersion)));
    return true;
  }
  if (path === '/api/learn/amp-analysis') {
    if (lesson.id !== 'minipi-rl' || lesson.kind !== 'operation' || !track) fail(404, '该路线没有此归档复算');
    confirmActiveVersion(data.assessmentVersion);
    if (typeof data.command !== 'string' || !data.command.trim() || data.command.length > 180 || /[\r\n]/.test(data.command)) {
      fail(400, '请输入一条最多 180 字的归档复算命令');
    }
    let window;
    try { window = parseAmpCommand(data.command); }
    catch (error) { fail(400, error.message); }
    let report;
    try { report = analyzeAmpWindow(window); }
    catch { fail(503, '暂时无法读取课程归档，请联系课程维护者。'); }
    if (data.submit !== true) {
      json({report});
      return true;
    }
    const {distance, tilt, comparison} = data.answers || {};
    if (![distance, tilt].every(value => typeof value === 'number' && Number.isFinite(value)) || ![-1, 0, 1].includes(comparison)) {
      fail(400, '请填写两项指标并选择速度对照结论');
    }
    const result = evaluateAmpSubmission(data.command.trim(), report, {distance, tilt, comparison});
    const attempt = saveReplayAttempt(ctx, user, lesson, track, result, ampAssessmentVersion, now,
      () => confirmActiveVersion(data.assessmentVersion));
    json({...attempt, report});
    return true;
  }
  if (path === '/api/learn/time') {
    const requested = Math.floor(Number(data.seconds));
    if (!Number.isFinite(requested) || requested <= 0 || requested > 60) fail(400, '学习时长无效');
    const result = transaction(() => {
      const at = Date.now();
      const period = synchronizeClock(db, user.id, lesson.id, requested, at);
      if (period?.seconds) {
        db.prepare('UPDATE progress SET seconds=seconds+?,updated_at=? WHERE user_id=? AND lesson_id=?')
          .run(period.seconds, new Date(at).toISOString(), user.id, lesson.id);
        creditDailyLearning(db, user.id, lesson.id, period);
      }
      const totalSeconds = db.prepare('SELECT seconds FROM progress WHERE user_id=? AND lesson_id=?').get(user.id, lesson.id).seconds;
      return { seconds: period?.seconds ?? 0, totalSeconds, clockActive: Boolean(period) };
    });
    json(result);
    return true;
  }
  if (path === '/api/learn/challenge') {
    if (lesson.kind !== 'operation') fail(400, '此关卡无需连接验收码');
    const gradingVersion = requireAssessmentVersion(lesson, data.assessmentVersion, fail);
    const code = randomBytes(4).toString('hex').toUpperCase();
    const expires = Date.now() + 30 * 60_000;
    let assignment;
    let proofTask;
    transaction(() => {
      confirmActiveVersion(gradingVersion);
      db.prepare('INSERT OR REPLACE INTO challenges VALUES(?,?,?,?)').run(user.id, lesson.id, code, expires);
      assignment = bindOperationChallenge(ctx, user, lesson.id, code, expires);
      if (assignment?.station?.receiptRequired) {
        if (!assignment.proofContext || !ctx.operationReceiptKey?.(assignment.proofContext.stationId)) fail(503, '管理员尚未启用该环境的回执校验，请稍后重试');
        proofTask = encodeOperationTask(assignment.proofContext);
      }
    });
    json({
      code, expiresAt: assignment?.challengeExpiresAt || new Date(expires).toISOString(),
      ...(assignment ? { station: assignment.station, assignmentState: assignment.state } : {}),
      ...(proofTask ? { proofTask } : {}),
      instructions: (operationInstructions[lesson.id] || '在课程授权环境完成指定操作，并保存本人操作的可复核结果。') +
        ' 附上本次核验码，供助教检查。'
    });
    return true;
  }
  if (isVideo) {
    if (lesson.kind !== 'video') fail(400, '此关卡无需上传视频');
    requireAssessmentVersion(lesson, data.assessmentVersion, fail);
    await ctx.uploadVideo(user, lesson, data.name, track);
    return true;
  }
  if (path === '/api/learn/submit') {
    if (lesson.kind === 'video') fail(400, '请上传实训视频');
    const gradingVersion = requireAssessmentVersion(lesson, data.assessmentVersion, fail);
    const alreadyPending = db.prepare("SELECT 1 FROM submissions WHERE user_id=? AND lesson_id=? AND status='pending'").get(user.id, lesson.id);
    if (alreadyPending) fail(409, '已有一份提交正在审核');
    const source = text(data.answer, 16_000, '验收内容', lesson.kind !== 'read');
    let savedAnswer = source;
    let status = 'passed';
    let feedback = '学习完成';
    let challenge;
    let simulation;
    let checks;
    let execution;
    let ruleSnapshot;
    if (lesson.kind === 'auto') {
      const competition = hasCompetitionPractice(lesson);
      const competitionSource = competition ? text(data.practicalSource, competitionSourceLimit, '赛道编程代码', true) : undefined;
      ruleSnapshot = captureAssessmentRules(lesson);
      const result = await grade(lesson, source);
      confirmActiveVersion(gradingVersion);
      if (result.available === false) fail(503, result.feedback);
      status = result.passed ? 'passed' : 'rejected';
      feedback = result.feedback;
      simulation = result.simulation;
      checks = result.checks;
      execution = result.execution;
      if (lesson.devicePracticeVersion && hasDevicePractice(lesson.id)) {
        const program = text(data.practicalSource, devicePracticeLimit(lesson.id), '机型实操内容', true);
        const conclusion = lesson.id === 'minipi-motion' && ['delivered', 'not-confirmed'].includes(data.practicalConclusion)
          ? data.practicalConclusion : null;
        const practice = evaluateDevicePractice(lesson.id, program, conclusion);
        const passed = practice.checks.every(item => item.passed);
        checks = [...(checks || []), ...practice.checks];
        status = result.passed && passed ? 'passed' : 'rejected';
        feedback = result.feedback + (passed ? ' 机型实操通过。' : ' 机型实操仍有待核对项。');
        savedAnswer = JSON.stringify({answer:source, practical:{scope:'course_simulation', source:program, conclusion, logs:practice.logs}}, null, 2);
      }
      if (competition) {
        const programming = await gradeCompetitionPython(lesson, competitionSource);
        confirmActiveVersion(gradingVersion);
        if (programming.available === false) fail(503, programming.feedback);
        status = result.passed && programming.passed ? 'passed' : 'rejected';
        feedback = `${result.feedback} ${programming.feedback}`;
        execution = programming.execution;
        checks = [...(checks || []), ...(programming.checks || [])];
        const filename = competitionReplayFilename(lesson.id);
        const task = competitionTask(lesson.id);
        savedAnswer = JSON.stringify({answer:source, practical:{scope:'isolated_python', source:competitionSource,
          version:gradingVersion, task:task.title, command:`python3 ${filename}`, windowsCommand:`py -3 ${filename}`,
          publicCases:programming.replay ?? [], feedback:programming.feedback,
          replayScript:competitionReplayScript(task, competitionSource)}}, null, 2);
      }
    } else if (lesson.kind === 'operation') {
      challenge = db.prepare('SELECT * FROM challenges WHERE user_id=? AND lesson_id=?').get(user.id, lesson.id);
      if (!challenge || challenge.expires_at <= Date.now() || !source.toUpperCase().includes(challenge.code)) {
        fail(400, '请领取有效的验收码并写入操作记录');
      }
      if (source.replace(new RegExp(challenge.code, 'i'), '').trim().length < 8) fail(400, '请同时提交操作结果说明');
      status = 'pending';
      feedback = '已提交操作记录，等待助教验收';
    }
    const id = randomUUID();
    transaction(() => {
      confirmActiveVersion(gradingVersion);
      if (challenge && db.prepare("SELECT 1 FROM submissions WHERE user_id=? AND lesson_id=? AND status='pending'").get(user.id, lesson.id)) {
        fail(409, '已有一份提交正在审核');
      }
      const connection = challenge ? prepareOperationSubmission(ctx, user, lesson.id, challenge) : null;
      if (connection?.station?.receiptRequired) {
        const key = ctx.operationReceiptKey?.(connection.stationId);
        if (!key) fail(503, '管理员尚未启用该环境的回执校验，请稍后重试');
        const receipt = checkOperationReceipt(key, data.receipt, connection);
        if (!receipt) fail(400, '回执与本次核验码、分配环境或预期结果不符。请使用当前任务重新获取回执');
        connection.receiptVerified = true;
        connection.receiptEvidence = receipt;
        feedback = '实训环境回执已核验，等待教师核对操作过程';
      }
      if (challenge) {
        const consumed = db.prepare('DELETE FROM challenges WHERE user_id=? AND lesson_id=? AND code=? AND expires_at>?')
          .run(user.id, lesson.id, challenge.code, Date.now());
        if (!consumed.changes) fail(409, '本次核验码已用或过期。请重新领取核验码。');
      }
      const ruleSha = ruleSnapshot ? storeAssessmentRules(db, ruleSnapshot) : null;
      db.prepare(`INSERT INTO submissions (id,user_id,lesson_id,kind,status,answer,feedback,created_at,grading_version,
        rubric_snapshot,result_checks,grade_execution,rule_snapshot_sha) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, user.id, lesson.id, lesson.kind, status, savedAnswer, feedback, now, gradingVersion,
          challenge ? JSON.stringify(Array.isArray(lesson.rubric) ? lesson.rubric : []) : null,
          checks ? JSON.stringify(checks) : null, execution ? JSON.stringify(execution) : null, ruleSha);
      if (connection) recordOperationSubmission(db, id, connection);
      markProgress(db, user.id, lesson.id, status);
      markLearningRoute(db, user.id, track, lesson.id, now);
    });
    json({ id, status, passed: status === 'passed', feedback, simulation, checks, gradingVersion });
    return true;
  }
  return false;
}

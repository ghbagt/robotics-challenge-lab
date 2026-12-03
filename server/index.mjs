import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentUser, fieldReviewAccounts, handleAuth } from './auth.mjs';
import { getAccessConfig, initAccess, publicAccess, reconcileSchoolRoles } from './access-config.mjs';
import { handleBooking, initBooking, withBookingDevices } from './booking.mjs';
import { getBookingHours, initBookingHours } from './booking-hours-settings.mjs';
import { getCommunitySettings, grantRegistration, handleCommunity, initCommunity, mergeCatalog } from './community.mjs';
import { materials, videoFiles } from './files.mjs';
import { fieldAttemptScope, fieldReadiness, handleField, initField, requiresFieldBooking, validateFieldAttempt } from './field.mjs';
import { assessmentVersion, requireAssessmentVersion } from './grade.mjs';
import { handleGraderSelfCheck, initGraderChecks } from './grader-self-check.mjs';
import { initKitReleases, loadKits } from './kits.mjs';
import { HttpError, fail, json, readJson, sendFile } from './http.mjs';
import { handleLab, initLab, labFor } from './lab.mjs';
import { getLabLocation, handleLabLocation } from './lab-location.mjs';
import { handleLearning, trainingComplete } from './learning.mjs';
import { handleExams, initExams } from './exams.mjs';
import { handleReviewInbox } from './review-inbox.mjs';
import { initMaterialReleases } from './material-releases.mjs';
import { protectedLessonImagePath } from './lesson-authoring.mjs';
import { isCourseFigurePath } from '../public/course-figure-path.js';
import { smtpConfigured } from './access-mailbox.mjs';
import { parseOperationKeys } from './operation-receipts.mjs';
import { inspectPublishedFieldEvidence, readOperationsReadiness } from './operations-readiness.mjs';
import { handleOperationStations } from './operation-stations.mjs';
import { handleScrimmagePractice } from './scrimmage-practice.mjs';
import { atomic, openDatabase } from './storage.mjs';
import { handleTeamPrep } from './team-prep.mjs';
import { learningRoutes, scopedRouteProgress } from './learning-paths.mjs';
import { motionPlanPublicCases } from './python-motion-assessment.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const projectPath = (path) => resolve(projectRoot, path);
const publicRoot = projectPath('public');
function loadJson(file, fallback) {
  try { return JSON.parse(readFileSync(projectPath(file), 'utf8').replace(/^\uFEFF/, '')); }
  catch (error) { if (error.code === 'ENOENT' && fallback !== undefined) return fallback; throw error; }
}
function option(name, fallback, minimum, maximum) {
  const value = process.env[name] === undefined || process.env[name] === '' ? fallback : Number(process.env[name]);
  if (!Number.isInteger(value) || value < minimum || value > maximum) throw new Error(`${name} 配置无效`);
  return value;
}
function coordinate(name, limit) {
  const value = process.env[name];
  if (!value?.trim()) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > limit) throw new Error(`${name} 配置无效`);
  return number;
}

const host = process.env.HOST || '127.0.0.1';
const port = option('PORT', 3180, 0, 65535);
const dataDir = projectPath(process.env.DATA_DIR || '.runtime/data');
const loopbackNames = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
function isLoopbackOrigin(origin) {
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && loopbackNames.has(url.hostname) && Boolean(url.host);
  } catch { return false; }
}
const configuredOrigin = process.env.APP_ORIGIN;
const localTestAllowed = loopbackNames.has(host) && (!configuredOrigin || isLoopbackOrigin(configuredOrigin));
const accessDb = openDatabase(dataDir);
initAccess(accessDb);
const activeAccessAtStartup = getAccessConfig(accessDb, localTestAllowed);
if (activeAccessAtStartup.mode === 'email') atomic(accessDb, () => reconcileSchoolRoles(accessDb, activeAccessAtStartup));
initCommunity(accessDb);
initExams(accessDb);
initBooking(accessDb);
initBookingHours(accessDb);
initField(accessDb);
initKitReleases(accessDb);
initMaterialReleases(accessDb);
initGraderChecks(accessDb);
initLab(accessDb);
const trialDir = resolve(dataDir, 'trial');
const trialDb = localTestAllowed ? openDatabase(trialDir) : null;
if (trialDb) {
  initCommunity(trialDb);
  initExams(trialDb);
  initBooking(trialDb, { demo: true });
  initBookingHours(trialDb);
  initField(trialDb);
  initKitReleases(trialDb);
  initMaterialReleases(trialDb);
  initGraderChecks(trialDb);
  initLab(trialDb);
}
const official = { db: accessDb, video: videoFiles(accessDb, dataDir), fieldEvidenceDir: resolve(dataDir, 'field-evidence') };
const trial = trialDb ? { db: trialDb, video: videoFiles(trialDb, trialDir), fieldEvidenceDir: resolve(trialDir, 'field-evidence') } : null;
const baseCatalog = loadJson('content/catalog.json');
const fieldGuide = loadJson('content/field-guide.json');
baseCatalog.tracks = [fieldGuide.track, ...baseCatalog.tracks];
baseCatalog.lessons = [...fieldGuide.lessons, ...baseCatalog.lessons];
const tutorialSections = ['materials', 'practice', 'review'];
const dualBootTutorial = readFileSync(projectPath('content/guides/windows-ubuntu-dual-boot.md'), 'utf8').trim();
const dualBootLessons = new Set(['minipi-rl', 'ssl-ball-freshness', 'minipi-soccer-calibration', 'minipi-dance-clip']);
const tutorialFiles = new Set(readdirSync(projectPath('content/rookie-tutorials')));
const tutorialLessonIds = baseCatalog.lessons.map(({id}) => id).filter(id =>
  fieldGuide.track.requiredLessons.includes(id) || tutorialFiles.has(id + '.md'));
const lessonTutorials = new Map(tutorialLessonIds.map(id => {
  const text = readFileSync(projectPath('content/rookie-tutorials/' + id + '.md'), 'utf8').replace(/\r\n/g, '\n');
  const pieces = text.split(/^<!-- (materials|practice|review) -->\s*$/m);
  const sections = Object.fromEntries(pieces.slice(1).filter((_, i) => i % 2 === 0).map((name, i) => [name, pieces[2 * i + 2].trim()]));
  if (pieces[0].trim() || pieces.length !== 7 || tutorialSections.some(name => !sections[name])) {
    throw new Error('Incomplete lesson tutorial: ' + id);
  }
  if (dualBootLessons.has(id)) sections.practice += '\n\n' + dualBootTutorial;
  return [id, sections];
}));
const guidedKits = {
  linux: { folder: 'foundations/1.0.5', guide: 'linux.md', starter: 'collect_stops.sh', practiceAt: '## 第 3 步' },
  python: { folder: 'foundations/1.0.6', guide: 'python.md', starter: 'summarize_plan.py', practiceAt: '## 第 3 步', reader: 'mini-py' },
  ros: { folder: 'perception/1.0.8', guide: 'ros1.md', starter: 'publish_twist.py', practiceAt: '## 第 2 步', reader: 'mini-ros' }
};
const guidedStarters = new Map();
const guidedReaders = {};
for (const [id, kit] of Object.entries(guidedKits)) {
  const root = 'content/kit-releases/' + kit.folder + '/';
  const guide = readFileSync(projectPath(root + 'guide/' + kit.guide), 'utf8');
  const at = guide.indexOf(kit.practiceAt);
  if (at < 0) throw new Error('Missing practice steps for ' + id);
  if (!lessonTutorials.has(id)) {
    lessonTutorials.set(id, { materials: guide.slice(0, at).trim(), practice: guide.slice(at).trim() });
  }
  guidedStarters.set(id, readFileSync(projectPath(root + 'starter/' + kit.starter), 'utf8'));
  if (kit.reader) guidedReaders[kit.reader] = guide;
}
const lessonVisuals = loadJson('content/lesson-visuals.json', {});
const lessonVideoPaths = new Map([1000, 3000, 4999].map(step => [
  '/assets/course-videos/dance-sim-' + step + '.mp4',
  'content/course-videos/dance-sim-' + step + '.mp4'
]));
lessonVideoPaths.set('/assets/course-videos/rosman-servo-replacement.mp4', 'content/course-videos/rosman-servo-replacement.mp4');
const imageNames = new Map(Object.values(lessonVisuals).flatMap(({ diagram, figures = [] }) => [diagram, ...figures])
  .flatMap(figure => figure?.src ? [[figure.src, figure.title || figure.alt]] : []));
const figureAssets = readdirSync(resolve(publicRoot, 'assets/lessons'), { withFileTypes: true })
  .filter(item => item.isFile()).map(({ name }) => '/assets/lessons/' + name)
  .filter(path => protectedLessonImagePath.test(path) && !path.includes('..'))
  .sort((left, right) => left.localeCompare(right)).map(src => ({ src, label: imageNames.get(src) || src.split('/').at(-1) }));
const assessmentUpgrades = loadJson('content/assessment-upgrades.json', {});
baseCatalog.lessons = baseCatalog.lessons.map((lesson) => {
  if (guidedStarters.has(lesson.id)) lesson = { ...lesson, starterCode: guidedStarters.get(lesson.id) };
  const upgrade = assessmentUpgrades[lesson.id];
  if (upgrade) lesson = { ...lesson, prompt: upgrade.intro || lesson.prompt, criteria: upgrade.cases ? null : lesson.criteria, assessment: upgrade };
  const visual = lessonVisuals[lesson.id];
  if (!visual) return lesson;
  const rubric = lesson.rubric || (['video', 'operation'].includes(lesson.kind) ? visual.checklist : undefined);
  return {
    ...lesson, summary: visual.summary, diagram: visual.diagram, figures: visual.figures,
    steps: lesson.steps?.length ? lesson.steps : visual.steps,
    checklist: visual.checklist,
    deliverable: lesson.deliverable || visual.deliverable, rubric
  };
});
const originalLessons = new Map(baseCatalog.lessons.map(lesson => [lesson.id, lesson]));
const kits = loadKits(projectPath('content/kits'), new Set(baseCatalog.lessons.map(lesson => lesson.id)));
const sourceInventory = loadJson('content/inventory.json', { files: [], sources: [] });
const deviceFile = loadJson(process.env.DEVICES_FILE || 'lab-devices.json', []);
const devices = new Map((baseCatalog.devices || []).map((item) => [item.id, item]));
for (const item of deviceFile) {
  if (!/^[a-z0-9_-]{1,80}$/i.test(item.id || '') || typeof item.model !== 'string' ||
      !['available', 'maintenance', 'pending'].includes(item.status)) throw new Error('lab-devices.json 中有无效设备');
  devices.set(item.id, { ...devices.get(item.id), ...item });
}
baseCatalog.devices = [...devices.values()];

const latitude = coordinate('LAB_LATITUDE', 90);
const longitude = coordinate('LAB_LONGITUDE', 180);
const settings = {
  appName: '武汉大学机器人通关实验室',
  labLabel: process.env.LAB_LABEL || '武汉大学动力与机械学院实验中心',
  locationReady: latitude !== null && longitude !== null,
  radiusMeters: option('LAB_RADIUS_METERS', 150, 5, 5000),
  maxAccuracy: option('LAB_MAX_ACCURACY_METERS', 200, 5, 5000),
  openHour: option('LAB_OPEN_HOUR', 9, 0, 23), closeHour: option('LAB_CLOSE_HOUR', 18, 1, 24),
  slotMinutes: option('LAB_SLOT_MINUTES', 60, 15, 360), bookingDays: option('LAB_BOOKING_DAYS', 14, 1, 90),
  maxVideoMB: option('MAX_VIDEO_MB', 128, 1, 1024),
  videoRetentionDays: option('VIDEO_RETENTION_DAYS', 90, 1, 3650),
  technicalContact: process.env.LAB_TECHNICAL_CONTACT || '',
  latitude, longitude,
};
if ((settings.closeHour - settings.openHour) * 60 < settings.slotMinutes) throw new Error('设备开放时段须至少容纳一个预约单元');
const resources = materials(sourceInventory, loadJson(process.env.MATERIAL_ACCESS_FILE || 'material-access.json', {}),
  { ...loadJson('content/material-readers.json', {}), ...guidedReaders });
function loadOperationKeys() {
  if (!process.env.OPERATION_KEYS_FILE) return new Map();
  try { return parseOperationKeys(loadJson(process.env.OPERATION_KEYS_FILE)); }
  catch { throw new Error('读取训练环境的回执密钥配置失败，请检查文件和格式'); }
}
const operationKeys = loadOperationKeys();
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
};
function setHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:");
}
function checkOrigin(req, method) {
  if (['GET', 'HEAD'].includes(method)) return;
  const origin = req.headers.origin;
  const expected = process.env.APP_ORIGIN;
  if (origin && origin !== expected) {
    let uri;
    try { uri = new URL(origin); } catch { fail(403, '请求来源无效'); }
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname);
    if (uri.host !== req.headers.host || (expected && !loopback)) fail(403, '请求来源无效');
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, '请求来源无效');
}
function isDirectLocal(req) {
  if (!localTestAllowed || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return false;
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host || '')) return false;
  const origin = req.headers.origin;
  return (!origin || isLoopbackOrigin(origin)) &&
    !Object.keys(req.headers).some((name) => name === 'forwarded' || name === 'x-real-ip' || name.startsWith('x-forwarded-') ||
      ['cf-connecting-ip', 'true-client-ip', 'via'].includes(name));
}
function invalidateAccessSessions() {
  for (const data of [official, trial]) data?.db.exec('DELETE FROM sessions; DELETE FROM email_codes');
}
function progressFor(db, user) {
  if (!user) return {};
  return Object.fromEntries(db.prepare(`SELECT p.lesson_id,p.status,p.seconds,p.updated_at,
    (SELECT s.feedback FROM submissions s WHERE s.user_id=p.user_id AND s.lesson_id=p.lesson_id
      ORDER BY s.created_at DESC,s.rowid DESC LIMIT 1) AS feedback
    FROM progress p WHERE p.user_id=?`).all(user.id)
    .map(({ lesson_id, status, seconds, feedback, updated_at }) => [lesson_id, { status, seconds, feedback, updatedAt: updated_at }]));
}
function publicLesson({ id, title, description, kind, category, minutes, keywords, published, relatedLesson }) {
  const link = typeof relatedLesson?.track === 'string' && typeof relatedLesson.lesson === 'string'
    ? { track: relatedLesson.track, lesson: relatedLesson.lesson } : undefined;
  return {
    id, title, description, kind, category, minutes, published,
    keywords: Array.isArray(keywords) ? keywords.filter(item => typeof item === 'string') : typeof keywords === 'string' ? keywords : undefined,
    relatedLesson: link
  };
}

function bootstrap(db, user, catalog, access, settings) {
  const { tracks, lessons, devices: equipment, awards, notices, mentors } = catalog;
  const progress = progressFor(db, user);
  const releasedLinks = user ? resources.releasedLessonLinks(db, lessons) : new Set();
  const lessonResourceIds = (curated, authored) => {
    const published = authored?.filter(id => releasedLinks.has(id));
    return published?.length ? [...new Set([...(curated || []), ...published])] : curated;
  };
  return {
    catalog: {
      tracks,
      lessons: lessons.map(({ assessment, assessmentRevision, body, prompt, options, rubric, steps, sources, resourceIds, localMaterialIds, deliverable, mistakes, starterCode, simulation, summary, diagram, figures, checklist, objectives, ...entry }) => user
        ? {
          ...entry, body, prompt, rubric, steps, sources, resourceIds: lessonResourceIds(resourceIds, localMaterialIds), deliverable, mistakes, starterCode, simulation, summary, diagram, figures, checklist, objectives,
          ...(lessonTutorials.has(entry.id) ? { tutorial: lessonTutorials.get(entry.id) } : {}),
          assessmentType: assessment?.type, options: options || assessment?.options,
          ...(entry.id === 'python' && assessment?.exercise === 'motion-plan' ? {motionPlanPublicCases} : {}),
          assessmentVersion: assessmentVersion({ ...entry, assessment, assessmentRevision }),
          ...(entry.id === 'rookie-first' ? { pythonPractice: true } : {}),
          ...(entry.id === 'linux' && assessment?.type === 'bash' ? { bashPractice: true } : {}),
          ...(entry.id === 'ros' && assessment?.exercise === 'ros1-publish' ? { ros1Practice: true } : {}),
          ...(entry.id === 'rookie-reproduce' && entry.kind === 'video' ? { videoReplayNotes: true } : {}),
          hasKit: Boolean(kits.get(entry.id, db, { privileged: ['teacher', 'admin'].includes(user.role) })), fieldRequired: requiresFieldBooking(entry),
          questions: assessment?.questions?.map(({ id, prompt, options }) => ({ id, prompt, options })),
          assessmentCases: assessment?.cases?.map(({ id, title, input }) => ({ id, title, input }))
        }
        : publicLesson(entry)),
      devices: equipment, awards: awards || [], notices: notices || [],
      mentors: (mentors || []).map(({ email, contact, ...entry }) => entry)
    },
    user, access, progress, routeProgress: scopedRouteProgress(db, catalog, user?.id, progress),
    learningRoutes: learningRoutes(db, user?.id), pendingAssessments: user ? db.prepare("SELECT COUNT(*) AS total FROM submissions WHERE user_id=? AND status='pending'").get(user.id).total : 0,
    lab: labFor(db, user?.id),
    settings: {
      labLabel: settings.labLabel, locationReady: settings.locationReady,
      maxVideoMB: settings.maxVideoMB, openHour: settings.openHour, closeHour: settings.closeHour,
      slotMinutes: settings.slotMinutes, bookingDays: settings.bookingDays,
      videoRetentionDays: getCommunitySettings(db).videoRetentionDays ?? settings.videoRetentionDays
    },
    materialCount: sourceInventory.files.length
  };
}

function activeSession(req) {
  const access = getAccessConfig(accessDb, localTestAllowed);
  const localRequest = isDirectLocal(req);
  const shownAccess = publicAccess(access, localRequest);
  const { db, video, fieldEvidenceDir } = shownAccess.testAvailable ? trial : official;
  return { access, localRequest, shownAccess, db, video, fieldEvidenceDir, user: currentUser(req, db, access, localRequest) };
}
async function api(req, res, url, path, method) {
  const { access, localRequest, shownAccess, db, video, fieldEvidenceDir, user } = activeSession(req);
  const readLabLocation = () => getLabLocation(db, settings);
  const { latitude, longitude, radiusMeters, maxAccuracy, locationReady, source: locationSource } = readLabLocation();
  const readBookingHours = () => getBookingHours(db, settings);
  const hours = readBookingHours();
  const currentSettings = { ...settings, openHour: hours.openHour, closeHour: hours.closeHour,
    slotMinutes: hours.slotMinutes, bookingDays: hours.bookingDays, latitude, longitude, radiusMeters, maxAccuracy, locationReady, locationSource };
  const catalog = withBookingDevices(db, mergeCatalog(db, baseCatalog), settings);
  const findLiveLesson = id => {
    if (typeof id !== 'string') return undefined;
    const original = originalLessons.get(id);
    const row = db.prepare("SELECT value FROM community_entry WHERE kind='lesson' AND id=?").get(id);
    return row ? { ...original, ...JSON.parse(row.value) } : original;
  };
  const needUser = () => {
    if (!user) fail(401, shownAccess.testAvailable ? '请先选择测试身份' : '请先完成武大邮箱核验');
    return user;
  };
  const needAdmin = () => {
    const operator = needUser();
    if (operator.role !== 'admin') fail(403, '需要后台管理权限');
    return operator;
  };
  const needTeacher = () => {
    const operator = needUser();
    if (!['teacher', 'admin'].includes(operator.role)) fail(403, '需要教师或管理员权限');
    return operator;
  };
  const readFieldReadiness = exact => fieldReadiness(db, exact, fieldEvidenceDir);
  const ctx = {
    req, res, url, path, method, user, db, accessDb, access, shownAccess, localRequest, localTestAllowed, invalidateAccessSessions, catalog,
    settings: currentSettings, fail, needUser, needAdmin, needTeacher, fieldEvidenceDir,
    findLiveLesson, figureAssets, operationReceiptKey: id => operationKeys.get(id),
    lessonMaterialLinks: ids => resources.lessonLinks(db, ids),
    prepareLessonMaterialLinks: ids => resources.prepareLessonLinks(db, ids, fail),
    readFieldReviewers: () => fieldReviewAccounts(db, getAccessConfig(accessDb, localTestAllowed), localRequest),
    readBookingDevices: () => withBookingDevices(db, mergeCatalog(db, baseCatalog), currentSettings).devices,
    readBookingHours, readLabLocation, bookingHoursDefaults: settings,
    lookupPackage: (sha, lessonId) => kits.findField(sha, lessonId, db),
    fieldPackageForBooking: (lessonId, checkedInAt) => kits.fieldPackageForBooking(db, lessonId, checkedInAt),
    fieldPackages: () => kits.fieldPackages(db),
    wasFieldPackagePublished: (pkg, at) => kits.wasFieldPackagePublished(db, pkg.lessonId, pkg.sha256, at),
    lookupFieldCandidate: (sha, lessonId) => kits.fieldCandidates(db, lessonId).find(item => item.sha256 === sha),
    fieldCandidates: () => kits.fieldCandidates(db),
    readFieldReadiness,
    readOperationsReadiness: () => readOperationsReadiness(ctx),
    approvedFieldModels: async (exact) => {
      const normalize = (name) => name.toLowerCase().replace(/\s+/g, '');
      const { records } = await readFieldReadiness(exact);
      return exact.models.filter(model => records.some(record => normalize(record.model) === normalize(model)));
    },
    body: () => readJson(req), json: (payload, status) => json(res, payload, status),
    transaction: (action) => atomic(db, action),
    trainingComplete: (id, trackId) => trainingComplete(db, catalog, id, trackId),
    cleanupVideos: (days, operator) => video.cleanup(days ?? settings.videoRetentionDays, { source: 'manual', actorName: operator?.name }),
    readVideoRetention: days => video.retention.report(days ?? settings.videoRetentionDays),
    videoRetentionOutcome: id => video.retention.outcome(id),
    uploadVideo: async (member, lesson, name, track) => {
      const gradingVersion = assessmentVersion(lesson);
      const hash = url.searchParams.get('packageSha256');
      const bookingId = url.searchParams.get('bookingId');
      const field = fieldAttemptScope(ctx, member, lesson, bookingId, hash);
      if (field) await fieldReadiness(db, field.pkg, fieldEvidenceDir);
      const verifyField = () => {
        const current = findLiveLesson(lesson.id);
        if (!current) fail(409, '关卡已变更。请刷新后重试。');
        requireAssessmentVersion(current, gradingVersion, fail);
        return validateFieldAttempt(ctx, member, current, bookingId, hash, track);
      };
      return video.upload(ctx, member, lesson, name, verifyField, track);
    },
    downloadVideo: (id, inline) => video.download(ctx, id, inline),
    videoAvailable: (key) => video.available(key),
    changeVideoArchive: (key, archived) => video.changeArchive(key, archived)
  };
  if (method === 'GET' && path === '/api/bootstrap') return ctx.json(bootstrap(db, user, catalog, shownAccess, currentSettings));
  if (await handleExams(ctx)) return;
  if (method === 'POST' && path === '/api/admin/field-readiness') {
    ctx.needAdmin();
    const input = await ctx.body();
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length) {
      fail(400, '放行核验按当前公开版本执行');
    }
    return ctx.json(await inspectPublishedFieldEvidence(ctx));
  }
  if (method === 'GET' && path.startsWith('/api/learn/files/')) return video.download(ctx, path.slice('/api/learn/files/'.length), false, false);
  if (await handleAuth(ctx, grantRegistration) || await handleField(ctx) || await kits.handle(ctx) || handleReviewInbox(ctx) || handleScrimmagePractice(ctx) || await handleLearning(ctx) || await handleBooking(ctx) || await handleLab(ctx) || await handleLabLocation(ctx, settings) || await resources.handle(ctx) || await handleTeamPrep(ctx) || await handleOperationStations(ctx) || await handleGraderSelfCheck(ctx) || await handleCommunity(ctx)) return;
  fail(404, '接口不存在');
}

const server = createServer(async (req, res) => {
  setHeaders(res);
  try {
    const url = new URL(req.url, 'http://local');
    const method = req.method || 'GET';
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { fail(400, '路径无效'); }
    if (path.startsWith('/api/')) {
      checkOrigin(req, method);
      await api(req, res, url, path, method);
      return;
    }
    if (!['GET', 'HEAD'].includes(method)) fail(405, '请求方法无效');
    const lessonVideo = lessonVideoPaths.get(path);
    if (lessonVideo) {
      if (!activeSession(req).user) fail(401, '请进入平台后查看课程视频');
      await sendFile(req, res, projectPath(lessonVideo), { type:'video/mp4', cache:'private, no-store', range:true });
      return;
    }
    if (path === '/assets/course-audio/tonypi-beat-demo.wav') {
      if (!activeSession(req).user) fail(401, '请进入平台后收听课程音频');
      await sendFile(req, res, projectPath('content/course-audio/tonypi-beat-demo.wav'),
        { type:'audio/wav', cache:'private, no-store', range:true });
      return;
    }
    if (path === '/booking') {
      res.writeHead(308, { Location: '/booking/' }).end();
      return;
    }
    if (path === '/') path = '/index.html';
    if (path === '/booking/') path = '/booking/index.html';
    const lessonAsset = isCourseFigurePath(path);
    if ((!lessonAsset && !/^\/(?:assets\/|booking\/)?[a-z0-9][a-z0-9._-]*$/i.test(path)) || path.includes('..')) fail(404, '页面不存在');
    if (lessonAsset && !activeSession(req).user) fail(401, '请进入平台后查看课程图示');
    const type = mime[extname(path)];
    if (!type) fail(404, '页面不存在');
    await sendFile(req, res, resolve(publicRoot, '.' + path), { type, cache: lessonAsset ? 'private, no-store' : 'no-cache' });
  } catch (error) {
    if (res.headersSent) { if (!res.writableEnded) res.destroy(); return; }
    if (!(error instanceof HttpError)) console.error(error.message);
    json(res, { error: error instanceof HttpError ? error.message : '服务暂时无法完成请求' }, error instanceof HttpError ? error.status : 500);
  }
});
server.requestTimeout = 180_000;
server.listen(port, host, () => {
  const bound = server.address();
  const address = host === '::1' ? '[::1]' : host;
  console.log(`Local http://${address}:${bound.port}/`);
  const login = getAccessConfig(accessDb, localTestAllowed);
  if (login.mode === 'email' && (!login.adminEmails.length || !smtpConfigured(login))) {
    console.log('正式校邮待配置。尚需管理员武大邮箱和完整 SMTP 配置。');
  }
});
const purge = setInterval(() => {
  for (const data of [official, trial]) {
    if (!data) continue;
    try {
      const result = data.video.cleanup(getCommunitySettings(data.db).videoRetentionDays ?? settings.videoRetentionDays);
      if (result.failed) console.error('部分到期视频待重试');
    } catch { console.error('暂时无法执行定时视频清理'); }
  }
}, 3600_000);
purge.unref();
server.on('close', () => { clearInterval(purge); trialDb?.close(); accessDb.close(); });

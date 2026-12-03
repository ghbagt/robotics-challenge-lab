import { bindLessonKits, fieldAttemptSelector, fieldPracticePanel, kitPanel } from './lesson-kits.js';
import { bindLabBooking, bindLabFieldHandoff, bookingScope, renderLabBooking } from './lab-booking.js';
import { bindLessonInteractive, lessonInteractive } from './lesson-interactives.js';
import { bindPythonTerminal, pythonTerminalPractice } from './python-terminal-practice.js';
import { bindPythonPlanCheck, pythonPlanCheck } from './python-plan-practice.js';
import { bindVisionTerminal, visionTerminal } from './vision-terminal.js';
import { bindLinuxScriptPractice, linuxScriptPractice } from './linux-practice.js';
import { bindRos1PublisherPractice, ros1PublisherPractice } from './ros1-practice.js';
import { bindCodeIndent } from './code-indent.js';
import { lessonProgress, recentLearning, requiredLessons, routeSummary } from './learning-progress.js';
import { bindOperationTraining, operationReceiptMarkup, operationTaskMarkup, usesConnectionStation } from './operation-training.js';
import { bindCommandAssessment, commandAssessment, hasCommandAssessment } from './connection-assessment.js';
import { ampAnalysisMarkup, bindAmpAnalysis } from './amp-analysis.js';
import { bindDanceMotionPractice, danceMotionPractice, dancePolicyPlaybacks } from './dance-motion-practice.js';
import { bindDevicePractice, devicePracticeExtension, devicePracticeField } from './device-lesson-assessment.js';
import { assessmentDraftKey, assessmentDrafts, bindAssessmentDraft } from './assessment-drafts.js';
import { renderKitMarkdown } from './kit-markdown.js';
import { isCourseFigurePath } from './course-figure-path.js';
import { sshExplanation } from './ssh-workshop.js';
import { gradeRobotRoute } from './robot-route.js';
import { bindScreenRecording, screenRecordingMarkup } from './screen-recording.js';
import { competitionFirstTasks } from './competition-first-task.js';
import { bindRaceTrace, raceTraceMarkup } from './competition-trace.js';
import { bindCompetitionPractice, competitionPracticeField, competitionPracticeVersion, competitionReplayFilename } from './competition-assessment.js';

const labels = {
  passed: '已通关', pending: '待审核', rejected: '待修改', failed: '待修改', started: '学习中',
  booked: '已预约', cancelled: '已取消', checked_in: '实训中', completed: '已签退', interrupted: '实训已中止',
  open: '待处理', resolved: '已处理', expired: '已到期', pending_device: '待登记', maintenance: '维护中',
};
const lessonKinds = {read: '阅读', auto: '自动验收', video: '视频验收', operation: '操作核验'};
const localTime = new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false});
const fullTime = new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false});
const repairTime = new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short'});
let activeLessonClock;
let previousClockSave = Promise.resolve();
const routePlayback = new Map();
const retryDrafts = new Map();
const assessmentFeedback = new Map();
const videoReceipts = new Map();
const operationRetryKey = (user, lesson) => `${user.id}:${lesson.id}:${lesson.assessmentVersion || ''}`;

function heading(title, description, esc, extra = '') {
  return `<div class="section-head training-section-head"><div><h1>${esc(title)}</h1><p>${esc(description)}</p></div>${extra}</div>`;
}

function navButton(label, view, params = {}, classes = 'btn') {
  return `<a class="${classes}" href="#/${view}${Object.keys(params).length ? `?${new URLSearchParams(params).toString().replaceAll('&', '&amp;')}` : ''}">${label}</a>`;
}

function accessButton(ctx, view, classes = 'btn btn-primary') {
  const query = ctx.params.toString();
  const next = '#/' + view + (query ? '?' + query : '');
  return navButton(ctx.data.access?.testAvailable ? '以测试身份继续' : '登录或注册', 'account', { next }, classes);
}

function statusBadge(status, esc) {
  return `<span class="pill training-status${status === 'passed' ? ' training-passed' : ''}">${esc(labels[status] || status || '未开始')}</span>`;
}

function orderedLessons(track) {
  return [...requiredLessons(track).filter(id => !track.lessons.includes(id)), ...track.lessons];
}

function duration(seconds) {
  const value = Number(seconds) || 0;
  const minutes = Math.floor(value / 60);
  if (value < 60) return `${value} 秒`;
  return minutes < 60 ? `${minutes} 分钟` : `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`;
}

function showTime(timestamp, formatter = fullTime) {
  const value = new Date(timestamp);
  return timestamp && Number.isFinite(value.getTime()) ? formatter.format(value) : '—';
}

function lessonBody(body, esc) {
  const paragraphs = Array.isArray(body) ? body : String(body || '').split(/\r?\n\s*\r?\n/u);
  return paragraphs.filter(Boolean).map(paragraph => `<p>${esc(paragraph)}</p>`).join('');
}

function lessonList(items, heading, esc) {
  if (!Array.isArray(items) || !items.length) return '';
  return `<section class="training-worksheet"><h3>${heading}</h3><ul class="training-notes">
    ${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></section>`;
}

function lessonSources(lesson, esc) {
  const sources = (Array.isArray(lesson.sources) ? lesson.sources : []).flatMap(item => {
    try {
      const url = new URL(item.url);
      return url.protocol === 'https:' ? [`<li><a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer"><span>${esc(item.title || url.hostname)}</span><small>${esc(url.hostname)}</small><span aria-hidden="true">↗</span></a></li>`] : [];
    } catch { return []; }
  });
  return sources.length ? `<section class="training-worksheet"><h3>参考资料</h3><ul class="learning-sources">${sources.join('')}</ul></section>` : '';
}

function lessonWorksheet(lesson, esc) {
  const steps = Array.isArray(lesson.steps) ? lesson.steps : [];
  return `${steps.length ? `<section class="training-worksheet"><h3>操作步骤</h3>
        <ol class="training-steps">${steps.map((item, index) => `<li><div><h4>${esc(item.title || ('步骤 ' + (index + 1)))}</h4>
          <div class="training-copy">${lessonBody(item.action, esc)}</div>
          ${item.expected ? `<div class="training-copy training-expected"><strong>预期结果</strong>${lessonBody(item.expected, esc)}</div>` : ''}
        </div></li>`).join('')}</ol></section>` : ''}
    ${lessonList(lesson.checklist, '动手前自查', esc)}
    ${lessonList(lesson.mistakes, '排查要点', esc)}`;
}

function protectedFigure(item, esc, zoom) {
  if (!item || !isCourseFigurePath(item.src)) return '';
  const alt = item.alt || item.title || '课程原理图';
  const image = `<img src="${esc(item.src)}" alt="${esc(alt)}" loading="lazy">`;
  const visual = zoom ? `<button type="button" data-learning-enlarge="${esc(item.src)}"
    data-alt="${esc(alt)}" data-caption="${esc(item.caption || item.title || '')}" aria-label="放大查看 ${esc(alt)}">
    ${image}<span aria-hidden="true">放大 ↗</span></button>` : image;
  return `<figure class="learning-figure${item.inline ? ' learning-figure-inline' : ''}${item.layout === 'robot' ? ' learning-figure-robot' : ''}">${visual}
    <figcaption><strong>${esc(item.title || '资料图')}</strong>
      ${item.caption ? `<span>${esc(item.caption)}</span>` : ''}
      ${item.source ? `<small>${esc(item.source)}</small>` : ''}</figcaption></figure>`;
}

function lessonFigures(lesson, esc, zoom = true) {
  if (lesson.id === 'ssh') return '';
  const diagram = lesson.diagram?.inline ? null : lesson.diagram;
  const main = protectedFigure(diagram, esc, zoom);
  const nodes = Array.isArray(diagram?.nodes) ? diagram.nodes : [];
  const transcript = nodes.length ? `<ol>${nodes.map(node => `<li><strong>${esc(node.title)}</strong><small>${esc(node.detail)}</small></li>`).join('')}</ol>` : '';
  const summary = transcript ? (main ? `<details class="learning-diagram learning-diagram-transcript"><summary>看图要点</summary>${transcript}</details>` :
    `<section class="learning-diagram"><h3>${esc(diagram.title)}</h3><p>${esc(diagram.caption || '')}</p>${transcript}</section>`) : '';
  const sourceImages = (lesson.figures || []).filter(item => !item.inline).map(item => protectedFigure(item, esc, zoom)).filter(Boolean).join('');
  return `${main}${summary}${sourceImages ? `<div class="learning-figure-grid">${sourceImages}</div>` : ''}`;
}

export function renderLessonAuthoringPreview(lesson, section, esc) {
  if (section === 'practice') return '<article class="card learning-panel"><h2>动手实操</h2>' +
    lessonWorksheet(lesson, esc) + (lesson.deliverable ? '<div class="learning-deliverable"><h3>完成后保留</h3>' +
    lessonBody(lesson.deliverable, esc) + '</div>' : '') + '</article>';
  if (section === 'review') {
    const rubric = Array.isArray(lesson.rubric) ? lesson.rubric : [];
    const questions = lesson.assessment?.questions || [];
    const choices = lesson.assessment?.options || [];
    const cases = Array.isArray(lesson.assessment?.cases) ? lesson.assessment.cases : [];
    const options = (items) => '<ul class="training-notes">' + items.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul>';
    return '<article class="card learning-panel training-assessment"><h2>关卡验收</h2>' +
      (lesson.deliverable ? '<div class="learning-deliverable"><h3>应交材料</h3>' + lessonBody(lesson.deliverable, esc) + '</div>' : '') +
      lessonList(rubric, '审核标准', esc) + (lesson.prompt ? '<div class="training-copy">' + lessonBody(lesson.prompt, esc) + '</div>' : '') +
      (choices.length ? options(choices) : '') +
      (questions.length ? '<ol class="training-steps">' + questions.map(question =>
        '<li><div><h4>' + esc(question.prompt) + '</h4>' + options(question.options || []) + '</div></li>').join('') + '</ol>' : '') +
      (cases.length ? '<section class="training-worksheet"><h3>样例输入</h3><ol class="training-steps">' + cases.map(item =>
        '<li><div><h4>' + esc(item.title || item.id) + '</h4><pre>' + esc(JSON.stringify(item.input, null, 2)) + '</pre></div></li>').join('') + '</ol></section>' : '') +
      '<p class="muted">' + esc(lessonKinds[lesson.kind] || '阅读') + '</p></article>';
  }
  return '<article class="card learning-panel"><h2>理解原理</h2>' +
    (lesson.summary ? '<p class="learning-summary">' + esc(lesson.summary) + '</p>' : '') +
    lessonFigures(lesson, esc, false) + '<div class="training-copy">' + lessonBody(lesson.body, esc) + '</div>' +
    lessonList(lesson.objectives, '本关目标', esc) + lessonSources(lesson, esc) + '</article>';
}

function readPosition(value) {
  if (Array.isArray(value) && value.length === 2 && value.every(Number.isInteger)) return value;
  if (value && Number.isInteger(value.x) && Number.isInteger(value.y)) return [value.x, value.y];
  return [];
}
const facing = {N: '↑', E: '→', S: '↓', W: '←'};
const facingLabel = {N: '北', E: '东', S: '南', W: '西'};
const samePosition = (left, right) => left[0] === right[0] && left[1] === right[1];

const routePracticeExamples = {
  turn: [{ op: 'move', cells: 1 }, { op: 'turn', degrees: -90 }, { op: 'move', cells: 1 }],
  wall: [{ op: 'move', cells: 4 }],
  skip: [{ op: 'turn', degrees: -90 }, { op: 'move', cells: 4 }, { op: 'turn', degrees: 90 },
    { op: 'move', cells: 5 }, { op: 'move', cells: 1 }, { op: 'stop' }],
  missing: [{ op: 'move', cells: 1 }],
  edge: [{ op: 'turn', degrees: -90 }, { op: 'move', cells: 4 }, { op: 'stop' }]
};

function simulationMarkup(simulation, saved, esc, replay = false) {
  const {width, height, start, heading, walls, targets} = simulation || {};
  if (![width, height].every(side => Number.isInteger(side) && side >= 1 && side <= 20)) return '';
  const board = [];
  const startPos = readPosition(start);
  const blocks = (Array.isArray(walls) ? walls : []).map(readPosition);
  const goals = (Array.isArray(targets) ? targets : []).map(readPosition);
  board.push('<span></span>');
  for (let x = 0; x < width; x++) board.push(`<span class="training-map-axis">${x}</span>`);
  for (let y = 0; y < height; y++) {
    board.push(`<span class="training-map-axis">${y}</span>`);
    for (let x = 0; x < width; x++) {
      const here = [x, y];
      const blocked = blocks.some(point => samePosition(here, point));
      const goalIndex = goals.findIndex(point => samePosition(here, point));
      const origin = samePosition(here, startPos);
      const cell = blocked ? '训练墙' : goalIndex >= 0 ? '目标 ' + (goalIndex + 1) : '空格';
      board.push(`<span class="training-map-cell${blocked ? ' training-map-wall' : ''}${goalIndex >= 0 ? ' training-map-target' : ''}${origin ? ' training-map-start training-map-robot' : ''}"
        data-map-cell="${x},${y}" title="${esc(`(${x}, ${y}) ${origin ? '起点 · ' : ''}${cell}`)}">
        ${goalIndex >= 0 ? `<small>${goalIndex + 1}</small>` : ''}${origin ? `<b>${facing[heading] || '●'}</b>` : ''}</span>`);
    }
  }
  const initialHeading = facingLabel[heading] ? ` 朝${facingLabel[heading]}` : '';
  const describe = `横向 ${width} 格，纵向 ${height} 格，起点 (${startPos.join('，')})${initialHeading}，${goals.map((point, index) => `目标 ${index + 1} 位于 (${point.join('，')})`).join('，')}。`;
  const frames = Array.isArray(saved) ? saved : [];
  return `<section class="training-worksheet training-simulation">
    <h3>${replay ? '提交轨迹' : '练习场地图'}</h3>
    <p class="muted">左上角是 (0, 0)。向右为 x 增大，向下为 y 增大。${esc(describe)}数字为目标点顺序，深色格为障碍。</p>
    <div class="training-map-scroll"><div class="training-map" style="--map-cols:${width}" role="img" aria-label="${esc(describe)}">${board.join('')}</div></div>
    <div class="training-map-controls"${frames.length ? '' : ' hidden'}><label class="field">回放步骤<input type="range" ${replay ? '' : 'id="training-route-frame"'} data-route-range min="0" max="${Math.max(0, frames.length - 1)}"></label>
        <output ${replay ? '' : 'id="training-route-caption"'} data-route-caption aria-live="polite"></output>
        <div class="foundations-actions">
          <button type="button" class="btn" data-route-frame="start">从起点回放</button>
          <button type="button" class="btn" data-route-frame="previous">上一步</button>
          <button type="button" class="btn" data-route-frame="next">下一步</button>
        </div></div>
    ${replay ? '' : `<form data-route-practice>
      <label class="field">练习指令 JSON
        <textarea name="plan" class="training-code" data-code-language="json" rows="6" maxlength="16000">[
  {"op":"move","cells":1}
]</textarea>
      </label>
      ${width === 7 && height === 5 && heading === 'E' && samePosition(startPos, [0, 4]) &&
          blocks.some(point => samePosition(point, [2, 4])) && goals.length === 3 && samePosition(goals.at(-1), [6, 0]) ? `
      <label class="field">载入教学对照<select data-route-example>
        <option value="">选一个对照</option><option value="turn">走一格、左转、再走一格</option>
        <option value="wall">向东走四格，中途撞墙</option><option value="skip">只到第三个目标</option>
        <option value="missing">前进一格后漏写 stop</option><option value="edge">刚好到达上边界</option>
      </select></label>` : ''}
      <p>先预测每一格的位置和朝向，再预演。载入样例只会填写指令。运行后可从起点逐帧回放。</p>
      <button type="submit" class="btn btn-primary">预演路线</button>
      <button type="reset" class="btn btn-secondary">恢复初始指令</button>
      <p role="status" data-route-practice-result></p>
    </form>`}
  </section>`;
}

const trackTypes = [
  { id: '新手必修', label: '零基础入门', style: 'start', icon: '01' },
  { id: '通用知识', label: '通用基础', style: 'base', icon: '∷' },
  { id: '机型培训', label: '机器人机型', style: 'robot', icon: '◇' },
  { id: '竞赛赛道', label: '竞赛赛道', style: 'race', icon: '↗' }
];
const trackType = (track) => trackTypes.find(item => item.id === track.category) || { label: track.category || '训练课程', style: 'base', icon: '∷' };
const competitionCategory = '竞赛赛道';

function competitionHandoff(ctx, track, { passed, total }) {
  if (!ctx.user || track.id !== 'rookie-to-race' || !total ||
      !ctx.data.catalog.tracks.some(item => item.category === competitionCategory)) return '';
  const finished = passed === total;
  if (!finished) {
    const remaining = requiredLessons(track).filter(id => lessonProgress(ctx.data, track, id).status !== 'passed');
    const fieldOnly = remaining.length && remaining.every(id => ctx.data.catalog.lessons.some(lesson => lesson.id === id && lesson.fieldRequired));
    if (!fieldOnly) return '';
  }
  const summary = finished ? '训练营必修关卡已通过' : '基础必修已通过，可先离线开发';
  const guidance = finished ? '按赛项和可用机型选择赛道。先核对赛规，再从赛道页的第一个开发任务做出可复跑的小成果。'
    : `必修进度 ${passed}/${total}。等现场实训或教师审核期间，可先选赛道，运行起步代码。现场关通过后计入训练营通关。`;
  return `<aside class="learning-resume learning-competition-handoff" aria-label="赛道起步" data-competition-handoff="${finished ? 'complete' : 'offline'}">
    <div><strong>${summary}</strong><p>${guidance}</p></div>
    ${navButton(finished ? '选择竞赛赛道 →' : '查看离线起步任务 →', 'training', {category: competitionCategory}, 'btn btn-primary')}
  </aside>`;
}

function filterLabels(value, separator) {
  return String(value || '').split(separator).map(label => label.trim()).filter(Boolean);
}

function trackModels(track, devices) {
  const listed = track.models?.length ? track.models : filterLabels(track.model, /[\/／、]/u);
  return [...new Set([...listed, ...devices.filter(device => device.track === track.id).map(device => device.model)].filter(Boolean))];
}

const routeSelects = ['model', 'hardware', 'software'];

function routeFacets(track, devices) {
  const model = trackModels(track, devices);
  const guidedIntro = track.category === '新手必修';
  const routeHardware = guidedIntro ? [] : filterLabels(track.hardware, /[\/／、]/u);
  const defaultDrive = routeHardware.length === 1 ? routeHardware : [];
  const hardwareByModel = model.map(name => {
    const declared = [...new Set(devices.filter(device => device.model === name)
      .flatMap(device => filterLabels(device.hardware, /[\/／、]/u)))];
    return [name, declared.length ? declared : defaultDrive];
  });
  return {
    model,
    hardware: [...new Set([...routeHardware, ...hardwareByModel.flatMap(([, labels]) => labels)])],
    software: guidedIntro ? [] : filterLabels(track.software, /[\/／、]|与/u),
    hardwareByModel
  };
}

function routeFilterOptions(facets) {
  return Object.fromEntries(routeSelects.map(key => [key, [...new Set([...facets.values()].flatMap(values => values[key]))]]));
}

function routeFilterValues(params, options) {
  const category = trackTypes.find(item => item.id === params.get('category'))?.id;
  const q = params.get('q')?.trim().slice(0, 120);
  return Object.fromEntries([['category', category], ['q', q], ...routeSelects.map(key => {
    const value = params.get(key);
    return [key, options[key].includes(value) ? value : ''];
  })].filter(([, value]) => value));
}

function routeFilterContext(ctx) {
  if (!['category', 'q', ...routeSelects].some(key => ctx.params.has(key))) return {};
  const { tracks = [], devices = [] } = ctx.data.catalog;
  return routeFilterValues(ctx.params, routeFilterOptions(new Map(tracks.map(track => [track.id, routeFacets(track, devices)]))));
}

function learningSummary(track, total, passed, user, esc) {
  return `<div class="learning-track-progress"><div>${user ? '必修关卡 <strong>' + passed + '</strong> / ' + total + ' 已通过' : total + ' 个必修关卡'}</div>
    ${user && total ? `<progress value="${passed}" max="${total}" aria-label="${esc(track.title)}必修关卡通关进度"></progress>` : ''}</div>`;
}

function contestRules(track, esc) {
  if (!track.teamEligible && track.category !== '竞赛赛道') return '';
  let rule;
  if (track.rulesStatus === 'confirmed' && track.rulesVersion) {
    try {
      const source = new URL(track.rulesUrl);
      if (source.protocol === 'https:' && !source.username && !source.password) rule = source.href;
    } catch { /* The publication form retains the version for further editing. */ }
  }
  const scope = track.ruleScope === 'historical' ? '历史赛规' : track.ruleScope === 'current' ? '当届赛规' : '';
  const title = rule ? scope || '赛规来源' : '赛规来源';
  return `<section class="learning-track-rules"><h3>${title}</h3>` + (rule
    ? `<p>${esc(track.rulesVersion)}</p>${track.ruleScope === 'historical'
      ? '<p class="muted">供训练参考。参赛前请核对当届赛项通知。</p>' : ''}
      <a href="${esc(rule)}" target="_blank" rel="noopener noreferrer">查看${scope || '已核对赛规'} ↗</a>`
    : '<p class="muted">本路线的赛规来源待确认。</p>') + '</section>';
}

function renderTracks(ctx) {
  const {escape: esc, data, user} = ctx;
  const {tracks = [], lessons = [], devices = []} = data.catalog;
  const facets = new Map(tracks.map(track => [track.id, routeFacets(track, devices)]));
  const choices = routeFilterOptions(facets);
  const filters = routeFilterValues(ctx.params, choices);
  const options = key => choices[key].map(value => `<option value="${esc(value)}"${filters[key] === value ? ' selected' : ''}>${esc(value)}</option>`).join('');
  const category = filters.category || '';
  return `<section class="container training-view learning-index">
    <header class="learning-head">
      <div><div class="learning-kicker">机器人通关实验室 <span>／</span> 课程工作台</div><h1>学习通关</h1>
      <p>先学设备安全和通用工具，再进入机型实训和比赛赛道。每个关卡都能看到怎么做、提交什么和如何验收。</p></div>
      <div class="learning-head-data"><span><strong>${tracks.length}</strong> 条训练路线</span><span><strong>${lessons.length}</strong> 个训练关卡</span></div>
    </header>
    ${user ? `<aside class="learning-resume" data-learning-search-resume hidden>
      <div><small></small><strong></strong><span></span></div><a class="btn btn-primary"></a></aside>` : ''}
    <form id="training-filter" class="card learning-catalog-filters" role="search" aria-label="筛选通关课程">
      <div class="learning-filter-top"><div class="learning-filter-tabs">
        ${[{id: '', label: '全部路线'}, ...trackTypes].map(item => `<label><input type="radio" name="category" value="${esc(item.id)}"${item.id === category ? ' checked' : ''}><span>${esc(item.label)}</span></label>`).join('')}
      </div><label class="learning-search"><span>搜索</span><input aria-label="搜索课程" type="search" name="q" maxlength="120" value="${esc(filters.q || '')}" placeholder="课程、机型或比赛"></label></div>
      <div class="learning-filter-options">
      <label>适用机型<select name="model"><option value="">全部机型</option>${options('model')}</select></label>
      <label>硬件分类<select name="hardware"><option value="">全部驱动类型</option>${options('hardware')}</select></label>
      <label>软件分类<select name="software"><option value="">全部控制类型</option>${options('software')}</select></label>
      <span id="training-match-count" class="muted" role="status">共 ${tracks.length} 条路线</span></div>
    </form>
    <div class="training-track-grid learning-route-grid">
      ${tracks.map(track => {
        const { passed, total } = routeSummary(data, track);
        const { model: compatible, hardware, software, hardwareByModel } = facets.get(track.id);
        const type = trackType(track);
        return `<article class="card training-track-card learning-route-card" data-track-card data-track-id="${esc(track.id)}" data-category="${esc(track.category || '')}" data-hardware="${esc(hardware.join('|'))}" data-software="${esc(software.join('|'))}" data-model="${esc(compatible.join('|'))}" data-model-hardware="${esc(JSON.stringify(hardwareByModel))}">
          <div class="learning-route-type learning-type-${type.style}"><span class="learning-route-icon" aria-hidden="true">${type.icon}</span><span>${esc(type.label)}</span>${track.teamEligible ? '<span class="learning-route-team">通关后组队</span>' : ''}</div>
          <h2>${esc(track.title)}</h2><p>${esc(track.description || '')}</p>
          <div class="training-classification">${(compatible.length ? compatible : [track.hardware, track.software]).filter(Boolean).slice(0, 4).map(item => `<span>${esc(item)}</span>`).join('')}</div>
          <section class="learning-search-matches" hidden><h3>匹配关卡</h3><ul></ul></section>
          <div class="training-card-bottom">${learningSummary(track, total, passed, user, esc)}
            ${navButton('查看路线 →', 'training', {track: track.id, ...filters}, 'btn learning-route-link')}
          </div>
        </article>`;
      }).join('')}
    </div>
    <p class="empty" id="training-no-tracks"${tracks.length ? ' hidden' : ''}>没有符合筛选条件的课程。</p>
  </section>`;
}

function renderTrack(ctx, track) {
  const {escape: esc, data, user} = ctx;
  const summary = routeSummary(data, track);
  const { passed, nextId } = summary;
  const required = requiredLessons(track);
  const ordered = orderedLessons(track).map(id => data.catalog.lessons.find(lesson => lesson.id === id)).filter(Boolean);
  const next = ordered.find(item => item.id === nextId) || ordered.find(item => lessonProgress(data, track, item.id).status !== 'passed');
  const type = trackType(track);
  const models = trackModels(track, data.catalog.devices || []);
  const handoff = competitionHandoff(ctx, track, summary);
  const filters = routeFilterContext(ctx);
  const task = competitionFirstTasks[track.id];
  const setup = ordered.some(lesson => lesson.id === 'vmware-setup')
    ? navButton('VMware 安装教程', 'training', {track:track.id, lesson:'vmware-setup', section:'materials', ...filters}, 'btn learning-setup-link') : '';
  const firstTask = track.category === competitionCategory && task && ordered.some(lesson => lesson.id === task.lesson)
    ? `<section class="card learning-panel" data-competition-first-task><h2>第一个开发任务</h2>
        <h3>${esc(task.title)}</h3><ol>${task.steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol>
        ${navButton('打开起步练习 →', 'training', {track:track.id, lesson:task.lesson, section:'practice', ...filters}, 'btn btn-primary')}</section>` : '';
  return `<section class="container training-view">
    <nav class="learning-breadcrumb" aria-label="课程路径">${navButton('学习通关', 'training', filters, 'learning-crumb')}<span>／</span><span>${esc(type.label)}</span></nav>
    <header class="learning-head learning-track-head"><div><div class="learning-kicker">${esc(type.label)}</div><h1>${esc(track.title)}</h1><p>${esc(track.description || '')}</p></div>
    ${next ? navButton(handoff && passed === summary.total ? '查看选修关卡' : user ? (passed ? '继续学习 →' : '进入第一关 →') : '查看第一关 →', 'training', {track: track.id, lesson: next.id, ...filters}, 'btn btn-primary') : ''}</header>
    ${setup}
    ${handoff}
    ${firstTask}
    <div class="training-track-layout learning-track-overview">
      <article class="card training-course-list"><h2>训练路线</h2>
        <ol class="training-lesson-list">${ordered.map((lesson, index) => `<li>
          <span class="learning-list-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <div class="training-lesson-summary"><h3>${navButton(esc(lesson.title), 'training', {track: track.id, lesson: lesson.id, ...filters}, 'learning-title-link')}</h3>
          <p class="muted">${esc(lesson.description || '')}</p>
          <span class="training-lesson-meta">${esc(lessonKinds[lesson.kind] || '学习')}${lesson.minutes ? ` · 约 ${esc(lesson.minutes)} 分钟` : ''}${required.includes(lesson.id) ? ' · 必修' : ' · 选修'}</span></div>
          <div class="training-lesson-actions">${user ? statusBadge(lessonProgress(data, track, lesson.id).status, esc) : ''}
          ${navButton('进入 →', 'training', {track: track.id, lesson: lesson.id, ...filters})}</div>
        </li>`).join('')}</ol>
        ${ordered.length ? '' : '<p class="empty">课程关卡正在整理。</p>'}
      </article>
      <aside class="card training-course-aside"><h2>路线信息</h2>
        ${learningSummary(track, required.length, passed, user, esc)}
        <dl class="learning-route-details"><div><dt>适用硬件</dt><dd>${esc(models.join('、') || track.hardware || '通用')}</dd></div>
        <div><dt>控制方式</dt><dd>${esc(track.software || '通用')}</dd></div></dl>
        ${track.requirement ? `<p class="muted">${esc(track.requirement)}</p>` : ''}
        ${contestRules(track, esc)}
        ${data.catalog.awards?.some(award => award.track === track.id) ?
          `<p>${navButton('查看本赛道获奖成果', 'awards', {track:track.id})}</p>` : ''}
        ${track.teamEligible ? `<p class="muted">通过必修关卡后开放本赛道组队。</p>${navButton('查看组队', 'community', {tab:'teams', track:track.id})}` : ''}
        ${user ? '' : accessButton(ctx, 'training')}
      </aside>
    </div>
  </section>`;
}

function assessment(lesson, record, esc, maxVideoMB, retryOpen = false) {
  const reassessment = record.status === 'passed' && lesson.kind === 'auto';
  const optionalReview = !lesson.fieldRequired && (hasCommandAssessment(lesson.id) || lesson.id === 'minipi-rl');
  if (record.status === 'passed' && !reassessment && !optionalReview) return '<p class="training-result">这个关卡已经通过。</p>';
  if (record.status === 'pending') return '<p class="training-result">已提交，等待教师或助教审核。</p><button type="button" class="btn" data-learning-refresh-review>刷新审核状态</button>';
  const cases = Array.isArray(lesson.assessmentCases) ? lesson.assessmentCases : [];
  const criteria = [lesson.prompt, lesson.criteria].filter(Boolean).map(item =>
    `<div class="training-copy training-criteria">${lessonBody(item, esc)}</div>`).join('');
  if (lesson.kind === 'video') {
    return `${criteria}<form id="training-video-form" class="training-form">
      ${fieldAttemptSelector(lesson.fieldRequired)}
      ${lesson.videoReplayNotes ? `<label class="field">队友可复制的复跑说明
        <textarea name="replayNotes" rows="6" maxlength="600" required placeholder="版本与环境&#10;基线目录、命令和输入&#10;唯一改动与改后命令&#10;新目录的复跑入口"></textarea></label>` : ''}
      <label class="field">${lesson.fieldRequired ? '实机操作视频' : '实操录屏或视频'}<input name="video" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" aria-describedby="training-video-help training-video-status" required${lesson.fieldRequired ? ' disabled' : ''}></label>
      <p id="training-video-help" class="muted">可上传 MP4、WebM 或 MOV，每份最多 ${Number(maxVideoMB) || 128} MB。提交后可在此查看审核结果。</p>
      ${screenRecordingMarkup(lesson.id)}
      <p id="training-video-status" class="training-result" role="status" hidden></p>
      <button type="button" class="btn" data-video-follow-up hidden></button>
      <button type="submit" class="btn btn-primary"${lesson.fieldRequired ? ' disabled' : ''}>提交视频</button>
    </form>`;
  }
  const python = lesson.assessmentType === 'python';
  const bash = lesson.assessmentType === 'bash';
  const isText = lesson.kind === 'auto' || lesson.kind === 'operation';
  const options = Array.isArray(lesson.options) ? lesson.options : [];
  const questions = Array.isArray(lesson.questions) ? lesson.questions : [];
  const answerLabel = python ? '填写 Python 代码' : bash ? '填写 Bash 脚本' : lesson.kind === 'operation' ? '填写操作核验码与结果' : '填写验收答案';
  let answerField = '<label class="training-checkbox"><input type="checkbox" required>我已阅读并理解本关内容</label>';
  if (questions.length) {
    const renderQuestion = question =>
      `<fieldset class="training-choices" data-question-id="${esc(question.id)}"><legend>${esc(question.prompt)}</legend>
        ${(question.options || []).map(option => `<label><input type="radio" name="answer-${esc(question.id)}" value="${esc(option)}" required><span>${esc(option)}</span></label>`).join('')}</fieldset>`;
    const isRecord = question => lesson.id === 'ai-tools' && question.id.startsWith('record-');
    const record = questions.filter(isRecord);
    answerField = questions.filter(question => !isRecord(question)).map(renderQuestion).join('');
    if (record.length) {
      answerField += '<h3>最小排错记录</h3>' + record.map(renderQuestion).join('');
    }
  } else if (options.length) {
    answerField = `<fieldset class="training-choices"><legend>选择答案</legend>${options.map(option =>
      `<label><input type="radio" name="answer" value="${esc(option)}" required><span>${esc(option)}</span></label>`).join('')}</fieldset>`;
  } else if (isText) {
    const accept = python ? '.py' : bash ? '.sh' : ['json', 'robot_route'].includes(lesson.assessmentType) ? '.json' : '';
    const file = accept ? `<label class="field">从 ${accept} 文件导入（可选）<input name="answerFile" type="file" accept="${accept}"></label>` : '';
    const starter = accept && typeof lesson.starterCode === 'string' ? '<button type="button" class="btn" id="training-starter-code">载入起步代码</button>' : '';
    const codeLanguage = python ? 'python' : bash ? 'bash' : 'json';
    answerField = `${file}${starter}<label class="field">${answerLabel}<textarea name="answer" rows="${accept ? 9 : 4}" maxlength="16000" required${accept ? ` wrap="off" spellcheck="false" class="training-code" data-code-language="${codeLanguage}"` : ''}></textarea></label>`;
  }
  const form = `${criteria}
    ${cases.length ? `<section class="learning-case-grid" aria-label="验收输入样例">${cases.map(item =>
      `<details open><summary>${esc(item.title || item.id)} <code>${esc(item.id)}</code></summary><pre><code>${esc(JSON.stringify(item.input, null, 2))}</code></pre></details>`).join('')}</section>` : ''}
    ${lesson.kind === 'operation' ? operationTaskMarkup(lesson.id) : ''}
    <form id="training-answer-form" class="training-form">
    ${cases.length ? '<button class="btn" type="button" id="training-case-template">生成空答案模板</button>' : ''}
    ${answerField}
    ${lesson.kind === 'auto' && lesson.devicePracticeVersion ? devicePracticeField(lesson.id, esc) : ''}
    ${lesson.kind === 'auto' ? competitionPracticeField(lesson, esc) : ''}
    ${lesson.kind === 'operation' ? operationReceiptMarkup(lesson.id) : ''}
    ${lesson.kind === 'auto' ? '<div class="training-assessment-draft" data-assessment-draft><p class="muted" role="status">草稿仅保存在此标签页。</p><button type="button" class="btn" hidden>清除草稿</button></div>' : ''}
    <button type="submit" class="btn btn-primary"${python ? ' data-python-submit disabled' : bash ? ' data-bash-submit disabled' : ''}>${isText ? '提交验收' : '完成本关'}</button>
  </form>`;
  if (!reassessment) return form;
  return `<p class="training-result">本关已通关。重做会单独记录本次结果，保留已有通关成绩。</p>
    <button type="button" class="btn" data-learning-reassess aria-controls="learning-reassessment" aria-expanded="${retryOpen}">${retryOpen ? '收起重做验收' : '按当前要求重做验收'}</button>
    <div id="learning-reassessment"${retryOpen ? '' : ' hidden'}>
      ${lesson.assessmentVersion ? `<p class="muted">本次使用验收版本 ${esc(lesson.assessmentVersion)}</p>` : ''}
      ${form}
    </div>`;
}

function codeAssessmentStatus(lesson) {
  const title = lesson.id === 'ros' ? 'ROS 1 订阅验收' : lesson.assessmentType === 'bash' ? 'Bash 文件验收' : 'Python 隔离评测';
  return `<section class="learning-deliverable" data-code-grader>
    <h3>${title}</h3><p data-code-service role="status">正在读取评测状态…</p>
    <p class="muted" data-code-latest hidden></p>
    <div class="learning-next">
      <button class="btn" type="button" data-code-refresh>刷新评测状态</button>
      ${lesson.hasKit ? `<button class="btn" type="button" data-learning-open="source">查看本机练习说明</button>
        <a class="btn" href="/api/learn/kits/${encodeURIComponent(lesson.id)}/download">下载本机练习 ZIP</a>` : ''}
    </div></section>`;
}

const codeServiceMessages = {
  disabled: '平台尚未启用本关隔离评测。可在本机运行课程示例和测试。',
  not_configured: '本关的评测用例待配置。',
  unconfirmed: '平台已配置隔离评测，近期运行状态待确认。提交时将调用评测。',
  responding: '隔离评测近期已返回运行结果。',
  unavailable: '最近一次尝试未能启动隔离评测。可先用课程工程练习，稍后重试。',
  busy: '隔离评测正在处理其他提交，可稍后重试。'
};

function bindCodeGrader(root, ctx, lesson) {
  const panel = root.querySelector('[data-code-grader]');
  if (!panel) return;
  const status = panel.querySelector('[data-code-service]');
  const latest = panel.querySelector('[data-code-latest]');
  const refresh = panel.querySelector('[data-code-refresh]');
  const submit = root.querySelector('[data-python-submit], [data-bash-submit]');
  const query = new URLSearchParams({ lessonId: lesson.id, trackId: root.dataset.trackId });
  let blocked = false;
  async function update() {
    if (refresh.disabled || !root.isConnected || submit?.form.dataset.codeSubmitting) return;
    refresh.disabled = true;
    try {
      const endpoint = lesson.assessmentType === 'bash' ? 'bash-status' : 'python-status';
      const data = await ctx.api('/api/learn/' + endpoint + '?' + query);
      status.textContent = (codeServiceMessages[data.state] || '评测状态待确认。') +
        (data.observedAt ? ' 观察时间 ' + showTime(data.observedAt) + '。' : '');
      blocked = ['disabled', 'not_configured'].includes(data.state);
      const record = data.latest;
      latest.hidden = false;
      latest.textContent = record ? ['当前验收版本的最近一次结果', record.gradingVersion, labels[record.status] || '已记录', showTime(record.createdAt), record.feedback]
        .filter(Boolean).join(' · ') : '当前验收版本暂无已保存的评测结果。';
    } catch {
      status.textContent = '暂时无法读取评测状态，可刷新查看。';
    } finally {
      refresh.disabled = false;
      if (submit && !submit.form.dataset.codeSubmitting) submit.disabled = blocked;
    }
  }
  refresh.addEventListener('click', () => void update());
  return update;
}

const lessonPanels = new Map();
const lessonSections = [
  { id: 'materials', label: '原理与资料' },
  { id: 'source', label: '完整源码' },
  { id: 'practice', label: '动手实操' },
  { id: 'review', label: '提交与验收' }
];
const panelKey = (track, lesson) => track.id + ':' + lesson.id;

function detailedTutorial(lesson, section, title, esc, inserts = {}) {
  const text = lesson.tutorial?.[section];
  if (typeof text !== 'string' || !text) return '';
  const figures = [lesson.diagram, ...(lesson.figures || [])].filter(item => item?.inline && item.src).map(figure =>
    ({path:figure.src.split('/').at(-1), image:true, figure}));
  const render = markdown => markdown.trim() ? `<div class="kit-guide rookie-tutorial">${renderKitMarkdown(markdown, '', figures, {
    renderImage:file => protectedFigure(file.figure, esc, true),
    renderCourseImage:(src, alt) => protectedFigure({src, alt, title:alt, inline:true}, esc, true)
  })}</div>` : '';
  const blocks = lesson.id === 'safety' && section === 'materials' ? {
    'servo-replacement-video': `<figure class="learning-figure learning-figure-inline">
        <video controls playsinline preload="none" aria-label="ROSMan舵机更换教程" src="/assets/course-videos/rosman-servo-replacement.mp4" class="lesson-servo-video"></video>
        <figcaption><strong>ROSMan舵机更换教程</strong><span>观察拆卸、接线与装回的位置。现场更换前先按工位要求断电。</span></figcaption>
      </figure>`
  } : inserts;
  const parts = text.split(/^<!-- ([a-z-]+) -->[ \t]*$/m);
  const content = parts.map((part, index) => {
    if (index % 2 === 0) return render(part);
    return Object.hasOwn(blocks, part) ? blocks[part] : '';
  }).join('');
  return `<section class="training-worksheet" data-rookie-tutorial="${section}">
    <h3>${title}</h3>${content}</section>`;
}

function lessonNavigation(ctx, track, lesson, record, filters) {
  const { data, escape: esc, user } = ctx;
  const ids = orderedLessons(track);
  const list = ids.flatMap(id => data.catalog.lessons.filter(item => item.id === id));
  const required = new Set(requiredLessons(track));
  const { passed: done } = routeSummary(data, track);
  return `<aside class="learning-sidebar">
    ${user ? `<div class="card learning-clock"><div><h2>本关学习记录</h2>${statusBadge(record.status, esc)}</div>
      <strong id="training-duration" data-seconds="${Number(record.seconds) || 0}">${duration(record.seconds)}</strong>
      <p id="training-clock-status" class="muted" role="status">进入关卡后自动计时，仅记录页面可见的时间。</p>
      ${lesson.id === 'ssh' ? '' : '<button class="btn" type="button" id="training-clock-toggle" disabled>正在启动计时…</button>'}
    </div>` : ''}
    <details class="card learning-outline" open>
      <summary>课程目录 ( ${list.length} 关 )</summary>
      ${learningSummary(track, required.size, done, user, esc)}
      <ol>${list.map((item, index) => `<li><a href="#/training?${esc(new URLSearchParams({track: track.id, lesson: item.id, ...filters}).toString())}"${item.id === lesson.id ? ' aria-current="step"' : ''}>
        <span class="learning-outline-index">${index + 1}</span><span>${esc(item.title)}${required.has(item.id) ? '' : ' <small class="learning-outline-optional">选修</small>'}</span>
        ${lessonProgress(data, track, item.id).status === 'passed' ? '<span class="learning-outline-status" aria-label="已通关">✓</span>' : ''}
      </a></li>`).join('')}</ol>
    </details>
  </aside>`;
}

function reviewGuide(lesson, record, esc, data, user, trackId) {
  const attempt = assessmentFeedback.get(user.id + ':' + lesson.id);
  const checks = attempt?.checks || [];
  const completedAuto = lesson.kind === 'auto' && record.status === 'passed';
  const feedback = record.feedback || record.note;
  const connection = lesson.kind === 'operation' && usesConnectionStation(lesson.id);
  const terminal = !lesson.fieldRequired && hasCommandAssessment(lesson.id);
  const amp = lesson.kind === 'operation' && lesson.id === 'minipi-rl';
  const onlineInstructions = connection ? detailedTutorial(lesson, 'review', '站内验收教程', esc) : '';
  const alternateReview = connection ? '教师分配的授权工位与操作记录' : amp
    ? '提交本机复算或 MuJoCo 重跑供教师审核' : lesson.kind === 'video'
    ? '提交本机实操录屏供教师审核' : '提交实际 Git 检出与复跑材料供教师审核';
  const materials = lesson.deliverable ? `<div class="learning-deliverable"><h3>应交材料</h3><div class="training-copy">${lessonBody(lesson.deliverable, esc)}</div></div>` : '';
  const form = assessment(lesson, record, esc, data.settings?.maxVideoMB,
    completedAuto && assessmentDrafts.read(assessmentDraftKey(user.id, trackId, lesson)) !== null);
  return `<article class="card learning-panel training-assessment">
    <h2>关卡验收</h2>
    ${terminal ? onlineInstructions + commandAssessment(lesson.id) : amp ? ampAnalysisMarkup(true) : detailedTutorial(lesson, 'review', '如何完成验收', esc) + materials + lessonList(lesson.rubric, '审核标准', esc)}
    ${lesson.id === 'ssh' ? sshExplanation() : ''}
    ${['python', 'bash'].includes(lesson.assessmentType) ? codeAssessmentStatus(lesson) : ''}
    ${record.models?.length ? `<p class="muted">本路线接受 ${esc(record.models.join('、'))} 的实机凭证。</p>` : ''}
    ${attempt ? `<div class="training-result" data-learning-assessment-result role="status">
      <strong>本次验收${attempt.status === 'passed' ? '通过' : '未通过'}</strong>
      ${attempt.gradingVersion ? `<div class="muted">验收版本 ${esc(attempt.gradingVersion)}</div>` : ''}
      ${attempt.feedback ? `<div>${esc(attempt.feedback)}</div>` : ''}</div>` :
      feedback && !completedAuto ? `<p class="training-result">${esc(feedback)}</p>` : ''}
    ${checks.length ? `<ol class="learning-case-feedback">${checks.map(item =>
      `<li><span class="pill">${(item.passed ?? item.correct ?? (item.status === 'passed')) ? '通过' : '待核对'}</span>
        <strong>${esc(item.title || item.id)}</strong><span>${esc(item.feedback || item.message || '')}</span></li>`).join('')}</ol>` : ''}
    ${(terminal || amp) && lesson.id !== 'ssh' ? `<details><summary>${alternateReview}</summary>${onlineInstructions ? '' : detailedTutorial(lesson, 'review', connection ? '如何完成授权实训' : '如何提供可复查材料', esc)}${lessonList(lesson.rubric, '审核标准', esc)}${form}</details>` : terminal && lesson.id === 'ssh' ? '' : form}
    </article>
    <article class="card learning-panel learning-submission-history"><h2>提交记录</h2><div id="learning-submission-history" aria-live="polite"></div></article>`;
}

function lessonResources(lesson, track, esc) {
  const ids = [...new Set(Array.isArray(lesson.resourceIds) ? lesson.resourceIds : [])]
    .filter(id => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id))
    .slice(0, 30).join(',');
  if (!ids) return '';
  return `<section class="training-worksheet">
    <h3>配套手册与资料</h3>
    <div data-lesson-resource-ids="${esc(ids)}" aria-live="polite" aria-busy="true"><p class="muted">正在查询课程资料…</p></div>
    <div class="training-resource-link">${navButton('在资料库查看', 'resources', {ids, lesson: lesson.id, course: track.id})}</div>
  </section>`;
}

function relatedLessonLink(lesson, data, esc) {
  if (!lesson.relatedLesson) return '';
  const { track: trackId, lesson: lessonId } = lesson.relatedLesson;
  const track = data.catalog.tracks.find(item => item.id === trackId);
  const target = data.catalog.lessons.find(item => item.id === lessonId);
  if (!track || !target || !orderedLessons(track).includes(lessonId)) return '';
  return '<p>' + navButton(esc(target.title) + ' →', 'training', { track: trackId, lesson: lessonId, section: 'practice' }, 'btn btn-primary') + '</p>';
}

function renderLesson(ctx, track, lesson) {
  const {escape: esc, user, data} = ctx;
  const record = lessonProgress(data, track, lesson.id);
  const ordered = orderedLessons(track);
  const index = ordered.indexOf(lesson.id);
  const requested = ctx.params.get('section');
  const showSource = lesson.id !== 'ssh' && lesson.kind !== 'read';
  const sections = showSource ? lessonSections : lessonSections.filter(item => item.id !== 'source');
  const selected = requested || lessonPanels.get(panelKey(track, lesson));
  const panel = sections.some(item => item.id === selected) ? selected : 'materials';
  const filters = routeFilterContext(ctx);
  const simulation = user ? simulationMarkup(lesson.simulation, routePlayback.get(user.id + ':' + lesson.id), esc) : '';
  const canRunFirstProgram = lesson.id !== 'rookie-first' || lesson.pythonPractice;
  const isPython = lesson.id === 'python';
  const practicePanels = user ? [
    [isPython ? 'practice-plan' : 'practice-console', lessonInteractive(lesson.id)],
    ['', raceTraceMarkup(lesson.id)],
    [isPython ? 'practice-console' : '', canRunFirstProgram ? pythonTerminalPractice(lesson.id) : ''],
    ['', visionTerminal(lesson.id)],
    ['practice-self-check', isPython ? pythonPlanCheck(lesson, esc) : ''],
    ['', (lesson.id === 'minipi-rl' ? danceMotionPractice() + dancePolicyPlaybacks() + ampAnalysisMarkup() : '') +
      (lesson.id === 'minipi-dance-replay' ? danceMotionPractice() + dancePolicyPlaybacks() : '') +
      (lesson.id === 'tonypi-dance-beats' ? `<section class="training-sim"><h3>听四个拍点</h3>
        <p>课堂合成音频，起点依次为 0、500、1040、1500 ms。听一遍后，把三个间隔和 Python 输出对照。</p>
        <audio controls preload="none" aria-label="TonyPi 四拍课堂合成音频" src="/assets/course-audio/tonypi-beat-demo.wav"></audio></section>` : '')],
    ['practice-script', lesson.id === 'linux' && lesson.bashPractice ? linuxScriptPractice() : ''],
    ['practice-publisher', lesson.id === 'ros' && lesson.ros1Practice ? ros1PublisherPractice() : '']
  ] : [];
  const inGuide = Object.fromEntries(practicePanels.filter(([slot]) =>
    slot && lesson.tutorial?.practice?.includes('<!-- ' + slot + ' -->')));
  const remainingExercises = practicePanels.filter(([slot]) => !Object.hasOwn(inGuide, slot))
    .map(([, markup]) => markup).join('');
  const hasGuidedPractice = Object.keys(inGuide).length > 0;
  const exerciseFirst = lesson.id === 'linux' && !hasGuidedPractice;
  const section = (id, content) => `<section class="learning-section" id="learning-${id}" data-learning-panel="${id}"${id === panel ? '' : ' hidden'}>${content}</section>`;
  return `<section class="container training-view learning-workspace" id="training-lesson" data-lesson-id="${esc(lesson.id)}" data-track-id="${esc(track.id)}" data-initial-panel="${panel}">
    <nav class="learning-breadcrumb" aria-label="课程路径">${navButton('学习通关', 'training', filters, 'learning-crumb')}
      <span>／</span>${navButton(esc(track.title), 'training', {track: track.id, ...filters}, 'learning-crumb')}<span>／</span><span>第 ${index + 1} 关</span></nav>
    <header class="learning-lesson-head"><div><div class="learning-kicker">第 ${index + 1} 关 <span>／</span> 共 ${ordered.length} 关</div>
      <h1>${esc(lesson.title)}</h1><p>${esc(lesson.description || '')}</p></div>
      <div class="training-lesson-tags"><span class="pill">${esc(lessonKinds[lesson.kind] || '学习')}</span>${user ? statusBadge(record.status, esc) : ''}</div></header>
    ${!user ? `<article class="card training-gate learning-panel"><h2>课程访问</h2><p>${data.access?.testAvailable ? '以测试学生身份进入即可学习图文教程、完成练习并提交验收。' : '通过武汉大学邮箱核验后，可查看课程资料并记录个人通关进度。'}</p>${accessButton(ctx, 'training')}</article>` :
    `<div class="learning-workbench">
      <div class="learning-main">
        <nav class="learning-tabs" aria-label="关卡步骤">${sections.map(({ id, label }, idx) => `<button type="button" data-learning-tab="${id}" aria-controls="learning-${id}" aria-pressed="${panel === id}"><span>${idx + 1}</span>${label}</button>`).join('')}</nav>
        ${section('materials', `<article class="card learning-panel"><h2>理解原理</h2>
          ${lesson.summary ? `<p class="learning-summary">${esc(lesson.summary)}</p>` : ''}
          ${lessonFigures(lesson, esc)}
          <div class="training-copy">${lessonBody(lesson.body, esc)}</div>
          ${detailedTutorial(lesson, 'materials', '基础知识讲解', esc)}
          ${lessonList(lesson.objectives, '本关目标', esc)}
          ${lessonSources(lesson, esc)}
          ${!showSource || hasGuidedPractice
            ? '<div class="learning-next"><button type="button" class="btn btn-primary" data-learning-open="practice">前往动手实操 →</button></div>'
            : lessonResources(lesson, track, esc) + '<div class="learning-next"><button type="button" class="btn btn-primary" data-learning-open="source">阅读完整源码 →</button></div>'}
        </article>`)}
        ${!showSource ? '' : section('source', `<article class="card learning-panel"><h2>完整源码</h2>${kitPanel(lesson.hasKit)}
          <div class="learning-next"><button type="button" class="btn btn-primary" data-learning-open="practice">前往动手实操 →</button></div></article>`)}
        ${section('practice', `<article class="card learning-panel"><h2>动手实操</h2>
          ${relatedLessonLink(lesson, data, esc)}
          ${exerciseFirst ? remainingExercises : ''}
          ${detailedTutorial(lesson, 'practice', '跟着做', esc, inGuide)}
          ${lesson.id === 'ssh' || hasGuidedPractice ? '' : lessonWorksheet(lesson, esc)}
          ${simulation}
          ${exerciseFirst ? '' : remainingExercises}
          ${fieldPracticePanel()}
          ${lesson.deliverable ? `<div class="learning-deliverable"><h3>完成后保留</h3><div class="training-copy">${lessonBody(lesson.deliverable, esc)}</div></div>` : ''}
          <div class="learning-next"><button type="button" class="btn btn-primary" data-learning-open="review">前往提交与验收 →</button></div></article>`)}
        ${section('review', reviewGuide(lesson, record, esc, data, user, track.id))}
        <nav class="learning-lesson-footer" aria-label="前后关卡">
          ${index > 0 ? navButton('← 上一关', 'training', {track: track.id, lesson: ordered[index - 1], ...filters}) : '<span></span>'}
          ${index + 1 < ordered.length ? navButton('下一关 →', 'training', {track: track.id, lesson: ordered[index + 1], ...filters}, record.status === 'passed' ? 'btn btn-primary' : 'btn') : navButton('返回课程目录', 'training', {track: track.id, ...filters})}
        </nav>
        ${index === ordered.length - 1 || lesson.fieldRequired ? competitionHandoff(ctx, track, routeSummary(data, track)) : ''}
      </div>
      ${lessonNavigation(ctx, track, lesson, record, filters)}
    </div>`
    }
    <dialog class="learning-image-dialog" id="learning-image-dialog" aria-labelledby="learning-image-caption"><div><strong id="learning-image-caption"></strong><button type="button" class="btn" data-learning-close aria-label="关闭图示">关闭</button></div><img alt=""></dialog>
  </section>`;
}

function renderResources(ctx) {
  const {escape: esc, data, user} = ctx;
  const tracks = data.catalog.tracks || [];
  const chosen = ctx.params.get('track');
  const query = ctx.params.get('q') || '';
  const availability = ctx.params.get('availability') || '';
  const ids = ctx.params.get('ids') || '';
  const course = ids ? tracks.find(track => track.id === ctx.params.get('course')) : null;
  const lesson = course && data.catalog.lessons.find(item =>
    item.id === ctx.params.get('lesson') && orderedLessons(course).includes(item.id)
  );
  return `<section class="container training-view learning-library">
    <header class="learning-head"><div><div class="learning-kicker">机器人通关实验室 <span>／</span> 教学资料</div><h1>资料库</h1>
    <p>按赛道、机型、版本和文件类型查找手册、竞赛资料、镜像烧录指南和示例代码。</p></div></header>
    ${user ? `${ids ? `<nav class="learning-resource-scope" aria-label="资料范围">
      <span>${lesson ? esc(lesson.title) + ' · 配套资料' : '课程配套资料'}</span>
      <div>${lesson ? navButton('返回关卡', 'training', {track: course.id, lesson: lesson.id}, 'btn') : ''}
      ${navButton('浏览全部资料', 'resources', {}, 'btn')}</div>
    </nav>` : ''}
    <form id="training-resource-form" class="card learning-catalog-filters" role="search" aria-label="查找资料">
      ${ids ? `<input type="hidden" name="ids" value="${esc(ids)}">` : ''}
      <div class="learning-filter-top"><label class="field">搜索资料<input type="search" name="q" value="${esc(query)}" maxlength="120" placeholder="文件、机型、关键词或版本"></label>
      <div class="learning-resource-search-actions"><button type="submit" class="btn btn-primary">搜索资料</button>
      <button type="button" class="btn" data-resource-reset>清除筛选</button></div></div>
      <div class="learning-filter-options">
      <label>赛道<select name="track"><option value="">全部赛道</option>${tracks.map(track => `<option value="${esc(track.id)}"${chosen === track.id ? ' selected' : ''}>${esc(track.title)}</option>`).join('')}</select></label>
      <label>资料类型<select name="category"><option value="">全部类型</option></select></label>
      <label>设备型号<select name="model"><option value="">全部机型</option></select></label>
      <label>版本<select name="version"><option value="">全部版本</option></select></label>
      <label>来源<select name="source"><option value="">全部来源</option></select></label>
      <label>获取方式<select name="availability"><option value="">全部资料</option>
        <option value="ready"${availability === 'ready' ? ' selected' : ''}>可阅读或获取</option>
        <option value="catalog"${availability === 'catalog' ? ' selected' : ''}>仅编目</option></select></label></div>
    </form>
    <div id="training-resource-results" class="training-results" aria-live="polite"></div>` :
      `<article class="card training-gate learning-panel"><h2>校内资料</h2><p>${data.access?.testAvailable ? '以测试学生身份进入即可体验资料查询和开放资料下载。' : '核验武汉大学教育邮箱后可查询及下载已开放的资料。'}</p>${accessButton(ctx, 'resources')}</article>`}
  </section>`;
}

function resourceLink(item, esc) {
  const title = esc(item.title || '资料');
  const download = typeof item.download === 'string' && /^\/api\/resources\/[a-z0-9_-]+(\?release=[1-9]\d{0,15}&sha256=[a-f0-9]{64})?$/i.exec(item.download);
  if (download) {
    return `<a class="btn btn-primary" href="${esc(item.download)}" download${download[1] ? ' data-material-release-download' : ''} aria-label="下载 ${title}">下载资料</a>`;
  }
  if (typeof item.url === 'string' && /^https:\/\//i.test(item.url)) {
    return `<a class="btn" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="打开 ${title} 的原站资料">打开原站 ↗</a>`;
  }
  if (item.readable) return '';
  return '<span class="pill learning-resource-indexed">仅编目</span>';
}

function resourceReader(item, esc) {
  if (!item.readable || !/^[a-z0-9_-]{1,80}$/i.test(item.id)) return '';
  return `<details class="learning-resource-reader" data-material-reader="${esc(item.id)}"><summary>站内阅读</summary>
    <div class="kit-guide learning-resource-text" data-material-text aria-live="polite"></div></details>`;
}

function bindResourceDownloads(container, ctx, refresh) {
  container.addEventListener('toggle', async event => {
    const reader = event.target;
    if (!reader.matches?.('[data-material-reader]') || !reader.open || reader.dataset.loaded || reader.dataset.loading) return;
    const text = reader.querySelector('[data-material-text]');
    reader.dataset.loading = 'true';
    text.setAttribute('aria-busy', 'true');
    text.textContent = '正在读取讲义…';
    try {
      const { body } = await ctx.api('/api/resources/' + encodeURIComponent(reader.dataset.materialReader) + '/read');
      if (!reader.isConnected) return;
      text.innerHTML = renderKitMarkdown(body, '', []);
      reader.dataset.loaded = 'true';
    } catch (error) {
      text.textContent = (error.message || '暂时无法读取讲义。') + ' 可折叠后重新打开。';
    } finally {
      delete reader.dataset.loading;
      text.removeAttribute('aria-busy');
    }
  }, true);
  bindMarkdownCopy(container, ctx);
  const checking = new WeakSet();
  const checked = new WeakSet();
  container.addEventListener('click', async event => {
    const link = event.target.closest('a[data-material-release-download]');
    if (!link || checked.has(link) || event.defaultPrevented || event.button !== 0 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (checking.has(link)) return;
    checking.add(link);
    link.setAttribute('aria-busy', 'true');
    try {
      await ctx.api(link.getAttribute('href'), { method: 'HEAD', cache: 'no-store' });
      if (!link.isConnected) return;
      checked.add(link);
      try { link.click(); } finally { checked.delete(link); }
    } catch (error) {
      if (!link.isConnected) return;
      if (error.status === 404 || error.status === 409) {
        ctx.notice('该版本已变更或下架，正在刷新资料。请核对版本后再下载。', 'error');
        void refresh();
      } else if (error.status === 401) ctx.openAccount();
      else ctx.notice('暂时无法检查这个下载版本，请稍后重试。', 'error');
    } finally {
      checking.delete(link);
      link.removeAttribute('aria-busy');
    }
  });
}

function bindMarkdownCopy(container, ctx) {
  container.addEventListener('click', async event => {
    const code = event.target.closest('[data-kit-copy-block]')?.closest('.kit-fence')?.querySelector('code');
    if (!code) return;
    event.stopPropagation();
    try { await navigator.clipboard.writeText(code.textContent); ctx.notice('已复制到剪贴板。'); }
    catch { ctx.notice('可选择代码后手动复制。', 'error'); }
  });
}

function resourceDetails(item, sourceLabels, esc) {
  return [item.model, item.version, sourceLabels.get(item.source) || item.source].filter(Boolean).map(esc).join(' · ');
}

const missingResourceFacet = '__unlabeled__';
const missingResourceLabels = { model: '机型未标注', version: '版本未标注' };
const resourceFieldLabel = (item, name) => String(item[name] ?? '').trim() || missingResourceLabels[name];

function bindLessonResources(root, ctx) {
  const container = root.querySelector('[data-lesson-resource-ids]');
  if (!container) return;
  const refresh = () => loadLessonResources(container, ctx);
  bindResourceDownloads(container, ctx, refresh);
  void refresh();
}

async function loadLessonResources(container, ctx) {
  container.setAttribute('aria-busy', 'true');
  try {
    const ids = container.dataset.lessonResourceIds;
    const query = new URLSearchParams({ids});
    const result = await ctx.api('/api/resources?' + query);
    if (!container.isConnected) return;
    const labels = new Map((result.sources || []).map(source => [source.id, source.title]));
    const {escape: esc} = ctx;
    const unlisted = ids.split(',').length - Number(result.total || 0);
    container.innerHTML = result.items?.length ? `<ul class="learning-lesson-resources">
      ${result.items.map(item => `<li>
        <div><strong>${esc(item.title || '资料')}</strong>
        <small class="muted">${resourceDetails(item, labels, esc)}</small>
        ${item.description ? `<small>${esc(item.description)}</small>` : ''}</div>
        ${resourceLink(item, esc)}${resourceReader(item, esc)}
      </li>`).join('')}
    </ul>` : '<p class="muted">本关暂无开放的资料目录。</p>';
    if (unlisted > 0 && result.items?.length) {
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = unlisted + ' 项配套资料目前未开放。';
      container.append(note);
    }
  } catch (error) {
    if (container.isConnected) container.textContent = error.message;
  } finally {
    container.removeAttribute('aria-busy');
  }
}

function renderResourceResults(result, page, esc, scoped) {
  const items = Array.isArray(result.items) ? result.items : [];
  const pages = Math.max(1, Number(result.pages) || 1);
  if (!items.length) return `<p class="empty">${scoped ? '当前条件下没有课程配套资料。' : '没有查到符合条件的资料。可以调整关键词或筛选项。'}</p>`;
  const sourceLabels = new Map((result.sources || []).map(source => [source.id, source.title]));
  const counts = result.availabilityCounts;
  const accessSummary = Number.isSafeInteger(counts?.ready) && Number.isSafeInteger(counts?.catalog)
    ? `<span class="muted">${counts.ready} 条可阅读或获取 · ${counts.catalog} 条仅编目</span>` : '';
  return `<div class="learning-resource-result-top"><p class="muted training-result-count" tabindex="-1" data-resource-count>共 ${Number(result.total) || items.length} 条符合条件的资料</p>${accessSummary}</div><div class="training-resource-list">
    ${items.map(item => `<article class="card training-resource-item">
      <div><div class="training-card-top"><span class="pill">${esc(item.category || '资料')}</span><span class="muted">${esc(resourceFieldLabel(item, 'version'))}</span></div>
      <h2>${esc(item.title || item.name || '资料')}</h2>
      <p class="muted">${[resourceFieldLabel(item, 'model'), sourceLabels.get(item.source) || item.source, item.extension].filter(Boolean).map(esc).join(' · ')}</p>${item.description ? `<p>${esc(item.description)}</p>` : ''}</div>${resourceLink(item, esc)}${resourceReader(item, esc)}
    </article>`).join('')}</div>
    ${pages > 1 ? `<nav class="training-pages" aria-label="资料结果分页">
      <button class="btn" type="button" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一页</button>
      <span>第 ${page} / ${pages} 页</span>
      <button class="btn" type="button" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>下一页</button>
    </nav>` : ''}`;
}

function bookingCard(record, device, loans, repairs, now, settings, safetyPassed, scope, esc) {
  const active = record.status === 'checked_in';
  const booked = record.status === 'booked';
  const canCancel = booked && !record.grouped && new Date(record.start).getTime() > now;
  const beforeWindow = new Date(record.start).getTime() - 15 * 60000 > now;
  const deviceReady = device?.status === 'available';
  const upcoming = booked && new Date(record.end).getTime() > now;
  const closedSlot = upcoming && record.slotBlocked;
  const openPrecheckRepair = booked && repairs.find(item => item.bookingId === record.id && item.deviceId === record.deviceId && item.status === 'open');
  const checkinAvailable = upcoming && deviceReady && !closedSlot;
  const canCheckin = checkinAvailable && !beforeWindow && settings.locationReady && safetyPassed && !openPrecheckRepair;
  const fieldHandoff = record.status === 'completed' && scope?.lesson?.fieldRequired && (!scope.assetId || scope.assetId === record.deviceId);
  const borrowed = loans.filter(loan => loan.bookingId === record.id);
  const openLoans = borrowed.some(loan => !loan.returnedAt && loan.status !== 'returned');
  const endTime = showTime(record.end, localTime);
  const practicedModel = record.checkinModel || device?.model || '设备';
  const groupCancellation = record.groupCancellation;
  const groupNote = {
    secret_unavailable: '这笔预约来自旧系统。需要取消时可联系管理员。',
    in_practice: '同一笔预约已有签到或签退记录。需要调整后续时段时请联系管理员。',
    started: '同一笔预约的首个时段已经开始。需要调整后续时段时请联系管理员。',
  }[groupCancellation?.reason];
  return `<article class="card training-booking-record" data-booking-id="${esc(record.id)}" data-booking-device="${esc(record.deviceId)}">
    <div class="training-booking-info"><div><h3>${esc(practicedModel)} <span class="muted">${esc(record.deviceId)}</span></h3>
    <p>${showTime(record.start)}–${endTime === '00:00' ? '24:00' : endTime}</p></div>${statusBadge(record.status, esc)}</div>
    ${record.checkinAt ? `<p class="muted">签到 ${showTime(record.checkinAt)}${record.checkoutAt ? ` · 签退 ${showTime(record.checkoutAt)}` : ''}${record.checkinModel && record.checkinModel !== device?.model ? ' · 签到机型 ' + esc(record.checkinModel) : ''}</p>` : ''}
    ${record.interruption ? `<p class="muted">管理后台于 ${showTime(record.interruption.recordedAt)} 登记中止。本次没有定位签退记录。</p><p class="muted training-copy">${esc(record.interruption.reason)}</p>` : ''}
    ${record.conditionIn || record.conditionOut ? `<p class="muted">${[record.conditionIn ? '使用前 · ' + (['normal', '正常'].includes(record.conditionIn) ? '正常' : '有异常') : '', record.conditionOut ? '使用后 · ' + (['normal', '正常'].includes(record.conditionOut) ? '正常' : '有异常') : ''].filter(Boolean).join('　')}</p>` : ''}
    ${record.notes ? `<p class="muted training-copy">${esc(record.notes)}</p>` : ''}
    ${closedSlot ? '<p class="training-slot-closed"><strong>预约时段暂停开放</strong>。预约仍保留，恢复开放后可签到。到场前请确认安排。</p>' :
      upcoming && !deviceReady ? `<p class="muted">${device?.status === 'maintenance' ? '设备正在维护' : '设备当前不可用'}。请联系管理员确认到场安排。</p>` : ''}
    ${checkinAvailable && beforeWindow ? '<p class="muted">预约开始前 15 分钟可签到。</p>' : ''}
    ${checkinAvailable && !safetyPassed ? '<p class="muted">通关设备与电池安全验收后可签到。</p>' : ''}
    ${(checkinAvailable || active) && !settings.locationReady ? '<p class="muted">签到位置待管理员配置。</p>' : ''}
    ${borrowed.length ? `<ul class="training-card-loans">${borrowed.map(loan => {
      const returned = loan.returnedAt || loan.status === 'returned';
      const card = esc(loan.card || loan.cardId);
      return `<li><span>内存卡 ${card} · ${returned ? '已归还' : '已借出'}</span>${returned ? '' : `<button type="button" class="btn" data-return-loan="${esc(loan.id)}">归还</button>`}</li>`;
    }).join('')}</ul>` : ''}
    ${openLoans && active ? '<p class="muted">请先归还本次实训借用的内存卡，再签退。</p>' : ''}
    ${openPrecheckRepair ? '<p class="muted">本预约有待处理的设备异常。管理员确认处理后可在签到时段内再次签到。</p>' : ''}
    ${groupNote ? `<p class="muted">${groupNote}</p>` : ''}
    ${fieldHandoff ? '<div class="lab-booking-handoff" data-lab-field-handoff hidden></div>' : ''}
    ${record.status === 'completed' && !scope?.lesson ? `<details class="lab-booking-assessments" data-lab-booking-assessments>
      <summary>查找本次实训可提交的关卡</summary><div data-lab-booking-options aria-live="polite"></div></details>` : ''}
    <div class="training-record-actions">
      ${canCheckin ? '<button type="button" class="btn btn-primary" data-lab-action="checkin">使用前检查与签到</button>' : ''}
      ${active && !openLoans ? '<button type="button" class="btn btn-primary" data-lab-action="checkout">使用后检查与签退</button>' : ''}
      ${upcoming && (closedSlot || !deviceReady) ? '<button type="button" class="btn" data-lab-find-alternatives>查看其他可约时段</button>' : ''}
      ${canCancel ? '<button type="button" class="btn" data-lab-action="cancel">取消预约</button>' : ''}
      ${groupCancellation?.available ? `<button type="button" class="btn" data-lab-action="cancel-group" data-group-id="${esc(groupCancellation.bookingId)}" data-group-date="${esc(groupCancellation.date)}">取消整笔网格预约</button>` : ''}
      ${active ? '<button type="button" class="btn" data-lab-action="borrow">借用内存卡</button>' : ''}
      ${openPrecheckRepair ? `<button type="button" class="btn" data-lab-repair-link="${esc(openPrecheckRepair.id)}">查看本预约报修</button>` :
        record.status !== 'cancelled' ? '<button type="button" class="btn" data-lab-action="repair">报告设备异常</button>' : ''}
    </div>
    <div class="training-action-area"></div>
  </article>`;
}

function repairCard(item, device, esc) {
  const management = item.management;
  const asset = [device?.model, item.deviceId].filter(Boolean).join(' · ');
  return `<article class="card training-booking-record training-repair-record" id="lab-repair-${esc(item.id)}" tabindex="-1"><div class="training-booking-info">
    <h3>${esc(asset)}</h3>${statusBadge(item.status, esc)}</div>
    <p class="muted">报修于 <time datetime="${esc(item.createdAt)}">${showTime(item.createdAt, repairTime)}</time></p>
    <p class="training-copy">${esc(item.description)}</p>
    ${management ? `<div class="training-repair-response"><div><strong>最新处理</strong>
      <time class="muted" datetime="${esc(management.createdAt)}">${showTime(management.createdAt, repairTime)}</time></div>
      ${management.note ? `<p class="training-copy">${esc(management.note)}</p>` : ''}</div>` : ''}
  </article>`;
}

function renderLab(ctx) {
  const {escape: esc, data, user} = ctx;
  const devices = data.catalog.devices || [];
  const {bookings = [], loans = [], repairs = []} = data.lab || {};
  const settings = data.settings || {};
  const safetyPassed = data.progress?.safety?.status === 'passed';
  const scope = bookingScope(ctx);
  return `<section class="container training-view">
    ${heading('设备预约与实训', '按机型预约，到实验室后定位签到，离场前完成设备检查和签退。', esc, '<a class="btn" href="/booking/">打开机器人预约网格</a>')}
    <div class="training-lab-layout">
      ${renderLabBooking(ctx)}
      <aside class="card training-course-aside"><h2>实训流程</h2>
        <ol class="training-workflow">
          <li><strong>开启线上安全培训</strong><p>开始安全关卡后可预约，通关后可定位签到。</p>${navButton('查看设备安全关卡', 'training', {track: 'foundations', lesson: 'safety'})}</li>
          <li><strong>核对设备并定位签到</strong><p>到场后按实际状态记录使用前检查。</p></li>
          <li><strong>定位签退并归还配件</strong><p>结束前检查设备，归还借用的内存卡。</p></li>
        </ol>
      </aside>
    </div>
    ${user ? `<div class="section-head training-record-head"><div><h2>我的实训记录</h2><p>查看预约，登记签到签退、内存卡借还和设备报修。</p></div></div>
      <div class="training-booking-list" id="lab-booking-records">${bookings.length ? bookings.slice().sort((a, b) => new Date(b.start) - new Date(a.start)).map(record => bookingCard(record, devices.find(device => device.id === record.deviceId), loans, repairs, Date.now(), settings, safetyPassed, scope, esc)).join('') : '<p class="empty">还没有设备预约记录。</p>'}</div>
      ${repairs.length ? `<div class="section-head training-record-head"><h2>我的报修记录</h2></div><div class="training-booking-list">${repairs.map(item =>
        repairCard(item, devices.find(device => device.id === item.deviceId), esc)).join('')}</div>` : ''}` : ''}
  </section>`;
}

function renderTraining(view, ctx) {
  if (view === 'resources') return renderResources(ctx);
  if (view === 'lab') return renderLab(ctx);
  const {tracks = [], lessons = []} = ctx.data.catalog;
  const track = tracks.find(item => item.id === ctx.params.get('track'));
  if (!track) return renderTracks(ctx);
  const lesson = lessons.find(item => item.id === ctx.params.get('lesson') && (track.lessons.includes(item.id) || requiredLessons(track).includes(item.id)));
  return lesson ? renderLesson(ctx, track, lesson) : renderTrack(ctx, track);
}

function bindFilter(ctx) {
  const filter = document.getElementById('training-filter');
  if (!filter) return;
  const catalogue = filter.closest('.learning-index');
  const {tracks, lessons} = ctx.data.catalog;
  const trackById = new Map(tracks.map(track => [track.id, track]));
  const titles = new Map(lessons.filter(item => item.published !== false).map(lesson => [lesson.id, lesson.title]));
  const occurrences = new Map();
  const cards = [...catalogue.querySelectorAll('[data-track-card]')].map(card => {
    const track = trackById.get(card.dataset.trackId);
    const required = new Set(requiredLessons(track));
    const checkpoints = [...new Set(orderedLessons(track))].filter(id => titles.has(id)).map(id => {
      occurrences.set(id, (occurrences.get(id) || 0) + 1);
      const title = titles.get(id);
      return { id, title, titleText: title.toLocaleLowerCase('zh-CN'), required: required.has(id) };
    });
    const routeText = [track.title, track.description, trackType(track).label, card.dataset.model,
      card.dataset.hardware, card.dataset.software, track.hardware, track.software].filter(Boolean).join(' ').toLocaleLowerCase('zh-CN');
    return {
      card, link: card.querySelector('.learning-route-link'), result: card.querySelector('.learning-search-matches'),
      hardwareByModel: new Map(JSON.parse(card.dataset.modelHardware)), routeText, checkpoints,
      searchText: routeText + ' ' + checkpoints.map(item => item.titleText).join(' ')
    };
  });
  const options = Object.fromEntries(routeSelects.map(name => [name, [...filter.elements.namedItem(name).options].map(option => option.value)]));
  const empty = document.getElementById('training-no-tracks');
  const count = document.getElementById('training-match-count');
  const resume = catalogue.querySelector('[data-learning-search-resume]');
  const recommendations = resume ? recentLearning(ctx.data).filter(item => item.next) : [];

  function paintResume(visibleTracks, criteria) {
    if (!resume) return;
    const next = criteria.q ? null : recommendations.find(item => visibleTracks.has(item.track.id));
    resume.hidden = !next;
    if (!next) return;
    const pending = next.nextStatus === 'pending';
    const returned = next.nextStatus === 'rejected';
    resume.querySelector('small').textContent = pending ? '待审核关卡' : returned ? '待补交关卡' : '建议继续';
    resume.querySelector('strong').textContent = next.next.title;
    resume.querySelector('span').textContent = next.track.title;
    const action = resume.querySelector('a');
    action.textContent = pending ? '查看提交 →' : returned ? '查看补交 →' : '继续关卡 →';
    action.href = '#/training?' + new URLSearchParams({
      track: next.track.id, lesson: next.next.id, ...((pending || returned) ? { section: 'review' } : {}), ...criteria
    });
  }

  function apply() {
    const criteria = routeFilterValues(new FormData(filter), options);
    const words = (criteria.q || '').toLocaleLowerCase('zh-CN').split(/\s+/).filter(Boolean);
    const visibleTracks = new Set();
    const matchedLessons = new Set();
    catalogue.toggleAttribute('data-lesson-search', words.length > 0);
    for (const {card, link, result, hardwareByModel, routeText, searchText, checkpoints} of cards) {
      const hardware = criteria.model ? hardwareByModel.get(criteria.model) || [] : card.dataset.hardware.split('|');
      const visible = words.every(word => searchText.includes(word)) &&
        (!criteria.category || criteria.category === card.dataset.category) &&
        (!criteria.hardware || hardware.includes(criteria.hardware)) &&
        (!criteria.software || card.dataset.software.split('|').includes(criteria.software)) &&
        (!criteria.model || card.dataset.model.split('|').includes(criteria.model));
      card.hidden = !visible;
      if (!visible) continue;
      const track = card.dataset.trackId;
      visibleTracks.add(track);
      link.href = '#/training?' + new URLSearchParams({ track, ...criteria });
      const matched = checkpoints.filter(({ titleText }) => words.some(word => titleText.includes(word)) &&
        words.every(word => titleText.includes(word) || routeText.includes(word)));
      result.hidden = matched.length === 0;
      result.querySelector('ul').innerHTML = matched.map(item => {
        matchedLessons.add(item.id);
        return `<li>${navButton(ctx.escape(item.title), 'training', { track, lesson: item.id, ...criteria }, 'learning-title-link')}
          <small>${item.required ? '必修' : '选修'}${occurrences.get(item.id) > 1 ? ' · 多路线共用' : ''}</small></li>`;
      }).join('');
    }
    empty.hidden = visibleTracks.size > 0;
    if (count) count.textContent = '共 ' + visibleTracks.size + ' 条路线' + (matchedLessons.size ? ' · ' + matchedLessons.size + ' 个匹配关卡' : '');
    paintResume(visibleTracks, criteria);
    const params = new URLSearchParams(criteria);
    const href = '#/training' + (params.size ? '?' + params : '');
    if (location.hash !== href) history.replaceState(history.state, '', href);
  }
  filter.addEventListener('input', apply);
  filter.addEventListener('submit', event => {
    event.preventDefault();
    apply();
  });
  apply();
}

async function submitAction(form, ctx, work) {
  const button = form.querySelector('button[type="submit"]');
  if (!button || button.disabled) return;
  button.disabled = true;
  form.setAttribute('aria-busy', 'true');
  try {
    const result = await work();
    ctx.notice(result?.message || result, result?.type || 'success');
    await ctx.reload();
  } catch (error) {
    ctx.notice(error.message || '操作未完成，请稍后重试。', 'error');
  } finally {
    form.removeAttribute('aria-busy');
    button.disabled = false;
  }
}

export function releaseLessonClock(view, params) {
  if (!activeLessonClock || (view === 'training' && activeLessonClock.matches(params.get('track'), params.get('lesson')))) return null;
  const clock = activeLessonClock;
  activeLessonClock = null;
  previousClockSave = clock.stop();
  return previousClockSave;
}

function bindLessonClock(root, lessonId, ctx) {
  const trackId = root.dataset.trackId;
  if (!root.querySelector('#training-duration')) return;
  if (activeLessonClock?.matches(trackId, lessonId, ctx.user.id)) {
    activeLessonClock.attach(root, ctx);
    return;
  }
  releaseLessonClock('', new URLSearchParams());
  const userId = ctx.user.id;
  let clock;
  let status;
  let shown;
  let timer;
  let last = 0;
  let remaining = 0;
  let pending;
  let opening;
  let running = false;

  function paint() {
    const started = Boolean(ctx.data.progress[lessonId]);
    if (clock) clock.textContent = opening ? '正在启动计时…' : running ? '暂停计时' : started ? '继续计时' : '重试计时';
    const total = Number(ctx.data.progress[lessonId]?.seconds) || 0;
    shown.textContent = duration(total);
    shown.dataset.seconds = String(total);
    if (clock) clock.disabled = Boolean(opening);
    status.textContent = opening ? '正在连接课程计时服务。' : running ? (document.hidden ? '页面可见时自动计时。' : '正在记录学习时间。') : clock ? '计时已暂停。' : '等待自动记录学习时间。';
  }

  function countTime(resume = true) {
    const now = performance.now();
    if (last) remaining += Math.max(0, Math.min(now - last, 30000));
    last = resume && running && !opening && !document.hidden ? now : 0;
  }

  const clockRequest = (action, options = {}) => ctx.api('/api/learn/' + action, {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
    ...(action === 'time' ? { keepalive: true } : {}),
    body: { lessonId, trackId, learnerId: userId, ...options },
  });

  async function flush(force = false) {
    while (pending) {
      if (!force) return;
      await pending;
    }
    const seconds = Math.min(Math.floor(remaining / 1000), force ? 60 : 30);
    if (seconds < (force ? 1 : 20)) return;
    remaining -= seconds * 1000;
    pending = clockRequest('time', { seconds }).then(result => {
      const updated = Math.max(Number(ctx.data.progress[lessonId]?.seconds) || 0, Number(result.totalSeconds) || 0);
      if (ctx.data.progress[lessonId]) ctx.data.progress[lessonId].seconds = updated;
      const scoped = ctx.data.routeProgress?.[trackId]?.[lessonId];
      if (scoped) scoped.seconds = updated;
      shown.dataset.seconds = String(updated);
      shown.textContent = duration(shown.dataset.seconds);
      if (result.clockActive === false) {
        remaining = 0;
        if (running && !opening) {
          stopCounting();
          paint();
          status.textContent = clock ? '其他关卡正在计时。可点「继续计时」切回本关。' : '其他关卡正在计时。重新打开本关可继续记录。';
        }
      } else if (running && status.isConnected) status.textContent = '正在记录学习时间。';
    }).catch(() => {
      remaining = Math.min(remaining + seconds * 1000, 60_000);
      if (status.isConnected) status.textContent = running ? '暂时无法保存，页面可见时将重试。' : '部分学习时间暂未保存。';
    }).finally(() => { pending = null; });
    await pending;
  }

  function onVisibility() {
    countTime(false);
    if (document.hidden) void flush(true);
    else void openClock();
  }

  function onPageHide(event) {
    previousClockSave = stop();
    if (event.persisted) window.addEventListener('pageshow', show => {
      if (show.persisted && root.isConnected && activeLessonClock === controller) startCounting();
    }, { once: true });
  }

  function stopCounting() {
    running = false;
    if (timer) clearInterval(timer);
    timer = null;
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
    countTime(false);
  }

  async function stop() {
    stopCounting();
    if (shown.isConnected) paint();
    if (opening) await opening;
    await flush(true);
  }

  async function openClock() {
    if (opening || !running) return;
    const priorSave = previousClockSave;
    opening = (async () => {
      await priorSave;
      await flush(true);
      if (!running || document.hidden) return;
      try {
        const isFirstStart = !ctx.data.progress[lessonId];
        await clockRequest('start');
        ctx.data.progress[lessonId] ||= {status: 'started', seconds: 0};
        ctx.data.learningRoutes = [{ trackId, lessonId, updatedAt: new Date().toISOString() }, ...(ctx.data.learningRoutes || []).filter(item => item.trackId !== trackId)];
        const scoped = ctx.data.routeProgress?.[trackId]?.[lessonId];
        if (scoped && !scoped.status) scoped.status = 'started';
        const state = scoped?.status || ctx.data.progress[lessonId].status;
        if (state === 'started') {
          for (const badge of root.querySelectorAll('.training-lesson-tags .training-status, .learning-clock .training-status')) badge.textContent = '学习中';
        }
        if (isFirstStart && lessonId === 'safety') ctx.notice('安全培训已开启，可前往预约设备。');
      } catch (error) {
        running = false;
        ctx.notice(error.message, 'error');
      }
    })().finally(() => {
      opening = null;
      if (running) countTime();
      paint();
    });
    paint();
    await opening;
    if (!running) await stop();
  }

  function startCounting() {
    if (running) return;
    running = true;
    timer = setInterval(() => {
      if (opening) return;
      countTime();
      void flush();
    }, 5000);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide, {once: true});
    void openClock();
  }

  function attach(nextRoot, nextContext) {
    root = nextRoot;
    ctx = nextContext;
    clock = root.querySelector('#training-clock-toggle');
    status = root.querySelector('#training-clock-status');
    shown = root.querySelector('#training-duration');
    paint();
    clock?.addEventListener('click', async () => {
      if (running) {
        const saved = stop();
        previousClockSave = saved;
        await saved;
        return;
      }
      startCounting();
    });
  }

  const controller = {
    matches(otherTrack, otherLesson, otherUser = userId) {
      return otherTrack === trackId && otherLesson === lessonId && otherUser === userId;
    },
    attach,
    stop,
    ready: () => opening,
  };
  activeLessonClock = controller;
  attach(root, ctx);
  startCounting();
}

function bindWorkspace(root, ctx, lesson, refreshGrader) {
  const lessonId = lesson.id;
  const openKitSection = bindLessonKits(root, ctx, lesson);
  for (const tutorial of root.querySelectorAll('[data-rookie-tutorial]')) bindMarkdownCopy(tutorial, ctx);
  const key = root.dataset.trackId + ':' + lessonId;
  const tabs = [...root.querySelectorAll('[data-learning-tab]')];
  const panels = [...root.querySelectorAll('[data-learning-panel]')];
  const history = root.querySelector('#learning-submission-history');
  const modal = root.querySelector('#learning-image-dialog');
  let historyLoaded = false;
  let historyRead = 0;

  async function loadHistory({ refresh = false, prefer } = {}) {
    if (!history || (historyLoaded && !refresh)) return;
    const read = ++historyRead;
    historyLoaded = true;
    history.textContent = '正在查询提交记录…';
    try {
      const query = new URLSearchParams({ lessonId, trackId: root.dataset.trackId });
      const requestedAttempt = ctx.params.get('attempt');
      if (prefer || requestedAttempt) query.set('attempt', prefer || requestedAttempt);
      const { attempts, sshWorkshopPassed } = await ctx.api('/api/learn/history?' + query);
      if (!history.isConnected || read !== historyRead) return;
      const explanation = root.querySelector('[data-ssh-explanation]');
      if (explanation) explanation.hidden = !sshWorkshopPassed;
      const e = ctx.escape;
      history.innerHTML = attempts.length ? `<ol class="learning-attempts">${attempts.map(attempt => `<li tabindex="-1" data-learning-attempt="${e(attempt.id)}">
        <div><time datetime="${e(attempt.createdAt)}">${showTime(attempt.createdAt)}</time>${statusBadge(attempt.status, e)}</div>
        ${attempt.feedback ? `<p>${e(attempt.feedback)}</p>` : ''}
        ${attempt.gradingVersion ? `<small>验收版本 ${e(attempt.gradingVersion)}</small>` : ''}
        ${attempt.field ? `<small>实训设备 ${e(attempt.field.model)} · ${e(attempt.field.assetId)} · 版本 ${e(attempt.field.packageSha256?.slice(0, 12))}</small>` : ''}
        ${attempt.operation ? `<small>课程环境 ${e(attempt.operation.stationLabel)} · ${attempt.operation.receiptVerified ? '签名回执已核验' : '人工核对操作凭证'}</small>` : ''}
        ${attempt.countsForRoute === false ? '<small>其他机型或旧版未关联机型的记录</small>' : ''}
        ${attempt.fileName ? `<small>${e(attempt.fileName)}${attempt.archived ? ' · 教学成果归档' : ''}</small>` : ''}
        ${attempt.checks?.length ? `<details class="learning-attempt-detail"><summary>查看逐项评测</summary><ul>${attempt.checks.map(check =>
          `<li><strong>${e(check.title || check.id)}</strong> · ${check.passed || check.status === 'passed' ? '通过' : '待核对'}${check.feedback ? ` · ${e(check.feedback)}` : ''}</li>`).join('')}</ul></details>` : ''}
        ${attempt.rubric?.length ? `<details class="learning-attempt-detail"${attempt.status === 'rejected' ? ' open' : ''}><summary>逐项审核结果</summary>
          <ul>${attempt.rubric.map(point => `<li><strong>${point.passed ? '已确认' : attempt.status === 'rejected' ? '需补测' : '待核对'}</strong> · ${e(point.title)}</li>`).join('')}</ul></details>` : ''}
        ${attempt.hasFile ? `<a href="/api/learn/files/${encodeURIComponent(attempt.id)}">下载我的视频</a>` : ''}
        ${attempt.hasAnswer ? `<details class="learning-attempt-detail" data-attempt-id="${e(attempt.id)}"><summary>${attempt.kind === 'video' ? '查看复跑说明' : '查看我提交的内容'}</summary><pre class="training-code" tabindex="0"></pre>
          ${['project-repro-sim-v1', 'amp-archive-1.0.4-v1', 'vision-evidence-perception-1.0.6-v1'].includes(attempt.gradingVersion) ||
            lesson.devicePracticeVersion && attempt.gradingVersion?.endsWith('+' + lesson.devicePracticeVersion) ||
            attempt.gradingVersion?.endsWith('+' + competitionPracticeVersion) ? '<div><button type="button" class="btn" data-download-replay-record hidden>下载输入与结果</button></div>' : ''}
          ${lesson.devicePracticeVersion && attempt.gradingVersion?.endsWith('+' + lesson.devicePracticeVersion) ? '<div><button type="button" class="btn" data-download-device-source hidden>下载实操代码</button></div>' : ''}
          ${attempt.gradingVersion?.endsWith('+' + competitionPracticeVersion) ? '<div><button type="button" class="btn" data-download-contest-replay hidden>下载公开用例复跑脚本</button></div>' : ''}
          ${lesson.simulation && attempt.gradingVersion === lesson.assessmentVersion ? '<div data-route-attempt-playback></div>' : ''}</details>` : ''}
        </li>`).join('')}</ol>` : '<p class="muted">还没有提交记录。</p>';
      if (requestedAttempt && !history.closest('[hidden]')) {
        const target = [...history.querySelectorAll('[data-learning-attempt]')].find(item =>
          item.dataset.learningAttempt === requestedAttempt);
        if (target) {
          target.dataset.reviewFocus = 'true';
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: 'center' });
        }
      }
    } catch (error) {
      if (!history.isConnected || read !== historyRead) return;
      historyLoaded = false;
      history.textContent = error.status ? error.message : '暂时无法查询提交记录，请刷新审核状态。';
    }
  }

  history?.addEventListener('toggle', async event => {
    const detail = event.target;
    if (!detail.open || !detail.dataset.attemptId || detail.dataset.loaded) return;
    detail.dataset.loaded = 'yes';
    const output = detail.querySelector('pre');
    output.textContent = '正在读取提交内容…';
    try {
      const { answer } = await ctx.api('/api/learn/attempts/' + encodeURIComponent(detail.dataset.attemptId));
      output.textContent = answer;
      function enableDownload(button, value, filename) {
        if (!button || typeof value !== 'string') return;
        button.hidden = false;
        button.addEventListener('click', () => {
          const url = URL.createObjectURL(new Blob([value], {type:'text/plain;charset=utf-8'}));
          const link = document.createElement('a');
          link.href = url;
          link.download = filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 500);
        });
      }
      const contestSource = detail.querySelector('[data-download-contest-replay]');
      enableDownload(detail.querySelector('[data-download-replay-record]'), answer, contestSource ? `${lessonId}-assessment.json` : `${lessonId}-run.txt`);
      const deviceSource = detail.querySelector('[data-download-device-source]');
      if (deviceSource) {
        const extension = devicePracticeExtension(lessonId);
        enableDownload(deviceSource, JSON.parse(answer).practical?.source, `${lessonId}-practice.${extension}`);
      }
      if (contestSource) enableDownload(contestSource, JSON.parse(answer).practical?.replayScript, competitionReplayFilename(lessonId));
      const replay = detail.querySelector('[data-route-attempt-playback]');
      if (replay && typeof answer === 'string') {
        const preview = gradeRobotRoute(lesson.simulation, answer);
        replay.innerHTML = simulationMarkup(lesson.simulation, preview.simulation.frames, ctx.escape, true);
        bindSimulation(replay, lesson.simulation, preview.simulation.frames, preview.simulation.blocked);
      }
    } catch (error) {
      delete detail.dataset.loaded;
      output.textContent = error.message;
    }
  }, true);

  function select(id, { moveFocus = false, updateLocation = false } = {}) {
    if (!tabs.some(tab => tab.dataset.learningTab === id)) return;
    if (updateLocation) {
      const [route, query] = location.hash.split('?');
      const params = new URLSearchParams(query);
      if (params.get('section') !== id) {
        params.set('section', id);
        window.history.replaceState(window.history.state, '', route + '?' + params);
      }
    }
    lessonPanels.set(key, id);
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.learningTab === id));
    for (const panel of panels) panel.hidden = panel.dataset.learningPanel !== id;
    if (id === 'review') {
      void loadHistory();
      void refreshGrader?.();
    }
    openKitSection(id);
    if (moveFocus) {
      const target = tabs.find(tab => tab.dataset.learningTab === id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    }
  }
  select(root.dataset.initialPanel);
  if (window.matchMedia('(max-width:650px)').matches) {
    root.querySelector('.learning-outline')?.removeAttribute('open');
    root.querySelector('.learning-diagram-transcript')?.setAttribute('open', '');
  }
  root.addEventListener('click', (event) => {
    const refreshReview = event.target.closest('[data-learning-refresh-review]');
    if (refreshReview) {
      refreshReview.disabled = true;
      void ctx.reload().catch(error => {
        if (refreshReview.isConnected) refreshReview.disabled = false;
        ctx.notice(error.message, 'error');
      });
      return;
    }
    const advance = event.target.closest('[data-learning-tab],[data-learning-open]');
    if (advance) select(advance.dataset.learningTab || advance.dataset.learningOpen, {
      moveFocus: Boolean(advance.dataset.learningOpen), updateLocation: true
    });
    const figure = event.target.closest('[data-learning-enlarge]');
    if (figure && modal) {
      const picture = modal.querySelector('img');
      picture.src = figure.dataset.learningEnlarge;
      picture.alt = figure.dataset.alt;
      modal.querySelector('#learning-image-caption').textContent = figure.dataset.caption;
      if (!modal.open) modal.showModal();
    }
    if (event.target.closest('[data-learning-close]')) modal?.close();
  });
  return prefer => loadHistory({ refresh: true, prefer });
}

function bindVideoReceipt(form, ctx, { key, route, receipt, refreshHistory, refreshImmediately = false }) {
  if (!form.isConnected) return;
  const panel = document.createElement('div');
  panel.dataset.videoReceipt = receipt.id;
  panel.innerHTML = `<p class="training-result" role="status" tabindex="-1"></p>
    <div class="training-record-actions">
      ${navButton('查看提交详情', 'training', { ...route, section: 'review', attempt: receipt.id })}
      <button class="btn" type="button" data-video-refresh>刷新审核状态</button>
    </div>`;
  const status = panel.querySelector('[role="status"]');
  status.textContent = receipt.message;
  const refresh = panel.querySelector('[data-video-refresh]');
  async function update() {
    refresh.disabled = true;
    try {
      await ctx.reload();
      if (videoReceipts.get(key) === receipt) videoReceipts.delete(key);
    } catch {
      status.textContent = receipt.message + ' 暂时无法刷新审核状态，可以稍后再试。';
    } finally { refresh.disabled = false; }
  }
  refresh.addEventListener('click', update);
  form.replaceWith(panel);
  void refreshHistory(receipt.id);
  if (refreshImmediately) {
    status.focus({ preventScroll: true });
    void update();
  }
}

const uploadVideoTypes = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
function videoSelectionError(file, maxMB) {
  if (!file?.size) return '请选择需要上传的视频。';
  if (file.size > maxMB * 1024 * 1024) return `视频大小不能超过 ${maxMB} MB。`;
  if (file.size < 16 || !/\.(mp4|webm|mov)$/i.test(file.name)) return '请选择可播放的 MP4、WebM 或 MOV 视频。';
  if (file.name.trim().length > 170) return '文件名不能超过 170 字。请重命名后再选择。';
  return '';
}

function bindVideoUpload(form, ctx, lesson, trackId, refreshHistory) {
  const lessonId = lesson.id;
  const route = { track: trackId, lesson: lessonId };
  const key = ctx.user.id + ':' + trackId + ':' + lessonId;
  const knownReceipt = videoReceipts.get(key);
  if (knownReceipt) {
    bindVideoReceipt(form, ctx, { key, route, receipt: knownReceipt, refreshHistory });
    return;
  }
  const input = form.elements.namedItem('video');
  const replayNotes = form.elements.namedItem('replayNotes');
  const booking = form.elements.namedItem('fieldBooking');
  const submit = form.querySelector('[type="submit"]');
  const status = form.querySelector('#training-video-status');
  const followUp = form.querySelector('[data-video-follow-up]');
  const limit = ctx.data.settings?.maxVideoMB || 128;
  let lockedControls;
  let verifyHistory = false;

  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }

  function lockControls() {
    lockedControls = [input, replayNotes, submit, booking, form.querySelector('[data-field-refresh="review"]')]
      .filter(Boolean).map(control => [control, control.disabled]);
    for (const [control] of lockedControls) control.disabled = true;
  }

  function releaseControls() {
    for (const [control, disabled] of lockedControls || []) control.disabled = disabled;
    lockedControls = undefined;
  }

  function record(attempt, text) {
    const receipt = { id: attempt.id, message: text };
    videoReceipts.set(key, receipt);
    bindVideoReceipt(form, ctx, { key, route, receipt, refreshHistory, refreshImmediately: true });
  }

  input.addEventListener('change', () => message(input.files.length ? videoSelectionError(input.files[0], limit) : ''));
  bindScreenRecording(form, input, limit);
  followUp.addEventListener('click', async () => {
    followUp.disabled = true;
    try {
      if (!verifyHistory) {
        await ctx.reload();
        return;
      }
      const query = new URLSearchParams({ lessonId, trackId });
      const { attempts } = await ctx.api('/api/learn/history?' + query);
      if (!form.isConnected) return;
      const pending = attempts.find(attempt => attempt.kind === 'video' && attempt.status === 'pending' && attempt.countsForRoute !== false);
      if (pending) {
        record(pending, '找到一条待审核的视频记录，可以查看提交详情。');
        return;
      }
      verifyHistory = false;
      followUp.hidden = true;
      releaseControls();
      message('目前没有待审核的视频。请核对下方提交记录，需要时可重新提交当前文件。');
      void refreshHistory();
    } catch {
      message(verifyHistory ? '暂时无法核对提交记录，请稍后重试。' : '暂时无法刷新关卡，请稍后重试。');
    } finally { followUp.disabled = false; }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || lockedControls) return;
    if (!ctx.data.progress?.[lessonId]) {
      await activeLessonClock?.ready();
      if (!form.isConnected || submit.disabled || lockedControls) return;
      if (!ctx.data.progress?.[lessonId]) return message('学习记录暂未建立，请重试计时后提交。');
    }
    const video = input.files[0];
    const invalid = videoSelectionError(video, limit);
    if (invalid) return message(invalid);
    const notes = replayNotes?.value.trim();
    if (replayNotes && !notes) return message('请填写队友可复制的复跑说明。');
    const query = new URLSearchParams({ lessonId, trackId, name: video.name });
    if (lesson.assessmentVersion) query.set('assessmentVersion', lesson.assessmentVersion);
    if (booking) {
      const [bookingId, packageSha256] = booking.value.split(':');
      if (!bookingId || !packageSha256) return message('请先选一个符合本关要求的已签退预约。');
      query.set('bookingId', bookingId);
      query.set('packageSha256', packageSha256);
    }
    const type = uploadVideoTypes[video.name.split('.').at(-1).toLowerCase()];
    lockControls();
    followUp.hidden = true;
    form.setAttribute('aria-busy', 'true');
    message('正在上传，请保持此页面开启。');
    try {
      const headers = { 'Content-Type': type };
      if (notes) headers['X-Lab-Replay-Notes'] = encodeURIComponent(notes.toWellFormed());
      const result = await ctx.api('/api/learn/video?' + query, { method: 'POST', body: video, headers });
      if (typeof result.id !== 'string' || result.status !== 'pending') throw new Error('未收到完整提交回执');
      record(result, '视频已提交，等待审核。');
    } catch (error) {
      if (!form.isConnected) return;
      if (!error.status || error.status >= 500) {
        verifyHistory = true;
        message('上传结果暂未确认。请先核对提交记录，再决定是否重试。');
      } else message(error.message);
      followUp.hidden = !verifyHistory && error.status !== 409;
      followUp.textContent = verifyHistory ? '核对提交记录' : '刷新关卡状态';
    } finally {
      form.removeAttribute('aria-busy');
      if (!verifyHistory) releaseControls();
    }
  });
}

function bindLessons(ctx) {
  const root = document.getElementById('training-lesson');
  if (!root || !ctx.user) return;
  const lessonId = root.dataset.lessonId;
  const trackId = root.dataset.trackId;
  const lesson = ctx.data.catalog.lessons.find(item => item.id === lessonId);
  const attemptKey = ctx.user.id + ':' + lessonId;
  const refreshGrader = bindCodeGrader(root, ctx, lesson);
  const refreshHistory = bindWorkspace(root, ctx, lesson, refreshGrader);
  bindLessonInteractive(root, ctx);
  bindPythonTerminal(root, ctx.api);
  bindVisionTerminal(root);
  bindCodeIndent(root);
  function useTestedSource(source) {
    const target = root.querySelector('#training-answer-form textarea[name="answer"]');
    if (!target) return;
    root.querySelector('[data-learning-tab="review"]').click();
    if (target.closest('#learning-reassessment[hidden]')) root.querySelector('[data-learning-reassess]').click();
    const starter = lesson.starterCode?.replace(/\r\n?/g, '\n');
    if (target.value.trim() && target.value !== starter && target.value !== source) {
      ctx.notice('验收编辑器中已有代码，已保留已有内容。', 'error');
    } else {
      target.value = source;
      target.dispatchEvent(new Event('input', {bubbles:true}));
    }
    target.focus();
  }
  bindLinuxScriptPractice(root, ctx.api, lesson.starterCode, useTestedSource);
  bindPythonPlanCheck(root, ctx.api, lesson.starterCode, useTestedSource);
  bindRos1PublisherPractice(root, ctx.api);
  bindDanceMotionPractice(root);
  bindLessonClock(root, lessonId, ctx);
  bindRaceTrace(root, lessonId);
  bindSimulation(root, lesson.simulation, routePlayback.get(attemptKey));
  void bindLessonResources(root, ctx);

  if (lesson.kind === 'operation') bindOperationTraining(root, ctx, lesson, trackId, showTime);
  const exerciseOptions = {ready: async () => {
    if (!ctx.data.progress?.[lessonId]) await activeLessonClock?.ready();
  }, refreshHistory};
  if (hasCommandAssessment(lessonId)) bindCommandAssessment(root, ctx, lesson, trackId, exerciseOptions);
  if (lessonId === 'minipi-rl') bindAmpAnalysis(root, ctx, lesson, trackId, exerciseOptions);
  const reassess = root.querySelector('[data-learning-reassess]');
  if (reassess) {
    const panel = root.querySelector('#learning-reassessment');
    reassess.addEventListener('click', () => {
      const open = panel.hidden;
      panel.hidden = !open;
      reassess.setAttribute('aria-expanded', String(open));
      reassess.textContent = open ? '收起重做验收' : '按当前要求重做验收';
    });
  }
  const videoForm = root.querySelector('#training-video-form');
  if (videoForm) {
    bindVideoUpload(videoForm, ctx, lesson, trackId, refreshHistory);
    return;
  }
  const form = root.querySelector('#training-answer-form');
  if (!form) return;
  const operationKey = operationRetryKey(ctx.user, lesson);
  const multiChoice = lesson.assessmentType === 'multi_choice';
  const localDraft = bindAssessmentDraft(form, assessmentDraftKey(ctx.user.id, trackId, lesson), multiChoice);
  bindDevicePractice(form, lessonId);
  bindCompetitionPractice(form, lessonId, trackId, ctx.api);
  const draft = localDraft ? undefined : retryDrafts.get(operationKey);
  const editor = form.querySelector('textarea[name="answer"]');
  if (editor && draft !== undefined) editor.value = draft;
  if (draft && !editor) {
    const selected = multiChoice ? JSON.parse(draft) : {};
    for (const radio of form.querySelectorAll('input[type="radio"]')) {
      const key = radio.name.replace(/^answer-/, '');
      radio.checked = radio.value === (radio.name === 'answer' ? draft : selected[key]);
    }
  }
  form.querySelector('#training-case-template')?.addEventListener('click', () => {
    if (!editor || editor.value.trim()) return ctx.notice('请先清空答案框，再生成空模板。', 'error');
    editor.value = JSON.stringify(Object.fromEntries(lesson.assessmentCases.map(item => [item.id, null])), null, 2) + '\n';
    localDraft?.save();
    editor.focus();
  });
  const starter = form.querySelector('#training-starter-code');
  starter?.addEventListener('click', () => {
    const input = form.elements.namedItem('answer');
    if (input.value.trim()) return ctx.notice('清空输入框后可载入起步代码。', 'error');
    input.value = lesson.starterCode;
    localDraft?.save();
    input.focus();
  });
  const filePicker = form.elements.namedItem('answerFile');
  filePicker?.addEventListener('change', async () => {
    const selected = filePicker.files[0];
    if (!selected) return;
    try {
      if (selected.size > 64_000) throw new Error('提交内容不能超过 16,000 字。');
      const source = await selected.text();
      if (!form.isConnected || filePicker.files[0] !== selected) return;
      if (source.length > 16_000 || source.includes('\u0000')) throw new Error('请选择不超过 16,000 字的文本文件。');
      form.elements.namedItem('answer').value = source;
      localDraft?.save();
      form.elements.namedItem('answer').focus();
    } catch (error) {
      if (!form.isConnected || filePicker.files[0] !== selected) return;
      filePicker.value = '';
      ctx.notice(error.message, 'error');
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (refreshGrader && form.dataset.codeSubmitting) return;
    if (refreshGrader) form.dataset.codeSubmitting = 'true';
    let refreshAfter = false;
    void submitAction(form, ctx, async () => {
      if (!ctx.data.progress?.[lessonId]) await activeLessonClock?.ready();
      if (!form.isConnected) return;
      if (!ctx.data.progress?.[lessonId]) throw new Error('学习记录暂未建立，请重试计时后提交。');
      const preparedDraft = localDraft?.save();
      const fields = new FormData(form);
      const answer = multiChoice
        ? JSON.stringify(Object.fromEntries((lesson.questions || []).map(question => [question.id, fields.get('answer-' + question.id)])))
        : String(fields.get('answer') || '已阅读');
      const receipt = fields.get('receipt');
      const result = await ctx.api('/api/learn/submit', {method: 'POST', body: {lessonId, trackId, answer, assessmentVersion: lesson.assessmentVersion,
        ...(fields.has('practicalSource') ? {practicalSource:fields.get('practicalSource'), practicalConclusion:fields.get('practicalConclusion')} : {}),
        ...(typeof receipt === 'string' && receipt.trim() ? { receipt: receipt.trim() } : {})}})
        .catch(error => { refreshAfter = Boolean(refreshGrader && error.status === 503); throw error; });
      if (Array.isArray(result.simulation?.frames)) routePlayback.set(attemptKey, result.simulation.frames);
      const status = result.status || result.progress?.status;
      if (lesson.kind === 'auto') assessmentFeedback.set(attemptKey, {
        status, gradingVersion: result.gradingVersion, feedback: result.feedback, checks: result.checks
      });
      const correctionNeeded = ['failed', 'rejected'].includes(status);
      if (localDraft) {
        if (!correctionNeeded) localDraft.accepted(preparedDraft);
      } else if (correctionNeeded) retryDrafts.set(operationKey, answer);
      else retryDrafts.delete(operationKey);
      return {message: result.feedback || '验收结果已更新。', type: correctionNeeded ? 'error' : 'success'};
    }).finally(() => {
      if (!refreshGrader) return;
      delete form.dataset.codeSubmitting;
      if (refreshAfter) void refreshGrader();
    });
  });
}

function bindSimulation(root, map, savedFrames, savedBlocked) {
  root = root.querySelector('.training-simulation');
  if (!root || !map) return;
  const range = root.querySelector('[data-route-range]');
  const caption = root.querySelector('[data-route-caption]');
  const form = root.querySelector('[data-route-practice]');
  const result = form?.querySelector('[data-route-practice-result]');
  if (!range) return;
  const example = form?.querySelector('[data-route-example]');
  const frameActions = [...root.querySelectorAll('[data-route-frame]')];
  let frames = Array.isArray(savedFrames) ? savedFrames : [];
  let blocked = savedBlocked;
  function update() {
    const index = Math.max(0, Math.min(Number(range.value), frames.length - 1));
    const frame = frames[index] || {};
    const point = readPosition(frame.position || frame);
    if (point.length !== 2) return;
    for (const node of root.querySelectorAll('.training-map-robot')) {
      node.classList.remove('training-map-robot');
      node.querySelector('b')?.remove();
    }
    const destination = root.querySelector(`[data-map-cell="${point[0]},${point[1]}"]`);
    if (!destination) return;
    destination.classList.add('training-map-robot');
    const icon = document.createElement('b');
    icon.textContent = facing[frame.heading] || '●';
    destination.append(icon);
    const reached = Number.isInteger(frame.targetsReached) ? ` · 完成 ${frame.targetsReached} 个目标` : '';
    const heading = facingLabel[frame.heading];
    const failed = index === frames.length - 1 ? blocked : undefined;
    root.querySelector('.training-map-blocked')?.classList.remove('training-map-blocked');
    if (failed && !failed.outside) {
      root.querySelector(`[data-map-cell="${failed.x},${failed.y}"]`)?.classList.add('training-map-blocked');
    }
    const command = frame.commandIndex ? ' · 指令 ' + frame.commandIndex : '';
    const failure = failed ? ` · 指令 ${failed.commandIndex} 无法进入 (${failed.x}, ${failed.y})${failed.outside ? '，超出边界' : '，该格是障碍'}` : '';
    caption.textContent = `步骤 ${index} / ${frames.length - 1} · (${point[0]}, ${point[1]})${heading ? ' · 朝' + heading : ''}${reached}${command}${failure}`;
    for (const button of frameActions) {
      button.disabled = button.dataset.routeFrame === 'next' ? index === frames.length - 1 : index === 0;
    }
  }
  range.addEventListener('input', update);
  for (const button of frameActions) button.addEventListener('click', () => {
    const direction = button.dataset.routeFrame;
    range.value = direction === 'start' ? '0' : String(Number(range.value) + (direction === 'next' ? 1 : -1));
    update();
  });
  example?.addEventListener('change', () => {
    const selected = routePracticeExamples[example.value];
    if (!selected) return;
    form.elements.plan.value = '[\n' + selected.map(step => '  ' + JSON.stringify(step)).join(',\n') + '\n]';
    result.textContent = '对照指令已载入。请先预测，再预演并逐步回放。';
  });
  function display(next, nextBlocked) {
    frames = next;
    blocked = nextBlocked;
    const last = frames.length - 1;
    range.closest('.training-map-controls').hidden = last < 0;
    range.max = String(Math.max(0, last));
    range.value = range.max;
    range.disabled = last < 1;
    if (last >= 0) update();
  }
  form?.addEventListener('submit', event => {
    event.preventDefault();
    const preview = gradeRobotRoute(map, form.elements.plan.value);
    display(preview.simulation.frames, preview.simulation.blocked);
    result.textContent = preview.feedback;
  });
  form?.addEventListener('reset', () => {
    result.textContent = '';
    display([{ x: map.start[0], y: map.start[1], heading: map.heading, targetsReached: 0 }]);
  });
  display(frames, savedBlocked);
}

function bindResources(ctx) {
  const form = document.getElementById('training-resource-form');
  const results = document.getElementById('training-resource-results');
  if (!form || !results) return;
  let activeRequest;
  let displayedPage = 1;
  const filterNames = ['category', 'model', 'version', 'source'];
  const scope = Object.fromEntries(['lesson', 'course'].flatMap(name => ctx.params.get(name) ? [[name, ctx.params.get(name)]] : []));
  let search = Object.fromEntries(new FormData(form));
  for (const name of filterNames) search[name] = ctx.params.get(name) || '';

  function share(page) {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries({ ...scope, ...search })) {
      const trimmed = value.trim();
      if (trimmed) query.set(name, trimmed);
    }
    if (page > 1) query.set('page', String(page));
    const hash = '#/resources' + (query.size ? '?' + query : '');
    if (location.hash !== hash) history.pushState(null, '', hash);
  }

  async function load(page, focusResults = false) {
    activeRequest?.abort();
    const current = new AbortController();
    activeRequest = current;
    const query = new URLSearchParams({...search, page});
    results.setAttribute('aria-busy', 'true');
    results.innerHTML = '<p class="muted">正在查询资料…</p>';
    try {
      const response = await ctx.api(`/api/resources?${query}`, { signal: current.signal });
      if (current === activeRequest && results.isConnected) {
        const labels = new Map((response.sources || []).map(({ id, title }) => [id, title]));
        for (const name of filterNames) {
          const element = form.elements.namedItem(name);
          element.length = 1;
          const values = response.facets?.[name] || [];
          const label = value => (value === missingResourceFacet && missingResourceLabels[name]) ||
            (name === 'source' && labels.get(value)) || value;
          for (const value of values) {
            element.add(new Option(label(value), value, false, search[name] === value));
          }
          if (search[name] && !values.includes(search[name])) {
            element.add(new Option(label(search[name]), search[name], false, true));
          }
        }
        displayedPage = response.page || page;
        results.innerHTML = renderResourceResults(response, displayedPage, ctx.escape, Boolean(search.ids));
        if (focusResults) results.querySelector('[data-resource-count]')?.focus();
      }
    } catch (error) {
      if (current === activeRequest && !current.signal.aborted && results.isConnected) results.innerHTML = `<p class="empty">${ctx.escape(error.message)}</p>`;
    } finally {
      if (current === activeRequest) results.removeAttribute('aria-busy');
    }
  }
  function submitFilters() {
    search = Object.fromEntries(new FormData(form));
    share(1);
    void load(1);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    submitFilters();
  });
  form.addEventListener('change', event => {
    if (!event.target.matches('select')) return;
    if (event.target.name === 'model') form.elements.namedItem('version').value = '';
    submitFilters();
  });
  form.querySelector('[data-resource-reset]').addEventListener('click', () => {
    form.elements.q.value = '';
    for (const field of form.querySelectorAll('select')) field.value = '';
    submitFilters();
    form.elements.q.focus();
  });
  results.addEventListener('click', event => {
    const button = event.target.closest('button[data-page]');
    if (!button) return;
    const page = Number(button.dataset.page);
    share(page);
    void load(page, true);
  });
  bindResourceDownloads(results, ctx, () => load(displayedPage, true));
  const page = Number(ctx.params.get('page'));
  void load(Number.isSafeInteger(page) && page > 0 ? page : 1);
}

function captureLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('当前浏览器无法定位。请通过 HTTPS 或本机地址访问并开启定位。'));
      return;
    }
    navigator.geolocation.getCurrentPosition(({coords}) => resolve({
      latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy,
    }), error => reject(new Error(error.code === 1 ? '定位权限未开启。请在浏览器允许定位后重试。' : '暂时无法获取位置。请检查定位服务后重试。')), {
      enableHighAccuracy: true, maximumAge: 0, timeout: 15000,
    });
  });
}

function actionForm(action) {
  if (action === 'repair') return `<form class="training-form" data-record-form="repair">
    <label class="field">设备异常描述<textarea name="description" required maxlength="1200" rows="3" placeholder="说明异常现象及发现时间"></textarea></label>
    <button type="submit" class="btn btn-primary">提交报修</button>
  </form>`;
  if (action === 'borrow') return `<form class="training-form" data-record-form="borrow">
    <label class="field">内存卡编号<input name="card" required maxlength="64" placeholder="输入卡体上的编号"></label>
    <button type="submit" class="btn btn-primary">登记借用</button>
  </form>`;
  if (action === 'cancel') return `<form class="training-form" data-record-form="cancel">
    <p>确认释放这个预约时段？</p><button type="submit" class="btn btn-primary">确认取消</button>
  </form>`;
  if (action === 'cancel-group') return `<form class="training-form" data-record-form="cancel-group">
    <p>本次操作会释放同一笔预约中的全部设备和时段。</p>
    <label class="field">预约时设置的取消密钥<input name="cancelSecret" type="password" required minlength="4" maxlength="120" autocomplete="off"></label>
    <button type="submit" class="btn btn-primary">确认取消整笔预约</button>
  </form>`;
  const title = action === 'checkin' ? '使用前设备状态' : '使用后设备状态';
  return `<form class="training-form" data-record-form="${action}">
    <label class="field">${title}<select name="condition" required><option value="">选择设备状态</option><option value="normal">正常</option><option value="issue">有异常或损坏</option></select></label>
    <label class="field">检查说明<textarea name="notes" maxlength="1200" rows="2" placeholder="如有异常，请填写具体情况"></textarea></label>
    <button type="submit" class="btn btn-primary">${action === 'checkin' ? '定位签到' : '定位签退'}</button>
  </form>`;
}

function bindBookings(ctx) {
  document.querySelectorAll('[data-booking-id]').forEach(record => {
    const {bookingId: id, bookingDevice: deviceId} = record.dataset;
    const area = record.querySelector('.training-action-area');
    record.addEventListener('click', event => {
      const repairId = event.target.closest('[data-lab-repair-link]')?.dataset.labRepairLink;
      if (repairId) return document.getElementById('lab-repair-' + repairId)?.focus();
      const actionButton = event.target.closest('button[data-lab-action]');
      const action = actionButton?.dataset.labAction;
      const loanId = event.target.closest('button[data-return-loan]')?.dataset.returnLoan;
      if (loanId) {
        area.innerHTML = '<form class="training-form"><p>请确认内存卡已经归还。</p><button type="submit" class="btn btn-primary">确认归还</button></form>';
        const form = area.querySelector('form');
        form.addEventListener('submit', submit => {
          submit.preventDefault();
          void submitAction(form, ctx, async () => {
            await ctx.api('/api/lab/card', {method: 'POST', body: {bookingId: id, loanId, action: 'return'}});
            return '已登记内存卡归还。';
          });
        });
        form.querySelector('button').focus();
      }
      if (!action) return;
      area.innerHTML = actionForm(action);
      const form = area.querySelector('form');
      const condition = form.elements.namedItem('condition');
      if (condition) condition.addEventListener('change', () => { form.elements.namedItem('notes').required = condition.value === 'issue'; });
      form.querySelector('input, select, textarea, button').focus();
      form.addEventListener('submit', submit => {
        submit.preventDefault();
        void submitAction(form, ctx, async () => {
          const values = Object.fromEntries(new FormData(form));
          if (action === 'repair') {
            await ctx.api('/api/lab/repair', {method: 'POST', body: {deviceId, bookingId: id, description: values.description}});
            return '已提交报修。处理进度可在「我的报修记录」查看。';
          }
          if (action === 'borrow') {
            await ctx.api('/api/lab/card', {method: 'POST', body: {bookingId: id, action, card: values.card}});
            return '已登记内存卡借用。';
          }
          if (action === 'cancel') {
            await ctx.api('/api/lab/booking', {method: 'POST', body: {id, action}});
            return '预约已取消。';
          }
          if (action === 'cancel-group') {
            const {groupId, groupDate} = actionButton.dataset;
            const result = await ctx.api('/api/booking/rpc', {method: 'POST', body: {
              name: 'cancel_booking_v2', args: {p_booking_id: groupId, p_date: groupDate, p_cancel_secret: values.cancelSecret}
            }}).catch(error => {
              if (error.status === 409) throw new Error('预约状态已有变化，请刷新实训记录后查看。');
              throw error;
            });
            if (result.data !== 1) throw new Error('密钥不匹配，或这笔预约已变更。');
            return '整笔预约已取消。';
          }
          const location = await captureLocation();
          const result = await ctx.api('/api/lab/booking', {method: 'POST', body: {id, action, ...values, ...location}});
          return result.feedback || (action === 'checkin' ? '已签到。' : '已签退。');
        });
      });
    });
  });
}

function bindTraining(view, ctx) {
  if (view === 'training') {
    bindFilter(ctx);
    bindLessons(ctx);
  }
  if (view === 'resources') bindResources(ctx);
  if (view === 'lab') {
    bindBookings(ctx);
    void bindLabBooking(document, ctx);
    void bindLabFieldHandoff(document, ctx);
  }
}

export {renderTraining, bindTraining};

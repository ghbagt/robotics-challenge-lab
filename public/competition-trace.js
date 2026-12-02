import { embodiedExamples, replayEmbodied } from './embodied-feedback.js';

const milliseconds = value => Number.isSafeInteger(value) && value >= 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function replaySprint({ max_age_ms, confirm_frames, cross_ms, ticks } = {}) {
  if (!milliseconds(max_age_ms) || !milliseconds(cross_ms) || !Number.isSafeInteger(confirm_frames) ||
      confirm_frames < 1 || !Array.isArray(ticks) || ticks.length < 1 || ticks.length > 80) {
    throw new Error('请填写有效期、确认帧数、过线时长和 1–80 条采样。时间使用非负整数毫秒。');
  }
  let lastTick = -1;
  let lastFrame;
  let confirmed = 0;
  let crossStarted = null;
  return ticks.map((tick, index) => {
    if (!record(tick)) throw new Error('第 '+(index+1)+' 条采样应为 JSON 对象。');
    const {t_ms, seq, captured_ms, finish_seen} = tick;
    if (![t_ms, seq, captured_ms].every(milliseconds) || t_ms <= lastTick ||
        captured_ms > t_ms || typeof finish_seen !== 'boolean') {
      throw new Error('第 '+(index+1)+' 行时刻、序号或终线布尔量无效。控制时刻须严格递增。');
    }
    if (lastFrame && (seq < lastFrame.seq || captured_ms < lastFrame.captured_ms ||
        (seq === lastFrame.seq && (captured_ms !== lastFrame.captured_ms || finish_seen !== lastFrame.finish_seen)))) {
      throw new Error('第 '+(index+1)+' 行帧序倒退，或同一个帧的内容被改写。');
    }
    const duplicate = lastFrame?.seq === seq;
    lastTick = t_ms;
    lastFrame = {seq, captured_ms, finish_seen};
    const frameAge = t_ms - captured_ms;
    let action;
    if (crossStarted !== null) {
      action = t_ms - crossStarted >= cross_ms ? '请求零速' : '过线窗口';
    } else if (frameAge > max_age_ms) {
      confirmed = 0;
      action = '观测过期，保持';
    } else {
      if (!duplicate) confirmed = finish_seen ? confirmed + 1 : 0;
      action = duplicate ? '重复帧，不累加' : finish_seen ? '新终线帧' : '未见终线，清零';
      if (confirmed >= confirm_frames) {
        crossStarted = t_ms;
        action = cross_ms === 0 ? '请求零速' : '开始过线窗口';
      }
    }
    return {t_ms, seq, age_ms:frameAge, confirmations:confirmed, action};
  });
}

export function replaySlalom({ request_limit_ms, drive_limit_ms, required_cm, runs } = {}) {
  if (![request_limit_ms, drive_limit_ms].every(milliseconds) || typeof required_cm !== 'number' ||
      !Number.isFinite(required_cm) || required_cm < 0 || !Array.isArray(runs) || runs.length < 1 || runs.length > 80) {
    throw new Error('请填写两个非负毫秒阈值、厘米净空和 1–80 次测量。');
  }
  let minimum = null;
  const diagnostic = runs.map((item, index) => {
    if (!record(item)) throw new Error('第 '+(index+1)+' 次测量应为 JSON 对象。');
    const {detected_ms, requested_ms, moving_ms, clearance_cm} = item;
    if (![detected_ms, requested_ms, moving_ms].every(value => value === null || milliseconds(value)) ||
        (clearance_cm !== null && (!Number.isFinite(clearance_cm) || clearance_cm < 0))) {
      throw new Error('第 '+(index+1)+' 次测量无效，缺失量必须显式填 null。');
    }
    const perceptionToRequest = detected_ms === null || requested_ms === null ? null : requested_ms - detected_ms;
    const requestToMotion = requested_ms === null || moving_ms === null ? null : moving_ms - requested_ms;
    if ((perceptionToRequest !== null && perceptionToRequest < 0) ||
        (requestToMotion !== null && requestToMotion < 0) ||
        (detected_ms !== null && moving_ms !== null && moving_ms < detected_ms)) {
      throw new Error('第 '+(index+1)+' 次事件顺序倒置。请核对时钟和回放标记。');
    }
    if (clearance_cm !== null) minimum = minimum === null ? clearance_cm : Math.min(minimum, clearance_cm);
    const gaps = perceptionToRequest === null || requestToMotion === null;
    const findings = [];
    if (gaps) findings.push('证据不全');
    if (perceptionToRequest !== null && perceptionToRequest > request_limit_ms) findings.push('检测到请求偏晚');
    if (requestToMotion !== null && requestToMotion > drive_limit_ms) findings.push('请求到运动偏晚');
    if (clearance_cm !== null && clearance_cm < required_cm) findings.push('净空不足');
    return {run:index+1, request_ms:perceptionToRequest, response_ms:requestToMotion, clearance_cm, findings};
  });
  return {diagnostic, min_clearance_cm:minimum, clearance_complete:runs.every(item => item.clearance_cm !== null)};
}

const sprintInput = {
  max_age_ms:100, confirm_frames:2, cross_ms:120,
  ticks:[
    {t_ms:100,seq:7,captured_ms:80,finish_seen:true},
    {t_ms:120,seq:7,captured_ms:80,finish_seen:true},
    {t_ms:150,seq:8,captured_ms:147,finish_seen:true},
    {t_ms:269,seq:8,captured_ms:147,finish_seen:true},
    {t_ms:270,seq:8,captured_ms:147,finish_seen:true}
  ]
};

const slalomInput = {
  request_limit_ms:80, drive_limit_ms:50, required_cm:18,
  runs:[
    {detected_ms:100,requested_ms:160,moving_ms:200,clearance_cm:23},
    {detected_ms:100,requested_ms:181,moving_ms:210,clearance_cm:22},
    {detected_ms:100,requested_ms:160,moving_ms:211,clearance_cm:21},
    {detected_ms:100,requested_ms:165,moving_ms:205,clearance_cm:16},
    {detected_ms:null,requested_ms:null,moving_ms:null,clearance_cm:null}
  ]
};

const activities = {
  'sprint-prepare':{title:'终线确认与过线回放', initial:sprintInput, replay:replaySprint},
  'slalom-prepare':{title:'绕桩三时刻诊断', initial:slalomInput, replay:replaySlalom},
  'embodied-task':{title:'识别、请求与动作完成回放', initial:embodiedExamples[0].input,
    examples:embodiedExamples, replay:replayEmbodied}
};

export function raceTraceMarkup(lessonId) {
  if (!Object.hasOwn(activities, lessonId)) return '';
  const {title, initial, examples} = activities[lessonId];
  return `<section class="training-sim" data-race-trace><h3>${title}</h3>
    <p>课堂合成记录。先预测一项变化，再修改输入并复跑。</p>
    <form class="training-form">
      ${examples ? `<label class="field">课堂记录<select name="preset">
        ${examples.map(({label},index) => `<option value="${index}">${label}</option>`).join('')}
      </select></label>` : ''}
      <label class="field">回放输入 JSON<textarea class="training-code" name="trace" rows="14"
        data-code-language="json" spellcheck="false" required>${JSON.stringify(initial,null,2)}</textarea></label>
      <div class="foundations-actions"><button class="btn btn-primary" type="submit">回放并诊断</button>
      <button class="btn" type="reset">恢复课堂记录</button><button class="btn" type="button" data-race-export hidden>下载本次记录</button></div>
    </form>
    <div class="linux-practice-shell"><div class="linux-practice-location">诊断输出</div>
    <pre role="log" tabindex="0" data-race-output>等待运行</pre></div></section>`;
}

export function bindRaceTrace(root, lessonId) {
  const section = root.querySelector('[data-race-trace]');
  if (!section || !Object.hasOwn(activities, lessonId)) return;
  const form = section.querySelector('form');
  const output = section.querySelector('[data-race-output]');
  const download = section.querySelector('[data-race-export]');
  let snapshot;
  const clear = () => { snapshot = undefined; download.hidden = true; };
  form.addEventListener('input', clear);
  form.addEventListener('reset', () => { clear(); output.textContent = '等待运行'; });
  form.elements.preset?.addEventListener('change', event => {
    const {input} = activities[lessonId].examples[Number(event.target.value)];
    form.elements.trace.value = JSON.stringify(input,null,2);
    output.textContent = '等待运行';
    clear();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    clear();
    try {
      const input = JSON.parse(form.elements.trace.value);
      if (!record(input)) throw new Error('输入应为 JSON 对象。');
      const result = activities[lessonId].replay(input);
      output.textContent = JSON.stringify(result,null,2);
      snapshot = JSON.stringify({lessonId,input,result},null,2) + '\n';
      download.hidden = false;
    } catch (error) {
      output.textContent = '回放失败：' + error.message;
    }
  });
  download.addEventListener('click', () => {
    if (!snapshot) return;
    const url = URL.createObjectURL(new Blob([snapshot],{type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = lessonId + '-trace.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  });
}

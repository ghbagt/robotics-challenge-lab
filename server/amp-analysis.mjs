import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const fixtures = new URL('../content/kit-releases/deployment/1.0.4/fixtures/', import.meta.url);
const files = ['amp-hold.json', 'amp-middle.json', 'amp-forward.json'];
const period = 0.02;
const duration = 5;
const stabilityRule = {minimum_base_height_m:0.3, maximum_tilt_deg:45};
export const ampAssessmentVersion = 'amp-archive-1.0.4-v1';
let archive;

function readArchive() {
  if (archive) return archive;
  const read = file => readFileSync(new URL(file, fixtures));
  const manifest = JSON.parse(read('amp-archive.json')).sha256;
  const records = files.map((name, index) => {
    const data = read(name);
    const sha256 = createHash('sha256').update(data).digest('hex');
    if (sha256 !== manifest[name]) throw Error('归档摘要不匹配，请联系课程维护者。');
    const record = JSON.parse(data);
    if (record.requested_vx_m_s !== index * 0.25 || record.actor_period_s !== period || record.duration_s !== duration ||
      record.trace.length !== duration / period + 1) throw Error('归档与课包采样条件不一致。');
    return {...record, name, sha256};
  });
  archive = records;
  return archive;
}

function frame(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > duration) throw Error('时间须在 0 到 5 秒内。');
  const samples = seconds / period;
  const nearest = Math.round(samples);
  if (Math.abs(samples - nearest) > 1e-9) throw Error('时间须对齐到 0.02 秒的采样刻度。');
  return nearest;
}

export function parseAmpCommand(input) {
  const tokens = input.trim().split(/\s+/);
  const python = tokens.shift();
  if (python === 'py' && tokens.shift() !== '-3') throw Error('Windows 写法从 py -3 开始。');
  if (!['python3', 'python', 'py'].includes(python) || tokens.shift() !== '-B' || tokens.shift() !== 'analyze_amp.py') {
    throw Error('请用 python3 -B analyze_amp.py，随后可加入起止参数。');
  }
  const values = new Map();
  for (let index = 0; index < tokens.length; index += 2) {
    const [option, value] = tokens.slice(index, index + 2);
    if (!['--start-s', '--end-s'].includes(option) || values.has(option) || !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value ?? '')) {
      throw Error('用 --start-s 与 --end-s 各指定一次秒数，例如 --start-s 1 --end-s 4。');
    }
    values.set(option, value);
  }
  const start = frame(values.get('--start-s') ?? 0);
  const end = frame(values.get('--end-s') ?? duration);
  if (end <= start) throw Error('结束时间须晚于起始时间，至少包含一个控制周期。');
  return {start, end};
}

const rounded = value => Number(value.toFixed(6));

function measure(record, start, end) {
  const samples = record.trace.slice(start + 1, end + 1);
  const distance = record.trace[end].x_m - record.trace[start].x_m;
  const elapsed = (end - start) * period;
  return {
    file:record.name, sha256:record.sha256, requested_vx_m_s:record.requested_vx_m_s,
    distance_x_m:rounded(distance), mean_vx_m_s:rounded(distance / elapsed),
    mean_vx_minus_command_m_s:rounded(distance / elapsed - record.requested_vx_m_s),
    minimum_base_height_m:rounded(Math.min(...samples.map(sample => sample.z_m))),
    maximum_tilt_deg:rounded(Math.max(...samples.map(sample => sample.tilt_deg))),
    stable_frames:samples.filter(sample => sample.z_m >= stabilityRule.minimum_base_height_m && sample.tilt_deg <= stabilityRule.maximum_tilt_deg).length
  };
}

export function analyzeAmpWindow({start, end}) {
  const records = readArchive();
  return {scope:'archived_simulation_analysis', official_commit:records[0].official_commit,
    recorded_environment:records[0].environment,
    window:{start_s:rounded(start * period), end_s:rounded(end * period), actor_period_s:period, control_cycles:end - start},
    stability_rule:stabilityRule, trials:records.map(record => measure(record, start, end))};
}

export function evaluateAmpSubmission(command, report, answers) {
  const middle = report.trials[1];
  const {start_s:start, end_s:end} = report.window;
  const close = (value, expected) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value - expected) <= 1e-6;
  const checks = [
    {title:'三个速度使用同一个新时间窗', passed:start !== 0.0 || end !== 5.0},
    {title:'独立选择窗口，包含至少 25 个控制周期', passed:!(start === 1 && end === 4) && report.window.control_cycles >= 25},
    {title:'读取 0.25 m/s 这一组的 X 向净位移（m）', passed:close(answers?.distance, middle.distance_x_m)},
    {title:'读取 0.25 m/s 这一组的最大倾角（°）', passed:close(answers?.tilt, middle.maximum_tilt_deg)},
    {title:'区分实际平均速度和指令速度', passed:answers?.comparison === Math.sign(middle.mean_vx_minus_command_m_s)}
  ];
  const missing = checks.find(check => !check.passed);
  return {passed:!missing, checks, feedback:missing ? `请核对：${missing.title}。` : '归档复算通过。提交记录保存了命令和可复查的归档报告。',
    answer:`$ ${command}\n\n${JSON.stringify(report, null, 2)}\n\n本次填写\n${JSON.stringify(answers ?? {}, null, 2)}`};
}

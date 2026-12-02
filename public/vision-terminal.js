import { bindPracticeShell } from './practice-shell.js';
import { recordings } from './vision-terminal-recordings.js';
import { recordings as detectorRecordings } from './detector-terminal-recordings.js';

export const visionEvidenceValueMin = 45;

const detectorId = 'vision-yolo';
const detectorFrames = 'fixtures/demo/frames';
const detectorImages = [...new Set(detectorRecordings.map(item => item.image + '.png'))];
const detectorLaunch = name => 'python3 infer.py ' + detectorFrames + '/' + name + '.png';
const detectorExamples = [
  detectorLaunch('two-markers') + ' --out-dir baseline',
  detectorLaunch('two-markers') + ' --iou 1 --out-dir full',
  detectorLaunch('two-markers') + ' --confidence 0.99 --out-dir high',
  detectorLaunch('empty'),
  'cat baseline/report.json',
  'open baseline/annotated.png full/annotated.png'
];

const samples = new Map([
  ['vision-hsv', ['reference', 'dark-ball', 'no-ball', 'ambiguous-ball']],
  ['vision-line', ['reference', 'vertical', 'above-roi', 'occluded', 'line-pair', 'glare']],
  ['rookie-vision-record', ['reference', 'dark-ball', 'no-ball']]
]);
const defaults = {sat_min: 110, value_min: 70, roi_top: 0.32, lower_hue_only: false};
const path = 'fixtures/vision/frames/';
const launch = name => 'python3 pipeline.py ' + path + name + '.png';
const lines = new Map([
  ['vision-hsv', [
    launch('reference') + ' --out-dir normal',
    launch('reference') + ' --lower-hue-only',
    launch('reference') + ' --sat-min 240',
    launch('dark-ball') + ' --value-min 45',
    launch('no-ball'),
    'open fixtures/vision/frames/reference.png normal/red-mask.png'
  ]],
  ['vision-line', [
    launch('reference') + ' --out-dir normal',
    launch('vertical'),
    launch('above-roi'),
    launch('above-roi') + ' --roi-top 0',
    launch('line-pair'),
    'open fixtures/vision/frames/reference.png normal/overlay.png'
  ]],
  ['rookie-vision-record', [
    launch('reference') + ' --out-dir normal',
    launch('dark-ball') + ' --out-dir dark',
    launch('dark-ball') + ` --value-min ${visionEvidenceValueMin} --out-dir adjusted`,
    launch('no-ball') + ' --out-dir no-ball',
    'cat adjusted/report.json',
    'open dark/white-mask.png adjusted/white-mask.png',
    'open dark/red-mask.png adjusted/red-mask.png'
  ]]
]);

function available(id) {
  const names = samples.get(id);
  return recordings.samples.filter(sample => names.includes(sample.image));
}

const unquote = token => token.replace(/^(["'])([^"']+)\1$/, '$2');
const numberText = value => value === null ? 'null' : JSON.stringify(value);
function resultSummary(report) {
  const {ball, line} = report;
  return 'ball: status=' + ball.status + ' active_pixels=' + ball.active_pixels + ' center_px=' + numberText(ball.center_px) +
    '\nline: status=' + line.status + ' row_support=' + line.row_support + ' orientation_deg=' + numberText(line.orientation_deg) +
    ' rms_px=' + numberText(line.rms_px) +
    '\n完整输出：\n' + JSON.stringify(report, null, 2);
}

function openImages(paths, outputs, inputs, frameDirectory, display) {
  if (paths.length < 1 || paths.length > 2) return '用法：open 图像路径 [对照图像路径]';
  const images = paths.map(path => {
    const clean = path.replace(/^\.\//, '');
    if (clean.startsWith(frameDirectory + '/')) return inputs.get(clean.slice(frameDirectory.length + 1))?.images.input;
    const [directory, file, extra] = clean.split('/');
    return !extra && file?.endsWith('.png') ? outputs.get(directory)?.images[file] : undefined;
  });
  if (images.some(url => !url)) return '找不到图像。用 ls 查看原图或输出目录，先用 --out-dir 保存结果。';
  display(paths.map((path, index) => ({path, url: images[index]})));
  if (images.length === 1) return '已打开 ' + paths[0] + '，请查看终端下方。';
  return images[0] === images[1] ? '两张 PNG 的文件内容相同。' : '两张 PNG 的文件内容不同。请查看终端下方。';
}

export function createVisionSession(id, display) {
  const choices = available(id);
  const outputs = new Map();
  const inputs = new Map(choices.map(item => [item.image + '.png', item]));
  const menu = () => choices.map(item => {
    const flags = Object.entries(item.settings).map(([key,value]) => '--' + key.replaceAll('_','-') + (typeof value === 'boolean' ? '' : ' ' + value));
    return launch(item.image) + (flags.length ? ' ' + flags.join(' ') : '');
  }).join('\n');

  function pipeline(args) {
    const basename = args.shift()?.replace(/^\.?\/*fixtures\/vision\/frames\//, '');
    if (!samples.get(id).some(name => name + '.png' === basename)) return '找不到本关样图。输入 ls fixtures/vision/frames 查看。';
    const settings = {...defaults};
    let directory;
    while (args.length) {
      const flag = args.shift();
      if (flag === '--lower-hue-only') settings.lower_hue_only = true;
      else if (flag === '--out-dir') {
        directory = args.shift();
        if (!directory || !/^[A-Za-z0-9][\w-]{0,35}$/.test(directory)) return '请为 --out-dir 输入一个新目录名。';
      } else if (['--sat-min', '--value-min', '--roi-top'].includes(flag)) {
        const value = args.shift();
        const numeric = value && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
        const valid = flag === '--roi-top' ? numeric >= 0 && numeric <= 0.9
          : Number.isInteger(numeric) && numeric >= 0 && numeric <= 255;
        if (!valid) return flag === '--roi-top' ? 'ROI 上缘比例须在 0 到 0.9。' : 'S/V 下限须为 0–255 的整数。';
        settings[flag.slice(2).replaceAll('-','_')] = numeric;
      } else return '未识别的参数 ' + flag + '。输入 python3 pipeline.py --help 查看。';
    }
    if (directory && outputs.has(directory)) return '输出目录已存在。请为 --out-dir 提供新名称。';
    const sample = choices.find(item => item.image + '.png' === basename &&
      Object.keys(defaults).every(key => (item.settings[key] ?? defaults[key]) === settings[key]));
    if (!sample) return '此参数组合未收录 OpenCV 运行记录。输入 python3 pipeline.py --help 查看可复播组合。';
    if (directory) outputs.set(directory, {...sample, settings});
    const summary = resultSummary(sample.report);
    return directory ? '已生成模拟目录 ' + directory + '。\n' + summary : summary;
  }

  return {
    savedOutputs: () => [...outputs.entries()],
    prompt: () => 'student@vision-lab:~/perception$',
    run(command) {
      const [tool, ...args] = command.split(/\s+/).map(unquote);
      if (tool === 'open') return openImages(args, outputs, inputs, 'fixtures/vision/frames', display);
      if (tool === 'ls' && !args.length) return ['fixtures', 'pipeline.py', ...outputs.keys()].join('  ');
      if (tool === 'ls' && args.length === 1) {
        if (args[0] === 'fixtures/vision/frames') return samples.get(id).map(name => name + '.png').join('\n');
        const output = outputs.get(args[0]);
        return output ? output.files.join('\n') : '目录不存在。';
      }
      if (tool === 'cat' && args.length === 1 && args[0].endsWith('/report.json')) {
        const output = outputs.get(args[0].slice(0, -'/report.json'.length));
        return output ? JSON.stringify(output.report, null, 2) : '找不到 report.json。先运行带 --out-dir 的命令。';
      }
      const python = tool === 'python3' || (tool === 'py' && ['-3', '-3.12'].includes(args.shift()));
      if (args[0] === '-B') args.shift();
      if (python && args.shift() === 'pipeline.py') return args[0] === '--help' ? menu() : pipeline(args);
      return '可输入 python3 pipeline.py、ls、cat 输出目录/report.json 或 open 图像路径。';
    }
  };
}

export function createDetectorSession(display) {
  const outputs = new Map();
  const inputs = new Map(detectorRecordings.map(item => [item.image + '.png', item]));
  return {
    prompt: () => 'student@vision-lab:~/perception$',
    run(command) {
      const [tool, ...args] = command.split(/\s+/).map(unquote);
      if (tool === 'open') return openImages(args, outputs, inputs, detectorFrames, display);
      if (tool === 'ls' && !args.length) return ['fixtures', 'infer.py', ...outputs.keys()].join('  ');
      if (tool === 'ls' && args.length === 1) {
        if (args[0] === detectorFrames) return detectorImages.join('\n');
        return outputs.has(args[0]) ? 'annotated.png\nreport.json' : '目录不存在。';
      }
      if (tool === 'cat' && args.length === 1 && args[0].endsWith('/report.json')) {
        const report = outputs.get(args[0].slice(0, -'/report.json'.length))?.report;
        return report ? JSON.stringify(report, null, 2) : '找不到 report.json。先指定 --out-dir 运行。';
      }
      const python = tool === 'python3' || (tool === 'py' && ['-3', '-3.12'].includes(args.shift()));
      if (args[0] === '-B') args.shift();
      if (!python || args.shift() !== 'infer.py') return '可输入 python3 infer.py、ls、cat 输出目录/report.json 或 open 图像路径。';
      if (args[0] === '--help') return detectorRecordings.map(({image, report}) => {
        const {min_confidence, max_same_class_iou} = report;
        return detectorLaunch(image) + ' --confidence ' + min_confidence + ' --iou ' + max_same_class_iou;
      }).join('\n');
      const image = args.shift()?.replace(/^\.?\/?fixtures\/demo\/frames\//, '');
      if (!detectorImages.includes(image)) return '找不到本关样图。输入 ls ' + detectorFrames + ' 查看。';
      let confidence = 0.6;
      let iou = 0.45;
      let directory;
      while (args.length) {
        const flag = args.shift();
        const value = args.shift();
        if (flag === '--out-dir') {
          if (!value || !/^[A-Za-z0-9][\w-]{0,35}$/.test(value)) return '请为 --out-dir 输入一个新目录名。';
          directory = value;
        } else if (flag === '--confidence' || flag === '--iou') {
          const numeric = value && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
          if (!(numeric >= 0 && numeric <= 1)) return '置信度和 IoU 阈值须在 0 到 1。';
          if (flag === '--confidence') confidence = numeric;
          else iou = numeric;
        } else return '未识别的参数 ' + flag + '。输入 python3 infer.py --help 查看。';
      }
      if (directory && outputs.has(directory)) return '输出目录已存在。请为 --out-dir 提供新名称。';
      const sample = detectorRecordings.find(item => item.image + '.png' === image &&
        item.report.min_confidence === confidence && item.report.max_same_class_iou === iou);
      if (!sample) return '此组合未收录。输入 python3 infer.py --help 查看可复播组合。';
      if (directory) outputs.set(directory, sample);
      const {before_nms, retained} = sample.report;
      return (directory ? '已生成模拟目录 ' + directory + '。\n' : '') +
        'NMS 前：' + before_nms + '，保留：' + retained + '\n' + JSON.stringify(sample.report, null, 2);
    }
  };
}

export function visionTerminal(id, inputId = 'vision-sim-command', assessment = false) {
  const detector = id === detectorId;
  if (!detector && !samples.has(id)) return '';
  const script = detector ? 'infer.py' : 'pipeline.py';
  return '<section class="learning-live" data-vision-terminal><h3>' + (detector ? '目标检测终端' : '视觉流水线终端') + '</h3>' +
    (detector
      ? '<p>先预测框数，再用同一张图分别改 IoU 和置信度。比较每次筛选前的候选框数和同类抑制后的保留框数。</p>'
      : '<p>先预测输出，再输入样图路径和参数。每次只改一项，用掩膜像素数、质心、支撑行或残差解释变化。</p>') +
    '<div class="linux-practice-shell"><div class="linux-practice-location" data-vision-terminal-prompt></div>' +
    '<pre data-vision-terminal-output role="log" aria-label="视觉命令和输出" tabindex="0"></pre>' +
    '<form data-vision-terminal-form><label for="' + inputId + '">输入命令</label>' +
    '<input id="' + inputId + '" name="command" autocomplete="off" spellcheck="false" maxlength="260" placeholder="例如 python3 ' + script + ' --help" required>' +
    '<button type="submit" class="btn btn-primary">运行</button></form></div>' +
    '<div class="learning-record-figures" data-vision-terminal-images aria-label="打开的图像"></div>' +
    (assessment ? '' : '<button type="button" class="btn" data-vision-terminal-reset>清空输出目录与命令记录</button>') +
    '<details><summary>展开本关示例命令</summary><pre class="training-code">' + (detector ? detectorExamples : lines.get(id)).join('\n') + '</pre>' +
    '<dl><dt><code>python3 ' + script + '</code> 加样图路径</dt><dd><code>python3</code> 启动 Python 3。Windows 写法 <code>py -3</code> 中的 <code>-3</code> 选择 Python 3。脚本后第一个参数是从课程目录出发的相对图片路径。<code>--help</code> 显示已收录的参数组合。</dd>' +
    '<dt><code>--out-dir</code> 和新目录名</dt><dd>给本次报告与图像指定独立的输出目录。重跑时换目录名，避免覆盖不同条件的结果。</dd>' +
    (detector ? '<dt><code>--confidence</code> 与 <code>--iou</code></dt><dd>置信度下限用于候选过滤，IoU 上限用于控制同类重叠框抑制。两者都用 0 到 1 表达。输出分别列出 NMS 前后的数量。</dd>'
      : '<dt><code>--value-min</code>、<code>--sat-min</code>、<code>--roi-top</code> 和 <code>--lower-hue-only</code></dt><dd>依次指定红球掩膜允许的最低亮度、最低饱和度（两者为 0–255 整数）、白线选区起始位置占图像高度的比例，以及是否只保留低色相区间。测试暗光时只改 <code>--value-min</code>，再用像素数和 <code>center_px</code> 核对红球变化。中心为 <code>null</code> 表示没有坐标。白线另看支撑行与残差。</dd>') +
    '<dt><code>ls</code>、<code>cat 输出目录/report.json</code> 和 <code>open 图像路径</code></dt><dd><code>ls</code> 列文件，带目录时只列该目录。<code>cat</code> 读取目录里的 JSON 文本。<code>open</code> 在终端下面展示 PNG，可并列带两个文件。路径的斜杠分隔目录与文件。找不到输出时，先用 <code>ls</code> 检查此次是否指定了 <code>--out-dir</code>。</dd></dl></details>' +
    '<p class="muted">这里复播固定样图的 OpenCV ' + recordings.metadata.opencv +
    ' 运行结果。用 --help 查看已收录组合。</p></section>';
}

export function bindVisionTerminal(root, onCommand, lessonId) {
  const box = root.querySelector('[data-vision-terminal]');
  if (!box) return;
  const id = lessonId || root.dataset.lessonId;
  const detector = id === detectorId;
  const preview = box.querySelector('[data-vision-terminal-images]');
  function display(images) {
    preview.replaceChildren(...images.map(({path, url}) => {
      const figure = document.createElement('figure');
      const image = document.createElement('img');
      image.src = url;
      image.alt = path;
      const caption = document.createElement('figcaption');
      caption.textContent = path;
      figure.append(image, caption);
      return figure;
    }));
  }
  const reset = bindPracticeShell({
    form: box.querySelector('[data-vision-terminal-form]'),
    prompt: box.querySelector('[data-vision-terminal-prompt]'),
    transcript: box.querySelector('[data-vision-terminal-output]'),
    createSession: () => detector ? createDetectorSession(display) : createVisionSession(id, display),
    readyText: '视觉复播已就绪。先输入 ls ' + (detector ? detectorFrames : 'fixtures/vision/frames') + '。',
    onCommand
  });
  const resetAll = () => {
    preview.replaceChildren();
    reset();
  };
  box.querySelector('[data-vision-terminal-reset]')?.addEventListener('click', resetAll);
  resetAll();
  return resetAll;
}

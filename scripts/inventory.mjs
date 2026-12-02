import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const defaultSources = [
  ['raicom', '睿抗机器人开发者大赛', 'E:/文件/robocom'],
  ['ai-contest', '人工智能大赛', 'E:/文件/人工智能大赛'],
  ['ai-2026', '人工智能大赛 2026 年训练归档', 'E:/文件/人工智能大赛26年资料整理'],
  ['lab-teaching', '实验教学大赛与机型资料', 'E:/文件/实验教学大赛']
];
const extensions = new Set('.pdf .doc .docx .ppt .pptx .xlsx .csv .txt .md .png .jpg .jpeg .webp .gif .mp4 .webm .mov .zip .7z .tar .gz .img .iso .yaml .yml .py .ipynb'.split(' '));
const outputs = new Set('.pdf .doc .docx .ppt .pptx .txt .md .mp4 .webm .mov .img .iso .py .ipynb'.split(' '));
const restrictedPath = /口令|密钥|密码|账号|授权码|提取码|访问码|解压码|邀请码|凭据|access.?token|private.?key|credentials?|\.env\b|vpn|登录脚本|指令\.sh|报销|经费|身份证|人员分工|通讯录|手机号|获奖名单|不给学生|名单|问卷|新闻稿|截图|校赛报名|联系方式|军事|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const generatedPath = /(?:^|\/)(?:\.git|__pycache__|node_modules|build|devel|venv|\.venv|\.idea|logs?|calibration_logs|tag36h11|tag25h9|tag16h5|aruco|\.vscode|tests_output)(?:\/|$)/i;
const instructional = /(?:^|\/)[1-7] (?:教程资料|硬件资料|系统镜像|常见问题解答)(?:\/|$)|学生教程|同学拷贝文件|引导手册|教程|调试文档|操作示范|指南|README|烧录|培训|规程|赛项/i;
const modelMatches = [
  [/tonypi\s*pro|tonypi人形/i, 'TonyPi Pro'],
  [/tonypi/i, 'TonyPi'],
  [/rospider/i, 'ROSpider'],
  [/spiderpi/i, 'SpiderPi'],
  [/rosman/i, 'ROSMan'],
  [/小派|mini.?pi/i, 'Mini Pi+'],
];
const compare = (a, b) => a.localeCompare(b, 'zh-Hans', { numeric: true });

function classify(source, path, extension) {
  const course = source === 'lab-teaching';
  const model = modelMatches.find(([pattern]) => pattern.test(path))?.[1] ?? '';
  const modelTracks = { 'TonyPi Pro': 'tonypi', TonyPi: 'tonypi', ROSMan: 'rosman', SpiderPi: 'sixleg', ROSpider: 'sixleg', 'Mini Pi+': 'minipi' };
  let track = source === 'raicom' ? 'raicom' : modelTracks[model] || '';
  if (source === 'ai-2026' || source === 'ai-contest') {
    if (/(?:^|\/)点球(?:\/|$)/.test(path)) track = 'penalty';
    else if (/(?:^|\/)绕桩(?:\/|$)/.test(path)) track = 'slalom';
    else if (/(?:^|\/)赛跑(?:\/|$)/.test(path)) track = 'sprint';
    else if (/具身智能|平替六足/.test(path)) track = 'embodied';
    else if (/小派/.test(path)) track = 'minipi';
  }
  let category = '技术资料';
  if (/系统镜像|镜像烧录|镜像下载|\.(?:img|iso)$/i.test(path)) category = '系统镜像';
  else if (/机械|硬件资料|装配|舵机更换|驱动板/.test(path)) category = '硬件与维护';
  else if (/规则|规程|赛项|竞赛说明/.test(path)) category = '赛项规则';
  else if (/\.(?:mp4|webm|mov|avi)$/i.test(path)) category = '培训与演示视频';
  else if (/\.(?:png|jpe?g|gif|webp|tif)$/i.test(path)) category = '图像与示例';
  else if (/源码|代码|工作空间|工作区|\.(?:py|ipynb|cpp|hpp|yaml|yml|json)$/i.test(path)) category = '配套代码';
  else if (/\.(?:zip|7z|tar|gz|rar)$/i.test(path)) category = '资料包';
  else if (/指南|手册|FAQ|说明书|常见问题|教程|课件|入门|调试文档/i.test(path)) category = '操作手册与课程';
  else if (/\.exe|\.msi|安装包|软件工具/i.test(path)) category = '安装工具';

  const prohibited = restrictedPath.test(path) || generatedPath.test(path) || /(?:^|\/)~\$/.test(path);
  if (prohibited) return { category: '内部归档', track: '', model: '', version: '', visibility: 'review' };
  const title = basename(path, extension);
  const version = title.match(/v\d+(?:\.\d+){0,3}|\d{4}版|\d{8}/i)?.[0] ||
    (model === 'TonyPi Pro' && path.includes('2025版') ? '2025 版' : '');
  const allowedIndexKinds = outputs.has(extension) || (extensions.has(extension) && ['系统镜像', '赛项规则'].includes(category));
  const isTeachingSource = instructional.test(path) || (course && /硬件资料|教程资料|学生教程/.test(path));
  const identifiable = /^(?:[a-f0-9]{20,}|\d{8,}|IMG_|VID_|Screenshot[_ -])|实机|证书|作业|答卷|现场合照/i.test(title);
  if (!allowedIndexKinds || !isTeachingSource || identifiable) {
    return { category, track, model, version, visibility: 'review' };
  }
  return { category, track, model, version, visibility: 'verified' };
}

async function walk(directory, base, onFile) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => compare(a.name, b.name));
  for (const entry of entries) {
    const path = join(directory, entry.name);
    const relative = base ? base + '/' + entry.name : entry.name;
    if (entry.isDirectory()) await walk(path, relative, onFile);
    else if (entry.isFile()) await onFile(path, relative);
  }
}

const files = [];
const sources = [];
const seen = new Set();
for (const [id, title, defaultRoot] of defaultSources) {
  const variable = 'MATERIAL_' + id.toUpperCase().replaceAll('-', '_') + '_ROOT';
  const root = resolve(process.env[variable] || defaultRoot);
  const summary = { id, title, files: 0, bytes: 0, verified: 0, review: 0 };
  await walk(root, '', async (full, relative) => {
    const file = await stat(full);
    const extension = extname(relative).toLowerCase();
    const classification = classify(id, relative, extension);
    const uid = createHash('sha256').update(id + '\0' + relative).digest('hex').slice(0, 24);
    if (seen.has(uid)) throw new Error('Duplicate inventory row: ' + uid);
    seen.add(uid);
    const isVisible = classification.visibility === 'verified';
    summary.files++;
    summary.bytes += file.size;
    summary[classification.visibility]++;
    files.push({
      id: uid,
      source: id,
      title: isVisible ? basename(relative) : classification.category + ' · ' + uid.slice(0, 8),
      ...classification,
      bytes: file.size,
      extension,
      ...(isVisible ? { path: relative } : {})
    });
  });
  sources.push(summary);
}
const result = {
  generatedAt: new Date().toISOString(),
  sources,
  files
};
const output = fileURLToPath(new URL('../content/inventory.json', import.meta.url));
if (process.argv.includes('--check')) {
  const stored = JSON.parse((await readFile(output, 'utf8')).replace(/^\uFEFF/, ''));
  const previous = new Map(stored.files.map(row => [row.id, row]));
  const current = new Set(files.map(row => row.id));
  const added = files.filter(row => !previous.has(row.id)).length;
  const removed = stored.files.filter(row => !current.has(row.id)).length;
  const changed = files.filter(row => previous.has(row.id) && !isDeepStrictEqual(previous.get(row.id), row)).length;
  console.log(`编目核对 · 新增 ${added} · 移除 ${removed} · 元数据变化 ${changed}`);
  if (added || removed || changed || !isDeepStrictEqual(stored.sources, sources)) process.exitCode = 1;
} else {
  const temporary = output + '.' + randomUUID() + '.tmp';
  const formatted = JSON.stringify({ generatedAt: result.generatedAt, sources }, null, 2).slice(0, -2);
  try {
    await writeFile(temporary, formatted + ',\n  "files": [\n    ' + files.map((file) => JSON.stringify(file)).join(',\n    ') + '\n  ]\n}\n', { encoding: 'utf8', flag: 'wx' });
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
}
console.log(sources.map((source) => source.title + '：' + source.files + ' 项（' + source.verified + ' 项已编目、' + source.review + ' 项待审核）').join('\n'));
console.log('总计 ' + files.length + ' 项源文件。');

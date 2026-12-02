import { createHash } from 'node:crypto';
import { opendir, realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, win32 } from 'node:path';

const safeExtensions = new Set('.pdf .doc .docx .ppt .pptx .xls .xlsx .csv .txt .md .png .jpg .jpeg .webp .gif .mp4 .webm .mov .zip .7z .tar .gz .img .iso .yaml .yml .py .ipynb'.split(' '));
const sensitive = /口令|密钥|密码|账号|授权码|提取码|访问码|解压码|邀请码|凭据|access.?token|private.?key|credentials?|\.env\b|vpn|登录脚本|指令\.sh|报销|经费|身份证|人员分工|通讯录|手机号|获奖名单|不给学生|名单|问卷|新闻稿|截图|校赛报名|联系方式|军事|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const generated = /(?:^|\/)(?:\.git|__pycache__|node_modules|build|devel|venv|\.venv|\.idea|logs?|calibration_logs|tag36h11|tag25h9|tag16h5|aruco|\.vscode|tests_output)(?:\/|$)/i;
const rosterOrSecret = /(?:^|[\/._ -])(?:rosters?|passwords?|secrets?|id_rsa|id_ed25519)(?=$|[\/._ -])|个人信息|保密|私密|学生花名册|学号汇总|电话簿|手机号码|密码表|授权签名|平台后台/i;
const scanLimit = 16_000;
const cacheMs = 45_000;

export function canonicalMaterialPath(path) {
  return typeof path === 'string' && path.length > 0 && path.length <= 3600 &&
    !isAbsolute(path) && !win32.isAbsolute(path) && !/[\\:\u0000-\u001f\u007f<>|?*]/u.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..' && !/[. ]$/.test(part));
}

const safeRelative = path => canonicalMaterialPath(path) &&
  !sensitive.test(path) && !generated.test(path) && !rosterOrSecret.test(path) && !/(?:^|\/)~\$/.test(path);

export function eligibleMaterial(row) {
  if (!row || row.category === '内部归档') return false;
  if (row.visibility === 'verified') return safeRelative(row.path) && safeExtensions.has(extname(row.path).toLowerCase());
  return row.visibility === 'review' && /^[0-9a-f]{24}$/.test(row.id) && safeExtensions.has(row.extension);
}

function inventoryId(source, path) {
  return createHash('sha256').update(source + '\0' + path).digest('hex').slice(0, 24);
}

async function discover(source, directory, candidates) {
  const found = new Map();
  if (!candidates?.size) return found;
  let root;
  try { root = await realpath(resolve(directory)); } catch { return found; }
  let seen = 0;
  const pending = [{ directory: root, path: '', depth: 0 }];
  while (pending.length && found.size < candidates.size && seen < scanLimit) {
    const parent = pending.pop();
    try {
      if (relative(parent.directory, await realpath(parent.directory)) !== '') continue;
      for await (const entry of await opendir(parent.directory)) {
        if (++seen > scanLimit) break;
        const path = parent.path ? parent.path + '/' + entry.name : entry.name;
        if (!safeRelative(path)) continue;
        if (entry.isDirectory() && parent.depth < 35) {
          pending.push({ directory: join(parent.directory, entry.name), path, depth: parent.depth + 1 });
        } else if (entry.isFile()) {
          const extension = extname(path).toLowerCase();
          if (!safeExtensions.has(extension)) continue;
          const id = inventoryId(source, path);
          if (candidates.get(id) === extension) found.set(id, { path, name: entry.name, extension });
        }
        if (found.size === candidates.size) break;
      }
    } catch { /* A missing or unreadable subtree cannot provide a review file. */ }
  }
  return found;
}

export function materialSources(rows, roots) {
  const reviewBySource = new Map();
  for (const row of rows) {
    if (row.visibility !== 'review' || !eligibleMaterial(row)) continue;
    if (!reviewBySource.has(row.source)) reviewBySource.set(row.source, new Map());
    reviewBySource.get(row.source).set(row.id, row.extension);
  }
  const cache = new Map();
  function hasRoot(row) {
    return Boolean(row && Object.hasOwn(roots, row.source) && typeof roots[row.source] === 'string' && roots[row.source].trim());
  }
  async function sourceIndex(source) {
    const cached = cache.get(source);
    if (cached && (cached.pending || cached.expires > Date.now())) return cached.pending || cached.value;
    const pending = discover(source, roots[source], reviewBySource.get(source));
    cache.set(source, { pending });
    const value = await pending;
    cache.set(source, { value, expires: Date.now() + cacheMs });
    return value;
  }
  return {
    hasRoot,
    async lookup(row) {
      if (!eligibleMaterial(row) || !hasRoot(row)) return null;
      if (row.visibility === 'verified') return {
        path: row.path, name: row.path.split('/').at(-1), extension: extname(row.path).toLowerCase()
      };
      return (await sourceIndex(row.source)).get(row.id) || null;
    }
  };
}

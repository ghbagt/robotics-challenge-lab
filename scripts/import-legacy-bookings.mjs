import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { importLegacyBookings, LegacyBookingImportError } from '../server/legacy-booking-import.mjs';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const usage = [
  '用法',
  'node scripts/import-legacy-bookings.mjs --snapshot <项目内旧记录.json> --mapping <项目内映射.json> --database <项目内现有 lab.sqlite> [--apply]',
  '默认只读预检。--apply 写入显式指定的数据库，请先准备离线副本与备份。'
].join('\n');

class InvocationError extends Error {}

function fail(message) {
  throw new InvocationError(message);
}

function projectFile(input, label) {
  if (!input?.trim()) fail('缺少' + label);
  let path;
  try {
    path = realpathSync(resolve(root, input));
    if (!statSync(path).isFile()) fail(label + '不是普通文件');
  } catch (error) {
    if (error instanceof InvocationError) throw error;
    fail(label + '无法读取');
  }
  const subpath = relative(root, path);
  if (!subpath || isAbsolute(subpath) || subpath === '..' || subpath.startsWith('..' + sep)) {
    fail(label + '必须位于本项目中');
  }
  return path;
}

function load(path, label, limit) {
  if (statSync(path).size > limit) fail(label + '超出大小限制，请按完整预约分批');
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    fail(label + '无法读取为 JSON');
  }
}

function main() {
  let args;
  try {
    args = parseArgs({ options: { snapshot: { type: 'string' }, mapping: { type: 'string' },
      database: { type: 'string' }, apply: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }).values;
  } catch {
    fail('参数格式错误。使用 --help 查看用法');
  }
  if (args.help) {
    process.stdout.write(usage + '\n');
    return;
  }
  const snapshotFile = projectFile(args.snapshot, '预约快照');
  const mappingFile = projectFile(args.mapping, '映射文件');
  const databaseFile = projectFile(args.database, '目标数据库');
  if (!snapshotFile.toLowerCase().endsWith('.json') || !mappingFile.toLowerCase().endsWith('.json')) {
    fail('快照和映射要使用两个 JSON 文件');
  }
  if (snapshotFile === mappingFile || basename(databaseFile).toLowerCase() !== 'lab.sqlite' || statSync(databaseFile).size < 100) {
    fail('请选择已初始化的 lab.sqlite 和各自独立的输入文件');
  }
  const snapshot = load(snapshotFile, '预约快照', 16 * 1024 * 1024);
  const mapping = load(mappingFile, '映射文件', 4 * 1024 * 1024);
  const dryRun = !args.apply;
  const db = new DatabaseSync(databaseFile, { readOnly: dryRun, enableForeignKeyConstraints: true });
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF');
    if (dryRun) db.exec('PRAGMA query_only=ON');
    const result = importLegacyBookings(db, snapshot, mapping, { apply: !dryRun });
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  const reportable = error instanceof InvocationError || error instanceof LegacyBookingImportError;
  process.stderr.write((reportable ? error.message : '预约导入未完成，请核对数据库状态或完整退回备份') + '\n');
  process.exitCode = 1;
}

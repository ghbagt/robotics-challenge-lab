import { readFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { parseOperationKeys, signOperationReceipt } from '../server/operation-receipts.mjs';

try {
  const { values } = parseArgs({ options: { task: { type: 'string' }, 'observation-file': { type: 'string' } } });
  if (!values.task || !values['observation-file']) throw new Error('需要平台任务串与课程环境的观测文件');
  const secret = parseOperationKeys({ host: process.env.OPERATION_STATION_RECEIPT_KEY }).get('host');
  const file = values['observation-file'];
  const info = await stat(file);
  if (!info.isFile() || !info.size || info.size > 65_536) throw new Error('观测文件须为不超过 64 KiB 的课程文本');
  console.log(signOperationReceipt(secret, values.task, await readFile(file, 'utf8')));
} catch (error) {
  console.error(error.code ? '无法读取课程环境的观测文件' : error.message);
  process.exitCode = 1;
}

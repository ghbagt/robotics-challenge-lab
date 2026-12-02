import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function fail(status, message) { throw new HttpError(status, message); }
export function json(res, payload, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}
export async function readJson(req) {
  if ((req.headers['content-type'] || '').split(';')[0] !== 'application/json') fail(415, '请输入 JSON 请求');
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 96_000) fail(413, '请求内容过长');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  fail(400, '请求格式错误');
}
export function text(value, limit, name, required = true) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length > limit || (required && !result)) fail(400, `请填写有效的${name}（最长 ${limit} 字）`);
  return result;
}

export async function sendFile(req, res, file, options = {}) {
  let details;
  try { details = options.details || await stat(file); } catch { fail(404, '文件不可用'); }
  if (!details.isFile()) fail(404, '文件不可用');
  const size = Number(details.size);
  const headers = { 'Content-Type': options.type || 'application/octet-stream', 'Cache-Control': options.cache || 'no-store' };
  if (options.name) {
    const encoded = encodeURIComponent(options.name).replace(/[!'()*]/g, (value) => '%' + value.charCodeAt(0).toString(16));
    headers['Content-Disposition'] = `${options.inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encoded}`;
  }
  const range = options.range && req.headers.range;
  if (options.range) headers['Accept-Ranges'] = 'bytes';
  let start = 0;
  let end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2]) || !size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    if (match[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else {
      start = Math.max(0, size - Number(match[2]));
    }
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = size ? end - start + 1 : 0;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD' || !size) { res.end(); return; }
  const stream = options.handle ? options.handle.createReadStream({ start, end, autoClose: false }) : createReadStream(file, { start, end });
  await pipeline(stream, res);
}

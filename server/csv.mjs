function csvCell(value) {
  let content = String(value ?? '');
  if (typeof value === 'string' && (/^\s*[=+@-]/u.test(content) || /^[\t\r\n]/u.test(content))) content = "'" + content;
  return '"' + content.replaceAll('"', '""') + '"';
}

export function writeCsv(ctx, filename, rows) {
  const content = '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  ctx.res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Length': Buffer.byteLength(content),
    'Content-Disposition': 'attachment; filename="' + filename + '"'
  });
  ctx.res.end(ctx.method === 'HEAD' ? undefined : content);
}
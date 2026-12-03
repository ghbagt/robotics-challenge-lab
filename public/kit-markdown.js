const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value).replace(/[&<>"']/g, character => entities[character]);

const heading = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const fence = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)\s*$/;
const listItem = /^ {0,3}(?:([-+*])|(\d{1,9})[.)])\s+(.+)$/;
const inlineToken = /(`+)([^`\n]+?)\1|(!?)\[([^\[\]\n]+)\]\(([^()\s]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
const imageStart = /^ {0,3}!\[/;
const imageDestination = /^\(([^()\s]+)\)\s*$/;

function standaloneImage(line) {
  const prefix = imageStart.exec(line);
  if (!prefix) return null;
  const start = prefix[0].length;
  let depth = 1;
  for (let index = start; index < line.length; index++) {
    const character = line[index];
    if (character === '\\' && /[\\[\]]/.test(line[index + 1] || '')) {
      index++;
    } else if (character === '[') {
      depth++;
    } else if (character === ']' && --depth === 0) {
      const destination = imageDestination.exec(line.slice(index + 1));
      return destination ? {
        alt: line.slice(start, index).replace(/\\([\\[\]])/g, '$1'),
        path: destination[1]
      } : null;
    }
  }
  return null;
}

function linkTarget(url, currentPath, pathToFile) {
  if (/^https:\/\//i.test(url) && !/[\\\s\u0000-\u001f\u007f]/.test(url)) {
    try {
      const parsed = new URL(url);
      return parsed.hostname && !parsed.username && !parsed.password ? { external: parsed.href } : null;
    } catch { return null; }
  }
  if (!/^[a-z0-9._-]+(?:\/[a-z0-9._-]+)*$/i.test(url)) return null;
  const path = currentPath.split('/').slice(0, -1);
  for (const part of url.split('/')) {
    if (part === '.') continue;
    if (part === '..') {
      if (!path.length) return null;
      path.pop();
    } else path.push(part);
  }
  const file = pathToFile.get(path.join('/'));
  return file ? { file } : null;
}

function inline(text, makeLink) {
  let result = '';
  let position = 0;
  for (const token of text.matchAll(inlineToken)) {
    result += escape(text.slice(position, token.index));
    position = token.index + token[0].length;
    if (token[1]) result += '<code>' + escape(token[2]) + '</code>';
    else if (token[4]) result += makeLink(token[4], token[5], token[3] === '!');
    else if (token[6]) result += '<strong>' + inline(token[6], makeLink) + '</strong>';
    else result += '<em>' + escape(token[7]) + '</em>';
  }
  return result + escape(text.slice(position));
}

function cells(line) {
  return line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/)
    .map(cell => cell.trim().replaceAll('\\|', '|'));
}

export function renderKitMarkdown(markdown, currentPath, files, { renderImage, renderCourseImage } = {}) {
  const pathToFile = new Map(files.filter(file => file.preview || file.image).map(file => [file.path, file]));
  const makeLink = (label, url, isImage) => {
    const target = linkTarget(url, currentPath, pathToFile);
    if (target?.external && !isImage) return '<a href="' + escape(target.external) + '" target="_blank" rel="noopener noreferrer">' + escape(label) + '</a>';
    if (target?.file && (!isImage || target.file.image)) return '<button type="button" class="kit-file-link" data-kit-file-link="' + escape(target.file.id) + '">' + escape(label) + '</button>';
    return escape(label);
  };
  const renderText = text => inline(text, makeLink);
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const tableAt = index => {
    if (!lines[index]?.includes('|') || !lines[index + 1]?.includes('|')) return false;
    const columns = cells(lines[index]);
    const separators = cells(lines[index + 1]);
    return columns.length > 1 && columns.length === separators.length && separators.every(cell => /^:?-{3,}:?$/.test(cell));
  };
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    const fenced = fence.exec(line);
    if (fenced) {
      const closing = new RegExp('^ {0,3}' + fenced[1][0] + '{' + fenced[1].length + ',}\\s*$');
      const code = [];
      while (++index < lines.length && !closing.test(lines[index])) code.push(lines[index]);
      index++;
      blocks.push('<div class="kit-fence"><div class="kit-fence-tools"><span>' + escape(fenced[2] || '代码') +
        '</span><button type="button" class="btn" data-kit-copy-block>复制此段</button></div><pre tabindex="0" aria-label="代码块"><code>' +
        escape(code.join('\n')) + '</code></pre></div>');
      continue;
    }
    const title = heading.exec(line);
    if (title) {
      const level = Math.min(6, title[1].length + 3);
      blocks.push('<h' + level + '>' + renderText(title[2]) + '</h' + level + '>');
      index++;
      continue;
    }
    const image = standaloneImage(line);
    if (image) {
      const file = linkTarget(image.path, currentPath, pathToFile)?.file;
      if (file?.image && renderImage) blocks.push(renderImage(file, image.alt));
      else if (image.alt) blocks.push(renderCourseImage?.(image.path, image.alt) || '<p>' + makeLink(image.alt, image.path, true) + '</p>');
      index++;
      continue;
    }
    if (tableAt(index)) {
      const columns = cells(line);
      const header = columns.map(cell => '<th scope="col">' + renderText(cell) + '</th>').join('');
      const rows = [];
      index += 2;
      while (index < lines.length && lines[index].includes('|')) {
        const row = cells(lines[index]);
        if (row.length !== columns.length) break;
        rows.push('<tr>' + row.map(cell => '<td>' + renderText(cell) + '</td>').join('') + '</tr>');
        index++;
      }
      blocks.push('<div class="kit-guide-table" tabindex="0" role="region" aria-label="讲义表格"><table><thead><tr>' +
        header + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>');
      continue;
    }
    const item = listItem.exec(line);
    if (item) {
      const tag = item[2] ? 'ol' : 'ul';
      const start = tag === 'ol' && Number(item[2]) !== 1 ? ' start="' + Number(item[2]) + '"' : '';
      const items = [];
      let next = item;
      do {
        items.push('<li>' + renderText(next[3]) + '</li>');
        next = listItem.exec(lines[++index] || '');
      } while (next && Boolean(next[2]) === Boolean(item[2]));
      blocks.push('<' + tag + start + '>' + items.join('') + '</' + tag + '>');
      continue;
    }
    const paragraph = [line.trim()];
    while (++index < lines.length && lines[index].trim() && !fence.test(lines[index]) &&
      !heading.test(lines[index]) && !standaloneImage(lines[index]) && !listItem.test(lines[index]) && !tableAt(index)) paragraph.push(lines[index].trim());
    blocks.push('<p>' + renderText(paragraph.join(' ')) + '</p>');
  }
  return blocks.join('');
}

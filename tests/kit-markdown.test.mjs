import assert from 'node:assert/strict';
import test from 'node:test';
import { renderKitMarkdown } from '../public/kit-markdown.js';

const files = [
  { id: 'f1', path: 'lab.py', preview: true },
  { id: 'f2', path: 'guide/next.md', preview: true },
  { id: 'f3', path: 'hardware/capture.py', preview: false }
];

test('kit reading view represents headings, lists, tables and copyable code semantically', () => {
  const markdown = [
    '# 初次运控', '', '## 操作步骤', '', '3. 运行 **本机** 练习', '4. 观察 `linear.x`', '',
    '- 核对输出', '- 记录结果', '', '| 字段 | 示例 |', '| --- | :---: |', '| `vx` | a \\| b |', '',
    '```bash', 'printf "<done>"', '    python3 -B lab.py', '```', '', '完成。'
  ].join('\r\n');
  const page = renderKitMarkdown(markdown, 'guide/intro.md', files);

  assert.match(page, /<h4>初次运控<\/h4><h5>操作步骤<\/h5>/);
  assert.match(page, /<ol start="3"><li>运行 <strong>本机<\/strong> 练习<\/li><li>观察 <code>linear\.x<\/code><\/li><\/ol>/);
  assert.match(page, /<ul><li>核对输出<\/li><li>记录结果<\/li><\/ul>/);
  assert.match(page, /<table><thead><tr><th scope="col">字段<\/th>/);
  assert.match(page, /<td><code>vx<\/code><\/td><td>a \| b<\/td>/);
  assert.match(page, /data-kit-copy-block/);
  assert.match(page, /<code>printf &quot;&lt;done&gt;&quot;\n    python3 -B lab\.py<\/code>/);
  assert.match(page, /<p>完成。<\/p>$/);
});

test('kit links use HTTPS or a previewable file within the current manifest', () => {
  const page = renderKitMarkdown([
    '[源码](../lab.py) 和 [下一步](./next.md)',
    '[手册](https://docs.example.test/ros?a=1&b=2#topic)',
    '[硬件](../hardware/capture.py) [越界](../../lab.py) [站内绝对地址](/api/learn/kits/example)',
    '[协议相对地址](//docs.example.test) [过时入口](http://example.test) [绕过](%2e%2e/lab.py)'
  ].join('\n'), 'guide/intro.md', files);

  assert.match(page, /data-kit-file-link="f1">源码<\/button>/);
  assert.match(page, /data-kit-file-link="f2">下一步<\/button>/);
  assert.match(page, /href="https:\/\/docs\.example\.test\/ros\?a=1&amp;b=2#topic" target="_blank" rel="noopener noreferrer"/);
  assert.equal((page.match(/data-kit-file-link=/g) || []).length, 2);
  assert.equal((page.match(/<a /g) || []).length, 1);
  assert.match(page, /硬件 越界 站内绝对地址/);
});

test('kit reading view treats raw HTML, executable URLs and malformed links as text', () => {
  const page = renderKitMarkdown([
    '<img src=x onerror="alert(1)"> <script>window.unexpected = true</script>',
    '[unsafe](javascript:alert(1)) [data](data:text/html) [spoof](https://docs.example.test@other.example.test)',
    '', '~~~~text', '`https://untrusted.example.test/`', '<iframe>example</iframe>', '~~~~'
  ].join('\n'), 'guide/intro.md', files);

  assert.doesNotMatch(page, /<(img|script|iframe|a)\b/i);
  assert.match(page, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(page, /&lt;script&gt;window\.unexpected = true&lt;\/script&gt;/);
  assert.match(page, /<code>`https:\/\/untrusted\.example\.test\/`\n&lt;iframe&gt;example&lt;\/iframe&gt;<\/code>/);
});

test('kit reading embeds only images listed in the current ZIP manifest', () => {
  const diagram = { id: 'f4', path: 'figures/steps.svg', image: true };
  const rendered = [];
  const view = renderKitMarkdown([
    '![感知流程](../figures/steps.svg)', '',
    '![另一张图](../figures/other.png)', '',
    '![外部图](https://example.test/picture.png)', '',
    '[打开感知图](../figures/steps.svg)'
  ].join('\n'), 'guide/intro.md', [...files, diagram], {
    renderImage(file, alt) { rendered.push([file.id, alt]); return '<figure>本包原理图</figure>'; }
  });
  assert.deepEqual(rendered, [['f4', '感知流程']]);
  assert.match(view, /<figure>本包原理图<\/figure>/);
  assert.match(view, /data-kit-file-link="f4">打开感知图<\/button>/);
  assert.doesNotMatch(view, /example\.test|other\.png/);
});

test('kit image captions accept balanced brackets and escaping while preserving media restrictions', () => {
  const diagram = { id: 'f4', path: 'figures/arena.svg', image: true };
  const rendered = [];
  const view = renderKitMarkdown([
    '图中路线',
    '![从 [0,2] 到 [6,2]，标记 [A [终点]]](../figures/arena.svg)',
    '后续步骤',
    '',
    '![使用 \\[起点\\] 与 \\] 标记](../figures/arena.svg)',
    '',
    '![远程 [0,2]](https://example.test/arena.svg)',
    '',
    '![未列出 [1,2] <img src=x>](../figures/other.svg)',
    '',
    '![非图 [1,2]](../lab.py)',
    '',
    '![脱离课包 [1,2]](../../figures/arena.svg)',
    '',
    '![连续](../figures/arena.svg) ![两图](../figures/arena.svg)'
  ].join('\n'), 'guide/intro.md', [...files, diagram], {
    renderImage(file, alt) { rendered.push([file.id, alt]); return '<figure>场地图</figure>'; }
  });

  assert.deepEqual(rendered, [['f4', '从 [0,2] 到 [6,2]，标记 [A [终点]]'], ['f4', '使用 [起点] 与 ] 标记']]);
  assert.match(view, /<p>图中路线<\/p><figure>场地图<\/figure><p>后续步骤<\/p>/);
  assert.match(view, /未列出 \[1,2\] &lt;img src=x&gt;/);
  assert.doesNotMatch(view, /example\.test|other\.svg|<a |<img /);
});

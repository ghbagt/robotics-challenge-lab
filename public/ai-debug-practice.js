import { bindPracticeShell } from './practice-shell.js';

const fixturePath = 'fixtures/ai-tools.json';
const fixture = JSON.stringify({
  baseline_failures: ['dark_ball', 'glare'],
  candidate_failures: ['glare', 'white_line']
}, null, 2);

export function aiDebugPractice() {
  return '<section data-ai-debug-practice><h4>复跑失败用例</h4>' +
    '<p>先运行课包样例，核对修复、新增回归和剩余失败。把白线回归从候选失败列表移除，再比较一次。最后试试候选全部通过时的报告。</p>' +
    '<form data-ai-debug-file><label for="ai-debug-input">case.json（本次练习的输入）</label>' +
    '<textarea id="ai-debug-input" class="training-code" name="document" data-code-language="json" rows="7" cols="34" maxlength="3000" spellcheck="false"></textarea>' +
    '<button type="submit" class="btn btn-secondary">保存 case.json</button><p data-ai-debug-feedback role="status"></p></form>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location" data-ai-debug-prompt></div>' +
    '<pre data-ai-debug-output role="log" aria-label="回归测试命令和输出" tabindex="0"></pre>' +
    '<form data-ai-debug-shell><label for="ai-debug-command">输入命令</label>' +
    '<input id="ai-debug-command" name="command" autocomplete="off" spellcheck="false" maxlength="180" required>' +
    '<button type="submit" class="btn btn-primary">运行</button></form></div>' +
    '<details><summary>展开本关示例命令</summary>' +
    '<pre class="training-code">python3 -B lab.py ai-tools\ncat fixtures/ai-tools.json\ncat case.json\npython3 -B lab.py ai-tools --input case.json</pre>' +
    '<p>Windows 可用 py -3 替换 python3。此终端按课包的集合规则计算，输入的是测试失败项。</p></details>' +
    '<form class="training-form" data-ai-debug-record><h4>写一份最小复现</h4>' +
    '<p>用上一次运行写一份给队友的记录。用公开样例名或占位符描述输入、文件和环境。</p>' +
    '<details><summary>对比两种提问</summary>' +
    '<p>「识别坏了，帮我修」缺少可复跑的输入。可以写「在 &lt;练习目录&gt; 用同一张公开样图复跑，只降低 V 下限。原本预期白线结果保持稳定，候选报告却新增 white_line。请指出最先比较的步骤。」</p></details>' +
    '<label class="field">本次只改的一项<input name="change" maxlength="160" required></label>' +
    '<label class="field">原本预期看到什么<input name="expectation" maxlength="160" required></label>' +
    '<label class="field">最早在哪里看到偏差<input name="firstDifference" maxlength="160" required></label>' +
    '<label class="field">这批结果能否接受此次修改<select name="decision" required>' +
    '<option value="">先选一个判断</option><option value="accept">本批固定用例均通过</option>' +
    '<option value="retry">还有失败项，需要继续排查</option></select></label>' +
    '<button type="submit" class="btn btn-secondary">生成复现记录</button>' +
    '<p data-ai-debug-record-status role="status"></p>' +
    '<label class="field" data-ai-debug-record-result hidden>可复制的复现记录' +
    '<textarea name="record" readonly rows="14" spellcheck="false"></textarea></label></form></section>';
}

export function bindAiDebugPractice(root) {
  const box = root.querySelector('[data-ai-debug-practice]');
  const editor = box.querySelector('[data-ai-debug-file]');
  const feedback = box.querySelector('[data-ai-debug-feedback]');
  const recordForm = box.querySelector('[data-ai-debug-record]');
  const recordStatus = recordForm.querySelector('[data-ai-debug-record-status]');
  const recordResult = recordForm.querySelector('[data-ai-debug-record-result]');
  const fields = recordForm.elements;
  let saved;
  let lastRun;
  function clearRecord() {
    recordResult.hidden = true;
    fields.record.value = '';
    recordStatus.textContent = '';
  }
  const reset = bindPracticeShell({
    form: box.querySelector('[data-ai-debug-shell]'),
    prompt: box.querySelector('[data-ai-debug-prompt]'),
    transcript: box.querySelector('[data-ai-debug-output]'),
    readyText: '输入 python3 -B lab.py ai-tools 运行基线比较。',
    createSession: () => ({
      prompt: () => 'student@debug-lab:~/foundations$',
      run(command) {
        if (command === 'ls') return 'fixtures  lab.py' + (saved ? '  case.json' : '');
        if (command === 'cat ' + fixturePath) return fixture;
        if (command === 'cat case.json') return saved ?? 'cat: case.json: No such file or directory';
        const match = /^(?:python3|py -3(?:\.12)?)(?: -B)? lab\.py ai-tools(?: --input (case\.json|fixtures\/ai-tools\.json))?$/.exec(command.replace(/\s+/g, ' '));
        if (!match) return '可输入 python3 -B lab.py ai-tools、ls 或 cat case.json。';
        const text = match[1] === 'case.json' ? saved : fixture;
        if (!text) return 'FileNotFoundError: case.json。请先保存输入。';
        const { baseline_failures, candidate_failures } = JSON.parse(text);
        const before = new Set(baseline_failures);
        const after = new Set(candidate_failures);
        const report = {
          accept: after.size === 0,
          regressions: [...after].filter(id => !before.has(id)).sort(),
          remaining: [...before].filter(id => after.has(id)).sort(),
          repaired: [...before].filter(id => !after.has(id)).sort()
        };
        lastRun = { command, baseline_failures, candidate_failures, report };
        clearRecord();
        return JSON.stringify(report, null, 2);
      }
    })
  });
  editor.addEventListener('submit', event => {
    event.preventDefault();
    const text = editor.elements.document.value;
    let input;
    try {
      input = JSON.parse(text);
    } catch {
      feedback.textContent = 'JSON 格式有误，请检查引号、逗号和括号。';
      return;
    }
    const valid = ['baseline_failures', 'candidate_failures'].every(key =>
      Array.isArray(input?.[key]) && input[key].every(id => typeof id === 'string' && /^[a-z][a-z0-9_]*$/.test(id))
    );
    if (!valid) {
      feedback.textContent = '两个字段都需要数组。用例名以小写字母开始，可含小写字母、数字和下划线。';
      return;
    }
    saved = text;
    feedback.textContent = '已保存 case.json。运行命令查看结果。';
  });
  recordForm.addEventListener('input', clearRecord);
  recordForm.addEventListener('submit', event => {
    event.preventDefault();
    clearRecord();
    if (!lastRun) {
      recordStatus.textContent = '先运行 lab.py ai-tools，取得对照报告。';
      return;
    }
    const {command, baseline_failures, candidate_failures, report} = lastRun;
    if ((fields.decision.value === 'accept') !== report.accept) {
      recordStatus.textContent = report.accept ? '本批候选用例都通过了。请核对报告里的 accept。' :
        '本批候选仍有失败。请同时核对 regressions 和 remaining。';
      return;
    }
    const change = fields.change.value.trim();
    const expectation = fields.expectation.value.trim();
    const firstDifference = fields.firstDifference.value.trim();
    if (!change || !expectation || !firstDifference) {
      recordStatus.textContent = '请写出本次改动、预期和最早看到偏差的位置。';
      return;
    }
    fields.record.value = [
      '环境：foundations 1.0.0 · 课包回归对照练习',
      '命令：' + command,
      '输入：' + JSON.stringify({ baseline_failures, candidate_failures }),
      '单项改动：' + change,
      '预期：' + expectation,
      '最早偏差：' + firstDifference,
      '实际报告：' + JSON.stringify(report, null, 2),
      '判断：' + (report.accept ? '本批固定用例均通过。' : '还有失败项，需要继续排查。')
    ].join('\n');
    recordResult.hidden = false;
    recordStatus.textContent = '已生成记录。复制前，可再次确认窗口里显示的是可共享信息。';
  });
  return () => {
    saved = undefined;
    lastRun = undefined;
    recordForm.reset();
    clearRecord();
    feedback.textContent = '';
    editor.elements.document.value = fixture;
    reset();
  };
}

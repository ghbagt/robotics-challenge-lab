export function bindCodePracticeCheck(form, { output, starter, readyText, runningText, check, useSource }) {
  if (!form) return;
  const submit = form.querySelector('[type=submit]');
  const reset = form.querySelector('[type=reset]');
  const transfer = form.querySelector('[data-practice-use-source]');
  const editor = form.elements.source;
  editor.defaultValue = starter;
  let testedSource;

  function invalidate(message) {
    testedSource = undefined;
    transfer.hidden = true;
    output.textContent = message;
  }

  invalidate(readyText);
  form.addEventListener('reset', () => invalidate(readyText));
  editor.addEventListener('input', () => invalidate('代码已修改，运行公开用例后可核对结果。'));
  transfer.addEventListener('click', () => {
    if (testedSource === editor.value) useSource(testedSource);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const source = editor.value;
    if (submit.disabled || !source.trim()) return;
    submit.disabled = reset.disabled = true;
    invalidate(runningText);
    try {
      const result = await check(source);
      if (source !== editor.value) return;
      output.textContent = [...(result.checks || []).map(item =>
        item.title + '\n' + (item.passed ? '通过 · ' : '待修正 · ') + item.feedback), result.feedback].join('\n\n');
      if (result.passed) {
        testedSource = source;
        transfer.hidden = false;
      }
    } catch (error) {
      if (source === editor.value) output.textContent = error.message;
    } finally {
      submit.disabled = reset.disabled = false;
    }
  });
}

export function bindPracticeShell({form, prompt, transcript, createSession, readyText, onCommand}) {
  const input = form.elements.command;
  let session;
  let lines;
  form.addEventListener('submit', event => {
    event.preventDefault();
    const command = input.value.trim();
    if (!command) return;
    if (onCommand?.(command) === false) return;
    const before = session.prompt();
    const output = session.run(command);
    lines.push(before + ' ' + command + (output ? '\n' + output : ''));
    if (lines.length > 80) lines.shift();
    transcript.textContent = lines.join('\n\n');
    transcript.scrollTop = transcript.scrollHeight;
    prompt.textContent = session.prompt();
    input.value = '';
  });
  return scenario => {
    session = createSession(scenario);
    lines = [];
    transcript.textContent = readyText;
    prompt.textContent = session.prompt();
    input.value = '';
  };
}

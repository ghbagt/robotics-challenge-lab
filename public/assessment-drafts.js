const keyPrefix = 'robot-training:assessment-draft:1:';
const maximumLength = 16000;
const validDraft = value => typeof value === 'string' && value.length > 0 && value.length <= maximumLength && !value.includes('\u0000');

export function assessmentDraftKey(userId, trackId, lesson) {
  return keyPrefix + JSON.stringify([userId, trackId, lesson.id, lesson.assessmentVersion || '']);
}

export function createAssessmentDraftStore(storage = () => globalThis.sessionStorage) {
  const memory = new Map();
  function read(key) {
    if (memory.has(key)) return memory.get(key);
    try {
      const value = storage().getItem(key);
      return validDraft(value) ? value : null;
    } catch { return null; }
  }
  function write(key, input) {
    const value = validDraft(input) ? input : null;
    try {
      if (value === null) storage().removeItem(key);
      else storage().setItem(key, value);
      memory.delete(key);
      return true;
    } catch {
      memory.set(key, value);
      return false;
    }
  }
  return {
    read, write,
    clearIfUnchanged(key, submitted) {
      if (read(key) === submitted) write(key, null);
    },
  };
}

export const assessmentDrafts = createAssessmentDraftStore();

function selectedChoices(value) {
  try {
    return new Map(Object.entries(JSON.parse(value)));
  } catch { return new Map(); }
}

export function bindAssessmentDraft(form, key, multiChoice) {
  const row = form.querySelector('[data-assessment-draft]');
  if (!row) return null;
  const status = row.querySelector('[role="status"]');
  const clear = row.querySelector('button');
  const editor = form.querySelector('textarea[name="answer"]');
  const choices = [...form.querySelectorAll('input[type="radio"]')];
  const checked = form.querySelector('input[type="checkbox"]');
  const practical = form.elements.namedItem('practicalSource');
  const conclusion = form.elements.namedItem('practicalConclusion');
  const stored = assessmentDrafts.read(key);
  if (stored !== null) {
    let answer = stored;
    if (practical) {
      try {
        const draft = JSON.parse(stored);
        if (typeof draft?.answer === 'string' && typeof draft.practical === 'string') {
          answer = draft.answer;
          practical.value = draft.practical;
          if (conclusion) conclusion.value = draft.conclusion || '';
        }
      } catch { /* The original answer text is still recoverable. */ }
    }
    if (editor) editor.value = answer;
    else if (checked) checked.checked = answer === '已阅读';
    else {
      const byQuestion = multiChoice ? selectedChoices(answer) : new Map();
      for (const control of choices) {
        const value = multiChoice ? byQuestion.get(control.name.slice('answer-'.length)) : answer;
        control.checked = control.value === value;
      }
    }
    status.textContent = '已恢复此标签页的验收草稿。';
    clear.hidden = false;
  }

  function answerValue() {
    if (editor) return editor.value;
    if (checked) return checked.checked ? '已阅读' : '';
    const selected = choices.filter(control => control.checked);
    return multiChoice && selected.length
      ? JSON.stringify(Object.fromEntries(selected.map(control => [control.name.slice('answer-'.length), control.value])))
      : selected[0]?.value || '';
  }

  function save() {
    const answer = answerValue();
    const input = practical && (answer || practical.value !== practical.defaultValue || conclusion?.value)
      ? JSON.stringify({answer, practical:practical.value, conclusion:conclusion?.value}) : answer;
    const value = validDraft(input) ? input : null;
    const saved = assessmentDrafts.write(key, value);
    clear.hidden = !value;
    const message = value ? (saved ? '草稿已保存在此标签页。' : '草稿暂存在当前页面，刷新后可能丢失。') :
      input ? '草稿最多保存 16,000 字的文本。' : '草稿仅保存在此标签页。';
    if (status.textContent !== message) status.textContent = message;
    return value;
  }

  form.addEventListener('input', event => {
    if (event.target === editor || event.target === checked || event.target === practical || event.target === conclusion || choices.includes(event.target)) save();
  });
  clear.addEventListener('click', () => {
    form.reset();
    save();
    (editor || choices[0] || checked)?.focus();
  });
  return { save, accepted: submitted => assessmentDrafts.clearIfUnchanged(key, submitted) };
}

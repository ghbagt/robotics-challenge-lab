import { bindCodeIndent } from './code-indent.js';
import { assessmentDrafts } from './assessment-drafts.js';

const statusLabels = {draft:'草稿', upcoming:'待开考', open:'开放中', closed:'已截止'};
const typeLabels = {choice:'单选', blank:'填空', text:'简答', code:'编程'};
const languageLabels = {python:'Python',bash:'Bash',json:'JSON'};
const staff = ctx => ['teacher', 'admin'].includes(ctx.user?.role);
const date = value => new Date(value).toLocaleString('zh-CN', {hour12:false});
const localInput = value => {
  const time = new Date(value);
  return new Date(value - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const endpoint = '/api/exams';
const link = id => '#/exams?id=' + encodeURIComponent(id);
const post = (ctx, path, body = {}) => ctx.api(path, {method:'POST', body});
const refreshButton = '<button type="button" class="btn" data-exam-refresh>刷新状态</button>';

export function renderExams(ctx) {
  return '<div class="container page-shell exam-page"><div class="exam-heading"><h1>' +
    (staff(ctx) ? '考试管理' : '考试') + '</h1><a href="#/exams">考试列表</a></div>' +
    (ctx.user ? '<div data-exam-view><p role="status">正在读取考试…</p></div>' :
      '<p>登录后查看考试。</p><a class="btn btn-primary" href="#/account">登录</a>') + '</div>';
}

function choiceOptions(map, selected, e) {
  return Object.entries(map).map(([value,label]) => '<option value="' + e(value) + '"' +
    (value === selected ? ' selected' : '') + '>' + e(label) + '</option>').join('');
}

function details(exam, e) {
  return '<h2>' + e(exam.title) + '</h2><p>' + statusLabels[exam.state] + ' · ' + exam.questionCount +
    ' 题 · 满分 ' + exam.points + ' · 限时 ' + exam.duration + ' 分钟</p><p>开放时段 ' + date(exam.startsAt) + ' 至 ' + date(exam.endsAt) + '</p>';
}

function questionOrigin(question, e) {
  const entry = question.origin;
  if (!entry) return question.bankId ? '<p class="muted">题库来源 ' + e(question.bankId.split(':')[0]) + '</p>' : '';
  return '<p class="muted" data-exam-origin>题库来源 ' + e(entry.title) + ' · ' + e(entry.source) + ' · 关卡内第 ' + e(entry.order) +
    ' 题 · 关卡版本 ' + e(entry.lessonVersion) + ' · <code title="' + e(entry.revision) + '">' + e(entry.revision.slice(0,12)) + '</code></p>';
}

function questionEditor(question, e) {
  const runtimeLanguage = question.origin?.runtime ? question.origin.language : question.runtime ? question.language : '';
  return '<fieldset class="card exam-question" data-question-edit data-simulator-language="' + e(runtimeLanguage) + '"><legend>题目</legend>' +
    questionOrigin(question,e) +
    (question.bankId ? '<input type="hidden" name="bankId" value="' + e(question.bankId) + '">' : '') +
    (question.origin ? '<input type="hidden" name="bankRevision" value="' + e(question.origin.revision) + '">' : '') +
    '<label class="field">类型<select name="type">' + choiceOptions(typeLabels, question.type, e) + '</select></label>' +
    '<label class="field">题干<textarea name="prompt" maxlength="12000" rows="3" required>' + e(question.prompt) + '</textarea></label>' +
    '<label class="field">分值<input name="points" type="number" min="1" max="100" required value="' + (question.points ?? 10) + '"></label>' +
    '<div data-exam-kind="choice"><label class="field">选项（每行一项）<textarea name="options" rows="4">' +
    e(question.options?.join('\n')) + '</textarea></label><label class="field">正确选项序号（从 1 起）<input type="number" min="1" max="8" name="correct" value="' +
    (question.options?.indexOf(question.correct) >= 0 ? question.options.indexOf(question.correct) + 1 : '') + '"></label></div>' +
    '<div data-exam-kind="blank"><label class="field">可接受答案（每行一项）<textarea name="accepted" rows="3">' +
    e(question.accepted?.join('\n')) + '</textarea></label></div>' +
    '<div data-exam-kind="code"><label class="field">语言<select name="language">' +
    choiceOptions(languageLabels, question.language, e) + '</select></label>' +
    '<label class="field">起步代码（可选）<textarea name="starter" rows="5" maxlength="2000" spellcheck="false" class="training-code">' +
    e(question.starter) + '</textarea></label><label class="training-checkbox" data-exam-python-option>' +
    '<input type="checkbox" name="allowRun"' + (question.allowRun ? ' checked' : '') +
    '> 允许学生答题时试运行</label></div>' +
    '<label class="field">评分参考（仅教师可见）<textarea name="reference" rows="3" maxlength="8000">' +
    e(question.reference) + '</textarea></label><details><summary>考后讲解</summary><label class="field">成绩发布后可见。调整起步代码时同步修改讲解。<textarea name="studyNote" rows="4" maxlength="8000">' +
    e(question.studyNote) + '</textarea></label></details><div class="foundations-actions">' +
    '<button type="button" class="btn" data-move-question="-1">上移</button><button type="button" class="btn" data-move-question="1">下移</button>' +
    '<button type="button" class="btn" data-remove-question>删除本题</button></div></fieldset>';
}

function bankMarkup() {
  return '<details class="card exam-question" data-exam-bank><summary>从关卡题库组卷</summary>' +
    '<p>题库按课程顺序排列。展开关卡，勾选题目后加入当前考卷。</p>' +
    '<div class="exam-options"><label class="field">搜索关卡或题干<input type="search" data-bank-search></label>' +
    '<label class="field">路线<select data-bank-track><option value="">全部路线</option></select></label>' +
    '<label class="field">题型<select data-bank-type><option value="">全部题型</option>' + choiceOptions(typeLabels,'',String) + '</select></label></div>' +
    '<div data-bank-entries></div><div class="foundations-actions"><button type="button" class="btn btn-secondary" data-bank-insert>把所选题目加入考卷</button>' +
    '<button type="button" class="btn" data-bank-refresh>刷新题库</button></div>' +
    '<p data-bank-status role="status"></p></details>';
}

function draftMarkup(exam, e) {
  const when = Date.now();
  return '<form class="training-form exam-editor" data-exam-draft><h2>' + (exam ? '编辑考卷' : '新建考卷') + '</h2>' +
    '<label class="field">考试名称<input name="title" required maxlength="120" value="' + e(exam?.title) + '"></label>' +
    '<div class="exam-options"><label class="field">开放时间（本地）<input type="datetime-local" name="startsAt" required value="' +
    localInput(exam?.startsAt ?? when) + '"></label><label class="field">截止时间（本地）<input type="datetime-local" name="endsAt" required value="' +
    localInput(exam?.endsAt ?? when + 3_600_000) + '"></label><label class="field">个人限时（分钟）' +
    '<input type="number" name="duration" required min="1" max="240" value="' + (exam?.duration ?? 30) + '"></label></div>' +
    bankMarkup() + '<div class="exam-questions" data-exam-questions>' + (exam?.questions ?? [{type:'choice'}]).map(q => questionEditor(q,e)).join('') +
    '</div><div class="foundations-actions"><button type="button" class="btn" data-add-question>添加题目</button>' +
    '<button type="submit" class="btn btn-primary">保存草稿</button></div><p role="status" data-draft-status></p></form>';
}

function bindDraft(form, exam, ctx) {
  const list = form.querySelector('[data-exam-questions]');
  const hint = form.querySelector('[data-draft-status]');
  const button = form.querySelector('[type=submit]');
  const bank = form.querySelector('[data-exam-bank]');
  const bankBody = bank.querySelector('[data-bank-entries]');
  const bankHint = bank.querySelector('[data-bank-status]');
  const search = bank.querySelector('[data-bank-search]');
  const trackFilter = bank.querySelector('[data-bank-track]');
  const typeFilter = bank.querySelector('[data-bank-type]');
  let bankQuestions;
  let loadingBank = false;
  const show = fieldset => {
    const type = fieldset.querySelector('[name=type]').value;
    for (const area of fieldset.querySelectorAll('[data-exam-kind]')) {
      area.hidden = area.dataset.examKind !== type;
      for (const input of area.querySelectorAll('input,textarea,select')) input.disabled = area.hidden;
    }
    const runtime = fieldset.querySelector('[data-exam-python-option]');
    const language = fieldset.querySelector('[name=language]').value;
    runtime.hidden = type !== 'code' || language !== 'python' && language !== fieldset.dataset.simulatorLanguage;
    runtime.querySelector('input').disabled = runtime.hidden;
  };
  for (const fieldset of list.children) show(fieldset);
  function add(question) {
    list.insertAdjacentHTML('beforeend', questionEditor(question, ctx.escape));
    show(list.lastElementChild);
  }
  async function loadBank(force = false) {
    if (!bank.open || (bankQuestions && !force) || loadingBank) return;
    loadingBank = true;
    bankHint.textContent = '正在读取题库…';
    try {
      const {lessons} = await ctx.api(endpoint + '/bank');
      const selected = new Set([...bankBody.querySelectorAll('[data-bank-choice]:checked')].map(item=>item.value));
      bankQuestions = new Map(lessons.flatMap(lesson=>lesson.questions.map(q=>[q.bankId,q])));
      const e = ctx.escape;
      const currentTrack = trackFilter.value;
      const routes = new Map(lessons.flatMap(lesson=>lesson.tracks.map(entry=>[entry.id,entry.title])));
      trackFilter.innerHTML = '<option value="">全部路线</option>' + choiceOptions(Object.fromEntries(routes),currentTrack,e);
      bankBody.innerHTML = lessons.map(lesson=>'<details data-bank-lesson data-bank-tracks="' + e(lesson.tracks.map(t=>t.id).join(' ')) + '"><summary>' + e(lesson.title) + ' · ' +
        lesson.questions.length + ' 题</summary>' + lesson.questions.map(q=>'<label class="training-checkbox exam-bank-question" data-bank-item="' + e(q.type) + '">' +
        '<input type="checkbox" value="' + e(q.bankId) + '" data-bank-choice' + (selected.has(q.bankId) ? ' checked' : '') + '><span><small>' + typeLabels[q.type] + ' · ' + e(q.source) +
        ' · 关卡内第 ' + q.origin.order + ' 题 · ' + e(q.origin.lessonVersion) + '</small><span class="exam-bank-prompt">' + e(q.prompt) + '</span></span></label>').join('') + '</details>').join('');
      bankHint.textContent = lessons.length + ' 个关卡 · ' + bankQuestions.size + ' 道题';
      applyBankFilters();
    } catch (error) { bankHint.textContent = error.message + '。可收起题库后重新展开。'; }
    finally { loadingBank = false; }
  }
  function applyBankFilters() {
    const query = search.value.trim().toLowerCase();
    for (const group of bankBody.querySelectorAll('[data-bank-lesson]')) {
      const titleMatches = group.querySelector('summary').textContent.toLowerCase().includes(query);
      const inTrack = !trackFilter.value || group.dataset.bankTracks.split(' ').includes(trackFilter.value);
      const items = [...group.querySelectorAll('[data-bank-item]')];
      for (const item of items) item.hidden = !inTrack || (typeFilter.value && item.dataset.bankItem !== typeFilter.value) ||
        (!titleMatches && !item.textContent.toLowerCase().includes(query));
      group.hidden = items.every(item=>item.hidden);
      if ((query || trackFilter.value || typeFilter.value) && !group.hidden) group.open = true;
    }
  }
  bank.addEventListener('toggle', () => void loadBank());
  bank.querySelector('[data-bank-refresh]').addEventListener('click', () => void loadBank(true));
  search.addEventListener('input', applyBankFilters);
  trackFilter.addEventListener('change', applyBankFilters);
  typeFilter.addEventListener('change', applyBankFilters);
  bank.querySelector('[data-bank-insert]').addEventListener('click', () => {
    if (!bankQuestions) return;
    const existing = new Set([...list.querySelectorAll('[name=bankId]')].map(item=>item.value));
    const checked = [...bankBody.querySelectorAll('[data-bank-choice]:checked')];
    const selected = checked.filter(item=>!existing.has(item.value));
    if (!selected.length) { bankHint.textContent = '请选择尚未加入考卷的题目。'; return; }
    const replaceBlank = list.children.length === 1 && !list.querySelector('[name=prompt]').value.trim() &&
      !list.querySelector('[name=bankId]');
    if (list.children.length - Number(replaceBlank) + selected.length > 24) {
      bankHint.textContent = '每场最多 24 题，请减少所选题数。';
      return;
    }
    if (replaceBlank) list.replaceChildren();
    for (const selectedQuestion of selected) add(bankQuestions.get(selectedQuestion.value));
    for (const item of checked) item.checked = false;
    bankHint.textContent = '已加入 ' + selected.length + ' 题，可在下方调整顺序与分值。';
  });
  form.addEventListener('change', event => {
    if (['type','language'].includes(event.target.name)) show(event.target.closest('fieldset'));
  });
  form.addEventListener('click', event => {
    if (event.target.closest('[data-add-question]') && list.children.length < 24) {
      add({type:'choice'});
      list.lastElementChild.querySelector('[name=prompt]').focus();
    }
    if (event.target.closest('[data-remove-question]') && list.children.length > 1) event.target.closest('fieldset').remove();
    const move = event.target.closest('[data-move-question]');
    if (move) {
      const item = move.closest('fieldset');
      if (move.dataset.moveQuestion === '-1' && item.previousElementSibling) list.insertBefore(item,item.previousElementSibling);
      if (move.dataset.moveQuestion === '1' && item.nextElementSibling) list.insertBefore(item.nextElementSibling,item);
      move.focus();
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = form.elements;
    const lines = value => value.split('\n').map(line => line.trim()).filter(Boolean);
    const questions = [...list.children].map(fieldset => {
      const value = name => fieldset.querySelector('[name=' + name + ']')?.value;
      const type = value('type');
      const q = {type, points:Number(value('points')), prompt:value('prompt'), bankId:value('bankId'),
        bankRevision:value('bankRevision'), reference:value('reference'), studyNote:value('studyNote')};
      if (type === 'choice') {
        q.options = lines(value('options'));
        q.correct = q.options[Number(value('correct')) - 1];
      } else if (type === 'blank') q.accepted = lines(value('accepted'));
      else if (type === 'code') Object.assign(q, {language:value('language'), starter:value('starter'),
        allowRun:fieldset.querySelector('[name=allowRun]:enabled:checked') !== null});
      return q;
    });
    button.disabled = true;
    try {
      const saved = await post(ctx, exam ? endpoint + '/' + exam.id + '/edit' : endpoint, {
        title:fields.title.value, startsAt:new Date(fields.startsAt.value).getTime(), endsAt:new Date(fields.endsAt.value).getTime(),
        duration:Number(fields.duration.value), questions, revision:exam?.revision
      });
      if (form.isConnected) ctx.navigate('exams', {id:saved.id});
    } catch (error) { hint.textContent = error.message; }
    finally { button.disabled = false; }
  });
}

function reviewMarkup(attempt, e) {
  return '<h2>审阅 ' + e(attempt.name) + ' 的答卷</h2><p>学号 ' + e(attempt.studentId) + '</p><form class="training-form" data-exam-review>' +
    attempt.questions.map(q => '<fieldset class="card exam-question"><legend>' + e(q.id.toUpperCase()) + ' · ' + typeLabels[q.type] +
    ' · ' + q.points + ' 分</legend><p class="exam-prompt">' + e(q.prompt) + '</p>' +
    questionOrigin(q,e) +
    (q.correct || q.accepted ? '<p>参考答案 ' + e(q.correct ?? q.accepted.join('、')) + '</p>' : '') +
    (q.reference ? '<p>评分参考</p><pre class="training-code" data-exam-scoring-reference>' + e(q.reference) + '</pre>' : '') +
    '<p>学生作答</p><pre class="training-code" data-exam-reviewed-answer>' + e(attempt.answers[q.id] || '未作答') + '</pre><label class="field">得分' +
    '<input name="' + q.id + '" type="number" min="0" max="' + q.points + '" required value="' +
    (attempt.scores[q.id] ?? '') + '"' + (attempt.released ? ' disabled' : '') + '></label></fieldset>').join('') +
    '<label class="field">评语<textarea name="feedback" rows="4" maxlength="2000"' + (attempt.released ? ' disabled' : '') + '>' +
    e(attempt.feedback) + '</textarea></label>' + (attempt.released ? '' : '<button type="submit" class="btn btn-primary">保存评分</button>') +
    '<p role="status" data-review-status></p></form>';
}

function staffPreview(questions, e) {
  return '<details class="card exam-question" data-exam-preview><summary>预览学生考卷</summary>' +
    questions.map((q,index) => '<section class="exam-question"><h3>第 ' + (index+1) + ' 题 · ' + typeLabels[q.type] + ' · ' + q.points + ' 分</h3>' +
      '<p class="exam-prompt">' + e(q.prompt) + '</p>' + (q.type === 'choice' ? '<ul>' + q.options.map(option=>'<li>' + e(option) + '</li>').join('') + '</ul>' :
        q.type === 'code' ? '<p>' + e(languageLabels[q.language] || q.language) + ' 起步代码</p><pre class="training-code">' + e(q.starter || '空白编辑框') + '</pre>' +
          (q.allowRun ? '<p>教师已开启试运行。</p>' : '') : '<p>' + (q.type === 'blank' ? '单行答案' : '多行答案') + '</p>') + '</section>').join('') + '</details>';
}

function staffMarkup(exam, e) {
  const stats = exam.statistics;
  const value = item => item === null ? '—' : item;
  return details(exam,e) + (exam.state === 'draft'
    ? '<div class="foundations-actions"><a class="btn" href="' + link(exam.id) + '&edit=1">编辑草稿</a>' +
      '<button class="btn btn-primary" data-exam-action="publish">发布考试</button></div>' + staffPreview(exam.questions,e)
    : '<h3>成绩统计</h3><p>已开始 ' + stats.started + ' · 已交卷 ' + stats.submitted + ' · 已评分 ' + stats.graded +
      ' · 平均分 ' + value(stats.mean) + ' · 最高分 ' + value(stats.highest) + ' · 最低分 ' + value(stats.lowest) + '</p>' +
      (exam.state === 'closed' && !exam.released ? '<button class="btn btn-primary" data-exam-action="release">发布成绩</button>' : '') +
      (exam.released ? '<p>成绩已发布，学生可查看个人得分与排名。</p>' : refreshButton) +
      '<h3>逐题统计</h3><p>作答人数按已交卷的非空答案统计。平均分和满分人数按已评分的答案统计。</p>' +
      '<div class="exam-table"><table aria-label="逐题统计"><thead><tr><th>题号</th><th>题型</th><th>满分</th><th>作答人数</th>' +
      '<th>已评分</th><th>平均分</th><th>满分人数</th></tr></thead><tbody>' +
      (stats.questions ?? []).map((q, i) => '<tr><th scope="row">第 ' + (i+1) + ' 题</th><td>' + typeLabels[q.type] +
      '</td><td>' + q.points + '</td><td>' + q.answered + '</td><td>' + q.graded + '</td><td>' + value(q.mean) +
      '</td><td>' + q.fullMarks + '</td></tr>').join('') + '</tbody></table></div>' +
      '<h3>答卷</h3><ul>' + exam.attempts.map(a => '<li>' + e(a.name) + ' · ' + e(a.studentId) + ' · ' +
        (a.submittedAt ? '<a href="' + link(exam.id) + '&attempt=' + e(a.id) + '">' +
          (a.total === null ? '待评分' : '审阅 · ' + a.total + ' 分') + '</a>' : '作答中') + '</li>').join('') + '</ul>' +
      '<h3>排名</h3><div class="exam-table"><table><thead><tr><th>名次</th><th>学生</th><th>学号</th><th>总分</th></tr></thead><tbody>' +
      stats.ranks.map(row => '<tr><td>' + row.rank + '</td><td>' + e(row.name) + '</td><td>' + e(row.studentId) + '</td><td>' + row.total + '</td></tr>').join('') +
      '</tbody></table></div>') + '<p data-exam-action-status role="status"></p>';
}

function postExamStudy(question, e) {
  const entry = question.origin;
  if (!entry && !question.studyNote) return '';
  const params = entry?.trackId && new URLSearchParams({track:entry.trackId, lesson:entry.lessonId, section:entry.section});
  return '<section class="exam-study" data-exam-study><h4>考后复习</h4>' + questionOrigin(question,e) +
    (question.starter ? '<p>试卷起步代码</p><pre class="training-code">' + e(question.starter) + '</pre>' : '') +
    (question.studyNote ? '<p class="exam-prompt">' + e(question.studyNote) + '</p>' : '') +
    (params ? '<a href="#/training?' + e(params.toString()) + '">打开当前关卡</a>' : '') + '</section>';
}

function studentMarkup(exam, e) {
  const attempt = exam.attempt;
  if (!attempt) return details(exam,e) + (exam.state === 'open'
    ? '<button type="button" class="btn btn-primary" data-exam-action="start">开始考试并计时</button>'
    : '<p>' + (exam.state === 'upcoming' ? '开放后可开始作答。' : '考试已截止。') + '</p>' +
      (exam.state === 'upcoming' ? refreshButton : '')) + '<p data-exam-action-status role="status"></p>';
  const grade = attempt.grade;
  if (attempt.submittedAt) return details(exam,e) + '<h3>' + (attempt.submissionKind === 'deadline' ? '时间已到，已自动交卷' : '已交卷') +
    '</h3><p>' + date(attempt.submittedAt) + '</p>' + (grade
      ? '<p>总分 ' + grade.total + ' / ' + exam.points + ' · 第 ' + grade.rank + ' 名</p><p>' + e(grade.feedback) + '</p>'
      : '<p>成绩待教师发布。</p>' + refreshButton) +
    exam.questions.map(q => '<details class="card exam-question"><summary>' + e(q.prompt) + (grade ? ' · ' + grade.scores[q.id] + ' / ' + q.points + ' 分' : '') +
      '</summary><pre class="training-code">' + e(attempt.answers[q.id] || '未作答') + '</pre>' + (grade ? postExamStudy(q,e) : '') + '</details>').join('');
  return details(exam,e) + '<p class="exam-timer">剩余 <strong data-exam-clock></strong></p><form class="training-form" data-exam-answer>' +
    exam.questions.map((q,i) => '<fieldset class="card exam-question"><legend>第 ' + (i+1) + ' 题 · ' +
      typeLabels[q.type] + ' · ' + q.points + ' 分</legend><p class="exam-prompt">' + e(q.prompt) + '</p>' +
      (q.type === 'choice' ? q.options.map(option => '<label class="training-checkbox"><input type="radio" name="' + q.id +
        '" value="' + e(option) + '"' + (attempt.answers[q.id] === option ? ' checked' : '') + '>' + e(option) + '</label>').join('') :
      q.type === 'blank' ? '<label class="field">答案<input name="' + q.id + '" maxlength="240" value="' + e(attempt.answers[q.id]) +
        '"></label>' : q.type === 'text' ? '<label class="field">答案<textarea name="' + q.id + '" rows="5" maxlength="8000">' +
        e(attempt.answers[q.id]) + '</textarea></label>' : '<label class="field">答案<textarea name="' + q.id + '" class="training-code" rows="9" maxlength="8000" spellcheck="false" data-code-language="' +
        e(q.language) + '">' + e(attempt.answers[q.id] ?? q.starter) + '</textarea></label>' +
        (q.allowRun ? '<button type="button" class="btn" data-exam-run="' + q.id + '">' + (q.simulated ? '运行模拟' : '试运行 Python') + '</button>' +
          '<div class="linux-practice-shell"><pre data-exam-run-output role="log" tabindex="0" aria-label="试运行结果">等待运行。</pre></div>' : '')) + '</fieldset>').join('') +
    '<p data-exam-save role="status"></p><section data-exam-conflict hidden><h3>服务器已保存的答案</h3>' +
    '<pre data-exam-conflict-answer class="training-code"></pre><div class="foundations-actions">' +
    '<button type="button" class="btn" data-exam-resolve="local">保留本页答案</button>' +
    '<button type="button" class="btn" data-exam-resolve="server">使用已保存答案</button></div></section>' +
    '<button type="button" class="btn" data-exam-retry hidden>重试保存</button>' +
    '<button class="btn btn-primary" type="submit">交卷</button></form>';
}

function examDraftKey(user, attempt, question) {
  return 'robot-training:exam-draft:1:' + JSON.stringify([user.id, attempt.id, question.id]);
}

function clearExamDrafts(user, exam) {
  for (const question of exam.questions) assessmentDrafts.write(examDraftKey(user, exam.attempt, question), null);
}

function bindAnswers(form, exam, ctx, refresh) {
  bindCodeIndent(form);
  const clock = form.parentElement.querySelector('[data-exam-clock]');
  const status = form.querySelector('[data-exam-save]');
  const conflictRow = form.querySelector('[data-exam-conflict]');
  const retry = form.querySelector('[data-exam-retry]');
  const button = form.querySelector('[type=submit]');
  const path = endpoint + '/' + exam.id;
  const pending = new Map();
  const origin = performance.now();
  let attempt = exam.attempt;
  let timer;
  let inFlight;
  let closing = false;
  let conflict;
  const remaining = () => attempt.deadline - exam.now - (performance.now() - origin);
  const questionById = new Map(exam.questions.map((question, index) => [question.id, {question, index}]));
  const key = id => examDraftKey(ctx.user, attempt, questionById.get(id).question);
  const savedValue = id => attempt.answers[id] ?? '';
  function setValue(id, value) {
    const controls = [...form.querySelectorAll('[name="' + id + '"]')];
    for (const control of controls) {
      if (control.type === 'radio') control.checked = control.value === value;
      else control.value = value;
    }
  }
  function stage(id, entry) {
    pending.set(id, entry);
    return assessmentDrafts.write(key(id), JSON.stringify(entry));
  }
  function clear(id, entry) {
    pending.delete(id);
    assessmentDrafts.clearIfUnchanged(key(id), JSON.stringify(entry));
  }
  for (const [id] of questionById) {
    try {
      const draft = JSON.parse(assessmentDrafts.read(key(id)));
      if (typeof draft?.base !== 'string' || typeof draft.value !== 'string') continue;
      if (draft.value === savedValue(id)) clear(id, draft);
      else {
        pending.set(id, draft);
        setValue(id, draft.value);
      }
    } catch { /* A broken local draft does not affect the server answer. */ }
  }
  function save() {
    clearTimeout(timer);
    if (inFlight) return inFlight;
    inFlight = (async () => {
      let retries = 0;
      retry.hidden = true;
      while (pending.size && !attempt.submittedAt) {
        const [questionId, entry] = pending.entries().next().value;
        if (!form.isConnected && assessmentDrafts.read(key(questionId)) !== JSON.stringify(entry)) {
          pending.delete(questionId);
          continue;
        }
        const {base, value} = entry;
        if (value === savedValue(questionId)) {
          clear(questionId, entry);
          continue;
        }
        if (base !== savedValue(questionId)) {
          conflict = questionId;
          conflictRow.hidden = false;
          conflictRow.querySelector('[data-exam-conflict-answer]').textContent = savedValue(questionId) || '未作答';
          button.disabled = true;
          status.textContent = '第 ' + (questionById.get(questionId).index + 1) + ' 题在另一页面有不同答案。请选择保留哪一份。';
          return;
        }
        try {
          const result = await ctx.api(path + '/answer', {
            method:'POST', keepalive:true, body:{questionId, value, revision:attempt.revision}
          });
          attempt = result.attempt;
        } catch (error) {
          if (error.status !== 409 || retries++ >= 3) throw error;
          const latest = await ctx.api(path);
          attempt = latest.attempt;
          continue;
        }
        if (attempt.submittedAt) break;
        const current = pending.get(questionId);
        if (current === entry) clear(questionId, entry);
        else if (current && (form.isConnected || assessmentDrafts.read(key(questionId)) === JSON.stringify(current))) {
          stage(questionId, {base:savedValue(questionId), value:current.value});
        }
      }
      status.textContent = attempt.submittedAt ? '考试已结束。' : '已保存';
    })().finally(() => { inFlight = undefined; });
    return inFlight;
  }
  const announce = error => {
    status.textContent = '答案尚未同步。请检查连接后重试。' + (error.status ? ' ' + error.message : '');
    retry.hidden = false;
  };
  const lock = disabled => {
    button.disabled = disabled;
    for (const fieldset of form.querySelectorAll('fieldset')) fieldset.disabled = disabled;
  };
  function flushOnExit() {
    if (pending.size) void save().catch(announce);
  }
  function stopClock() {
    clearInterval(countdown);
    removeEventListener('pagehide', flushOnExit);
    removeEventListener('online', flushOnExit);
  }
  addEventListener('pagehide', flushOnExit);
  addEventListener('online', flushOnExit);
  retry.addEventListener('click', () => void save().catch(announce));
  form.addEventListener('click', async event => {
    const run = event.target.closest('[data-exam-run]');
    if (!run || closing || run.disabled) return;
    const questionId = run.dataset.examRun;
    const output = run.closest('fieldset').querySelector('[data-exam-run-output]');
    const source = form.elements[questionId].value;
    run.disabled = true;
    output.textContent = '正在运行…';
    try {
      const result = await post(ctx,path + '/run',{questionId, source});
      const state = {completed:'正常退出', error:'程序报错', timeout:'运行超时', overflow:'输出超过上限'};
      output.textContent = [result.output?.trimEnd(), result.error ? (result.line ? '第 ' + result.line + ' 行：' : '') + result.error : '',
        state[result.status]].filter(Boolean).join('\n');
    } catch (error) { output.textContent = error.message; }
    finally { run.disabled = false; }
  });
  conflictRow.addEventListener('click', event => {
    const action = event.target.closest('[data-exam-resolve]')?.dataset.examResolve;
    if (!action || !conflict || closing) return;
    const id = conflict;
    const entry = pending.get(id);
    if (action === 'local') stage(id, {base:savedValue(id), value:entry.value});
    else {
      setValue(id, savedValue(id));
      clear(id, entry);
    }
    conflict = undefined;
    conflictRow.hidden = true;
    button.disabled = false;
    void save().catch(announce);
  });
  form.addEventListener('input', event => {
    if (closing || !event.target.name) return;
    const id = event.target.name;
    if (!questionById.has(id)) return;
    const stored = stage(id, {base:pending.get(id)?.base ?? savedValue(id), value:event.target.value});
    if (conflict) return;
    status.textContent = stored ? '已暂存到此标签页，等待同步…' : '等待保存…';
    clearTimeout(timer);
    timer = setTimeout(() => void save().catch(announce), 250);
  });
  function tick() {
    if (!form.isConnected) { stopClock(); flushOnExit(); return; }
    const seconds = Math.max(0, Math.ceil(remaining() / 1000));
    clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
    if (seconds === 0 && !closing) {
      closing = true;
      lock(true);
      stopClock();
      void save().catch(announce).finally(() => { if (form.isConnected) void refresh(); });
    }
  }
  const countdown = setInterval(tick, 250);
  tick();
  if (pending.size && !closing) void save().catch(announce);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (closing || !confirm('交卷后无法继续修改。确定交卷？')) return;
    closing = true;
    lock(true);
    try {
      await save();
      if (conflict) { closing = false; lock(false); button.disabled = true; return; }
      await post(ctx, path + '/submit', {revision:attempt.revision});
      stopClock();
      if (form.isConnected) await refresh();
    } catch (error) {
      closing = false;
      lock(false);
      announce(error);
    }
  });
}

export async function bindExams(app, ctx) {
  const root = app.querySelector('[data-exam-view]');
  if (!root) return;
  const {escape:e, params} = ctx;
  const id = params.get('id');
  const path = endpoint + '/' + encodeURIComponent(id ?? '');
  const teacher = staff(ctx);
  async function load() {
    try {
      if (!id) {
        const {exams} = await ctx.api(endpoint);
        if (!root.isConnected) return;
        root.innerHTML = (teacher ? '<p><a class="btn btn-primary" href="#/exams?new=1">新建考卷</a></p>' : '') +
          (teacher && params.get('new') ? draftMarkup(null,e) : exams.length ?
            '<ul class="exam-list">' + exams.map(exam => '<li class="card"><a href="' + link(exam.id) + '">' +
              e(exam.title) + '</a><p>' + statusLabels[exam.state] + ' · ' + date(exam.startsAt) + ' 至 ' + date(exam.endsAt) + '</p></li>').join('') +
              '</ul>' : '<p>暂无考试。</p>');
        const form = root.querySelector('[data-exam-draft]');
        if (form) bindDraft(form, null, ctx);
        return;
      }
      const attemptId = teacher && params.get('attempt');
      if (attemptId) {
        const route = path + '/attempts/' + encodeURIComponent(attemptId);
        const attempt = await ctx.api(route);
        if (!root.isConnected) return;
        root.innerHTML = '<a href="' + e(link(id)) + '">返回本场考试</a>' + reviewMarkup(attempt,e);
        const form = root.querySelector('[data-exam-review]');
        form.addEventListener('submit', async event => {
          event.preventDefault();
          const button = form.querySelector('[type=submit]');
          button.disabled = true;
          try {
            const scores = Object.fromEntries(attempt.questions.map(q => [q.id, Number(form.elements[q.id].value)]));
            await post(ctx, route, {scores, feedback:form.elements.feedback.value, revision:attempt.revision});
            if (form.isConnected) ctx.navigate('exams',{id});
          } catch (error) { form.querySelector('[data-review-status]').textContent = error.message; }
          finally { button.disabled = false; }
        });
        return;
      }
      const exam = await ctx.api(path);
      if (!root.isConnected) return;
      if (!teacher && exam.attempt?.submittedAt) clearExamDrafts(ctx.user, exam);
      const editing = teacher && exam.state === 'draft' && params.get('edit');
      root.innerHTML = editing ? draftMarkup(exam,e) : teacher ? staffMarkup(exam,e) : studentMarkup(exam,e);
      if (editing) bindDraft(root.querySelector('[data-exam-draft]'), exam, ctx);
      const form = root.querySelector('[data-exam-answer]');
      if (form) bindAnswers(form,exam,ctx,load);
      root.querySelector('[data-exam-refresh]')?.addEventListener('click', event => {
        event.currentTarget.disabled = true;
        void load();
      });
      const action = root.querySelector('[data-exam-action]');
      action?.addEventListener('click', async () => {
        const operation = action.dataset.examAction;
        const confirmation = {publish:'发布后考卷不可编辑。确定发布？', release:'确定发布成绩与个人排名？', start:'开始后立即计时。确定开始？'};
        if (!confirm(confirmation[operation])) return;
        action.disabled = true;
        try { await post(ctx,path + '/' + operation,{revision:exam.revision}); await load(); }
        catch (error) { root.querySelector('[data-exam-action-status]').textContent = error.message; action.disabled = false; }
      });
    } catch (error) {
      if (!root.isConnected) return;
      root.textContent = error.message;
    }
  }
  await load();
}

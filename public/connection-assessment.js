import {bindSshWorkshop, sshWorkshop} from './ssh-workshop.js';
import { bindVpnTerminal, vpnTerminal } from './vpn-practice.js';
import { bindReproductionTerminal, reproductionTerminal } from './reproduction-terminal.js';
import { bindVisionTerminal, visionEvidenceValueMin, visionTerminal } from './vision-terminal.js';

const assessments = {
  ssh:{terminal:sshWorkshop, bind:bindSshWorkshop, task:'在模拟终端登录小派，建立个人目录并完成文件操作，再用模拟 VS Code 打开主目录并查看刚才的文件。'},
  vpn:{terminal:vpnTerminal, bind:bindVpnTerminal, task:'在接入前访问课程核验页。接入后再次访问同一页，保留 HTTP 响应头并核对课程标记。断开后第三次访问同一页。'},
  'project-repro':{terminal:reproductionTerminal, bind:bindReproductionTerminal, endpoint:'/api/learn/reproduction-simulation',
    task:'自选仓库和记录目录。核对完整提交号，在同一检出里固定左转并分别运行 0.8 秒和 1.0 秒，保存记录。再在另一个目录检出并核对同一提交，从新检出复跑并比对。'},
  'rookie-vision-record':{
    terminal:inputId => visionTerminal('rookie-vision-record', inputId, true),
    bind:(box, onCommand) => bindVisionTerminal(box, onCommand, 'rookie-vision-record'),
    endpoint:'/api/learn/vision-replay-assessment',
    task:`为常规图、暗光图和无球图保存默认设置输出。换一个新目录，只将同一暗光图的亮度下限改为 ${visionEvidenceValueMin}。用 open 分别并列打开暗光前后的红球掩膜及白线掩膜，核对哪些结果改变，再提交记录。`,
    conclusion:`<label class="field">根据对照，哪一个结论符合本次输出？<select data-command-conclusion>
      <option value="">请选择</option><option value="both-change">两种掩膜都改变，无球图无球心</option>
      <option value="missing-is-zero">只改变红球掩膜，无球图球心为 (0, 0)</option>
      <option value="ball-only-missing">只改变红球掩膜，无球图无球心</option>
    </select></label>`
  }
};
assessments['rookie-reproduce'] = assessments['project-repro'];

export const hasCommandAssessment = lessonId => Object.hasOwn(assessments, lessonId);

export function commandAssessment(lessonId) {
  const {terminal, task, conclusion = ''} = assessments[lessonId];
  return `<section class="learning-deliverable" data-connection-assessment aria-label="站内模拟验收">
    <h3>站内模拟验收</h3><p>${task}</p>
    ${terminal(lessonId + '-assessment-command')}
    ${conclusion}
    <div class="foundations-actions"><button type="button" class="btn" data-connection-reset>重置模拟环境</button>
    <button type="button" class="btn btn-primary" data-connection-submit>提交站内验收</button></div>
    <p role="status" data-connection-result></p>
  </section>`;
}

export function bindCommandAssessment(root, ctx, lesson, trackId, {ready, refreshHistory}) {
  const section = root.querySelector('[data-connection-assessment]');
  if (!section) return;
  const button = section.querySelector('[data-connection-submit]');
  const status = section.querySelector('[data-connection-result]');
  const input = section.querySelector('input[name="command"]');
  const conclusion = section.querySelector('[data-command-conclusion]');
  const commands = [];
  const {bind:bindTerminal, endpoint = '/api/learn/connection-simulation'} = assessments[lesson.id];
  const reset = bindTerminal(section, command => {
    if (commands.length === 60) {
      status.textContent = '这次练习已记录 60 条操作。可以提交当前记录或重置后再练。';
      return false;
    }
    commands.push(command);
    return true;
  });
  reset(0);
  section.querySelector('[data-connection-reset]').addEventListener('click', () => {
    commands.length = 0;
    reset(0);
    if (conclusion) conclusion.value = '';
    status.textContent = '';
    input.focus();
  });
  button.addEventListener('click', async () => {
    if (!commands.length) {
      status.textContent = '请先在上方终端输入并执行命令。';
      input.focus();
      return;
    }
    if (conclusion && !conclusion.value) {
      status.textContent = '请根据本次结果选择一个结论。';
      conclusion.focus();
      return;
    }
    button.disabled = true;
    const snapshot = {commands:[...commands], conclusion:conclusion?.value};
    try {
      await ready();
      if (!section.isConnected) return;
      const result = await ctx.api(endpoint, {method:'POST', body:{
        lessonId:lesson.id, trackId, assessmentVersion:lesson.assessmentVersion, ...snapshot
      }});
      status.textContent = result.feedback;
      if (result.passed) {
        ctx.notice(result.feedback);
        await ctx.reload();
      } else await refreshHistory(result.id);
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  });
}

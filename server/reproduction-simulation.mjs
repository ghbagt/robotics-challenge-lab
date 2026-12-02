import { createReproductionSession } from '../public/reproduction-terminal.js';

export const reproductionVersion = 'project-repro-sim-v1';

export function evaluateReproduction(commands) {
  const session = createReproductionSession();
  const transcript = commands.map(command => {
    const input = command.trim();
    const prompt = session.prompt();
    const output = session.run(input);
    return `${prompt} ${input}${output ? '\n' + output : ''}`;
  });
  const {commit, repository, entry, entryHash, checked, ranBoth, capture} = session.evidence();
  const checks = [
    {title:'检出课程固定提交并用 rev-parse HEAD 核对完整提交号', passed:checked},
    {title:'在同一检出中明确写出方向，只改变 0.8 秒和 1.0 秒运行时长', passed:ranBoth},
    {title:'用 --checkout 和 --output 保存包含两次运行的记录', passed:Boolean(capture)},
    {title:'在第二个检出中核对提交号并用 --verify 独立复跑', passed:Boolean(capture?.peerChecked)}
  ];
  const missing = checks.find(check => !check.passed);
  const deployment = {
    scope:'course_simulation', repository, commit, source:entry, source_sha256:entryHash,
    checkout:capture?.record.name, output_directory:capture?.output, peer_checkout:capture?.peer,
    runs:capture?.record.runs, commands
  };
  return {passed:!missing, checks, feedback:missing ? `下一项待完成：${missing.title}。` : '站内固定版本复跑通过。提交记录保存了命令、版本、两次输出和独立复跑步骤。',
    answer:`${transcript.join('\n\n')}\n\n复跑记录\n${JSON.stringify(deployment, null, 2)}`};
}

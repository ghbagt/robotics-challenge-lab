import {evaluateSshWorkshop} from '../public/ssh-workshop-state.js';
import { createVpnSession } from '../public/vpn-practice.js';

export const simulationVersion = 'connection-sim-v1';

const resource = /\s['"]?https:\/\/course\.example\.test\/lesson-check['"]?$/;
const timedOut = (command, _, output) => resource.test(command) && output.startsWith('curl: (28)');
const vpnSteps = [
  ['记录接入前同一核验页的访问结果', timedOut],
  ['接入课程 VPN', (command, _, output) => command === 'vpn-demo connect' && output.includes('请重新访问')],
  ['核对同一页的 HTTP 状态和课程标记', (command, _, output) =>
    resource.test(command) && output.startsWith('HTTP/1.1 200 OK\n') && output.includes('ROBOT-LAB-CHECK')],
  ['断开课程 VPN', (command, _, output) => command === 'vpn-demo disconnect' && output.includes('已断开')],
  ['再次核对同一页断开后的访问结果', timedOut]
];

export function evaluateConnection(lessonId, commands) {
  if (lessonId === 'ssh') return evaluateSshWorkshop(commands);
  const session = createVpnSession();
  const steps = vpnSteps;
  let completed = 0;
  const transcript = [];
  for (const raw of commands) {
    const command = raw.trim();
    const before = session.prompt();
    const output = session.run(command);
    transcript.push(`${before} ${command}${output ? '\n' + output : ''}`);
    if (steps[completed]?.[1](command, before, output, session.prompt())) completed++;
  }
  const checks = steps.map(([title], index) => ({title, passed: index < completed}));
  const disconnected = session.run('vpn-demo status') === '课程 VPN：未接入';
  checks.push({title: '提交时连接已结束', passed: disconnected});
  const passed = completed === steps.length && disconnected;
  return {passed, checks, answer: transcript.join('\n\n'), feedback: passed
    ? '站内模拟验收通过。可在本关历史中查看命令和输出。'
    : `下一项待完成：${steps[completed]?.[0] ?? '提交时连接已结束'}。请核对终端输出后重试。`};
}

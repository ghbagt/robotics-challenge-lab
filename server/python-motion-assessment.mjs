import publicCases from '../content/kit-releases/foundations/1.0.6/fixtures/plan-public.json' with {type:'json'};

const action = (vx, wz, seconds) => ({ vx, wz, seconds });
const scenarios = [
  ['正向匀速', [action(0.11, 0, 1.8)]],
  ['前进、后退和最后停车', [action(0.16, 0, 1.5), action(-0.12, 0.2, 0.5), action(0, 0, 0.3)]],
  ['往返抵消净位移', [action(0.075, 0, 2), action(-0.075, 0, 2)]],
  ['原地右转的偏航符号', [action(0, -0.2, 0.4)]],
  ['零时长的最后指令', [action(0.2, 0.15, 0)]],
  ['空动作表', []],
  ['小数精度和转向抵消', [action(0.016, 0.018, 0.037), action(-0.012, -0.018, 0.037), action(0, 0, 0)]]
];

function summarize([steps]) {
  let displacement_m = 0;
  let distance_m = 0;
  let yaw_rad = 0;
  for (const { vx, wz, seconds } of steps) {
    const travel = vx * seconds;
    displacement_m += travel;
    distance_m += Math.abs(travel);
    yaw_rad += wz * seconds;
  }
  const last = steps.at(-1);
  return { displacement_m, distance_m, yaw_rad, ends_stopped: last?.vx === 0 && last.wz === 0 };
}

export const motionPlanExercise = {
  name: 'summarize_plan',
  titles: scenarios.map(([title]) => title),
  cases: scenarios.map(([, steps]) => [steps]),
  expected: summarize,
  recordResult: true,
  absoluteErrorBelow: 1e-6,
  pass: '七组动作表的净位移、总路程、偏航和停车状态全部通过。',
  fail: '请按用例检查四个返回字段、速度符号及末段停车条件。'
};
export const motionPlanPublicCases = publicCases;
export const motionPlanPublicExercise = {
  ...motionPlanExercise,
  titles: publicCases.map(({label}) => label),
  cases: publicCases.map(({steps}) => [steps]),
  expected: (_, index) => publicCases[index].expected,
  pass: '三组课包公开用例全部通过。',
  fail: '请按公开用例核对返回字段、单位、符号或停车状态。'
};

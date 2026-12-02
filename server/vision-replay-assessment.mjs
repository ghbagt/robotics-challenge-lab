import { createVisionSession, visionEvidenceValueMin } from '../public/vision-terminal.js';

export const visionReplayVersion = 'vision-evidence-perception-1.0.6-v1';

export function evaluateVisionReplay(commands, conclusion) {
  const openedPairs = [];
  const session = createVisionSession('rookie-vision-record', images => {
    if (images.length === 2) openedPairs.push(images.map(image => image.path.replace(/^\.\//, '')));
  });
  const transcript = commands.map(raw => {
    const command = raw.trim();
    const output = session.run(command);
    return `${session.prompt()} ${command}${output ? '\n' + output : ''}`;
  });
  const saved = session.savedOutputs();
  const find = (image, minimum) => saved.filter(([, sample]) => {
    const {sat_min, value_min, roi_top, lower_hue_only} = sample.settings;
    return sample.image === image && sat_min === 110 && value_min === minimum && roi_top === 0.32 && lower_hue_only === false;
  });
  const [reference] = find('reference', 70);
  const darkOutputs = find('dark-ball', 70);
  const adjustedOutputs = find('dark-ball', visionEvidenceValueMin);
  const [noBall] = find('no-ball', 70);
  const compared = (original, variant, file) => openedPairs.some(pair =>
    pair.includes(original[0] + '/' + file) && pair.includes(variant[0] + '/' + file));
  const pair = darkOutputs.flatMap(original => adjustedOutputs.map(variant => [original, variant]))
    .find(([original, variant]) => ['red-mask.png', 'white-mask.png'].every(file => compared(original, variant, file)));
  const [dark, adjusted] = pair ?? [darkOutputs[0], adjustedOutputs[0]];
  const checks = [
    {title:'保存常规图的默认运行结果', passed:Boolean(reference)},
    {title:`保存暗光图的默认结果与仅改亮度下限为 ${visionEvidenceValueMin} 的结果`, passed:Boolean(dark && adjusted)},
    {title:'保存无球图的默认运行结果', passed:Boolean(noBall)},
    {title:'用 open 并列核对暗光对照的红球掩膜和白线掩膜', passed:Boolean(pair)},
    {title:'根据对照判断红球变化、白线掩膜与无球图的球心', passed:conclusion === 'ball-only-missing'}
  ];
  const missing = checks.find(check => !check.passed);
  const runs = [reference, dark, adjusted, noBall].filter(Boolean).map(([directory, sample]) => ({
    directory, image:sample.image, settings:sample.settings, report:sample.report, images:sample.images
  }));
  return {passed:!missing, checks, feedback:missing ? `请核对：${missing.title}。` : '视觉证据验收通过。提交记录保留了三张样图、单变量对照和打开过的掩膜。',
    answer:`${transcript.join('\n\n')}\n\n视觉对照记录\n${JSON.stringify({scope:'recorded_opencv_replay', runs, openedPairs, conclusion}, null, 2)}`};
}

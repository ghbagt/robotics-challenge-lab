const cases = {
  clear: { battery: '外壳、标签、接头检查正常', space: '手和线缆均在运动范围外', record: '设备与停机方式已登记',
    proceed: true, reason: '三项用前检查有记录。请助教复核初姿与停机入口后，再按工位流程操作。' },
  battery: { battery: '电池外壳鼓胀', space: '动作区已清空', record: '设备已登记',
    proceed: false, reason: '鼓胀是电池外观异常。停止上电和充电，保持安全距离并报告助教。' },
  space: { battery: '外壳、标签、接头检查正常', space: '同伴的手、电源线和工具盒进入运动范围', record: '设备已登记',
    proceed: false, reason: '手、电源线和桌面杂物处于关节可能扫过的区域。保持断电，等人员退出并清空区域后，请助教复核。' },
  record: { battery: '外壳、标签、接头检查正常', space: '动作区已清空', record: '停机入口和交接状态缺失',
    proceed: false, reason: '先找助教核对设备记录，现场指出本机停机入口，补齐记录后再进入下一步。' }
};

const landmarks = {
  range: ['机器人运动范围', '虚线圈出关节启动后可能扫过的区域。检查整块区域，还要考虑关节转动时的位置。'],
  hand: ['同伴的手', '确认手在虚线哪一侧。手在虚线内时，保持断电并请同伴退出。'],
  cable: ['电源线', '查看整段线是否跨过虚线或会被活动部件拉扯。先请助教确认合适的走线。'],
  tools: ['工具盒', '桌上物品也会阻挡机器人。工具盒位于虚线内时，保持断电并清出该区域。']
};

export function safetyBankQuestions() {
  return Object.entries(cases).map(([key, scene]) => ({
    key, type:'choice', prompt:'设备仍处于断电状态。根据三项用前检查选择下一步。\n' +
      [scene.battery, scene.space, scene.record].join('\n'),
    options:['请助教复核并确认上电','保持断电，处理异常'],
    correct:scene.proceed ? '请助教复核并确认上电' : '保持断电，处理异常'
  }));
}

export function safetyPractice() {
  return `<section class="learning-live" data-learning-demo="safety">
    <h3>工位用前检查</h3>
    <p>机器人仍处于断电状态。查看检查证据，再决定能否进入助教复核。</p>
    <label>工位样例 <select data-safety-case>
      <option value="clear">用前检查正常</option><option value="battery">电池异常</option>
      <option value="space">动作区域有障碍</option><option value="record">交接信息缺失</option>
    </select></label>
    <figure class="learning-safety-map">
      <figcaption>工位俯视示意 · 点选区域或物品，查看判断依据</figcaption>
      <div class="learning-safety-table">
        <div class="learning-safety-range" data-safety-zone="inside">
          <button type="button" class="btn" data-safety-landmark="range">${landmarks.range[0]}</button>
          <span>机器人</span>
        </div>
        <div class="learning-safety-outside" data-safety-zone="outside">
          <span>运动范围外</span>
          ${Object.entries(landmarks).slice(1).map(([id, [label]]) =>
            `<button type="button" class="btn" data-safety-landmark="${id}">${label}</button>`).join('')}
        </div>
      </div>
      <p role="status" data-safety-landmark-feedback>比较物品与虚线的位置。</p>
    </figure>
    <dl><div><dt>电池与接头</dt><dd data-safety-evidence="battery"></dd></div>
      <div><dt>人员、线缆与运动范围</dt><dd data-safety-evidence="space"></dd></div>
      <div><dt>设备与交接记录</dt><dd data-safety-evidence="record"></dd></div></dl>
    <div class="learning-live-inputs">
      <button type="button" class="btn btn-primary" data-safety-action="proceed">请助教复核并确认上电</button>
      <button type="button" class="btn btn-secondary" data-safety-action="hold">保持断电，处理异常</button>
      <button type="button" class="btn btn-secondary" data-safety-action="reset">恢复初始检查</button>
    </div>
    <p role="status" data-safety-feedback></p>
  </section>`;
}

export function bindSafetyPractice(box) {
  const select = box.querySelector('[data-safety-case]');
  const evidence = box.querySelectorAll('[data-safety-evidence]');
  const feedback = box.querySelector('[data-safety-feedback]');
  const landmarkFeedback = box.querySelector('[data-safety-landmark-feedback]');
  const outside = box.querySelector('[data-safety-zone="outside"]');
  const inside = box.querySelector('[data-safety-zone="inside"]');
  const objects = [...outside.querySelectorAll('[data-safety-landmark]')];
  function showCase() {
    const scene = cases[select.value];
    for (const item of evidence) item.textContent = scene[item.dataset.safetyEvidence];
    const zone = select.value === 'space' ? inside : outside;
    zone.append(...objects);
    landmarkFeedback.textContent = '比较物品与虚线的位置。';
    feedback.textContent = '等待判断。';
  }
  select.addEventListener('change', showCase);
  box.addEventListener('click', event => {
    const landmark = event.target.closest('[data-safety-landmark]')?.dataset.safetyLandmark;
    if (landmark) {
      const [label, hint] = landmarks[landmark];
      const location = select.value === 'space' ? '运动范围内' : '运动范围外';
      landmarkFeedback.textContent = landmark === 'range' ? hint : `${label}在${location}。${hint}`;
      return;
    }
    const action = event.target.closest('[data-safety-action]')?.dataset.safetyAction;
    if (!action) return;
    if (action === 'reset') {
      select.selectedIndex = 0;
      showCase();
      return;
    }
    const scene = cases[select.value];
    const correct = (action === 'proceed') === scene.proceed;
    feedback.textContent = (correct ? '判断正确。' : '请重新判断。') + scene.reason;
  });
  showCase();
}

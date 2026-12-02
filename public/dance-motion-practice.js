const example = {
  fps: 30,
  start_frame: 12,
  end_frame: 42,
  reference_joint_rad: [0.10, 0.20, 0.35],
  observed_joint_rad: [0.10, 0.27, 0.30]
};
const editable = JSON.stringify(example, null, 2);

export function analyzeDanceSample({ fps, start_frame, end_frame, reference_joint_rad, observed_joint_rad } = {}) {
  if (!Number.isFinite(fps) || fps <= 0) throw new Error('fps 应为正数。');
  if (!Number.isSafeInteger(start_frame) || !Number.isSafeInteger(end_frame) || start_frame < 0 || end_frame <= start_frame) {
    throw new Error('start_frame 和 end_frame 应为非负整数，并且结束帧大于起始帧。');
  }
  if (![reference_joint_rad, observed_joint_rad].every(values => Array.isArray(values) &&
    values.length === 3 && values.every(value => Number.isFinite(value) && Math.abs(value) <= Math.PI))) {
    throw new Error('两组角度各填写 3 个有限数字，课堂样例范围为 −π 至 π 弧度。');
  }
  const errors = reference_joint_rad.map((target, index) => Math.abs(observed_joint_rad[index] - target));
  return {
    spanSeconds: (end_frame - start_frame) / fps,
    errors,
    meanError: errors.reduce((sum, error) => sum + error, 0) / errors.length
  };
}

export function danceMotionPractice() {
  return `<section class="training-sim" data-dance-motion-practice>
    <h3>舞蹈轨迹复算</h3>
    <p>以三个预先对齐的单关节采样点练习读轨迹。先预测帧时间跨度，再计算各点绝对误差。课堂复算使用匿名教学数据。</p>
    <form>
      <label>练习输入（JSON）<textarea data-code-language="json" name="sample" rows="12" spellcheck="false">${editable}</textarea></label>
      <div class="actions"><button class="btn btn-primary" type="submit">运行轨迹复算</button><button class="btn" type="reset">恢复课堂样例</button></div>
    </form>
    <pre class="training-log" data-dance-output aria-live="polite">等待输入</pre>
  </section>`;
}

export function dancePolicyPlaybacks() {
  const examples = [1000, 3000, 4999];
  return `<section class="training-sim" data-dance-playbacks>
    <h3>比较三段仿真策略回放</h3>
    <p>每段约 30 秒，标记表示原记录所用检查点。观察 5、15、25 秒的支撑、躯干姿态和动作连续性，再列出需要核对的参考动作与评估条件。</p>
    ${examples.map(step => `<details>
      <summary>检查点 ${step} 的仿真回放</summary>
      <video class="dance-playback-video" controls playsinline preload="none" aria-label="检查点 ${step} 的仿真回放">
        <source src="/assets/course-videos/dance-sim-${step}.mp4" type="video/mp4">
        <a href="/assets/course-videos/dance-sim-${step}.mp4">打开回放视频</a>
      </video>
    </details>`).join('')}
  </section>`;
}

export function bindDanceMotionPractice(root) {
  const section = root.querySelector('[data-dance-motion-practice]');
  if (!section) return;
  const form = section.querySelector('form');
  const output = section.querySelector('[data-dance-output]');
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const sample = JSON.parse(form.elements.sample.value);
      const result = analyzeDanceSample(sample || {});
      output.textContent = `$ 复算舞蹈轨迹\n时间跨度 ${result.spanSeconds.toFixed(3)} s\n逐点绝对误差 ${result.errors.map(value => value.toFixed(3)).join(' / ')} rad\n平均绝对误差 ${result.meanError.toFixed(3)} rad\n退出状态 0`;
    } catch (error) {
      output.textContent = `$ 复算舞蹈轨迹\n输入错误：${error.message}\n退出状态 1`;
    }
  });
  form.addEventListener('reset', () => { output.textContent = '等待输入'; });
}

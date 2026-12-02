const baseline = 'python3 -B analyze_amp.py';
const example = baseline + ' --start-s 1 --end-s 4';

function commandGuide() {
  return '<details><summary>逐条读懂复算命令和结果</summary><dl>' +
    '<dt><code>' + baseline + '</code></dt><dd><code>python3</code> 启动 Python 3，Windows 可用 <code>py -3</code>，其中 <code>-3</code> 选 Python 3。<code>-B</code> 禁止写模块字节码缓存。<code>analyze_amp.py</code> 是当前课包目录里的复算脚本。省略选项时，从 0 秒算到 5 秒。</dd>' +
    '<dt><code>' + example + '</code></dt><dd>在上条命令后加两个选项。<code>--start-s 1</code> 将 1 秒的第 50 帧作为位置基准，<code>--end-s 4</code> 在 4 秒的第 200 帧停止统计。选项后的数字以秒计，需对齐 0.02 秒。计入第 51 到 200 帧，共 150 个周期。</dd>' +
    '<dt><code>window</code> 与 <code>trials</code></dt><dd><code>start_s</code> 和 <code>end_s</code> 是本次起止秒数，<code>actor_period_s</code> 是策略每次更新的秒数，<code>control_cycles</code> 是两帧索引的差。三份归档均使用这一个窗口。每份记录都有文件名 <code>file</code> 和用于复查字节的 <code>sha256</code>。</dd>' +
    '<dt><code>distance_x_m</code> 与 <code>mean_vx_m_s</code></dt><dd>末帧 X 位置减起始帧 X 位置，得到米数，再除以间隔秒数得到平均速度。1–4 秒时，<code>requested_vx_m_s</code> 为 0.25 的记录位移约 0.652709 m，所以平均速度约 0.217570 m/s。<code>mean_vx_minus_command_m_s</code> 是实测平均速度减指令，负值表示实测平均速度更小。</dd>' +
    '<dt><code>minimum_base_height_m</code>、<code>maximum_tilt_deg</code> 与 <code>stable_frames</code></dt><dd>依次是窗口内最低基座高度（m）、最大倾角（°）和同时满足高度 ≥ 0.30 m、倾角 ≤ 45° 的帧数。这个规则用于本课统计。</dd>' +
    '<dt><code>scope</code>、<code>official_commit</code>、<code>recorded_environment</code> 与 <code>stability_rule</code></dt><dd>依次记录分析类型、厂商源码提交号、原始仿真使用的软件环境和稳定帧阈值。保存 JSON 后，可用这些字段与课包中的归档对照。</dd>' +
    '</dl><p>把开始值改成 1.01，观察采样对齐报错。换回 1.00 后重试。如果结束值不晚于开始值，没有可统计的周期，需重新选窗口。</p></details>';
}

export function ampAnalysisMarkup(assessment = false) {
  const task = assessment
    ? '<p>自选一个与两个课堂窗口不同的时间段，三个速度共用该窗口，至少包含 25 个周期。先运行，再从 0.25 m/s 这组读取两个指标并判断速度差。</p>'
    : '<p>先运行 0–5 秒的原始窗口，再加入起止选项查看 1–4 秒。先预测平均速度会不会变化，再从同一组的两份输出核对。需要对照时先下载前一次报告。</p>';
  return `<section class="learning-deliverable" data-amp-analysis="${assessment ? 'assessment' : 'practice'}">
    <h3>${assessment ? '站内归档复算验收' : '从仿真逐帧数据复算指标'}</h3>
    <p>平台用课包 deployment 1.0.4 的三份 Mini Pi+ AMP 仿真归档重新计算。策略根据速度指令、机身与关节状态产生动作，动作改变下一帧观测。训练时用回报引导策略，结束条件决定一轮何时终止。本练习复算已结束的 5 秒回合，课堂稳定帧是结果统计指标。</p>
    ${task}${commandGuide()}
    <form class="training-form" data-amp-form>
      <label class="field">复算命令<input name="command" value="${assessment ? '' : baseline}" placeholder="${baseline}" maxlength="180" required spellcheck="false" autocomplete="off"></label>
      <div class="foundations-actions"><button type="submit" class="btn btn-primary">运行复算</button><button type="button" class="btn" data-amp-download hidden>下载本次 JSON</button></div>
      <div class="table-wrap" data-amp-summary hidden><table><caption data-amp-window></caption><thead><tr><th scope="col">指令（m/s）</th><th scope="col">净位移（m）</th><th scope="col">平均速度（m/s）</th><th scope="col">最大倾角（°）</th><th scope="col">稳定帧</th></tr></thead><tbody></tbody></table></div>
      <div class="linux-practice-shell"><div class="linux-practice-location">归档复算输出</div><pre data-amp-output role="log" tabindex="0" aria-label="归档命令与输出">等待运行。</pre></div>
      ${assessment ? `<div class="learning-live-inputs">
        <label class="field">X 向净位移（m）<input name="distance" inputmode="decimal" type="number" step="any"></label>
        <label class="field">最大倾角（°）<input name="tilt" inputmode="decimal" type="number" step="any"></label>
        <label class="field">实测平均速度与 0.25 m/s 指令的关系<select name="comparison"><option value="">请选择</option><option value="-1">实测平均速度更小</option><option value="0">两者相同</option><option value="1">实测平均速度更大</option></select></label>
      </div><button type="button" class="btn btn-primary" data-amp-submit>提交归档复算验收</button>` : ''}
      <p data-amp-feedback role="status"></p>
    </form></section>`;
}

export function bindAmpAnalysis(root, ctx, lesson, trackId, {ready, refreshHistory}) {
  for (const section of root.querySelectorAll('[data-amp-analysis]')) {
    const form = section.querySelector('[data-amp-form]');
    const command = form.elements.command;
    const output = section.querySelector('[data-amp-output]');
    const feedback = section.querySelector('[data-amp-feedback]');
    const download = section.querySelector('[data-amp-download]');
    const submit = section.querySelector('[data-amp-submit]');
    const summary = section.querySelector('[data-amp-summary]');
    let report;
    let busy = false;
    command.addEventListener('input', () => {
      report = null;
      download.hidden = true;
      summary.hidden = true;
      output.textContent = '命令已修改，运行后更新输出。';
    });
    download.addEventListener('click', () => {
      if (!report) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2) + '\n'], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'minipi-amp-analysis.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 500);
    });
    async function run(assess) {
      if (busy || !command.reportValidity()) return;
      const input = command.value.trim();
      let answers;
      if (assess) {
        const {distance, tilt, comparison} = form.elements;
        if (![distance.valueAsNumber, tilt.valueAsNumber].every(Number.isFinite) || !comparison.value) {
          feedback.textContent = '从终端输出填写两项指标，并选择速度比较结果。';
          return;
        }
        answers = {distance:distance.valueAsNumber, tilt:tilt.valueAsNumber, comparison:Number(comparison.value)};
      }
      busy = true;
      command.readOnly = true;
      report = null;
      download.hidden = true;
      summary.hidden = true;
      feedback.textContent = '';
      try {
        await ready();
        if (!form.isConnected) return;
        const result = await ctx.api('/api/learn/amp-analysis', {method:'POST', body:{
          lessonId:lesson.id, trackId, assessmentVersion:lesson.assessmentVersion, command:input, submit:assess, answers
        }});
        report = result.report;
        download.hidden = false;
        const {start_s, end_s, control_cycles} = report.window;
        summary.querySelector('caption').textContent = `${start_s}–${end_s} s · ${control_cycles} 个周期`;
        const table = summary.querySelector('tbody');
        table.replaceChildren();
        for (const trial of report.trials) {
          const row = table.insertRow();
          for (const value of [trial.requested_vx_m_s, trial.distance_x_m, trial.mean_vx_m_s, trial.maximum_tilt_deg, trial.stable_frames]) {
            row.insertCell().textContent = String(value);
          }
        }
        summary.hidden = false;
        output.textContent = '$ ' + input + '\n' + JSON.stringify(report, null, 2);
        if (!assess) return;
        feedback.textContent = result.feedback;
        if (result.passed) {
          ctx.notice(result.feedback);
          await ctx.reload();
        } else await refreshHistory(result.id);
      } catch (error) {
        output.textContent = '$ ' + input + '\n' + error.message;
      } finally {
        command.readOnly = false;
        busy = false;
      }
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      void run(false);
    });
    submit?.addEventListener('click', () => void run(true));
  }
}

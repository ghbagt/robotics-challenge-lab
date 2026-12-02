const topic = '/minipi_lab/cmd_vel';
const type = 'geometry_msgs/Twist';
const twist = (vx = 0, wz = 0) => ({linear: {x: vx, y: 0, z: 0}, angular: {x: 0, y: 0, z: wz}});
const axes = ['x', 'y', 'z'];
const groups = ['linear', 'angular'];
const sampleMessage = '{linear: {x: 0.05, y: 0.0, z: 0.0}, angular: {x: 0.0, y: 0.0, z: -0.12}}';
const topicPattern = '/[a-zA-Z0-9_/]+';

const publisherStarter = [
  'import rospy',
  'from geometry_msgs.msg import Twist',
  '',
  'rospy.init_node("practice_publisher", anonymous=True)',
  'publisher = rospy.Publisher("/minipi_lab/practice_twist", Twist, queue_size=10)',
  'message = Twist()',
  'message.linear.x = 0.04',
  'message.angular.z = 0.0  # 改成右转所需的偏航角速度',
  'rate = rospy.Rate(5)  # 调整发布频率',
  'while not rospy.is_shutdown():',
  '    publisher.publish(message)',
  '    rate.sleep()'
].join('\n');

export function ros1PublisherPractice() {
  return '<section class="learning-live" data-ros1-publisher-practice><h3>在 Noetic 实跑发布节点</h3>' +
    '<p>先运行示例，查看独立订阅端的实收值。只改偏航速度重跑，再只改发布频率。观察哪一项从待修正变为通过。</p>' +
    '<p>向 <code>/minipi_lab/practice_twist</code> 发布 <code>geometry_msgs/Twist</code>。' +
    '前向速度为 0.04 m/s，偏航为 −0.20 rad/s，其余分量为 0。目标为 10 Hz，实收应在 9–11 Hz。</p>' +
    '<form class="training-form" data-ros1-publisher-form><label class="field">publish_twist.py' +
    '<textarea class="training-code" name="source" data-code-language="python" rows="12" maxlength="8000" spellcheck="false" required></textarea></label>' +
    '<div class="foundations-actions"><button type="submit" class="btn btn-primary">运行发布节点</button>' +
    '<button type="reset" class="btn">恢复示例</button></div></form>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location">Noetic 独立订阅端</div>' +
    '<pre data-ros1-publisher-output role="log" aria-label="实测 Twist 结果" tabindex="0"></pre></div>' +
    '<p>实测发生在隔离容器内。正式验收使用验收页给出的独立话题、数值和 30 Hz 目标。</p></section>';
}

export function bindRos1PublisherPractice(root, api) {
  const form = root.querySelector('[data-ros1-publisher-form]');
  if (!form) return;
  const output = root.querySelector('[data-ros1-publisher-output]');
  const submit = form.querySelector('[type=submit]');
  const reset = form.querySelector('[type=reset]');
  const editor = form.elements.source;
  editor.defaultValue = publisherStarter;
  function ready() { output.textContent = '等待运行 publish_twist.py'; }
  ready();
  form.addEventListener('reset', ready);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || !editor.value.trim()) return;
    submit.disabled = reset.disabled = true;
    output.textContent = '正在启动隔离 ROS Master、订阅端和发布端…';
    try {
      const {checks, feedback} = await api('/api/learn/ros1-practice', {
        method: 'POST', body: {trackId: root.dataset.trackId, source: editor.value}
      });
      output.textContent = checks.map(check =>
        check.title + ' · ' + (check.passed ? '通过' : '待修正') + '\n' + check.feedback
      ).concat(feedback).join('\n\n');
    } catch (error) {
      output.textContent = error.message;
    } finally {
      submit.disabled = reset.disabled = false;
    }
  });
}

function readTwist(source) {
  const outer = /^\{\s*(linear|angular)\s*:\s*\{([^{}]*)\}\s*,\s*(linear|angular)\s*:\s*\{([^{}]*)\}\s*\}$/.exec(source);
  if (!outer || outer[1] === outer[3]) return null;
  const vector = input => {
    const fields = input.split(',').map(part => /^\s*([xyz])\s*:\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*$/i.exec(part));
    if (fields.length !== 3 || fields.some(field => !field || !Number.isFinite(Number(field[2])))) return null;
    const result = Object.fromEntries(fields.map(field => [field[1], Number(field[2])]));
    return axes.every(axis => Object.hasOwn(result, axis)) ? result : null;
  };
  const values = {[outer[1]]: vector(outer[2]), [outer[3]]: vector(outer[4])};
  return groups.every(group => values[group]) ? values : null;
}

const commandForm = (key, example) => '<form class="ros1-command" data-ros-terminal="' + key + '">' +
  '<label for="ros-command-' + key + '">' + key + ' 终端命令</label>' +
  '<input id="ros-command-' + key + '" name="command" autocomplete="off" spellcheck="false" maxlength="650" placeholder="' + example + '" required>' +
  '<button class="btn" type="submit">运行</button></form>';

export function ros1Practice() {
  return `<section class="learning-live learning-ros" data-learning-demo="ros">
    <h3>A、B、C 三终端演练</h3>
    <p>在 A 输入 <code>roscore -p 11371</code>，在 B 监听，从 C 发布。可以直接输入命令，也可以用下方按钮。页面模拟终端与到达间隔。提交验收时，隔离的 Noetic 订阅节点实际收包并计时。</p>
    <div class="learning-ros-flow">
      <div>
        <strong>A · Master</strong>
        <label class="ros1-port">端口 <select data-ros-port="A"><option>11371</option><option>11372</option></select></label>
        <div class="learning-ros-actions">
          <button type="button" class="btn btn-primary" data-ros-action="start">启动 roscore</button>
          <button type="button" class="btn" data-ros-action="stop">Ctrl+C</button>
        </div>
        <pre class="ros1-console" data-ros-view="A" tabindex="0" aria-label="A 终端输出"></pre>
        ${commandForm('A', 'roscore -p 11371')}
      </div>
      <div>
        <strong>B · 订阅与测速</strong>
        <label class="ros1-port">端口 <select data-ros-port="B"><option>11371</option><option>11372</option></select></label>
        <div class="learning-ros-actions">
          <button type="button" class="btn" data-ros-action="echo">监听消息</button>
          <button type="button" class="btn" data-ros-action="hz">测频率</button>
          <button type="button" class="btn" data-ros-action="listen">Python 监听</button>
          <button type="button" class="btn" data-ros-action="stopB">Ctrl+C</button>
        </div>
        <pre class="ros1-console" data-ros-view="B" tabindex="0" aria-label="B 终端输出"></pre>
        ${commandForm('B', 'rostopic echo ' + topic)}
      </div>
      <div>
        <strong>C · 发布与查询</strong>
        <label class="ros1-port">端口 <select data-ros-port="C"><option>11371</option><option>11372</option></select></label>
        <div class="learning-ros-actions">
          <button type="button" class="btn" data-ros-action="nodes">查节点与服务</button>
          <button type="button" class="btn" data-ros-action="info">查话题与类型</button>
          <button type="button" class="btn" data-ros-action="schema">查看 Twist 定义</button>
          <button type="button" class="btn" data-ros-action="forward">单发直行</button>
          <button type="button" class="btn" data-ros-action="turn">单发右转</button>
          <button type="button" class="btn" data-ros-action="stream">连续发布零速</button>
          <button type="button" class="btn" data-ros-action="stopC">Ctrl+C</button>
        </div>
        <label>连续发送周期
          <select name="rosPeriod"><option value="50">50 ms</option><option value="100" selected>100 ms</option>
            <option value="200">200 ms</option><option value="250">250 ms</option></select>
        </label>
        <pre class="ros1-console" data-ros-view="C" tabindex="0" aria-label="C 终端输出"></pre>
        ${commandForm('C', 'rostopic list')}
      </div>
    </div>
    <details><summary>可输入的练习命令</summary>
      <p>A：<code>roscore -p 11371</code>。各窗口可输入 <code>export ROS_MASTER_URI=http://127.0.0.1:11371</code> 设置模拟地址。</p>
      <p>B：<code>rostopic echo ${topic}</code> 或 <code>rostopic hz ${topic}</code>。用 Ctrl+C 按钮或输入 <code>Ctrl+C</code> 退出当前命令。</p>
      <p>C：输入下列命令后，修改一个数值再运行。把 <code>-1</code> 改为 <code>-r 10</code> 连续发布，随后点「观察 1 个模拟秒」。</p>
      <pre class="ros1-console"><code>rostopic pub -1 ${topic} ${type} '${sampleMessage}'</code></pre>
    </details>
    <details>
      <summary>故障对照 · 改错话题或消息类型</summary>
      <div class="learning-ros-controls">
        <label>C 的发布话题<select name="rosTopic"><option value="${topic}">${topic}</option><option value="/minipi_lab/other">/minipi_lab/other</option></select></label>
        <label>C 的消息类型<select name="rosType"><option value="${type}">${type}</option><option value="std_msgs/String">std_msgs/String</option></select></label>
        <label>预测哪个终端会先显示故障线索<select name="rosPrediction">
          <option value="">先选择</option><option value="A">A · Master</option>
          <option value="B">B · 订阅与测速</option><option value="C">C · 发布与查询</option>
        </select></label>
      </div>
      <p data-ros-view="prediction" role="status"></p>
    </details>
    <p class="learning-ros-feedback" data-ros-view="feedback" role="status">先在 A 启动 Master，再分别在 B、C 操作。</p>
    <div class="learning-ros-actions">
      <button type="button" class="btn" data-ros-action="advance">观察 1 个模拟秒</button>
      <button type="button" class="btn" data-ros-action="reset">重置演练</button>
    </div>
  </section>`;
}

export function bindRos1Practice(box) {
  const ports = Object.fromEntries(['A', 'B', 'C'].map(key => [key, box.querySelector('[data-ros-port="' + key + '"]')]));
  const views = Object.fromEntries([...box.querySelectorAll('[data-ros-view]')].map(node => [node.dataset.rosView, node]));
  const publishTopic = box.querySelector('[name="rosTopic"]');
  const publishType = box.querySelector('[name="rosType"]');
  const publishPeriod = box.querySelector('[name="rosPeriod"]');
  const prediction = box.querySelector('[name="rosPrediction"]');
  const show = (key, line) => { views[key].textContent = line; };
  const feedback = (line) => show('feedback', line);
  const checkPrediction = key => show('prediction', prediction.value
    ? (prediction.value === key ? '预测一致。' : '请重新对照三个终端。') + key + ' 给出了本次故障线索。'
    : '');
  let masterPort, subscription, streaming, hzSamples;
  const uri = value => 'http://127.0.0.1:' + value;
  const controls = {
    echo: 'rostopic echo ' + topic,
    hz: 'rostopic hz ' + topic,
    listen: 'python3 examples/ros/listen_velocity.py'
  };
  const signed = value => (value >= 0 ? '+' : '') + value.toFixed(2);
  const format = ({linear, angular}) => 'vx=' + signed(linear.x) + ' m/s   wz=' + signed(angular.z) + ' rad/s';
  const yaml = values => groups.map(group => group + ':\n' + axes.map(axis =>
    '  ' + axis + ': ' + (values[group][axis] || '0.0')).join('\n')).join('\n') + '\n---';

  function reset() {
    masterPort = null;
    subscription = null;
    streaming = null;
    hzSamples = 0;
    for (const key of ['A', 'B', 'C']) {
      ports[key].value = '11371';
      box.querySelector('[data-ros-terminal="' + key + '"]').reset();
      show(key, '1 noetic ' + uri(ports[key].value));
    }
    publishTopic.value = topic;
    publishType.value = type;
    publishPeriod.value = '100';
    prediction.selectedIndex = 0;
    show('prediction', '');
    feedback('先在 A 启动 Master，再分别在 B、C 操作。');
  }

  function connected(key) {
    if (masterPort === ports[key].value) return true;
    show(key, 'ERROR: Unable to communicate with master!\n' + uri(ports[key].value));
    checkPrediction(key);
    feedback(masterPort ? key + ' 使用了不同的 Master 端口。' : 'A 的 Master 还没有启动。');
    return false;
  }

  function receive(values, frame, frames = 1) {
    if (!subscription || masterPort !== subscription.port) {
      feedback('C 已发布。先在 B 建立订阅，再观察接收结果。');
      return;
    }
    if (frame.topic !== subscription.topic || frame.type !== type) {
      show('B', subscription.command + '\n仍在等待匹配的 Twist。');
      checkPrediction('B');
      feedback(frame.topic !== subscription.topic
        ? 'C 发布到 ' + frame.topic + '，B 仍在等 ' + subscription.topic + '。先核对话题名。'
        : 'C 发布的是 ' + frame.type + '，B 的教学订阅目标为 ' + type + '。先核对消息类型。');
      return;
    }
    const mode = subscription.mode;
    show('prediction', '');
    if (mode === 'hz') {
      hzSamples += frames;
      show('B', subscription.command + '\n' + (frame.hz && hzSamples > 1
        ? 'average rate: ' + frame.hz.toFixed(3) + '\nwindow: ' + hzSamples
        : '还需连续样本以估计到达频率。'));
    } else {
      show('B', subscription.command + '\n' + (mode === 'echo' ? yaml(values) : format(values)));
    }
    feedback(mode === 'hz' && frame.hz ? 'B 按模拟到达间隔估计频率。' :
      'B 收到了 Twist，可以在输出中核对移动请求的数值和符号。');
  }

  function publish(action, enteredFrame, command) {
    if (!connected('C')) return;
    if (streaming) { feedback('先在 C 按 Ctrl+C 停止连续发布。'); return; }
    const frame = enteredFrame || {
      topic: publishTopic.value, type: publishType.value, hz: action === 'stream' ? 1000 / Number(publishPeriod.value) : null,
      values: twist(action === 'forward' ? 0.05 : 0, action === 'turn' ? -0.12 : 0), data: '课程对照消息'
    };
    show('C', (command || ('rostopic pub ' + (frame.hz ? '-r ' + frame.hz : '-1') + ' ' + frame.topic + ' ' + frame.type)) + '\n' +
      (frame.type === type ? yaml(frame.values) : 'data: ' + frame.data));
    if (frame.hz) {
      streaming = frame;
      hzSamples = 0;
      feedback('C 正以 ' + frame.hz + ' Hz 连发，模拟窗口按这一段重新计样。先预测改长周期的结果，再停掉 C、改周期并重新发布。');
    } else receive(frame.values, frame);
  }

  function subscribe(action, target = topic, command = controls[action]) {
    if (subscription) { feedback('先在 B 按 Ctrl+C 结束当前命令。'); return; }
    if (!connected('B')) return;
    subscription = { mode: action, port: ports.B.value, topic: target, command };
    hzSamples = 0;
    show('B', command + '\n等待 ' + target + ' 上的消息…');
    feedback(action === 'hz' ? '在 C 启动连续发布，然后观察 1 个模拟秒。' : 'B 正在等待消息。');
  }

  const actions = {
    reset,
    start() {
      if (masterPort) { feedback('A 已在端口 ' + masterPort + ' 运行。'); return; }
      masterPort = ports.A.value;
      show('A', 'roscore -p ' + masterPort + '\n' + uri(masterPort) + '\nstarted core service [/rosout]');
      feedback('Master 已启动。C 可查节点、参数和服务，B 可打开监听。');
    },
    stop() {
      masterPort = null;
      subscription = null;
      streaming = null;
      show('A', '^C Master 已退出');
      show('B', '连接已结束');
      show('C', '连接已结束');
      feedback('本次练习图已关闭。');
    },
    nodes() {
      if (!connected('C')) return;
      show('C', 'rosnode list\n/rosout' + (subscription ? '\n/minipi_listener_demo' : '') +
        (streaming ? '\n/rostopic_pub_demo' : '') +
        '\n\nrosparam get /rosdistro\nnoetic\n\nrosservice list | head -n 6\n/rosout/get_loggers\n/rosout/set_logger_level');
      feedback('节点是程序实例，参数保存配置，服务提供请求与应答。');
    },
    info() {
      if (!connected('C')) return;
      const activeTopic = streaming?.topic || subscription?.topic || topic;
      const subscriber = subscription && activeTopic === subscription.topic;
      show('C', 'rostopic list\n/rosout\n/rosout_agg' + (streaming || subscription ? '\n' + activeTopic : '') +
        '\n\nrostopic info ' + activeTopic + '\n' + (streaming || subscriber
          ? 'Type: ' + (streaming?.type || type) + '\nPublishers: ' + (streaming ? '/rostopic_pub_demo' : 'None') +
            '\nSubscribers: ' + (subscriber ? '/minipi_listener_demo' : 'None')
          : 'Unknown topic'));
      feedback('用话题名、类型和端点名判断连接条件。');
    },
    schema() {
      show('C', 'rosmsg show geometry_msgs/Twist\ngeometry_msgs/Vector3 linear\n  float64 x\n  float64 y\n  float64 z\n' +
        'geometry_msgs/Vector3 angular\n  float64 x\n  float64 y\n  float64 z');
      feedback('linear 用 m/s，angular 用 rad/s。每个向量都有 x、y、z 三个字段。');
    },
    advance() {
      if (!streaming) { feedback('先在 C 连续发布。'); return; }
      receive(streaming.values, streaming, Math.round(streaming.hz));
    },
    stopB() {
      subscription = null;
      show('B', '^C');
      feedback('B 已退出当前命令，可以切换到测速或 Python 监听。');
    },
    stopC() {
      streaming = null;
      show('C', '^C');
      feedback('C 已停止连续发布。B 可继续等待下一条消息。');
    }
  };
  const listenCommand = new RegExp('^rostopic\\s+(echo|hz)\\s+(' + topicPattern + ')$');
  const topicQuery = new RegExp('^rostopic\\s+(info|type)\\s+(' + topicPattern + ')$');
  const publishCommand = new RegExp('^rostopic\\s+pub\\s+(?:-1|-r\\s+(\\d{1,3}))\\s+(' + topicPattern +
    ')\\s+(geometry_msgs/Twist|std_msgs/String)\\s+(["\'])(.+)\\4$');
  const stopAction = { A: 'stop', B: 'stopB', C: 'stopC' };
  function runCommand(key, command) {
    const output = message => show(key, '$ ' + command + '\n' + message);
    if (/^(?:ctrl\+c|\^c)$/i.test(command)) return actions[stopAction[key]]();
    if ((key === 'A' && masterPort) || (key === 'B' && subscription) || (key === 'C' && streaming)) {
      feedback('终端 ' + key + ' 正在运行命令。按 Ctrl+C 停止后再输入。');
      return;
    }
    const environment = /^export\s+(?:ROS_MASTER_URI=(["']?)http:\/\/127\.0\.0\.1:(1137[12])\1|MINIPI_LAB_PORT=(1137[12]))$/.exec(command);
    if (environment) {
      ports[key].value = environment[2] || environment[3];
      return output('ROS_MASTER_URI=' + uri(ports[key].value));
    }
    if (command === 'echo $ROS_MASTER_URI') return output(uri(ports[key].value));
    if (command === 'source examples/ros/lab_env.bash' ||
      command === 'printf \'%s %s %s\\n\' "$ROS_VERSION" "$ROS_DISTRO" "$ROS_MASTER_URI"') {
      return output('1 noetic ' + uri(ports[key].value));
    }
    if (command === 'command -v roscore') return output('/opt/ros/noetic/bin/roscore');
    const core = /^roscore(?:\s+-p\s+(?:(1137[12])|"\$\{MINIPI_LAB_PORT:-11371\}"))?$/.exec(command);
    if (core && key === 'A') {
      if (core[1]) ports.A.value = core[1];
      return actions.start();
    }
    if (key === 'C' && command === 'rosmsg show geometry_msgs/Twist') return actions.schema();
    if (key === 'B' && command === controls.listen) return subscribe('listen');
    const listening = listenCommand.exec(command);
    if (key === 'B' && listening) return subscribe(listening[1], listening[2], command);
    const publication = publishCommand.exec(command);
    if (key === 'C' && publication) {
      const [, frequency, target, messageType, , payload] = publication;
      const hz = frequency ? Number(frequency) : null;
      const values = messageType === type ? readTwist(payload) : null;
      const data = messageType === 'std_msgs/String' ? /^data:\s*(.+)$/.exec(payload)?.[1] : null;
      if (hz !== null && (hz < 1 || hz > 200)) return output('ERROR: 练习的发布频率须为 1–200 Hz。');
      if (!values && !data) return output(messageType === type
        ? 'ERROR: Twist 需要 linear 和 angular 各含 x、y、z 六个数字字段。'
        : 'ERROR: String 消息应写成 data: 示例文本。');
      return publish('typed', {topic: target, type: messageType, hz, values, data}, command);
    }
    const info = topicQuery.exec(command);
    if (key !== 'A' && (info || ['rostopic list', 'rosnode list', 'rosparam get /rosdistro',
      'rosservice list', 'rosservice list | head -n 6'].includes(command))) {
      if (!connected(key)) return;
      const names = [...new Set([subscription?.topic, streaming?.topic].filter(Boolean))];
      if (command === 'rostopic list') return output(['/rosout', '/rosout_agg', ...names].join('\n'));
      if (command === 'rosnode list') return output(['/rosout', subscription && '/minipi_listener_demo', streaming && '/rostopic_pub_demo'].filter(Boolean).join('\n'));
      if (command === 'rosparam get /rosdistro') return output('noetic');
      if (!info) return output('/rosout/get_loggers\n/rosout/set_logger_level');
      const target = info[2];
      const publisher = streaming?.topic === target;
      const subscriber = subscription?.topic === target;
      if (!publisher && !subscriber) return output('ERROR: Unknown topic ' + target);
      const messageType = publisher ? streaming.type : type;
      return output(info[1] === 'type' ? messageType : 'Type: ' + messageType +
        '\nPublishers: ' + (publisher ? '/rostopic_pub_demo' : 'None') +
        '\nSubscribers: ' + (subscriber ? '/minipi_listener_demo' : 'None'));
    }
    return output('bash: 练习终端不支持这条命令。请检查终端、拼写或打开「可输入的练习命令」。');
  }

  for (const form of box.querySelectorAll('[data-ros-terminal]')) {
    const key = form.dataset.rosTerminal;
    const input = form.elements.command;
    form.addEventListener('submit', event => {
      event.preventDefault();
      const command = input.value.trim();
      if (!command) return;
      input.value = '';
      runCommand(key, command);
    });
    input.addEventListener('keydown', event => {
      if (event.ctrlKey && event.key.toLowerCase() === 'c' && !input.value) {
        event.preventDefault();
        actions[stopAction[key]]();
      }
    });
  }
  box.addEventListener('click', event => {
    const action = event.target.closest('[data-ros-action]')?.dataset.rosAction;
    if (!action) return;
    if (Object.hasOwn(controls, action)) subscribe(action);
    else if (Object.hasOwn(actions, action)) actions[action]();
    else publish(action);
  });
  box.addEventListener('change', event => {
    const key = event.target.dataset.rosPort;
    if (!key) return;
    if (key === 'A' && masterPort) {
      ports.A.value = masterPort;
      feedback('先结束 A 中运行的 roscore，再换端口。');
      return;
    }
    if (key === 'B') subscription = null;
    if (key === 'C') streaming = null;
    show(key, '1 noetic ' + uri(ports[key].value));
    feedback('在 ' + key + ' 重新载入了练习环境。');
  });
  reset();
}

export const competitionPracticeVersion = 'contest-python-v1';
export const competitionSourceLimit = 6500;

const tasks = {
  'tonypi-dance-beats': {
    name:'schedule_window',parameters:'beats_ms, start_beat, duration_beats, action_ms, lead_ms',title:'为一组动作检查节拍窗口',
    parametersNote:'beats_ms 是从音频起点计时的拍点数组，元素为严格递增的非负整数毫秒。start_beat 从 1 开始，duration_beats 为完整间隔数，action_ms 为组帧时长，lead_ms 为发送到起动的估计时间。',
    rules:[
      '仅返回 status、trigger_ms、finish_ms、slack_ms。若拍点无效、拍号或长度为非正整数、缺结束边界、动作时长不大于零或提前量小于零，status 为 invalid，其余值均为 None。',
      '起点下标等于 start_beat − 1，终点下标等于起点下标加 duration_beats。计划触发时刻是 max(0, 起点拍的时间 − lead_ms)。',
      '预计完成等于触发时间 + lead_ms + action_ms。余量等于终点拍时间减预计完成。余量小于零时 status 为 overrun，其余为 fit。'
    ],
    cases:[
      ['非等距音乐，刚好放得下',[[0,500,1040,1500],2,2,1000,80],{status:'fit',trigger_ms:420,finish_ms:1500,slack_ms:0}],
      ['第一拍的提前量被起点截断',[[0,500,1040],1,1,450,80],{status:'overrun',trigger_ms:0,finish_ms:530,slack_ms:-30}],
      ['没有下一拍当结束边界',[[0,500],2,1,100,30],{status:'invalid',trigger_ms:null,finish_ms:null,slack_ms:null}]
    ]
  },
  'tonypi-dance-cues': {
    name:'trigger_action',parameters:'mode, observation, last_event_id, occupied, allowed, threshold, max_age_ms',title:'在语音或视觉环节只受理一次有效指令',
    parametersNote:'mode 为 voice 或 vision。observation 为 None 或含 source、event_id、label、confidence、age_ms 的字典。last_event_id 是同环节最近已受理的编号或 None。occupied 表示动作占用中。allowed 把本环节允许的识别标签映射到动作标识。',
    rules:[
      '返回仅含 status 和 action 的字典。按顺序检查非法环节、占用、无事件、来源错误、年龄小于 0 或大于上限、置信度小于下限、重复编号和标签未登记。',
      '分别返回 invalid_mode、busy、missing、wrong_source、stale、low_confidence、duplicate、unknown。在这些分支 action 为 None。等于时间或置信阈值仍可用。',
      '通过所有检查时返回 accepted，action 从 allowed 按 label 取得。调度器收到受理后记事件编号，动作完成与回位需要另有证据。'
    ],
    cases:[
      ['边界值的视觉事件', ['vision',{source:'vision',event_id:'v1',label:'hands_up',confidence:0.7,age_ms:100},null,false,{hands_up:'pose_up'},0.7,100],{status:'accepted',action:'pose_up'}],
      ['高置信的语音也不能进入视觉段', ['vision',{source:'voice',event_id:'a1',label:'hands_up',confidence:1,age_ms:0},null,false,{hands_up:'pose_up'},0.7,100],{status:'wrong_source',action:null}],
      ['已受理事件重播', ['voice',{source:'voice',event_id:'a2',label:'turn_left',confidence:0.9,age_ms:10},'a2',false,{turn_left:'turn_pose'},0.7,100],{status:'duplicate',action:null}]
    ]
  },
  'minipi-dance-clip': {
    name:'clip_summary', parameters:'frames, start, end, fps, sign, offset_rad', title:'换输入后仍能裁对帧、角度和时间',
    parametersNote:'frames 是单关节角度列表（rad）。start 含起点，end 排除右端。fps 为源采样帧率，sign 只能是 1 或 −1，offset_rad 是关节零位偏置。',
    rules:[
      '返回仅含 count、span_s、first_rad、last_rad 的字典。检查 start 与 end 都是整数、start 不小于 0、end 不超过列表长度、至少保留两帧、fps 大于 0、sign 为 1 或 −1。',
      '无效输入的 count 为 0，其余三个字段为 None。有效片段的 count 等于 end 减 start，span_s 等于 (count − 1) 除以 fps。',
      '首末角按 sign × 原角度 + offset_rad 计算，原角度来自 frames[start] 与 frames[end − 1]。角度保留数值。'
    ],
    cases:[
      ['含首帧与末帧', [[0,0.2,0.4,0.6],0,4,30,1,0], {count:4,span_s:0.1,first_rad:0,last_rad:0.6}, '四个采样点只有三个时间间隔。'],
      ['裁剪后反向并加偏置', [[0,0.25,0.5,0.75],1,3,20,-1,0.125], {count:2,span_s:0.05,first_rad:-0.125,last_rad:-0.375}, 'end 是排除边界。变号以后再加偏置。'],
      ['只剩一帧', [[0,0.25,0.5],1,2,20,1,0], {count:0,span_s:null,first_rad:null,last_rad:null}, '没有两个不同时间的采样点，按无效片段返回。']
    ]
  },
  'minipi-dance-train': {
    name:'tracking_step', parameters:'default_rad, scale_rad, action, pose_error_rad, prev_action, fallen, elapsed_s, limit_s', title:'复算一帧的关节目标、教学奖励和结束原因',
    parametersNote:'default_rad、scale_rad、pose_error_rad 都用 rad，后者是带符号跟踪误差。action、prev_action 是相邻周期无量纲动作。fallen 是跌倒标志，elapsed_s 和 limit_s 用秒。',
    rules:[
      '返回仅含 target_rad、reward、ending 的字典。target_rad = default_rad + scale_rad × action。',
      '跟踪分数为 max(0, 1 − abs(pose_error_rad) / 0.5)。平滑惩罚为 0.25 × (action − prev_action) 的平方。reward 使用跟踪分数减去惩罚，允许负数。',
      'fallen 为真优先返回 ending 为 fall，否则 elapsed_s 大于等于 limit_s 为 timeout，否则为 running。结束状态与单帧奖励分别保存。'
    ],
    cases:[
      ['跟踪与平滑同算', [0.30,0.50,0.25,0.125,-0.25,false,1,2], {target_rad:0.425,reward:0.6875,ending:'running'}, '跟踪得 0.75，动作差 0.50，平方后的惩罚 0.0625。'],
      ['同一步跌倒并到时', [0.30,0.50,0,0,0,true,2,2], {target_rad:0.3,reward:1,ending:'fall'}, '结束状态先检查跌倒。'],
      ['单帧惩罚大于跟踪项', [0.20,0.20,0.50,0.75,0,false,2,2], {target_rad:0.3,reward:-0.0625,ending:'timeout'}, '只把跟踪分数限制为非负。总奖励仍允许负数。']
    ]
  },
  'minipi-dance-replay': {
    name:'replay_metrics', parameters:'reference_rad, actual_rad, fallen, limit_rad', title:'用覆盖率、误差与跌倒三项评估回放',
    parametersNote:'reference_rad 和 actual_rad 是同一关节、同一时钟网格上的角度列表（rad）。actual_rad 对应参考的开头部分。fallen 表示本次跌倒，limit_rad 是允许的平均绝对误差上限。',
    rules:[
      '返回只含 coverage、mae_rad、status。参考为空、实测比参考长或误差上限小于 0 时，两项数值字段都为 None，status 为 invalid。',
      '其余输入中，覆盖率是实测帧数除以参考帧数。误差是各个已对齐帧的绝对误差平均。实测为空时 mae_rad 为 None。',
      '先处理 fallen，状态为 fallen。未跌倒但覆盖不足时为 incomplete。全覆盖且误差大于上限时为 high_error，其余为 passed。'
    ],
    cases:[
      ['全覆盖且恰好达到误差线', [[0,0.5],[0.125,0.375],false,0.125], {coverage:1,mae_rad:0.125,status:'passed'}, '两点等幅反向误差不能相抵，平均仍为 0.125 rad。'],
      ['少量帧误差很低但跌倒', [[0,0.5,1,1.5],[0],true,0.125], {coverage:0.25,mae_rad:0,status:'fallen'}, '分母是参考总帧数。记录误差的同时保留跌倒状态。'],
      ['没有任何有效实测', [[0,0.5],[],false,0.125], {coverage:0,mae_rad:null,status:'incomplete'}, '分母仍为参考总长度。不能把没有数据理解成零误差。']
    ]
  },
  'minipi-soccer-calibration': {
    name: 'ground_point', parameters: 'u, v, h', title: '用新矩阵求地面点并拒绝退化投影',
    parametersNote: 'u 向图像右侧增大，v 向图像下方增大，均为去畸变后的像素坐标。h 是按行提供的 3×3 教学矩阵。返回的身体坐标 x_m 向前、y_m 向左，单位米。',
    rules: ['每行用三个系数乘 [u, v, 1] 后相加，依次得到 x 的分子、y 的分子和分母 w。',
      'abs(w) 不超过 0.000001 时，两项都返回 None。该阈值只用于这批具有固定比例的教学矩阵。',
      '否则两个分子分别除以带符号的 w。返回仅含 x_m 和 y_m 的字典。'],
    cases: [
      ['换行距与偏移的课堂矩阵', [440, 420, [[0, 0, 120], [-0.25, 0, 80], [0, 1, -120]]], {x_m:0.4, y_m:-0.1}, '先得到分子 120、−30 及分母 300。'],
      ['分母恰为零', [320, 120, [[0, 0, 120], [-0.25, 0, 80], [0, 1, -120]]], {x_m:null, y_m:null}, '先检查分母再除法。'],
      ['三行包含不同像素系数', [8, 12, [[2, 0.5, 6], [-1, 0.5, 4], [0.125, 0.25, 4]]], {x_m:3.5, y_m:0.25}, '三行各点乘 [8, 12, 1]，结果依次为 28、2、8。']
    ]
  },
  'minipi-soccer-ball': {
    name: 'soccer_request', parameters: 'running, stable, ball, min_confidence, max_age_ms', title: '用有效球位生成对正、接近或停车请求',
    parametersNote: 'running 表示裁判允许比赛，stable 表示站姿稳定。ball 为 None 或包含 x_m、y_m、confidence、age_ms 的观测字典，前两者是身体坐标米数，confidence 是 0 到 1 的置信度，age_ms 是当前时间减捕获时间的带符号毫秒差。',
    rules: [
      '依次检查裁判、站姿、缺少观测、年龄为负、超过年龄上限、置信度低于下限、坐标无效。相应返回 stop_referee、stop_unstable、stop_missing、stop_clock、stop_stale、stop_low_confidence、stop_geometry。坐标无效指任一坐标为 None，或 x_m 不大于 0。',
      '有效观测中，x_m 小于 0.20 时先返回 hold_too_close。其余情况先对正。y_m 大于 0.06 返回 turn_left，小于 −0.06 返回 turn_right，恰等于任一界限仍视为对正。',
      '已对正时，x_m 大于 0.45 返回 approach。否则返回 ready_to_kick 表示申请进入预备状态。上述距离和侧向值是课堂阈值。'
    ],
    cases: [
      ['偏右且有效', [true, true, {x_m:0.4,y_m:-0.1,confidence:0.9,age_ms:30}, 0.6, 100], 'turn_right', 'x 与置信度可用后，再看 y 的符号。'],
      ['对正且时间、置信度和距离均正好满足', [true, true, {x_m:0.45,y_m:0.06,confidence:0.6,age_ms:100}, 0.6, 100], 'ready_to_kick', '三个上限及置信度下限的等号都允许。'],
      ['坐标残留但刚超过有效期', [true, true, {x_m:0.4,y_m:-0.1,confidence:0.95,age_ms:101}, 0.6, 100], 'stop_stale', '有效期检查早于转向，高置信度无法恢复过期坐标。'],
      ['裁判暂停且姿态不稳', [false, false, null, 0.6, 100], 'stop_referee', '按题面顺序优先处理裁判状态。']
    ]
  },
  "ssl-referee-gate": {
    "name": "play_gate",
    "parameters": "packets, now_ms, max_age_ms",
    "title": "从裁判包恢复一条可信的开放比赛指令",
    "parametersNote": "packets 是按收到次序排列的二维列表，每行是 [指令编号, 发送时刻, 指令名]。编号是非负整数，课堂只使用同一控制器、同一场比赛且无计数回绕的记录。发送时刻、当前时刻 now_ms 与时效上限 max_age_ms 都是同一毫秒基准上的非负整数。",
    "rules": [
      "按到达顺序读。首包或更大编号覆盖当前包，清除已记冲突。忽略更小编号。当前编号出现不同指令时记冲突，同号后续包不能清除。同号同指令且发送时刻更晚时，只更新时效。",
      "读完无包返回 hold_missing，有当前编号冲突返回 hold_conflict。否则用当前时刻减最新包发送时刻。年龄为负返回 hold_clock，严格超过上限返回 hold_stale。",
      "有效包中，HALT 返回 hold_halt，STOP 返回 hold_stop，PREPARE_KICKOFF_BLUE 与 PREPARE_KICKOFF_YELLOW 返回 hold_prepare，NORMAL_START 返回 hold_restart，FORCE_START 返回 open_play，其他指令返回 hold_other。以上为课内普通追球的门控，比赛规程另有重启和受限动作。"
    ],
    "cases": [
      [
        "较旧编号晚到，年龄恰好在边界",
        [
          [
            [
              7,
              90,
              "STOP"
            ],
            [
              8,
              100,
              "FORCE_START"
            ],
            [
              7,
              103,
              "STOP"
            ]
          ],
          110,
          10
        ],
        "open_play",
        "编号 7 晚到也忽略。年龄 110 − 100 = 10 ms。"
      ],
      [
        "同号出现另一指令",
        [
          [
            [
              8,
              100,
              "FORCE_START"
            ],
            [
              8,
              103,
              "STOP"
            ]
          ],
          110,
          10
        ],
        "hold_conflict",
        "同号不同命令，须由新编号清除冲突。"
      ],
      [
        "准备开球后收到正常启动",
        [
          [
            [
              12,
              20,
              "PREPARE_KICKOFF_BLUE"
            ],
            [
              13,
              30,
              "NORMAL_START"
            ]
          ],
          35,
          10
        ],
        "hold_restart",
        "进入专门重启流程，普通追球仍等待。"
      ]
    ]
  },
  'ssl-ball-freshness': {
    name: 'approach', parameters: 'running, capture_ms, now_ms, max_age_ms', title: '给球坐标加时间有效期',
    parametersNote: 'running 是裁判允许正常比赛的布尔值。capture_ms 是同一时钟上的采集毫秒时间，None 表示球不可见。now_ms 是当前毫秒时间，max_age_ms 是允许使用观测的最大毫秒年龄。',
    rules: ['running 为 False 时优先返回 stop_referee。', '比赛允许且 capture_ms 为 None 时返回 stop_missing。',
      '计算 now_ms 减 capture_ms。差值为负时返回 invalid_clock，超过上限时返回 stop_stale。其余返回 approach，差值恰等于上限仍有效。'],
    cases: [['裁判暂停优先', [false, null, 400, 100], 'stop_referee'],
      ['观测年龄恰等于上限', [true, 300, 400, 100], 'approach'],
      ['观测超过上限 1 ms', [true, 299, 400, 100], 'stop_stale']]
  },
  'raicom-scene': {
    name: 'next_action', parameters: 'visible, elapsed_s, limit_s, motion_s', title: '剩余时间能否做完一次短动作',
    parametersNote: 'visible 记录目标是否可见。elapsed_s 为已用时间，limit_s 为总时限，motion_s 为这一次短动作所需时间，三个数都以秒为单位。',
    rules: ['到达或超过总时限时返回 stop_timeout。', '仍有时间但目标丢失时返回 stop_no_target。',
      '目标可见但完成短动作会超过总时限时返回 stop_insufficient_window。若动作完成时恰好到时限，可以返回 one_short_motion。',
      '其余情形返回 one_short_motion。'],
    cases: [['动作恰好能做完', [true, 1, 1.5, 0.5], 'one_short_motion'],
      ['仍可见但动作会超时', [true, 1, 1.5, 0.75], 'stop_insufficient_window'],
      ['到时且目标丢失', [false, 1.5, 1.5, 0.25], 'stop_timeout']]
  },
  'penalty-prepare': {
    name: 'align', parameters: 'ball_x, width, tolerance, confidence, minimum', title: '用置信度决定是否可以采用球心',
    parametersNote: 'ball_x、width、tolerance 分别为球心横坐标、图像宽度和对正容差，单位为像素。confidence 和 minimum 是 0 到 1 的检测置信度与下限。None 表示无球心。',
    rules: ['返回包含且只包含 offset_px 和 state 的 Python 字典。',
      '球心缺失或置信度小于下限时返回 offset_px 为 None、state 为 wait。置信度等于下限时可继续。',
      '偏差为球心减去宽度的一半。偏差绝对值不超过容差时 state 为 aligned，否则按负值 left、正值 right。保留带符号偏差。'],
    cases: [['球在右侧', [215, 400, 6, 0.8, 0.5], {offset_px:15, state:'right'}],
      ['置信度不足', [204, 400, 6, 0.4, 0.5], {offset_px:null, state:'wait'}],
      ['两个界限都刚好满足', [194, 400, 6, 0.5, 0.5], {offset_px:-6, state:'aligned'}]]
  },
  'slalom-prepare': {
    name: 'turn_request', parameters: 'visible, detected_ms, request_ms, limit_ms, blocked', title: '给绕桩转向加上路径阻挡判断',
    parametersNote: 'visible 和 blocked 是是否看见桩、路径是否被阻挡的布尔值。detected_ms 与 request_ms 是同一时钟的检测与请求时间，limit_ms 是允许等待的时间，单位均为毫秒。没检测时两项时间可以是 None。',
    rules: ['blocked 为 True 时优先返回 stop_blocked。',
      '路径未阻挡且桩不可见时返回 stop_no_detection。', '请求时间早于检测时间时返回 invalid_timestamps。',
      '延迟不超过时限返回 turn，其余返回 stop_late。'],
    cases: [['延迟恰好达到时限', [true, 300, 420, 120, false], 'turn'],
      ['有检测但路径被挡', [true, 300, 330, 120, true], 'stop_blocked'],
      ['遮挡无时间记录', [false, null, null, 120, false], 'stop_no_detection']]
  },
  'sprint-prepare': {
    name: 'elapsed_seconds', parameters: 'start_ms, finish_ms, max_gap_ms', title: '给赛跑计时加上有效时间窗',
    parametersNote: 'start_ms 和 finish_ms 是起终线的时间戳，max_gap_ms 是本轮录像允许的最大时间间隔，三个量均为毫秒。有效结果以秒返回。',
    rules: ['先用终点时间减起点时间。', '差小于 0 或超过 max_gap_ms 时返回 None，表示没有有效时长。',
      '差在 0 与 max_gap_ms 之间（包含两端）时返回差值除以 1000。返回数字，供后续程序记录。'],
    cases: [['正常跨线', [175, 820, 900], 0.645], ['终点时间写在起点之前', [820, 175, 900], null],
      ['时长恰好等于上限', [175, 1075, 900], 0.9]]
  },
  'embodied-task': {
    name: 'react', parameters: 'detected, elapsed_s, limit_s, motion_done', title: '给感知动作增加完成回执',
    parametersNote: 'detected 表示目标有无有效观测。elapsed_s 和 limit_s 是已用时间与时限，单位为秒。motion_done 表示执行端是否已返回完成回执。',
    rules: ['达到或超过时限时先返回 reset。', '时限以内，如果收到完成回执就返回 finish，结束这次动作。',
      '其余情况下，未检测到目标返回 stop，检测到目标返回 request_action。'],
    cases: [['观测有效且动作尚未结束', [true, 0.4, 2, false], 'request_action'],
      ['完成回执已到', [false, 1.2, 2, true], 'finish'], ['完成回执恰好在时限出现', [true, 2, 2, true], 'reset']]
  }
};

export const competitionTask = id => Object.hasOwn(tasks, id) ? tasks[id] : undefined;
export const competitionStarter = task => `def ${task.name}(${task.parameters}):\n    # 根据题面决定应返回的值\n    pass`;
export const competitionStarterNote = task => '第 1 行 def 定义函数。圆括号内是形参，顺序与用例相同。' + task.parametersNote +
  ' 冒号后缩进进入函数体。第 2 行 # 开头是注释。第 3 行 pass 是占位语句，用自己的判断和 return 替换。';

function pythonValue(value) {
  if (value === null) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (Array.isArray(value)) return '[' + value.map(pythonValue).join(', ') + ']';
  if (typeof value === 'object') return '{' + Object.entries(value).map(([key, member]) => `${pythonValue(key)}: ${pythonValue(member)}`).join(', ') + '}';
  return JSON.stringify(value);
}

const call = (task, args) => `${task.name}(${args.map(pythonValue).join(', ')})`;
export const competitionReplayFilename = lessonId => `${lessonId}-replay.py`;

export function competitionReplayScript(task, source) {
  const lines = task.cases.map(([label, args]) => `    print(${pythonValue(label)}, repr(${call(task, args)}))`);
  return `${source.trimEnd()}\n\nif __name__ == "__main__":\n${lines.join('\n')}\n`;
}

export function competitionPracticeField(lesson, esc) {
  const task = competitionTask(lesson.id);
  if (lesson.competitionPracticeVersion !== competitionPracticeVersion || !task) return '';
  const filename = competitionReplayFilename(lesson.id);
  return `<fieldset class="training-worksheet" data-competition-assessment><legend>赛道独立编程 · ${esc(task.title)}</legend>
    <p>${esc(task.parametersNote)}</p><ol>${task.rules.map(rule => `<li>${esc(rule)}</li>`).join('')}</ol>
    <p>按顺序运行公开用例，确认函数返回值。正式提交还会检查其他输入，以及上面的原关卡题。</p>
    <details><summary>读懂起步代码、公开用例和复跑命令</summary>
      <p>${esc(competitionStarterNote(task))}</p><dl>${task.cases.map(([label, args, expected]) =>
        `<dt>${esc(label)}</dt><dd><code>${esc(call(task, args))}</code> → <code>${esc(pythonValue(expected))}</code></dd>`).join('')}</dl>
      <p>下载的复跑脚本先定义你的函数。<code>if __name__ == "__main__":</code> 判断文件是否由解释器直接运行。接下来的缩进行依次调用公开用例。<code>repr</code> 把返回值转成可读形式，<code>print</code> 将标签和值写到终端。</p>
      <p>进入下载文件所在目录，运行 <code>python3 ${esc(filename)}</code>。<code>python3</code> 启动解释器，后面是相对脚本路径。Windows 可使用 <code>py -3 ${esc(filename)}</code>，<code>-3</code> 选择 Python 3。逐行核对公开用例输出，遇到文件找不到时先核对工作目录。</p>
    </details>
    <label class="field">Python 函数<textarea class="training-code" name="practicalSource" data-code-language="python" rows="9" maxlength="${competitionSourceLimit}" spellcheck="false" required>${esc(competitionStarter(task))}</textarea></label>
    <button type="button" class="btn" data-competition-preview>运行公开用例</button>
    <div class="linux-practice-shell"><div class="linux-practice-location">隔离 Python 输出</div><pre data-competition-output tabindex="0" role="log" aria-label="赛道编程运行结果">等待运行。</pre></div>
  </fieldset>`;
}

export function bindCompetitionPractice(form, lessonId, trackId, api) {
  const panel = form.querySelector('[data-competition-assessment]');
  if (!panel) return;
  const button = panel.querySelector('[data-competition-preview]');
  const output = panel.querySelector('[data-competition-output]');
  const editor = form.elements.practicalSource;
  editor.addEventListener('input', () => { output.textContent = '代码已修改，请重新运行。'; });
  button.addEventListener('click', async () => {
    const submitted = editor.value;
    if (!submitted.trim()) { output.textContent = '请先编写函数。'; editor.focus(); return; }
    button.disabled = true;
    output.textContent = '执行公开用例…';
    try {
      const result = await api('/api/learn/python-practice', {method:'POST', body:{lessonId, trackId,
        source:competitionReplayScript(competitionTask(lessonId), submitted)}});
      if (submitted !== editor.value) return;
      const status = {completed:'退出码 0', error:'退出码 1', timeout:'运行超时', overflow:'输出超过上限'}[result.status];
      const location = result.line ? `第 ${result.line} 行 · ` : '';
      output.textContent = [result.output?.trimEnd(), result.error && location + result.error, status].filter(Boolean).join('\n');
    } catch (error) {
      if (submitted === editor.value) output.textContent = error.message;
    } finally { button.disabled = false; }
  });
}

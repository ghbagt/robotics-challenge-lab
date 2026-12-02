export const competitionFirstTasks = {
  'tonypi-dance': {
    lesson:'tonypi-dance-beats',title:'复算一次开始、结束与余量',
    steps:['先计算相邻节拍时间。','比较实际动作计划时长和节拍窗口。','用新的不等距拍点独立验收。'],
    practice:{
      source:'def beat_span(beats_ms, start_beat, count):\n    i = start_beat - 1\n    return beats_ms[i + count] - beats_ms[i]',
      calls:['print("起始窗口:", beat_span([0, 500, 1040, 1500], 2, 2))','print("缩短一拍:", beat_span([0, 500, 1040, 1500], 2, 1))','print("不等距首拍:", beat_span([30, 450, 980, 1470], 1, 1))'],
      notes:['def 定义 beat_span。列表保存以毫秒标注的拍点，start_beat 从 1 开始，count 是完整间隔数。','减 1 将从 1 开始的拍号换成从 0 开始的列表索引。','读取开始和结束边界。i + count 是最后一个间隔的右端，两个时间戳相减得到毫秒。'],
      callNotes:['print 先计算括号里的函数调用，第 2 拍 500，第 4 拍 1500，因此显示 1000。','保持同一个列表和起点，只改间隔数。第 3 拍与第 2 拍相差 540。','第一个拍点距离音频起点已有 30 ms，第 2 拍在 450 ms。窗口为 420 ms。'],
      description:'先猜缩短一拍后的窗口长度。将最后一条结束索引调到超出列表，读报错并恢复。',expected:'依次得到 1000、540、420 ms。'
    },
    followUps:[{
      lesson:'tonypi-dance-cues',
      practice:{
        source:'def next_cue(mode, source, event_id, last_id):\n    if source != mode:\n        return "wrong_source"\n    if event_id == last_id:\n        return "duplicate"\n    return "candidate"',
        calls:['print("同源新事件:", next_cue("vision", "vision", "v2", "v1"))','print("错源:", next_cue("vision", "voice", "a1", "v1"))','print("事件重播:", next_cue("vision", "vision", "v1", "v1"))'],
        notes:['定义函数。mode 是当前环节，source 是事件来源，后两个字符串分别是此次及上次受理的事件编号。','!= 判断两个字符串是否不同，先检查来源。','错源时立即返回状态，不再检查编号。','== 判断事件编号是否相同。','编号重复时只返回重复状态。','前两项通过才标记为候选，还要在正式题加占用、时效、置信度和名单。'],
        callNotes:['同属 vision 且 v2 与 v1 不同，print 输出 candidate。','语音源在视觉阶段先被拦下。','来源正确，但编号与上次相同，不进入动作阶段。'],
        description:'保持识别标签不变，只改事件编号。检查重复是否仍能触发，再修正判断顺序。',expected:'依次得到 candidate、wrong_source、duplicate。'
      }
    }]
  },
  'minipi-dance': {
    lesson: 'minipi-dance-clip', title: '让参考动作的帧数、时间和关节方向可核验',
    steps: ['裁出包含首帧和末帧的短片段。', '只改帧率，再只改关节符号，比较输出。', '用新输入通过裁剪测试，把正确片段作为后续训练参考。'],
    practice: {
      source: 'def clip_preview(frames, end, fps):\n    chosen = frames[:end]\n    span = (len(chosen) - 1) / fps\n    return len(chosen), span',
      calls: ['print("完整:", clip_preview([0.0, 0.1, 0.2, 0.3], 4, 30))','print("裁掉末帧:", clip_preview([0.0, 0.1, 0.2, 0.3], 3, 30))','print("帧率加倍:", clip_preview([0.0, 0.1, 0.2, 0.3], 4, 60))'],
      notes: ['def 定义函数。frames 是单关节样本按时间排列的角度列表，end 是不纳入的右边界，fps 是每秒采样帧数。','切片的冒号左侧空着，默认从 0 开始。end 这项不进入 chosen。','len 返回采样数。n 个采样点间只有 n−1 个帧间隔，除以每秒帧数得到秒。','return 用逗号返回两项。第一项是帧数，第二项是端点时间差。正式任务会增加参数校验。'],
      callNotes: ['右边界 4 保留索引 0 到 3，3 个间隔耗时 0.10 s。print 输出标签和函数结果。','只把右边界改成 3，保留 3 帧。跨度 2/30 秒。','只把帧率改成 60，前三个帧间隔缩短一半。'],
      description: '先预测跨度，再改一个帧率或右边界并运行。独立题要求另外检查输入并核对关节映射。',
      expected: '依次为 (4, 0.1)、(3, 0.06666666666666667)、(4, 0.05)。'
    },
    followUps: [
      {
        lesson:'minipi-dance-train',
        practice:{
          source:'def joint_target(default_rad, scale_rad, action):\n    delta = scale_rad * action\n    return default_rad + delta',
          calls:['print("基线:", round(joint_target(0.30, 0.50, -0.20), 3))','print("缩放减半:", round(joint_target(0.30, 0.25, -0.20), 3))','print("相反方向:", round(joint_target(0.30, 0.50, 0.20), 3))'],
          notes:['定义 joint_target。default_rad 和 scale_rad 的单位是 rad，action 是策略输出的无量纲值。','乘法把动作换成角度偏移，delta 保存结果。负动作产生负偏移。','将偏移加到默认角度并返回目标。训练关会再计算奖励与终止条件。'],
          callNotes:['round(x, 3) 将显示数值取到三位小数，再由 print 输出标签和结果。基线为 0.30−0.10。','动作保持 −0.20，只把缩放改为 0.25。偏移变为 −0.05 rad。','缩放恢复为 0.50，将动作变号，偏移为 +0.10 rad。'],
          description:'先改缩放，保持观测和动作不变。比较输出，然后进入公开用例叠加奖励、惩罚和终止。',
          expected:'依次为 0.2、0.25、0.4 rad。'
        }
      },
      {
        lesson:'minipi-dance-replay',
        practice:{
          source:'def replay_coverage(expected_frames, aligned_frames):\n    if expected_frames <= 0:\n        return None\n    return aligned_frames / expected_frames',
          calls:['print("完整:", replay_coverage(8, 8))','print("提前结束:", replay_coverage(8, 2))','print("空参考:", replay_coverage(0, 0))'],
          notes:['两个形参分别是参考总帧和已按时间配准的帧数。','<= 检查参考为空或无效，保护除法。','None 表示不能比较，return 终止调用。','除法给无量纲比值，1.0 表示参考帧都有对齐记录。正式任务需核对提前结束、误差与摔倒。'],
          callNotes:['8/8=1.0，print 输出标签和结果。','只有 2 帧对齐，2/8=0.25。','参考为空，输出 None。'],
          description:'比较完整和提前结束。正式验收会给不同长度与对齐值，并验证报告误差是否掩盖跌倒。',
          expected:'依次为 1.0、0.25、None。'
        }
      }
    ]
  },
  'robocup-minipi': {
    lesson: 'minipi-soccer-calibration', title: '从球的接地点得到机器人地面坐标',
    steps: ['用已去畸变的接地点像素复算地面坐标。', '只改横向像素，验证身体向左为正。', '换矩阵独立验收，再把有效坐标传给下一关的策略。'],
    practice: {
      source: 'def project_sample(u, v):\n    w = v - 120\n    if abs(w) <= 0.000001:\n        return None\n    return [120 / w, (80 - 0.25 * u) / w]',
      calls: ['print("正前方:", project_sample(320, 420))', 'print("前方偏右:", project_sample(440, 420))', 'print("分母为零:", project_sample(320, 120))'],
      notes: ['def 定义 project_sample。u 从图像左向右增大，v 从图像上向下增大，单位像素。冒号后的缩进属于函数体。', '本课堂矩阵的第三行是 [0, 1, -120]，代入像素即得到 v − 120。', 'abs 取分母的绝对值。<= 将零和极小量纳入保护分支。', 'None 表示投影失效，return 结束本次调用，跳过除法。', '方括号创建列表。第一项是身体前向 x，第二项 y 指向身体左侧。先算括号中的分子，再分别除以 w，把齐次结果换成平面坐标。'],
      callNotes: ['调用传入 u=320、v=420，w=300。x=0.4 m，y=0。print 输出标签和结果。', '只把 u 改成 440，第二个分子变成 −30，y=−0.10 m，球在身体右侧。', 'v=120 使分母为 0，终端看到 None，不能将这一帧送入对正策略。'],
      description: '先猜 u 从 320 改成 200 后侧向符号，再编辑第一次调用并运行。将 v 改到 120 检查保护分支。',
      expected: '依序得到 [0.4, 0.0]、[0.4, -0.1] 和 None。'
    },
    followUps: [{
      lesson: 'minipi-soccer-ball',
      practice: {
        source: 'def choose_turn(y, tolerance):\n    if abs(y) <= tolerance:\n        return "centered"\n    return "turn_left" if y > 0 else "turn_right"',
        calls: ['print("偏右:", choose_turn(-0.10, 0.06))', 'print("恰好边界:", choose_turn(0.06, 0.06))', 'print("偏左:", choose_turn(0.08, 0.06))'],
        notes: ['def 定义函数。y 是标定关输出的侧向米数，tolerance 是米制容差，设为非负。', 'abs 求侧向偏差大小。<= 允许恰好达到边界。', 'return 结束当前调用，centered 表示不需要转向修正。', 'Python 的 A if 条件 else B 在条件成立时取 A，否则取 B。y 为正才请求向左转。'],
        callNotes: ['负侧向米数且绝对值大于容差，所以向右转。', '由等号边界触发 centered。把 <= 改成 <，比较该行输出。', '偏差为正且超过容差。print 将这次返回值显示为 turn_left。'],
        description: '比较左右和恰好对正三种输入。正式题另外检查裁判、站姿、缺失和过期观测。',
        expected: '依序输出 turn_right、centered 和 turn_left。'
      }
    }]
  },
  'robocup-ssl': {
    lesson: 'ssl-ball-freshness', title: '让接近请求只使用新观测',
    steps: ['读一组捕获时间与处理时间，换算出球观测年龄。', '比较正常、球消失和裁判暂停三类输入。', '在独立提交里补上时间戳倒序和年龄上限检查。'],
    practice: {
      source: 'def approach(running, seen):\n    if not running:\n        return "stop_referee"\n    if not seen:\n        return "stop_missing"\n    return "approach"',
      calls: ['print("继续:", approach(True, True))', 'print("丢球:", approach(True, False))', 'print("裁判暂停:", approach(False, True))'],
      notes: ['def 定义 approach 函数。running 表示裁判允许正常比赛，seen 表示收到有效球观测，二者都是布尔值。冒号之后是缩进的函数体。', 'not 反转布尔值。裁判状态先于球观测判断。', 'return 结束当前调用，返回停止原因字符串。', '比赛允许后才检查是否缺少球观测。', '引号里的 stop_missing 是课堂约定的丢失观测状态。', '缩进退回函数体列。前两种情况均未触发时，返回 approach，让上层准备接近。'],
      callNotes: ['两个实参都是 True，print 将标签和返回值写到终端。', '只将第二个实参改为 False，观察丢球状态。', '球观测有效，裁判暂停仍优先停止。'],
      description: '先预测三次输出。把最后一个 seen 改为 False，核对停止原因是否变化。',
      expected: '依序返回 approach、stop_missing、stop_referee。'
    },
    followUps: [
      {
        "lesson": "ssl-referee-gate",
        "practice": {
          "source": "def accept(previous, candidate):\n    if previous is None or candidate[0] > previous[0]:\n        return candidate\n    return previous",
          "calls": [
            "print(\"旧包晚到\", accept((8, 100, \"FORCE_START\"), (7, 103, \"STOP\")))",
            "print(\"新指令\", accept((8, 100, \"FORCE_START\"), (9, 103, \"STOP\")))",
            "print(\"首包\", accept(None, (0, 50, \"HALT\")))"
          ],
          "notes": [
            "def 定义 accept。previous 是已经接受的指令，candidate 是刚收到的包。元组依次为编号、发送毫秒和指令名。",
            "is None 检查是否没有上一笔记录。or 短路，首包无需访问 previous[0]。两者都存在时，用下标 0 取编号比较。",
            "return candidate 返回新指令。缩进表示只有满足首包或更大编号才走此行。",
            "前面的条件未满足时，保持并返回之前的指令。正式题会在本行前另加同号包处理。"
          ],
          "callNotes": [
            "print 输出标签和实收元组。7 小于 8，发送时刻即使是 103 也保留上一包。",
            "把新包编号改到 9，接收后保留它。把 9 改为 8，预测简化函数的结果。",
            "None 表明没有上一条记录，编号 0 仍可成为合法第一包。"
          ],
          "description": "在站内观察编号 7、8、9 带来的不同，随后在正式任务加入同号时效、冲突和裁判指令。",
          "expected": "依次保留 8 号 FORCE_START、接受 9 号 STOP、接受首包 0 号 HALT。"
        }
      }
    ]
  },
  raicom: {
    lesson: 'raicom-scene', title: '写出目标丢失后的回退逻辑',
    steps: ['画出读取目标、执行短动作、确认到位及停止四个状态。', '先用一条正常输入走通流程，再回放目标丢失和超时两条输入。', '记录三条输入的状态序列和停止原因，确认异常输入不会继续移动。'],
    practice: {
      source: 'def next_action(visible, elapsed_s, limit_s):\n    if elapsed_s >= limit_s:\n        return "stop_timeout"\n    if not visible:\n        return "stop_no_target"\n    return "one_short_motion"',
      calls: ['print("正常:", next_action(True, 0.3, 1.0))', 'print("目标丢失:", next_action(False, 0.3, 1.0))', 'print("刚好超时:", next_action(True, 1.0, 1.0))'],
      notes: [
        'def 声明函数，冒号后的缩进部分要等调用时才运行。visible 是是否还看到目标的布尔值；elapsed_s 与 limit_s 分别是已用时间和时限，单位都是秒。',
        '>= 同时包含大于和等于。先查时限，能确定两个异常同时发生时应走哪个分支。',
        '再缩进一级，表示只有到时限才返回 stop_timeout。return 结束当次调用。引号里的值是动作状态字符串。',
        'not 对布尔值取反。没有超时且 visible 为 False 时进入下一行。',
        '返回 stop_no_target，提示上层停止处理丢失目标的这次动作请求。',
        '缩进退回一级，此时前两项均未触发。返回 one_short_motion 表示可以请求一次短动作。'
      ],
      callNotes: ['print 将标签和调用返回值写到一行。True 表示可见，0.3 秒小于 1.0 秒，所以请求短动作。', '仅把第一个参数换成 False，时间保持不变；结果变成 stop_no_target。', '参数中的两个 1.0 相等，因此首先命中时限。把 >= 改为 > 后观察此行是否变成请求动作。'],
      description: '运行三个状态样例。把 >= 改成 >，重跑恰好超时的样例，从输出判断是否还会请求动作。',
      expected: '依次为 one_short_motion、stop_no_target 和 stop_timeout。'
    }
  },
  penalty: {
    lesson: 'penalty-prepare', title: '用图片坐标实现找球与对正判断',
    steps: ['用样图取球心横坐标，计算球心减画面中心的偏差。', '用左偏、居中、右偏及未检测到球四类输入，分别记录应采取的动作。', '保存输入、偏差和动作表，单独复查未检测到球时的停止或等待分支。'],
    practice: {
      source: 'def align(ball_x, width, tolerance):\n    if ball_x is None:\n        return None, "wait"\n    offset = ball_x - width / 2\n    if abs(offset) <= tolerance:\n        return offset, "aligned"\n    return offset, "left" if offset < 0 else "right"',
      calls: ['for x in (110, 160, 210, None):', '    print(x, "->", align(x, 320, 8))'],
      notes: [
        '定义 align。ball_x 是球心横坐标，width 是图像宽度，tolerance 是允许的对正误差，均用像素。此样例约定中线为 width / 2。',
        'None 表示无球心。is None 检查值是否就是缺失标记，检查放在减法之前。',
        '逗号将两个返回值组成一组。缺失时给出 None 和 wait，让调用者等待下一帧。',
        '先算中线，再用球心减它。宽 320 时中线为 160，球在 110 时偏差为 −50。',
        'abs(offset) 去掉偏差符号。<= 把恰好等于容差的结果也算作对正。',
        '把原来的带符号偏差和 aligned 一起返回，方便后面追溯计算。',
        '偏差仍超出容差时，行内 if 根据负号选 left，其余返回 right，同时保留数值。'
      ],
      callNotes: ['for 依次把四个值赋给 x，前三项是左、中、右的示例，None 是缺失。', '此行缩进后每个 x 都执行一次，用同一宽度 320 和容差 8 调用 align，再把输入、箭头和返回值打印出来。替换或增加 168、169 对照边界。'],
      description: '将样图上得到的球心填入公开调用。再试 168 和 169，对照 8 像素容差的内外两侧。',
      expected: '球心为 110、160、210 时偏差分别为 −50、0、50 像素。未检出用 None 表示，返回 wait。'
    }
  },
  slalom: {
    lesson: 'slalom-prepare', title: '先测一个桩的检测与转向',
    steps: ['画出起点、单桩、目标路径和允许的安全区。', '保持视角和桩位固定，回放正常可见及遮挡条件，记录何时检测和请求转向。', '保存检测时刻、转向请求时刻及异常时的停车条件，复跑后再考虑多桩。'],
    practice: {
      source: 'def turn_request(visible, detected_ms, request_ms, limit_ms):\n    if not visible:\n        return "stop_no_detection"\n    delay_ms = request_ms - detected_ms\n    if delay_ms < 0:\n        return "invalid_timestamps"\n    return "turn" if delay_ms <= limit_ms else "stop_late"',
      calls: ['print("及时:", turn_request(True, 100, 200, 100))', 'print("超时:", turn_request(True, 100, 201, 100))', 'print("遮挡:", turn_request(False, None, None, 100))', 'print("时序反了:", turn_request(True, 200, 100, 100))'],
      notes: [
        'visible 是桩是否可见，detected_ms、request_ms 是同一次回放中的检测和请求时间，limit_ms 是允许等待多久，三个时间量都用毫秒。',
        '用 not 判断当前没有检测证据，分支在时间相减之前。',
        '返回 stop_no_detection 后退出本次调用，因此 None 时间值不会参与减法。',
        '以请求时刻减去检测时刻，把带符号的结果保存为 delay_ms。',
        '小于 0 表示记录中请求发生得比检测更早。',
        '告诉上层先修复记录或检查时钟，当前输入无法判断能否转向。',
        '行内 if 用 <= 比较延迟和时限；相等仍返回 turn，只有大于时才返回 stop_late。'
      ],
      callNotes: ['200 − 100 = 100 ms，刚好等于第四个参数，所以 print 输出 turn。', '只把请求时刻后移 1 ms，延迟变成 101 ms。输出 stop_late。', 'False 进入遮挡分支，两个 None 表示未取得时间，实际输出 stop_no_detection。', '100 − 200 = −100 ms，输出 invalid_timestamps。交换中间两个时间参数再试。'],
      description: '用离线时间记录区分及时、延迟、目标遮挡和时间顺序错误。只改转向请求时刻，观察哪一条输出改变。',
      expected: '依次为 turn、stop_late、stop_no_detection 和 invalid_timestamps。100 ms 是课堂样例。'
    }
  },
  sprint: {
    lesson: 'sprint-prepare', title: '用原始帧时间核对一次跑道计时',
    steps: ['用课程动画或许可录像标记同一参考点经过起线和终线的帧。', '记录对应时间，计算终点减起点，另记停车证据。', '保留原始输入、所用帧和计算过程，让队友独立复算。'],
    practice: {
      source: 'def elapsed_seconds(start_ms, finish_ms):\n    if finish_ms < start_ms:\n        raise ValueError("终点时间早于起点")\n    return (finish_ms - start_ms) / 1000',
      calls: ['print("时长:", elapsed_seconds(120, 710))', 'print("同一帧:", elapsed_seconds(120, 120))'],
      notes: [
        '定义 elapsed_seconds。start_ms、finish_ms 是同一段回放起终帧的时间戳，单位毫秒。',
        '< 只在终点早于起点时为真。相等可计算出 0。',
        'raise 抛出 ValueError，双引号里的文本指明输入值的时序错误；本次调用立即结束。',
        '先计算括号里的差，再除以 1000，因为 1000 毫秒等于 1 秒。/ 会得到可含小数的数值。'
      ],
      callNotes: ['先调用函数，(710 − 120) / 1000 得到 0.59，再由 print 输出标签和结果。把 120 和 710 互换来定位 ValueError，随后恢复。', '两次观察时间相同，差为 0。即使输出写作 0.0，单位仍是秒。'],
      description: '输入所选两帧的时间戳。先核对单位，再交换起终点，观察程序报错并恢复。',
      expected: '基线为 0.59 秒，同一帧为 0 秒。起终点反了会报告错误。'
    }
  },
  embodied: {
    lesson: 'embodied-task', title: '让一项感知结果触发动作或回退',
    steps: ['选识别标记、沿线或避障中的一项，写出输入和动作接口。', '准备正常、检测缺失和执行超时三类输入，先在图片或离线话题回放。', '保存三次的状态与输出，核对异常输入触发停止或复位。'],
    practice: {
      source: 'def react(detected, elapsed_s, limit_s):\n    if elapsed_s >= limit_s:\n        return "reset"\n    if not detected:\n        return "stop"\n    return "request_action"',
      calls: ['print("识别成功:", react(True, 0.3, 1.0))', 'print("缺失:", react(False, 0.3, 1.0))', 'print("超时:", react(True, 1.0, 1.0))', 'print("缺失且超时:", react(False, 1.0, 1.0))'],
      notes: [
        '定义 react，detected 是感知模块是否给出有效标记，elapsed_s 是已用秒数，limit_s 是课堂设置的秒数上限。',
        '优先检查时限；>= 把恰好到时也纳入复位。',
        '返回 reset 后调用结束，即使 detected 是 False 也不会继续向下执行。',
        '只有尚未超时才会检查 not detected，即是否缺少有效标记。',
        '感知缺失时返回 stop，由调用方决定怎样处理停止请求。',
        '缩进退回函数体层级。前两个条件都未触发时，返回 request_action。'
      ],
      callNotes: ['True，且 0.3 小于 1.0，print 拿到 request_action 字符串。', '保持两项时间数据，只把 detected 换成 False，输出 stop。', '当前时间与时限相等，哪怕有检测也先返回 reset。', '两类异常同时出现仍返回 reset。试把两个 if 代码块换序，再观察这行的差异。'],
      description: '先运行三类输入，再核对感知缺失和超时同时发生时的判断顺序。改变布尔值或时间，复跑并记录输出。',
      expected: '依次为 request_action、stop、reset、reset。'
    }
  }
};

export function competitionPracticeFor(trackId, lessonId) {
  if (!Object.hasOwn(competitionFirstTasks, trackId)) return undefined;
  const track = competitionFirstTasks[trackId];
  if (track.lesson === lessonId) return track.practice;
  return track.followUps?.find(item => item.lesson === lessonId)?.practice;
}

import { competitionPracticeVersion, competitionTask } from '../public/competition-assessment.js';

const variants = {
  'tonypi-dance-beats': [
    ['下一拍边界不能写成最后占用拍',[[50,470,850,1200],2,1,300,30],{status:'fit',trigger_ms:440,finish_ms:770,slack_ms:80},'第 2 拍开始的一拍窗口结束于第 3 拍。'],
    ['重复拍点无效',[[0,450,450,900],1,2,300,50],{status:'invalid',trigger_ms:null,finish_ms:null,slack_ms:null},'先检查时间戳严格递增。'],
    ['零号拍不能变成负索引',[[0,500],0,1,200,0],{status:'invalid',trigger_ms:null,finish_ms:null,slack_ms:null},'0 不是有效拍号。'],
    ['负提前量无效',[[0,500],1,1,200,-30],{status:'invalid',trigger_ms:null,finish_ms:null,slack_ms:null},'提前量为非负毫秒。'],
    ['首拍夹紧后仍可容纳',[[10,400,800],1,1,265,25],{status:'fit',trigger_ms:0,finish_ms:290,slack_ms:110},'从 0 ms 发送，链路延迟 25 ms 后才开始。']
  ],
  'tonypi-dance-cues': [
    ['优先保护正在执行的动作',['voice',null,null,true,{},0.6,80],{status:'busy',action:null},'占用优先于无事件。'],
    ['非法环节',['music',null,null,true,{},0.6,80],{status:'invalid_mode',action:null},'函数只管理语音或视觉，先检查 mode。'],
    ['空闲但没有新事件',['voice',null,null,false,{},0.6,80],{status:'missing',action:null},'空输入直接返回，无需访问字段。'],
    ['未来时间与低置信同时出现',['vision',{source:'vision',event_id:'v3',label:'salute',confidence:0.5,age_ms:-1},null,false,{salute:'pose'},0.6,80],{status:'stale',action:null},'先排查时间基准，再看置信度。'],
    ['旧缓存置信度很高',['voice',{source:'voice',event_id:'a3',label:'salute',confidence:1,age_ms:81},null,false,{salute:'pose'},0.6,80],{status:'stale',action:null},'年龄达到上限加 1 ms 时停止。'],
    ['新鲜但不够可信',['vision',{source:'vision',event_id:'v4',label:'salute',confidence:0.59,age_ms:20},null,false,{salute:'pose'},0.6,80],{status:'low_confidence',action:null},'按置信度门槛检查。'],
    ['未知标签不能直传执行器',['voice',{source:'voice',event_id:'a5',label:'unlisted',confidence:1,age_ms:10},null,false,{salute:'pose'},0.6,80],{status:'unknown',action:null},'只映射本环节允许的标签。'],
    ['同标签的新事件可以受理',['voice',{source:'voice',event_id:'a7',label:'salute',confidence:0.9,age_ms:25},'a6',false,{salute:'pose'},0.6,80],{status:'accepted',action:'pose'},'编号更新即新事件，仍需通过其他条件。']
  ],
  'minipi-dance-clip': [
    ['索引超出列表', [[0,0.5],0,3,25,1,0], {count:0,span_s:null,first_rad:null,last_rad:null}, '检查结束索引是否大于列表长度。'],
    ['起始索引不能是小数', [[0,0.5,1],0.5,3,25,1,0], {count:0,span_s:null,first_rad:null,last_rad:null}, '先检查索引类型，避免 Python 切片或索引时报错。'],
    ['源帧率无效', [[0,0.5,1],0,2,0,1,0], {count:0,span_s:null,first_rad:null,last_rad:null}, '先检查帧率再计算时间。'],
    ['固定为两个间隔并保留最后一项', [[0.75,0.5,0.25,0],1,4,50,1,0.125], {count:3,span_s:0.04,first_rad:0.625,last_rad:0.125}, '右边界等于列表长度有效，最后保留 end − 1。'],
    ['拒绝把方向当缩放', [[0,0.5],0,2,30,2,0], {count:0,span_s:null,first_rad:null,last_rad:null}, '方向值仅允许 +1 和 −1。']
  ],
  'minipi-dance-train': [
    ['负误差用绝对值', [0.25,0.5,-0.5,-0.125,-0.25,false,0.5,1], {target_rad:0,reward:0.734375,ending:'running'}, '先取误差绝对值。平滑惩罚使用无量纲动作的差。'],
    ['时限前无跌倒', [0.3,0.2,0.5,0,0.5,false,1.99,2], {target_rad:0.4,reward:1,ending:'running'}, '只要尚小于时限且没有跌倒，回合继续。'],
    ['提前跌倒也要记终止', [0,0.5,-0.5,0.5,0.5,true,0.2,2], {target_rad:-0.25,reward:-0.25,ending:'fall'}, '跌倒的终止不依赖时限。误差等于 0.5 使跟踪分数为零。']
  ],
  'minipi-dance-replay': [
    ['高误差全覆盖', [[0.25,0.75,1.25],[0,0.5,1.5],false,0.125], {coverage:1,mae_rad:0.25,status:'high_error'}, '每个对应帧的绝对误差为 0.25，超过上限。'],
    ['参考为空', [[],[],false,0.125], {coverage:null,mae_rad:null,status:'invalid'}, '在计算覆盖率之前拒绝空参考。'],
    ['实测时间超出参考长度', [[0],[0,1],false,0.125], {coverage:null,mae_rad:null,status:'invalid'}, '只有对齐的参考前缀才可比较。'],
    ['覆盖不足而未跌倒', [[0,1,2],[0,1.25],false,0.125], {coverage:2/3,mae_rad:0.125,status:'incomplete'}, '平均误差只除以实测帧数，覆盖率则除以参考帧数。'],
    ['误差上限为负', [[0],[0],false,-0.1], {coverage:null,mae_rad:null,status:'invalid'}, '上限定义为非负的角度误差。']
  ],
  'minipi-soccer-calibration': [
    ['右侧过小的分母', [8, 12, [[1, 0, 0], [0, 1, 0], [0, 0, 0.0000005]]], {x_m:null, y_m:null}, '绝对值很小的正分母也应拒绝。'],
    ['保留分母的符号', [8, 12, [[-2, -0.5, -6], [1, -0.5, -4], [-0.125, -0.25, -4]]], {x_m:3.5, y_m:0.25}, '只在检查极小时使用绝对值。实际做除法时保留 w 的符号。'],
    ['不同矩阵与原点偏移', [10, 16, [[0.5, 0, -1], [0, -0.5, 12], [0, 0.125, 2]]], {x_m:1, y_m:1}, '检查 h 的行访问，第一行对应前向分子，第二行对应侧向分子。']
  ],
  'minipi-soccer-ball': [
    ['站姿检查先于观测', [true, false, {x_m:0.3,y_m:0,confidence:0.95,age_ms:0}, 0.5, 80], 'stop_unstable', '站姿不稳时不要发出移动请求。'],
    ['缺少当前球观测', [true, true, null, 0.5, 80], 'stop_missing', '对 None 单独判断，再读取字典字段。'],
    ['负年龄提示时钟错位', [true, true, {x_m:0.3,y_m:0,confidence:0.9,age_ms:-1}, 0.5, 80], 'stop_clock', '排除负年龄后才能比较最大年龄。'],
    ['置信度刚好不足', [true, true, {x_m:0.3,y_m:0,confidence:0.49,age_ms:50}, 0.5, 80], 'stop_low_confidence', '低置信度应先于踢球准备判断。'],
    ['球被错误投影到身体后方', [true, true, {x_m:-0.3,y_m:0.1,confidence:0.9,age_ms:40}, 0.5, 80], 'stop_geometry', '非正前向坐标不可用于本练习的前视策略。'],
    ['投影退化后收到空坐标', [true, true, {x_m:null,y_m:null,confidence:0.9,age_ms:40}, 0.5, 80], 'stop_geometry', '标定关的 None 坐标无需计算或转向，返回投影位置无效。'],
    ['过近时先保持', [true, true, {x_m:0.19,y_m:0.12,confidence:0.9,age_ms:70}, 0.5, 80], 'hold_too_close', '先检查最近距离，再决定是否转向。'],
    ['有效观测下向左对正', [true, true, {x_m:0.7,y_m:0.07,confidence:0.9,age_ms:70}, 0.5, 80], 'turn_left', '侧向绝对值超标时先转向。'],
    ['远球且侧向恰好对齐', [true, true, {x_m:0.46,y_m:-0.06,confidence:0.9,age_ms:70}, 0.5, 80], 'approach', '负侧容差边界允许，前向距离超过准备区。']
  ],
  "ssl-referee-gate": [
    [
      "缺少裁判包",
      [
        [],
        150,
        10
      ],
      "hold_missing",
      "没有输入时直接关闭。"
    ],
    [
      "较新同号包刷新发送时间",
      [
        [
          [
            4,
            100,
            "FORCE_START"
          ],
          [
            4,
            110,
            "FORCE_START"
          ]
        ],
        120,
        10
      ],
      "open_play",
      "同指令发送更新，年龄为 10 ms。"
    ],
    [
      "完全重复不能刷新",
      [
        [
          [
            4,
            100,
            "FORCE_START"
          ],
          [
            4,
            100,
            "FORCE_START"
          ]
        ],
        111,
        10
      ],
      "hold_stale",
      "等待真正发送时间更新的包。"
    ],
    [
      "同号旧时刻不能倒退",
      [
        [
          [
            4,
            109,
            "FORCE_START"
          ],
          [
            4,
            100,
            "FORCE_START"
          ]
        ],
        113,
        10
      ],
      "open_play",
      "仍保留 109 ms。"
    ],
    [
      "新编号解除冲突",
      [
        [
          [
            4,
            100,
            "STOP"
          ],
          [
            4,
            101,
            "FORCE_START"
          ],
          [
            5,
            102,
            "HALT"
          ]
        ],
        110,
        10
      ],
      "hold_halt",
      "新编号接受 HALT，覆盖前一编号的冲突。"
    ],
    [
      "同类同号重发不能清除冲突",
      [
        [
          [
            4,
            100,
            "STOP"
          ],
          [
            4,
            101,
            "FORCE_START"
          ],
          [
            4,
            105,
            "STOP"
          ]
        ],
        110,
        10
      ],
      "hold_conflict",
      "新编号才能清除冲突。"
    ],
    [
      "包时钟在未来",
      [
        [
          [
            4,
            120,
            "FORCE_START"
          ]
        ],
        119,
        10
      ],
      "hold_clock",
      "负年龄时检查时钟来源。"
    ],
    [
      "新编号的 STOP 关闭策略",
      [
        [
          [
            4,
            109,
            "FORCE_START"
          ],
          [
            5,
            112,
            "STOP"
          ]
        ],
        113,
        10
      ],
      "hold_stop",
      "处理更新指令。"
    ],
    [
      "黄方准备开球",
      [
        [
          [
            4,
            109,
            "PREPARE_KICKOFF_YELLOW"
          ]
        ],
        113,
        10
      ],
      "hold_prepare",
      "与蓝方准备状态一样保持关闭。"
    ],
    [
      "其他裁判指令",
      [
        [
          [
            1,
            109,
            "BALL_PLACEMENT_BLUE"
          ]
        ],
        113,
        10
      ],
      "hold_other",
      "保持关闭并交专门策略处理。"
    ]
  ],
  'ssl-ball-freshness': [
    ['可用的零时间戳', [true, 0, 20, 50], 'approach', '数值 0 是有效时间戳。用 is None 判断丢失。'],
    ['缺少球观测', [true, null, 20, 50], 'stop_missing', '先检查是否缺少观测，再计算时间差。'],
    ['采集时间在未来', [true, 41, 40, 50], 'invalid_clock', '检查负的时间差和时钟基准。']
  ],
  'raicom-scene': [
    ['先判断超时', [true, 2.25, 2, 0.1], 'stop_timeout', '已用时间超过总时限，先返回超时状态。'],
    ['有时间但目标丢失', [false, 0.25, 2, 2], 'stop_no_target', '先处理目标丢失，再计算动作能否完成。'],
    ['充足时间内仍可请求动作', [true, 0.25, 2, 0.75], 'one_short_motion', '剩余时间充足时应发出一次短动作请求。']
  ],
  'penalty-prepare': [
    ['高置信度但球心缺失', [null, 211, 2, 0.96, 0.7], {offset_px:null, state:'wait'}, '先处理缺失球心，再进行减法。'],
    ['奇数宽度与左偏', [96, 211, 2, 0.71, 0.7], {offset_px:-9.5, state:'left'}, '图像宽度为奇数时保留中线的小数。'],
    ['画面左端的球心', [0, 80, 8, 0.9, 0.5], {offset_px:-40, state:'left'}, '0 是有效横坐标。用 is None 单独判断缺失。'],
    ['左侧容差外第一个像素', [25, 64, 6, 0.5, 0.5], {offset_px:-7, state:'left'}, '绝对偏差超出容差时仍要判断方向。']
  ],
  'slalom-prepare': [
    ['先判断阻挡', [false, null, null, 50, true], 'stop_blocked', '阻挡优先于缺少检测。'],
    ['请求时间倒置', [true, 355, 350, 20, false], 'invalid_timestamps', '先判断时间差的符号。'],
    ['延迟比时限多 1 ms', [true, 80, 121, 40, false], 'stop_late', '刚超出时限也需要停止转向。']
  ],
  'sprint-prepare': [
    ['时间窗口外的跨线记录', [55, 1256, 1200], null, '超过录像允许的最大时间间隔时返回 None。'],
    ['同一帧', [540, 540, 0], 0, '零时长仍是一个有效数值。'],
    ['非整秒的有效计时', [623, 1726, 1900], 1.103, '先取时间戳之差，再从毫秒换算成秒。']
  ],
  'embodied-task': [
    ['回执与超时同时出现', [false, 2.25, 1.5, true], 'reset', '先核对时限，再处理完成与丢失。'],
    ['可见且回执有效', [true, 0.8, 1.5, true], 'finish', '完成回执有效时结束本次动作。'],
    ['没有检测也没有完成回执', [false, 0.8, 2, false], 'stop', '动作尚未结束且丢失目标时先停止。']
  ]
};

export const competitionExercises = Object.fromEntries(Object.entries(variants).map(([id, privateCases]) => {
  const task = competitionTask(id);
  const cases = [...task.cases, ...privateCases];
  const recordResult = ['penalty-prepare','minipi-soccer-calibration','tonypi-dance-beats','tonypi-dance-cues'].includes(id) ||
    id.startsWith('minipi-dance-');
  const numeric = id === 'sprint-prepare' || recordResult;
  return [id, {
    name: task.name,
    cases: cases.map(([,args]) => args),
    titles: cases.map(([label]) => label),
    hints: cases.map(([, , ,hint]) => hint || '请对照公开调用和该输入对应的返回值。'),
    expected: (_, index) => cases[index][2],
    ...(numeric ? {absoluteErrorBelow:1e-8} : {}),
    ...(recordResult ? {recordResult:true} : {}),
    ...(id === 'sprint-prepare' ? {returnHint:'请用 return 返回数字或 None。'} : {}),
    replayCount: task.cases.length,
    pass: '赛道编程的公开与额外用例均通过。',
    fail: '赛道编程还有用例待修正。请结合逐项反馈复查条件、单位和返回值。'
  }];
}));

export const hasCompetitionPractice = lesson => lesson.competitionPracticeVersion === competitionPracticeVersion &&
  Object.hasOwn(competitionExercises, lesson.id);

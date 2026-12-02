import { createHash } from 'node:crypto';
import { assessmentVersion } from './grade.mjs';
import { evidenceBankQuestions } from '../public/evidence-practice.js';
import { safetyBankQuestions } from '../public/safety-practice.js';
import { decisionBankQuestions } from '../public/robot-control-practice.js';
import { tonyPiEditedTable, tonyPiStarterTable } from '../public/tonypi-action-practice.js';
import { firstProgramBankQuestions } from '../public/first-program-practice.js';
import { motionPlanBankQuestion } from '../public/python-plan-practice.js';
import { devicePracticeTask } from '../public/device-lesson-assessment.js';
import { sixlegStarterObservation } from '../public/sixleg-support-practice.js';
import { competitionStarter, competitionStarterNote, competitionTask } from '../public/competition-assessment.js';
import { hasCompetitionPractice } from './competition-python.mjs';

export const coreExamLessonOrder = [
  'rookie-first', 'safety', 'linux', 'ssh', 'vpn', 'python', 'python-function', 'rookie-python-travel',
  'git', 'docker', 'ros', 'rookie-message', 'vision-hsv', 'vision-line', 'vision-yolo', 'ai-tools',
  'project-repro', 'rookie-route', 'rookie-vision-record', 'rookie-reproduce', 'rookie-decision',
  'rosman-actions', 'tonypi-actions', 'sixleg-walk', 'minipi-motion'
];

const blank = (key,prompt,...accepted) => ({key,type:'blank',prompt,accepted});
const written = (key,prompt,reference) => ({key,type:'text',prompt,reference});
const programming = (key,prompt,language,starter='',reference) => ({key,type:'code',prompt,language,starter,reference});
const gaitSetup = 'walking_param = gait_manager.get_gait_param()';
const gaitFinish = 'gait_manager.disable()\nmotion_manager.run_action("stand")';
const miniPlanStarter = 'run_plan([\n    # 在这里添加动作段\n], mode="lesson")';
const gaitGuide = '第 1 行调用步态管理器的 get_gait_param()，等号把读回的字典交给 walking_param。后续调用可引用变量。课程说明拆解 set_step 的周期、双脚支撑时间、横摆、步幅、转角、摆臂和步数。';
const frameGuide = '第 1–2 行用 JSON 对象的 rows 字段打开帧列表。第 3–5 行各是一帧，前两项为序号、时长（ms），其余 18 项从 Servo1 顺次到 Servo18。逗号分隔字段或帧。最后两行依次关闭列表和对象。刻度按本样例约定。';
const planGuide = '第 1 行调用已在模拟台准备好的 run_plan，并打开动作列表。第 2 行是注释，应在列表内写动作段。每段用圆括号和逗号依次写前向速度（m/s）、偏航角速度（rad/s）、持续时间（s）。最后一行关闭列表，并用 mode 选择练习发布。';
const newTonyRows = JSON.parse(tonyPiStarterTable);
newTonyRows.rows[1][1] = 240;
newTonyRows.rows[1][3] = 507;
const rosTerminals = ['A · Master','B · 订阅与测速','C · 发布与查询'];
const practice = {
  'rookie-first': [
    ...firstProgramBankQuestions(),
    blank('terminal-run','把 hello.py 交给 Python 运行的示例 PowerShell 命令是什么？','py -3 hello.py','py -3 .\\hello.py'),
    blank('editor-line','要在 hello.py 中把变量 name 赋为 Ada，写出赋值语句。','name = "Ada"',"name = 'Ada'"),
    blank('list-file','在 PowerShell 中查看当前目录的 hello.py，写出练习卡上的命令。','Get-ChildItem hello.py'),
    written('saved-version','编辑区把名字改成 Ada，原来保存的是 robot team。未保存时运行会显示什么？保存后两行分别是什么？',
      '未保存仍读 robot team，显示 hello, robot team 和 10。保存后显示 hello, Ada 和 3。')
  ],
  linux: [
    written('two-directories','分别在 /home/student 和 /home/student/lab-practice 执行 cat ./result.txt。各得到什么？说明原因。',
      '分别为 parent archive 与 robot ready。./ 从当前工作目录解析。'),
    blank('quoted-path','写出 cat 命令读取当前目录的 bench notes/actions.log。','cat "bench notes/actions.log"',"cat 'bench notes/actions.log'"),
    written('match-lines','哪些行满足以 STOP 后接空格开头？依次是 STOP bumper hit、STOPPED motor armed、NOTE STOP requested、STOP end of run。',
      '第 1 和第 4 行。grep 模式为 ^STOP 后接一个空格。'),
    blank('permissions','仅文件所有者可读写、其他人无权限，八进制权限是多少？','600','0600'),
    written('empty-report','grep 无匹配时退出码是什么？报告脚本的 stops.txt 和 summary.txt 仍要写什么？','grep 退出 1。stops.txt 为空，summary.txt 为 stop_count=0 并以换行结尾。')
  ],
  ssh: [written('remote-evidence','模拟终端里已经登录并重命名了脚本。怎样确认脚本在自己的远端目录，已获得执行权限，而且在 VS Code 中可以找到？',
    '用 pwd 确认个人目录。用 ls -l 检查改名后的脚本有 x 权限。再到远端资源管理器中打开主目录和个人文件夹，确认同名脚本可见。')],
  vpn: [written('three-visits','同一核验页接入前超时，接入后返回 HTTP 200 但正文是登录页，断开后又超时。可确认哪些事实？',
    '同一地址的响应随接入状态改变。200 仅说明收到成功 HTTP 响应，当前没有看到课程正文标记，仍需核对身份或资源授权。')],
  python: [
    motionPlanBankQuestion(),
    written('turn','给出负偏航角速度时，偏航的符号是什么？某段持续 0 s 对位移和偏航有什么贡献？','负；两种贡献都为 0。')
  ],
  'python-function': [
    written('parts','在 def travel(speed, time): return speed * time 和 travel(-0.05, 0.8) 中，指出形参、调用和返回表达式。',
      'speed、time 是形参，travel(-0.05, 0.8) 是调用，speed * time 是返回表达式。'),
    blank('printed','函数只执行 print 而无 return 表达式时，调用者收到什么？','None'),
    blank('signed-value','以 −0.05 m/s 移动 0.8 s，填带方向的位移数值，单位 m。','-0.04','-0.040')
  ],
  'rookie-python-travel': [
    blank('forward','以 0.05 m/s 前行 0.8 s，填位移数值，单位 m。','0.04','0.040'),
    blank('reverse','以 −0.05 m/s 移动 0.8 s，填位移数值，单位 m。','-0.04','-0.040'),
    blank('zero','以 −0.05 m/s 移动 0 s，填位移数值，单位 m。','0','0.0','-0.0')
  ],
  git: [
    written('snapshots','HEAD 为 20 Hz，先暂存 10 Hz，再把工作区改为 5 Hz。提交前和提交后，HEAD、暂存区、工作区各是多少？',
      '提交前 20 / 10 / 5，提交后 10 / 10 / 5。'),
    blank('peer','队友检出了提交 79eac25，差异是从 20 Hz 改为 10 Hz，原工作区是 5 Hz。队友看到的频率是几 Hz？','10','10 Hz'),
    written('clone','练习先暂存 8 Hz，再改工作区为 5 Hz 并提交。写出克隆到队友目录、按该提交检出和核对文件的命令。',
      'git clone . ../peer-lab；cd ../peer-lab；git checkout --detach 提交号；git rev-parse --short HEAD；cat README.md。队友读到 8 Hz。')
  ],
  docker: [
    {key:'oci-identity',type:'choice',prompt:'两份 OCI 归档的标签与平台相同，清单摘要不同。两份归档内容相同吗？',
      options:['内容相同','内容不同'],correct:'内容不同',reference:'索引引用的清单摘要不同。可继续核对配置、压缩层、DiffID 与层内正文。'},
    written('diffid','同标签同平台的两份 OCI 归档里，压缩层摘要和 DiffID 分别由哪些字节得到？','分别对应压缩 blob 和同一层解压后的 tar 字节。'),
    written('lifecycle','程序以退出码 0 结束，docker ps 为空。用什么命令还可找到保留的容器？使用 --rm 时还会保留吗？','docker ps -a；--rm 会清理容器。')
  ],
  ros: [
    written('windows','ROS 1 三终端练习中，A、B、C 分别承担什么角色？Linux 中观察频率用什么命令？',
      'A 启动 Master，B 独立订阅，C 发布；rostopic hz 话题。'),
    written('faults','Master 端口、话题名称、Twist 类型任一不一致时，该从哪些输出分别定位？',
      '先用 Master 状态及 URI 查端口，再用 rostopic list/info 查话题及注册类型，最后用 echo 查实际可解码消息。'),
    ...[
      ['master-port','A 在 11371 启动。B 使用正确端口订阅，C 把 Master 端口误设为 11372 后执行发布。哪个操作窗口会先报 Master 连接错误？', 2],
      ['topic-mismatch','三个窗口均连到同一个 Master。B 等待 /minipi_lab/cmd_vel，C 向 /minipi_lab/other 发布 Twist。哪个窗口会显示仍在等待匹配的 Twist？', 1],
      ['type-mismatch','三个窗口均连到同一个 Master。B 等待 /minipi_lab/cmd_vel 的 Twist，C 向同一话题发布 std_msgs/String。哪个窗口会显示仍在等待匹配的 Twist？', 1]
    ].map(([key,prompt,answer]) => ({key,type:'choice',prompt,options:rosTerminals,correct:rosTerminals[answer]})),
    blank('period','发布周期从 0.10 s 增到 0.20 s，稳定频率约变成几 Hz？','5','5 Hz')
  ],
  'rookie-message': [
    written('stop-logs','显式停车和发布者消失均可能看到最终归零。如何用接收日志区分？','显式停车有收到的全零 Twist；发布者消失只有停收后的超时归零。'),
    blank('right-turn-sign','继续发布时，原始角速度为负，转换为 rad/s 后符号是什么？','负','负号')
  ],
  'vision-hsv': [{
    key:'single-window',type:'choice',prompt:'初始阈值下，只保留低 H 窗 [0,10] 会漏掉什么？',
    options:['暗边 H=176','亮面 H=3','两者都不会漏'],correct:'暗边 H=176'
  }],
  'vision-line': [{
    key:'roi',type:'choice',prompt:'两条等亮白线干扰拟合，需要只保留目标线，先改什么？',options:['选区','亮度下限'],correct:'选区'
  },{
    key:'threshold',type:'choice',prompt:'选区中只有一条偏暗白线，因原阈值过高未选中，先改什么？',options:['选区','亮度下限'],correct:'亮度下限'
  },{
    key:'missing',type:'choice',prompt:'选区缩小后得到 0 个白线点，怎样记录方向？',options:['方向缺失','正常的 0°'],correct:'方向缺失'
  }],
  'vision-yolo': [
    written('cross-class','两个框置信度同为 0.82，与已保留框完全重叠。其中 B 同类，C 不同类，IoU 阈值 0.50。如何分别处理？',
      'B 因同类重叠受抑制，C 不会因跨类别重叠被抑制。'),
    written('trace','双目标样图默认 4 个候选、2 个保留。仅设置 IoU 为 1 或仅把置信度提升到 0.99，候选及保留各是多少？',
      'IoU 为 1 时 4 / 4。置信度 0.99 时 0 / 0。')
  ],
  'ai-tools': [
    written('report','基线失败 dark_ball、glare；候选失败 white_line、glare。写出修复、回归及仍失败的用例，并判断可否接受。',
      '修复 dark_ball；回归 white_line；仍失败 glare；继续排查。')
  ],
  'project-repro': [written('independent-replay','首次运行记录及原仓库目录仍在。为什么用原目录重复运行不足以证明队友复跑？写出应交付的版本、输入和输出证据。',
    '原目录可能有本地改动或未记录依赖。第二个检出复核完整提交号、入口和依赖，用同一方向分别运行两个时长，保存命令、输出与复跑结论。')],
  'rookie-route': [
    written('turn','从 (0,4) 朝东出发，执行向前一格、左转、向前一格。按序写出位置与朝向。',
      '(1,4) 朝东 → (1,4) 朝北 → (1,3) 朝北。'),
    blank('wall','从 (0,4) 朝东一次移动 4 格，第一次撞到的障碍坐标是什么？','(2,4)','(2, 4)','2,4'),
    written('targets','只到第三个目标就执行 stop，为什么无法通过？如果按序到齐但不写 stop 呢？','必须按序到齐并在最后目标显式停车。'),
    blank('boundary','从 (0,4) 朝北移动 4 格，最后一个合法坐标是什么？','(0,0)','(0, 0)','0,0')
  ],
  'rookie-vision-record': [
    written('dark-comparison','同一暗光样图，V 下限由 70 改为 45，红球像素数和白线掩膜如何变化？','红球 0 → 1789，白线掩膜不变。'),
    written('vision-evidence','三张图分别是常规、暗光和无球。暗光只调 V 下限后红球出现，白线掩膜不变。无球图球心为 null。解释各项证据和 null 的含义。',
      '原图及固定设置说明仅改暗光的亮度下限，红球掩膜对照支持检测恢复，白线掩膜独立且不变。null 表示没有球心观测，不能当作 (0,0)。')
  ],
  'rookie-reproduce': [written('handoff-check','队友说两次输出不一致。记录只包含第二次命令和截图。至少补哪四项，怎样从新目录核对？',
    '补完整提交和依赖、实际输入、基线命令与输出、唯一改动。新目录检出同一版本，依次复跑，对照对应行和单位。')],
  'rookie-physical': [written('stop-evidence','同一次课堂演练在 400 ms 请求停车，450 ms 收到控制回执。外部画面在 800 和 900 ms 均被遮挡，只剩最后一帧位置。能否确认停稳？还需什么证据？','无法确认。需要停止后连续可见、引用同一参照的外部观测，且持续时间和位置波动符合判据。控制回执只表明控制端返回状态。')],
  'rookie-scrimmage': [written('obstacle-replay','课堂模拟赛用同一控制器完成三轮基线，每轮 9 分。变化轮只在 [3,2] 增加挡板，最后停在 [2,2]，得 1 分。如何复核分数差？如果想验证改路线是否解决问题，应保留哪些量不变？','查变化轮逐步记录，核对尝试进入 [3,2] 时进入遇障停机分支。对照检查点、停车加分及遇障扣分。复跑前后保持同一布局、起点、规则、计时与判据，只改变控制器。')],
  'rosman-actions': [
    {...programming('two-steps','用 GaitManager 的课内 Python 调用原地转 8°、走两步，然后关闭步态并执行 stand。步态向量用 [600, 0.2, 0.04]，摆臂为 0°。','python',
      gaitSetup, [gaitSetup, 'gait_manager.set_step([600, 0.2, 0.04], 0, 0, 8, walking_param, arm_swap=0, step_num=2)', gaitFinish].join('\n')), studyNote:gaitGuide, runtime:'rosman-gait-v1'},
    {...programming('continuous-stop','用 GaitManager 写出连续步态的开始、显式停止、关闭步态和回到 stand 的顺序。沿 x 方向直行，位移幅值为 0.015 m，步态向量用 [600, 0.2, 0.04]，摆臂为 0°。','python',
      gaitSetup, [gaitSetup, 'gait_manager.set_step([600, 0.2, 0.04], 0.015, 0, 0, walking_param, arm_swap=0, step_num=0)',
        'gait_manager.stop()', gaitFinish].join('\n')), studyNote:gaitGuide, runtime:'rosman-gait-v1'},
    {...programming('gait-transition',devicePracticeTask('rosman-actions'),'python',gaitSetup,
      '连续段需 x=0.012、y=0、转角=0、步数=0，随后明确调用 stop()。原地段需 x=y=0，转角 −6°、3 步，两段向量相同且摆臂为 0。最后关闭步态并调用 stand。按有效调用、先后顺序与结束状态评分。'),
      studyNote:gaitGuide,runtime:'rosman-gait-v1'}
  ],
  'tonypi-actions': [
    {...programming('edit-frame','每帧依次是序号、时长（ms）、Servo1 至 Servo18。编辑起步 JSON，只将第二帧时长改为 200 ms、Servo1 改为 505。','json',
      tonyPiStarterTable, tonyPiEditedTable), studyNote:frameGuide, runtime:'tonypi-frames-v1'},
    blank('duration','三帧时长为 300、300、400 ms。只将第二帧改成 200 ms，总时长是多少毫秒？','900','900 ms'),
    {...programming('second-servo',devicePracticeTask('tonypi-actions'),'json',tonyPiStarterTable,
      '第 2 帧序号不变，Time 为 240，Servo2 为 507，Servo1 保持 510。保持首末姿态及其余字段。总时长为 940 ms。\n' + JSON.stringify(newTonyRows)),
      studyNote:frameGuide,runtime:'tonypi-frames-v1'}
  ],
  'sixleg-walk': [
    {...programming('support-observation',devicePracticeTask('sixleg-walk'),'json',sixlegStarterObservation,
      '只将首帧 projection_mm 的第一项改为 -51、第三帧 contacts 中 LM 改为 unknown。三帧分别为明确在外（−6 mm）、落边且处于误差带（0 mm）、遮挡且距离未知。评分核对修改范围、坐标、状态和复算证据。'),
      studyNote:'scope 和 case 分别标记平面模型与样例。feet_mm 的每个脚标对应 [x, y] 毫米，x 左负右正。observation_error_mm 是可比较的误差距离，示例为 4 mm。frames 按递增的 time_ms 排列。每帧给 projection_mm 与 contacts，状态 contact、swing、unknown 依次为已见接触、已见离地、未知。双引号包住键和文本，数组里用逗号分开各项。课后在原关卡复算并比较有符号距离。',
      runtime:'sixleg-support-v1'}
  ],
  'minipi-motion': [
    {...programming('two-segments','用 run_plan 调用实现先以 0.05 m/s 直行 0.4 s，再以 −0.15 rad/s 原地右转 0.4 s。每段参数依次为前向速度、偏航角速度和持续时间。使用 lesson 模式。','python',
      miniPlanStarter, 'run_plan([\n    (0.05, 0.0, 0.4),\n    (0.0, -0.15, 0.4),\n], mode="lesson")'), studyNote:planGuide, runtime:'minipi-plan-v1'},
    written('received-stop','发布端尝试 10 条零速，订阅端中途断开且收到 0 条。能否用发布端日志确认零速已送达？','不能；须从订阅端收到的帧确认。'),
    {...programming('two-segments-left','用 run_plan 提交两段请求。先以 0.04 m/s 直行 0.5 s，再以 +0.12 rad/s 原地左转 0.6 s，使用 lesson 模式。在末尾用一行 Python 注释说明应从哪一侧的日志核对零速送达。','python',miniPlanStarter,
      '检查动作顺序、各段前向和偏航分量、时长、lesson 模式。正常时应查订阅端收到的零速帧，断开时无法据发送端发送尝试确认送达。'),
      studyNote:planGuide,runtime:'minipi-plan-v1'}
  ],
  'minipi-rl': [written('window-basis','用 1.00–4.00 s 的同一时间窗对比三组速度指令，采样周期为 0.02 s。说明起始帧、计入帧数和平均速度与指令速度如何比较。',
    '1.00 s 的帧提供 X 位置基准，统计其后的 150 帧直到 4.00 s。用末帧减基准的位移除以 3 s 得实际平均速度，再与指令速度比较。')],
  'raicom-scene': [written('timeout-boundary','超时条件是已用时间达到 1.0 s。目标仍可见，刚好过去 1.0 s。若把 >= 写成 >，短动作请求会怎样变化？','正确规则此时停止。误写成 > 会漏掉恰好达到时限这一刻，仍发出短动作请求。')],
  'penalty-prepare': [written('alignment-boundary','画面宽 320 px，偏差绝对值不超过 8 px 时对正。球心为 168、169 及未检测到球时，各应输出什么？','168 偏差为 +8 px，对正。169 偏差为 +9 px，位于右侧。未检出没有偏差值，应等待。')],
  'slalom-prepare': [written('turn-boundary','单桩样例允许检测到请求转向的间隔不超过 100 ms。检测于 100 ms，请求分别在 200 ms 和 201 ms 到来，输出怎样变化？没有检测证据时该怎么办？','间隔 100 ms 时允许转向，101 ms 时停止。没有检测证据时停止，并记录检测缺失。')],
  'sprint-prepare': [written('frame-timestamps','录像中同一参考点过起线和终线的时间戳为 120 ms 与 710 ms。用两帧时间戳计算持续时间，说明两条记录顺序写反时应如何处理。','持续时间为 0.59 s。网络或文件读入顺序不能代替事件顺序，终点时间早于起点时报告异常并核对原片。')],
  'embodied-task': [
    written('missing-timeout','一段练习规定检测缺失时停车，达到时限时复位，且时限优先。当检测缺失与超时同时出现，应选择哪个动作？','复位。先匹配超时，再判断是否有感知结果。'),
    written('ros-finish-owner','ROSpider 的本阶段服务已应答，随后收到上一阶段的完成消息。现阶段何时才能判定完成？','先忽略上一阶段消息，等本阶段得到独立且归属正确的完成证据。在回放到时限仍无证据时请求停止。'),
    written('spider-exit-direction','SpiderPi 识别进程退出码为 0，但解析后的方向为空。应如何处理？','程序正常退出只说明进程状态。当前没有可用方向，应拒绝动作请求，并保留原始识别和解析记录。')
  ]
};

const starterNotes = {
  linux:'第 1 行用 env 从环境找到 Bash。set -eu 尽早暴露失败与未赋值变量。if 检查参数数目，$# 是数量，-ne 表示不等，then 开始分支。printf 用 %s 与换行输出，>&2 将提示送到标准错误，exit 2 结束错误调用，fi 结束判断。$1、$2 为输入与报告目录，后三行注释标出待实现步骤。',
  python:'开头的三引号是用途说明。def 定义 summarize_plan，steps 是动作列表。缩进后的注释把待写逻辑分为逐段读取、累计运动量和判断停车。raise NotImplementedError 表示骨架尚未实现。',
  ros:'开头字符串记录用途。import rospy 加载 ROS 1 接口，from 行引入 Twist 类型。main() 内先用 init_node 注册带独立名字的节点，注释提示要创建发布者并填写速度。Twist() 创建一个消息。末尾 if 判断脚本是否直接运行，成立时调用 main()。注释标出的循环和退出逻辑需完成。',
  'rookie-route':'中括号创建指令数组，每行大括号包含一条指令。op 是动作名称。move 的 cells 用格数，turn 的 degrees 用度数，stop 的对象只填动作。指令由上向下运行。示例展示写法，提交前按关卡地图改路线。',
  'rookie-python-travel':'def 定义 travel。圆括号里是传进来的速度和时长，冒号后缩进进入函数体。注释指出需要返回的量。pass 是占位语句，需换成实际计算和返回。',
  'rookie-message':'import math 提供数学工具。def 定义入口，yaw_deg_s 是以度每秒计的偏航，stopped 表示停止标志。缩进里的注释给出处理顺序，raise NotImplementedError 暂停未实现的骨架。',
  'rookie-decision':'def 定义 decide，三个形参依次表达是否可见、偏差和距离。冒号与缩进界定函数体。注释给出检查次序，pass 是占位语句，应写实际返回动作的逻辑。'
};

const commandNotes = {
  'rookie-first':'本机终端中的 py -3 选择 Python 3，文件名是从当前目录找到的脚本。Get-ChildItem 可查看文件，带 hello.py 时只核对该名称。等号和引号组成 Python 赋值，写入脚本并保存后再运行。',
  linux:'pwd 打印当前工作目录，cat 读取目标文件，./ 从当前目录起算，带空格的路径整体加引号。grep 匹配时，^ 是行首，STOP 后的空格用于排除其他前缀。退出码 1 表示无匹配。chmod 600 表示只给所有者读写权限。',
  git:'git clone 使用源与新目录两个位置，点表示当前目录。cd 更改执行位置。git checkout --detach 直接检出指定提交。git rev-parse --short HEAD 打印当前提交的短号，cat 读取当前检出里的 README.md。',
  docker:'docker ps 查看运行中的容器，-a 将已退出容器也列入。docker run 创建并运行容器，--rm 让容器在退出后删除。OCI 归档的摘要核对范围见课程实例。',
  ros:'rostopic 后接子命令和话题名。list 列出话题，info 查看类型与连接者，echo 显示实际消息，hz 测量收到消息的频率。ROS_MASTER_URI 指向 Master，发送和接收端需使用一致的 ROS 图。',
  'project-repro':'git rev-parse HEAD 核对检出的完整提交。复跑用第二个检出目录。入口的 --turn 选择转向，--seconds 填时长（秒）。保存两次完整命令和各自输出。',
  'rookie-reproduce':'先核对两个目录的提交号与依赖。--turn 设置转向，--seconds 设置时长。只改时长时，记录应同时保存基线和变体的终端结果。',
  'rookie-vision-record':'流水线脚本接收相对样图路径，--value-min 设置红球亮度下限，--out-dir 指定结果目录。open 打开图像便于对照，cat 读取报告。JSON 的 null 表示没有观测。',
  'minipi-rl':'python3 -B analyze_amp.py 用 Python 3 执行归档复算。-B 禁止写字节码缓存。--start-s 与 --end-s 用秒指定基准帧和最后帧，课程采样周期为 0.02 s。查看输出中的窗口和各组指标。'
};

function studyNoteFor(lesson, question) {
  if (question.studyNote) return question.studyNote;
  if (question.templateCase) {
    const syntax = '第 1 行用大括号打开 JSON 对象。中间的带双引号键名是案例 ID，冒号后是该案例的答案。null 是待替换的占位值。最后一行闭合对象。字段、类型、单位和判读方法见原关卡。';
    const run = question.prompt.includes('--input case.json') ? ` 课包命令的 py -3 选择 Python 3，-B 禁止写字节码缓存，lab.py 是入口，${lesson.id} 选择课程，--input 指定从当前解包目录读取的案例文件。` : '';
    return syntax + run;
  }
  if (question.type === 'code' && question.starter) return starterNotes[lesson.id] ?? '在原关卡的源码或实操页查看起步代码，核对入口、参数及输出格式。';
  if (lesson.id === 'ssh') return '用 pwd 核对远端个人目录，用 ls -l 检查执行权限，再在 Remote - SSH 中打开对应的文件夹。';
  if (lesson.id === 'vpn') return 'HTTP 状态在响应首行，目标课程标记在响应正文。可用原关卡终端逐步观察接入、访问和退出。';
  return Object.hasOwn(commandNotes,lesson.id) ? commandNotes[lesson.id] : undefined;
}

function assessmentBank(lesson) {
  const assessment = lesson.assessment;
  const prompt = assessment?.intro || lesson.prompt || lesson.deliverable || lesson.title;
  if (assessment?.questions?.length) return assessment.questions.map((question, index) => ({
    key:question.id ?? 'question-' + (index + 1), type:'choice', prompt:question.prompt,
    options:question.options, correct:question.correct, reference:question.feedback
  }));
  if (assessment?.cases?.length) return assessment.cases.map(item => ({...programming(item.id,
    [item.title, prompt, '本题只计算下方一个案例。沿用关卡提交格式，把本案例的结果放在键 ' + item.id + ' 下，替换起步 JSON 中的 null。',
      '输入：\n' + JSON.stringify(item.input, null, 2)].join('\n\n'), 'json', JSON.stringify({[item.id]:null}, null, 2),
    assessment.expected && Object.hasOwn(assessment.expected,item.id) ? JSON.stringify({[item.id]:assessment.expected[item.id]}, null, 2) : undefined), templateCase:true}));
  if (['python','bash','robot_route','json'].includes(assessment?.type)) {
    const language = assessment.type === 'robot_route' ? 'json' : assessment.type;
    return [programming('submission', lesson.simulation ? prompt + '\n\n地图参数：\n' + JSON.stringify(lesson.simulation, null, 2) : prompt,
      language, lesson.starterCode ?? '', lesson.criteria || '按题面核对运行入口、输出类型、单位与边界样例，依据实际结果评分。')];
  }
  if (assessment && typeof assessment.expected === 'string' && assessment.options?.includes(assessment.expected)) {
    return [{key:'question',type:'choice',prompt,options:assessment.options,correct:assessment.expected}];
  }
  if (lesson.kind === 'operation' || lesson.kind === 'video') {
    const rubric = lesson.rubric?.map((point, index) => (index + 1) + '. ' + point).join('\n');
    const requirements = [...new Set([lesson.deliverable, lesson.criteria].filter(item => typeof item === 'string' && item.trim()))];
    return [written('evidence', [lesson.title, lesson.description, '写出本项操作或录屏应留下哪些证据，并说明教师如何复核。'].filter(Boolean).join('\n'),
      [rubric && '验收标准\n' + rubric, ...requirements].filter(Boolean).join('\n\n'))];
  }
  return [];
}

export function examQuestionBank(catalog) {
  const byId = new Map(catalog.lessons.map(lesson => [lesson.id,lesson]));
  const order = [...new Set([...coreExamLessonOrder, ...catalog.tracks.flatMap(track=>track.lessons), ...byId.keys()])];
  return order.flatMap(id => {
    const lesson = byId.get(id);
    if (!lesson) return [];
    const tracks = catalog.tracks.filter(track => track.lessons.includes(id) || track.requiredLessons?.includes(id))
      .map(({id,title}) => ({id,title}));
    const interactive = [
      ...evidenceBankQuestions(id), ...(id === 'safety' ? safetyBankQuestions() : []),
      ...(id === 'rookie-decision' ? decisionBankQuestions() : []), ...(practice[id] ?? [])
    ];
    const formal = assessmentBank(lesson);
    if (hasCompetitionPractice(lesson)) {
      const task = competitionTask(lesson.id);
      formal.push({...programming('independent-programming',
        `${task.title}。${task.parametersNote}\n${task.rules.map((rule, index) => `${index + 1}. ${rule}`).join('\n')}`,
        'python', competitionStarter(task), '按题面顺序逐条检查函数的输入、边界及返回值。\n' + task.rules.join('\n')),
        studyNote:competitionStarterNote(task)});
    }
    const questions = [
      ...interactive.map(q=>({...q, source:'练习', bankId:id+':practice:'+q.key})),
      ...formal.map(q=>({...q, source:lesson.kind === 'video' || lesson.kind === 'operation' ? '验收转简答' : '关卡验收',
        bankId:id+':assessment:'+q.key}))
    ].map(({key,templateCase,...q}, index) => {
      const origin = {lessonId:id, title:lesson.title, trackId:tracks[0]?.id, section:q.source === '练习' ? 'practice' : 'review',
        source:q.source, order:index+1, lessonVersion:assessmentVersion(lesson)};
      const studyNote = studyNoteFor(lesson, {...q,templateCase});
      const revision = createHash('sha256').update(JSON.stringify({origin, question:q, studyNote})).digest('hex');
      return {...q, points:10, lessonId:id, origin:{...origin,revision}, studyNote};
    });
    return questions.length ? [{id, title:lesson.title, tracks, questions}] : [];
  });
}

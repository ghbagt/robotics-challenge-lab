# 零基础课程盘点与验收进度

最初依据课程目录和训练营目录登记 11 条路线与 41 个关卡。此后新增 RoboCup 小型组、小派类人足球、小派舞蹈与 TonyPi 舞蹈表演，现为 15 条路线与 49 个关卡。共享关按关卡 ID 登记一次。

## 小派短跑与绕桩诊断

对照本地 2026 湖北省赛任务书第 3 节，以及 0716 短跑和 0531 绕桩交付的源码与日志。在现有两关加入独立的 JSON 诊断。短跑验证同帧重读、确认计数和到期请求零速。绕桩分开显示检测到请求、请求到实际启动与净空。0531 原始日志有 48 行，第 151 号视觉帧可作为有数值但没有受理的课堂判读例子。诊断执行使用合成课堂输入，原有正式编程验收继续记录通关。

浏览器分别以 390 与 1440 像素实际执行基线、改参、错误输入、恢复与下载。导出的 JSON 重新打开后与提交的输入及页面结果逐项一致。新增三项测试覆盖阈值、重复帧、缺失与倒序，全量 201 项通过。[试用记录](../.runtime/goal-race-trace-kZgkOr/race-evidence.json) · [全量测试](../.runtime/goal-race-trace-npm.log)

## TonyPi 舞蹈表演

两关分别训练节拍和时长编排、语音与视觉事件触发。两关都有真实 Python、行注、命令说明、三道情境题和独立编程。浏览器在 390 与 1440 像素验证改参、错误退回、修正通关与教师题库。浏览器能读取合成 WAV，未登录返回 401，登录后音频支持区间读取。合成波形的四个脉冲实测在 0、500、1040 和 1500 ms。[浏览器与题库证据](../.runtime/goal-tonypi-dance-moZDxc/tonypi-dance-evidence.json)

离线工程通过 6 项测试。四个本地 .d6a 文件的帧数与时长一致，查询前后文件摘要相同。全量平台 198 项测试通过，课程校验覆盖 49 关、44 套本机样例及 50 套现场工具离线测试。规则来源明确区分选拔赛和总决赛。现场音频、相机、动作完成及申报资格仍需对应工位和赛事确认。[四个动作组与 WAV 核验](../.runtime/goal-tonypi-dance-native.json) · [全量测试](../.runtime/goal-tonypi-dance-npm.log) · [课程校验](./curriculum-verification.md)

## 小派舞蹈独立路线

新增参考动作、策略观测与奖励、回放与部署核对三关，各有真实 Python 起步终端、源码定位、两条带说明的课包命令、三道情境题和一项独立编程。试用浏览器跑通三关的改参、提交退回、修正、通过和历史，教师题库新增 12 题。回放页在 390 和 1440 像素均加载匿名视频并跳至 15 秒，继续要求课程身份并支持区间读取。全量 198 项测试通过，课程校验覆盖 47 关，43 套本机示例和 50 套现场工具离线测试。[学生与题库验收](../.runtime/goal-minipi-dance-track-JObGur/dance-track-evidence.json) · [回放验收](../.runtime/goal-minipi-dance-track-media-TJ9vmt/media-evidence.json) · [全量测试](../.runtime/goal-minipi-dance-track-npm.log)

课包本机 10 项全部通过。另在本机用固定提交的厂商 CSV 脚本和合成输入实际裁出 12–42 帧，得到 31 帧、1.0 s，越界选择第 60 帧后未生成新文件。该验证使用现有 Python 自带 pip 的 Rich 依赖来显示日志。Isaac Lab 训练、策略导出、MuJoCo 和正式实机部署各自还需对应软件环境、权重和工位试验。[厂商脚本运行记录](../.runtime/minipi-dance-upstream/crop-evidence.json)

## 小派类人足球和舞蹈回放

小派类人足球已拆成标定与地面投影、规则策略两关，复用机型运控、视觉和双系统教材。两关均有逐行源码、逐条命令、可执行的课堂 Python、公开用例、三道情境题和独立编程验收。解包基线从球接地点 `(440, 420)` 得到前向 0.40 m、左向 −0.10 m，策略输出 `turn_right`。零分母得到空坐标并触发 `stop_geometry`，101 ms 的旧观测触发 `stop_stale`。

离线课包通过 7 项测试。独立试用库在 390 像素运行标定关，在 1440 像素运行策略关，均检查源码定位、真实终端、错误提交、重试通过和历史。教师题库每关纳入三道情境题和一道编程题。课程校验覆盖 44 关、42 套本机样例及 50 套现场工具离线测试。[浏览器与题库记录](../.runtime/goal-minipi-soccer-5fnNPw/minipi-soccer-evidence.json) · [课程校验](./curriculum-verification.md)

小派强化学习课选用三段无音频的仿真网格画面。发布副本的每个视频数据包与筛选后的原片一致，文件只保留单一视频流和播放器所需容器信息。浏览器在 390 与 1440 像素均加载三个视频并跳至 15 秒。未登录的媒体请求返回 401，登录后的区间请求返回 206。课堂观察表以固定时刻建立比对，真实性能仍需重复运行统一的参考、初始化与评估条件。接入媒体后重新运行全量 198 项测试通过。[媒体验收](../.runtime/goal-minipi-dance-media-7JQor9/media-evidence.json) · [全量测试](../.runtime/goal-minipi-media-npm.log)

## RoboCup 小型组与小派舞蹈

RoboCup 小型组第一关有裁判状态、捕获时间和观测年龄讲义，课堂 Python、离线 ZIP、逐行源码和逐条命令讲解，以及三道情境题与独立函数验收。独立试用库在 390 像素打开赛道、源码跳转和公开测试，错误代码先被退回，修正后通关。1440 像素打开同一记录。离线课包跑过 5 项测试。[小型组浏览器证据](../.runtime/goal-ssl-OkBDxo/ssl-evidence.json)

小派强化学习课展示高擎动作重定向、追踪、奖励、终止和部署判读。手机、桌面均复算 1.000 s 与 0.040 rad，60 fps 得 0.500 s 并保持误差，倒序输入提示修正。双系统讲义随小派强化学习和 SSL 第一关展示。[小派浏览器证据](../.runtime/goal-minipi-dance-Xph9eo/dance-evidence.json)

`npm test` 通过 198 项，`npm run verify:curriculum` 核对 42 关、41 套本机样例与 50 套现场工具离线测试。[全量测试](../.runtime/goal-ssl-npm-final.log) · [课程校验](./curriculum-verification.md) · [规则和本地源码索引](../docs/competition/source-map.md)

## 课包代码与指令讲解

「完整源码」可展开快捷命令的执行位置、参数与输出。文件的讲解显示在源码旁边，点击行号会定位并聚焦对应行。平台按关卡、课包版本和文件摘要加载说明。课程校验从实际 ZIP 核对摘要与行号，确认声明讲完整的文件覆盖全部非空行。

第一课、桌面路线、控制消息和赛跑共补充 7 个关卡版本、22 条快捷命令，覆盖 13 份完整文件及 4 段共享文件的相关代码，共 510 个非空行。浏览器在 390 与 1440 像素页面核对 9 个具体源码入口，包含学生可读的默认包和管理员可读的候选包。赛跑 1.0.8 实跑第 1 帧到第 5 帧为 0.58 秒。区间内延长 100 毫秒得 0.68 秒，区间后延长同样的时长仍为 0.58 秒。课堂时间戳导出样例也得到 0.58 秒。

赛跑实操页补充了固定帧率、可变间隔和原片时间戳的讲解。学生试用账号在网页中改用 110 ms 与 935 ms，得到 0.825 秒。对调两值时读到「终点时间早于起点」。

全量盘点登记 41 关的 94 个关卡版本。分母来自课包清单、入口和推荐文件。文档中的命令及现场补充包单独列待核对。[课包覆盖盘点](./curriculum-source-inventory.md) · [浏览器证据](../.runtime/goal-kit-teaching-browser-Ekg6s5/evidence.json)

课程校验执行了 40 套本机样例和 50 套现场工具离线测试。全量 `npm test` 的 197 项均通过。此前 Noetic 八组串行运行两次触及 100 秒总时限，逐组诊断后按采样与容器清理预算调整总时限，完整保留八组输入和断言。[全量测试](../.runtime/goal-source-notes-npm-final.log)

## 视觉记录与项目复现课包

训练营视觉记录、项目交接和通用项目复现新增 5 个课包版本的讲解，覆盖 595 个非空行和 14 条快捷命令。内容包括 OpenCV 识别流水线、帧事件复播、质量判断的公开测试、固定 Git 来源、原始输出及独立复跑脚本。累计覆盖 1105 个非空行和 36 条课包快捷命令，尚待核对的入口与推荐文件仍列在覆盖盘点。

视觉课的网页练习、题库当前题目及站内验收统一使用 V 下限 70→45。用 NumPy 2.2.6 和 OpenCV Headless 4.11.0.86 从 perception 1.0.1 重跑常规、暗光、无球和暗光调整四组输入。四份报告与网页使用的 1.0.6 存档逐项一致。暗光红球掩膜从 0 到 1789 像素，白线 PNG 的摘要保持一致，无球图球心是 `null` 且白线有效。

项目复现终端要求先核对完整提交，并保留同一检出的两次显式运行，随后才生成 `record.json`、`baseline.txt` 及 `variant.txt`。可以用 `ls`、`cat` 检查保存的文件。队友在另一个目录核对提交后才能模拟独立复跑。另用本机 Git 缓存从固定提交建立两次新检出，使用 deployment 1.0.3 的工具验证归档和实际复跑。仅核对归档时为 `records_only`，在第二份检出重新执行时为 `independent_replay`。0.8 s 与 1.0 s 的前向位移分别为 0.040 m 与 0.050 m，偏航分别为 0.120 rad 与 0.150 rad。

手机、桌面浏览器通过 7 个源码定位和 6 条验收、历史下载路径，覆盖训练营、通用基础和具身任务。新版候选课包的源码讲解以管理员权限复核。独立试用中的浏览器未向站外发请求。[浏览器证据](../.runtime/goal-vision-project-browser-rm6tOy/evidence.json) · [本机复跑证据](../.runtime/goal-vision-project-native-ne6v9U/evidence.json)

本批 `npm test` 的 197 项测试均通过。`npm run verify:curriculum` 使用锁定的视觉依赖执行配套测试。[全量测试](../.runtime/goal-vision-repro-npm.log) · [课程校验记录](./curriculum-verification.md)

## 本批已核验

SSH、VPN 可在管理员未配置工位的试用库中独立通关。教师授权连接和签名回执仍可按课程使用。浏览器使用 390 与 1440 像素宽度，对两关分别完成错误提交、重置、通过及刷新后恢复验收记录。浏览器没有发出站外请求。

Node.js 回归测试覆盖短缺记录、版本不匹配、错误格式、无工位通关、记录归属以及旧授权 VPN 回执。浏览器提交后由平台服务器重放命令并保存逐项检查和输出。两关课包中的所有教学命令仍须逐条核对。

零基础第一课补充 PowerShell 命令拆解和四行 hello.py 的逐行说明。两种宽度的浏览器均验证隔离运行、删引号引发语法错误、修正后更名重跑，以及原情境题通关和提交历史。课程 ZIP 中的其他示例仍需逐项复核。

项目复现和训练营项目交接已支持站内独立验收。浏览器在通用基础、具身任务和训练营入口实跑错误分支、复位、两次运行、第二个目录重新检出、提交及下载。历史保存命令、输出、固定提交和入口摘要。0.8 s 与 1.0 s 的前向输出为 0.040 m 与 0.050 m，左转输出为 0.120 rad 与 0.150 rad。网页补充命令选项及固定源码行号讲解。本机代码和旧课包中的其余指令继续逐项核查。

小派强化学习关可从三份固定归档在线复算。用课包的 Python 工具对比全程、课堂窗口、自选窗口和最短单周期，四份报告逐项一致。手机和桌面尺寸实跑采样未对齐、修正、重新比较指标、自动通关、下载 JSON 及刷新后回看。自选 0.40–2.20 s 的窗口包含 90 个周期，0.25 m/s 组净位移为 0.429091 m，最大倾角为 8.727001°。课包的独立 MuJoCo 重跑及训练教程仍须逐行核对。

训练营视觉证据关复播感知课包 1.0.6 的 OpenCV 结果。手机和桌面尺寸实跑参数越界、保存三张默认样图报告、同一暗光图只调整亮度下限、并列查看掩膜、错误判读退回、修正并下载。暗光图红球掩膜从 0 变为 1789 像素，白线掩膜相同，无球图球心为空。

使用全新试用学生从训练营页面提交六个线上必修关。进度达到 6/8 后，从平台的「查看离线起步任务」进入赛跑赛道，在浏览器运行计时程序。将 110 ms 与 935 ms 输入得到 0.825 s，反向输入触发「终点时间早于起点」。下载代码和输出，在独立目录用本机 Python 复跑得到同样结果。第 9、10 关属于现场实训，仍待现场证据。[下载的代码](../.runtime/goal-rookie-browser-online-handoff-2aUWy2/sprint-prepare-practice.py) · [运行记录](../.runtime/goal-rookie-browser-online-handoff-2aUWy2/sprint-prepare-run.txt)

ROSMan、TonyPi Pro 和 Mini Pi+ 的三个机型关补充了拆解课程、单变量实验、失败恢复与独立实操。通关同时检查原题和模拟产物。浏览器以 390 与 1440 像素宽度分别打开机型和竞赛共享入口，实跑错误提交、恢复草稿、修正重交、回看日志及下载原始 `.py` 或 `.json`。后端验证过期版本拒绝、缺实操拒绝、原题错判和实操错判，并保存两部分规则与结果。

| 机型课程 | 本批核对的版本与结果 |
| --- | --- |
| ROSMan | `scenario-v2+rosman-gait-v1`。连续步态漏掉 `stop()` 被退回。补齐后验证连续阶段结束、原地三步、关闭步态和 `stand`。课堂参数拆解对照厂商方法和 `devices/1.0.3` 的角度检查。 |
| TonyPi Pro | `scenario-v2+tonypi-frames-v1`。第二帧 Servo2 为 511 时定位越界。只改第二帧时长和 Servo2，核对总长 940 ms、首末姿态与原有光照题。课堂列序对照 `devices/1.0.4`。 |
| SpiderPi / ROSpider | `scenario-v2+sixleg-support-v1`。浏览器核对交替相位、同侧三脚、临边和遮挡，错误标记可重现并修复。正式任务先漏掉首帧修改，修正后复算得到 −6 mm、0 mm 和未知距离，再连同原情境题通过。下载的 JSON 用 `devices/1.0.7` 的 Python 脚本重新运行，三帧的证据标记逐一对应。 |
| Mini Pi+ | `dataset-v2+minipi-plan-v1`。预览模式无法提供接收证据。正常连接收到 10 条收尾零速帧，模拟断开收到 0 条。两段 `run_plan` 结果和原有超时 JSON 都要通过。课包命令对照 `devices/1.0.2`。 |

以 390 像素打开六足机型入口，以 1440 像素打开具身任务共享入口，均验证草稿恢复、错误后重交、历史及 JSON 下载。睿抗、点球、绕桩、赛跑和具身任务的 Python 起步练习新增逐行讲解，浏览器分别核对 9、9、11、6、10 条源码和公开调用注释，并实际隔离运行。[浏览器证据](../.runtime/goal-sixleg-and-contest-w2kW2K/evidence.json)

相关入口 [连接实训](../docs/connection/README.md) · [全量课程验收矩阵](./curriculum-verification.md) · [21 关交接记录](./zero-basics-21-lesson-progress.md)

## 赛道独立编程验收

五个赛道的起步关各增加一个新条件。学生在「提交与验收」填写 Python 函数和原有题目。隔离环境先检查三个公开用例，再验证额外条件与边界。合并版本标记 `contest-python-v1`。尝试历史保存公开入参、预期、实收返回值及复跑脚本。官方题面、公开调用、命令和参数均在同一页说明。

| 赛道 | 新条件 | 浏览器已复跑的结果 |
| --- | --- | --- |
| 睿抗人形场景 | 剩余时间不足以完成短动作时停止 | 还能做完、动作会超时、已经到时三种输入分别返回三个预期状态 |
| 点球 | 置信度不足时等待，返回偏差字典 | 右偏 +15 px，低置信度返回 `None`，双边界恰好满足时为对正 |
| 绕桩 | 路径被挡时优先停止 | 未阻挡且延迟等于时限时可转向，路径被挡时停止。额外接口测试覆盖公开用例均对但倒序时间处理有误的版本 |
| 赛跑 | 过滤倒序和超出时间窗的记录 | 正常输入 0.645 s，倒序为 `None`，恰好在窗边界为 0.9 s |
| 具身任务 | 到时限前用完成回执结束请求 | 有效观测时请求动作，接到完成回执时结束，回执恰好到时仍复位 |

在 390、1440 像素浏览器实际完成五关的第 2 行运行错误定位、未通过提交、刷新恢复、修正、通关、下载并从新目录复跑。一个全新试用账号在同一轮完成训练营六个线上必修关，再从赛道入口进入赛跑练习并通过正式编程验收。浏览器未发出站外请求。Wasm 对缺冒号这类语法错误目前返回通用检查提示。两项训练营现场关、竞赛课包其余源码和实机验收继续独立核查。[浏览器证据](../.runtime/goal-competition-independent-browser-NeFgNe/evidence.json) · [赛跑复跑脚本](../.runtime/goal-competition-independent-browser-NeFgNe/sprint-prepare-replay.py) · [赛跑验收记录](../.runtime/goal-competition-independent-browser-NeFgNe/sprint-prepare-assessment.json)

## 题库与考试核验

试用库的题库读取覆盖 41 个关卡、208 道题，题库编号唯一，每道题均有来源关卡、关卡内顺序和内容摘要。新增的 15 道题对应当前线上实操，包含教师可组卷的六足支撑观测 JSON 和五个赛道独立 Python 编程题。所有带起步代码的题库编程题均带讲解。接口测试验证过期选题拦截、考试中运行及成绩发布后查看原关卡讲解。

桌面和手机尺寸中，用隔离教师和学生账号实际完成筛选、选题、排序、预览、发布、作答、刷新恢复、交卷、阅卷、成绩发布和考后讲解。测试在隔离库推进考试截止时间。试卷包含单选、填空、简答和 TonyPi Pro JSON 编程题。动作表先复现格式错误，再预演出 940 ms，成绩为 37/40。学生只能看到本人答卷、得分及已发布讲解。[题库](../docs/question-bank/README.md) · [考试](../docs/exams/README.md)

## 学习币流程复验

隔离试用账号首次进入钱包显示赠送 200 币和兑换规则，可兑换为 0。通过论坛采纳获得 4 个已流通币。先申请兑换 2 币并在页面撤回，余额恢复；再申请兑换 4 币，教师在页面接单、确认未付款后释放、重新接单并登记 4.00 元的模拟付款。重复登记被拒绝。学生在个人钱包看到处理记录与经费来源。[学习币](../docs/learning-coins/README.md)

## 路线目录

| 路线 ID | 路线 | 关卡数 | 必修数 |
| --- | --- | ---: | ---: |
| rookie-to-race | 零基础到上场 · 机器人项目训练营 | 10 | 8 |
| foundations | 机器人通用基础 | 14 | 13 |
| rosman | ROSMan 人形机器人 | 6 | 6 |
| tonypi | TonyPi Pro 人形机器人 | 6 | 6 |
| sixleg | SpiderPi / ROSpider 六足机器人 | 5 | 5 |
| minipi | Mini Pi+ 小派人形机器人 | 8 | 7 |
| raicom | 睿抗 · 人形场景应用 | 6 | 6 |
| penalty | 人工智能大赛 · 点球 | 5 | 5 |
| slalom | 人工智能大赛 · 绕桩 | 6 | 6 |
| sprint | 人工智能大赛 · 赛跑 | 5 | 5 |
| embodied | 人工智能大赛 · 具身智能任务 | 7 | 7 |

## 关卡目录

逐关核查前置知识、原理、每行代码、每条指令、配置字段、基线、改参、错误恢复、原互动题、独立验收与赛道应用。表中的待复核状态记录本轮审查进度。

| 关卡 ID | 关卡 | 路线及要求 | 目录验收类型 | 本轮教学复核 |
| --- | --- | --- | --- | --- |
| rookie-first | 零基础第一课 · 打开终端并运行程序 | rookie-to-race（必修） | 自动 | 网页实跑。两个课包版本的快捷命令及问候语源码已核验，其余文件见覆盖盘点 |
| rookie-route | 桌面模拟 · 编排第一条机器人路线 | rookie-to-race（必修） | 自动 | 1.0.0 快捷命令、路线函数和地图配置可逐行定位，课包其余文件待补 |
| rookie-python-travel | 第一段 Python 控制计算 · 写位移函数 | rookie-to-race（选修） | 自动 | 待逐项复核 |
| rookie-message | 控制消息 · 核对速度、单位与方向 | rookie-to-race（必修） | 自动 | 1.0.0 与 1.0.7 的快捷命令、速度字段和接收判读已核验，传输工具及其余文件待补 |
| rookie-vision-record | 视觉实作 · 找到球与场地线 | rookie-to-race（必修） | 视频或站内复播 | 四组本机 OpenCV 报告与网页复播核对一致，核心代码、快捷命令已讲解，余项见覆盖盘点 |
| rookie-reproduce | 项目复现 · 从 GitHub 运行到改动 | rookie-to-race（必修） | 视频或站内模拟 | 站内保存证据、第二检出验证与下载已实跑。默认小图配置与比较代码已讲解，余项见覆盖盘点 |
| rookie-decision | 比赛程序实作 · 让机器人知道下一步做什么 | rookie-to-race（选修） | 自动 | 待逐项复核 |
| rookie-physical | 首次实机 · 低速动作、停机与排障 | rookie-to-race（必修） | 视频 | 待逐项复核 |
| rookie-scrimmage | 模拟赛 · 把规则变成测试与验收 | rookie-to-race（必修） | 视频 | 待逐项复核 |
| safety | 设备入门与电池安全 | rookie-to-race（必修）、foundations（必修）、rosman（必修）、tonypi（必修）、sixleg（必修）、minipi（必修）、raicom（必修）、penalty（必修）、slalom（必修）、sprint（必修）、embodied（必修） | 自动 | 待逐项复核 |
| linux | Linux · 终端、文件与日志 | foundations（必修）、rosman（必修） | 自动 | 六步讲义、终端、脚本和独立验收已复核 |
| ssh | SSH 登录课程练习环境 | foundations（必修）、minipi（必修） | 操作 | 站内验收已实跑，课包指令待逐条复核 |
| vpn | 学校与课程授权网络 | foundations（必修） | 操作 | 站内验收已实跑，课包指令待逐条复核 |
| python | Python · 动作列表与运动量 | foundations（必修）、minipi（必修）、sprint（必修） | 自动 | 六步讲义、代码实验和独立验收已复核 |
| python-function | Python 编程验收 · 位移函数 | foundations（选修） | 自动 | 待逐项复核 |
| git | Git 记录一次可复查修改 | foundations（必修） | 自动 | 待逐项复核 |
| docker | Docker 镜像、容器和可复现环境 | foundations（必修） | 自动 | 待逐项复核 |
| ros | ROS 1 Noetic · 节点、话题与 Twist | foundations（必修）、minipi（必修）、slalom（必修）、embodied（必修） | 自动 | 六步讲义、三终端模拟、Noetic 发布实验及独立验收已复核 |
| vision-hsv | 经典视觉 · 红球二值化与质心 | foundations（必修）、tonypi（必修）、raicom（必修）、penalty（必修）、embodied（必修） | 自动 | 待逐项复核 |
| vision-line | 经典视觉 · 白线拟合与方向 | foundations（必修）、raicom（必修）、slalom（必修） | 自动 | 待逐项复核 |
| vision-yolo | YOLO · 检测框与置信度 | foundations（必修） | 自动 | 待逐项复核 |
| ai-tools | 用 AI 辅助读代码与排错 | foundations（必修） | 自动 | 待逐项复核 |
| project-repro | 复现 GitHub 具身智能项目 | foundations（必修）、embodied（必修） | 操作或站内模拟 | 两路线站内验收与本机真实复跑已核对。1.0.3 的入口、记录与来源锁已讲解，余项见覆盖盘点 |
| device-motion | 机器人驱动与控制方式 | rosman（必修）、tonypi（必修）、sixleg（必修）、minipi（必修）、sprint（必修） | 自动 | 待逐项复核 |
| image-setup | 官方镜像、版本与首次启机 | rosman（必修）、tonypi（必修）、sixleg（必修） | 自动 | 待逐项复核 |
| rosman-actions | ROSMan · 基础动作组与启停 | rosman（必修）、raicom（必修） | 自动 | 站内步态讲解与合并验收已实跑，课包源码及实机待复核 |
| tonypi-actions | TonyPi Pro · 动作组和阈值调试 | tonypi（必修）、penalty（必修） | 自动 | 站内动作帧讲解与合并验收已实跑，课包源码及实机待复核 |
| sixleg-walk | SpiderPi / ROSpider · 六足步态 | sixleg（必修）、embodied（必修） | 自动 | 站内几何实验与合并验收已实跑。下载后课包复算已验证，课包源码及实机待复核 |
| minipi-motion | Mini Pi+ · 第一条 Twist 与停车 | minipi（必修）、slalom（必修） | 自动 | 站内运控讲解与合并验收已实跑，课包源码及实机待复核 |
| minipi-rl | Mini Pi+ · 强化学习仿真复现 | minipi（选修） | 操作或站内复算 | 站内复算、验收及导出已实跑，独立重跑课包待逐行复核 |
| raicom-scene | 睿抗 · 人形场景任务分解 | raicom（必修） | 自动 | 起步代码讲解、独立编程验收及复跑已核验，课包其余源码待复核 |
| penalty-prepare | 点球 · 球心、方向与对正 | penalty（必修） | 自动 | 起步代码讲解、独立编程验收及复跑已核验，课包其余源码待复核 |
| slalom-prepare | 绕桩 · 标线、障碍与转向 | slalom（必修） | 自动 | 起步代码讲解、独立编程验收及复跑已核验，课包其余源码待复核 |
| sprint-prepare | 赛跑 · 起步、直行与停车 | sprint（必修） | 自动 | 从训练营贯通到编程验收。1.0.0 恒帧率示例与 1.0.8 时间戳脚本、公开测试已核验，课包其余源码待复核 |
| embodied-task | 具身任务 · 感知到动作闭环 | embodied（必修） | 自动 | 起步代码、独立编程和复跑已核验。网页回放覆盖 ROSpider 回执归属与超时、SpiderPi 退出码与方向，再到独立动作证据。课包其余源码及实机待复核 |
| hardware-video | 机型实训验收 · 首次开机与停止 | rosman（必修）、tonypi（必修）、sixleg（必修）、minipi（必修） | 视频 | 待逐项复核 |
| raicom-video | 睿抗场景实训视频验收 | raicom（必修） | 视频 | 待逐项复核 |
| penalty-video | 点球实训视频验收 | penalty（必修） | 视频 | 待逐项复核 |
| slalom-video | 绕桩实训视频验收 | slalom（必修） | 视频 | 待逐项复核 |
| sprint-video | 赛跑实训视频验收 | sprint（必修） | 视频 | 待逐项复核 |
| embodied-video | 具身任务实训视频验收 | embodied（必修） | 视频 | 待逐项复核 |

## SpiderPi 与 ROSpider 具身任务回放

在隔离试用站用 Edge 校验「人工智能大赛 · 具身智能任务」的动手实操页。390 px 视口运行 ROSpider 基线，上一请求的完成消息被忽略，本请求的独立完成消息通过。将本请求完成时间改为 300 ms 后触发课堂时限。1440 px 视口切换 SpiderPi，校验识别进程正常结束和方向有效后进入动作等待。把方向改为空，尽管退出码为 0，仍拒绝动作。下载记录按本次输入和实际输出核对，重置恢复默认示例。教师题库可读取两题的关卡和实操来源。短跑、绕桩回放回归通过。机器人实物反馈待现场验证。

运行 `node --test tests/embodied-feedback.test.mjs tests/minipi-race-trace.test.mjs` 通过 5 项。配置现有隔离执行环境后，`npm test` 通过 203 项。

## GitHub 教程版首批网页实测

对照固定样板提交 2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8，首次运行、SSH 和 Python 动作汇总的学生正文已改为六步。三关逐页核对原理、实操和验收，页面均渲染输入位置、代码块、通关结果和 AI 提示词。浏览器使用独立试用库和同一个新学生。试用站的正式验收代码和已发布课包版本沿用现有入口。

| 关卡 | 已核验的浏览器操作 | 独立提交与复跑 |
| --- | --- | --- |
| rookie-first | 390 与 1440 px。在隔离 Python 中确认基线 10 字符、Ada 3 字符、缺少引号时第 1 行 SyntaxError，随后恢复为新名字 mini pi 和 7 字符。原代码卡可答 | 两道正式情境题通过，下载本次 hello.py 和终端记录后在新目录复跑得到相同输出 |
| ssh | 390 与 1440 px。错误端口超时，正确端口和完整课件指纹进入远端，读取 COURSE-SSH-CHECK，改写和回读标记并退出。验收讲义显示在站内提交终端前 | 省略回读的提交被拒绝，重新完成回读后通过，两个结果均保留在试用历史 |
| python | 390 与 1440 px。往返基线净位移 0.000 m、路程 0.200 m，后退改为 0.5 s 后得到 0.050 m 和 0.150 m。键名拼错触发 KeyError 并能复原 | 三个公开用例通过，函数带入正式验收后通过。下载已运行 practice.py 和终端记录后在新目录复跑一致 |

浏览器证据位于 .runtime/goal-github-guide-pilots-G8Kj2s 与 .runtime/goal-github-guide-pilots-GQucME，包含截图、输出与历史状态。自动测试通过 203 项，平台接口回归复核了三关讲义的分区、步骤与访客权限。课程校验通过 45 套本机示例及 50 套解包工具复验。后续按完整 Goal 继续复核其余关卡，并逐项盘点本批全部学生可见的配套文件和未覆盖证据。

### 全量目录的讲义盘点

盘点的是平台入口能否找到分区讲义及其样板结构。文件已存在的课程仍须核对六步内容、可见源码与实际运行。当前只对本节列出的首批三关完成上述浏览器检查。

| 关卡 ID | 关卡类型 | 现有学生讲义来源 | 本轮状态 |
| --- | --- | --- | --- |
| rookie-first | auto | 独立课程正文 | 六步和网页证据已核对，详见上表 |
| rookie-route | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| rookie-python-travel | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| rookie-message | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| rookie-vision-record | video | 独立课程正文 | 待按样板逐页重写与实测 |
| rookie-reproduce | video | 独立课程正文 | 待按样板逐页重写与实测 |
| rookie-decision | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| rookie-physical | video | 独立课程正文 | 待按样板逐页重写与实测 |
| rookie-scrimmage | video | 独立课程正文 | 待按样板逐页重写与实测 |
| safety | auto | 图文课程与 Rufus 原截图 | 硬件入门六步及单选已在网页复核 |
| linux | auto | 独立课程正文 | 六步和网页证据已核对，见通用基础三关实测 |
| ssh | operation | 独立课程正文 | 六步和网页证据已核对，详见上表 |
| vpn | operation | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| python | auto | 独立课程正文 | 六步和网页证据已核对，见通用基础三关实测 |
| python-function | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| git | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| docker | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| ros | auto | 独立课程正文 | 六步和网页证据已核对，见通用基础三关实测 |
| vision-hsv | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| vision-line | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| vision-yolo | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| ai-tools | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| project-repro | operation | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| device-motion | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| image-setup | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| rosman-actions | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| tonypi-actions | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| sixleg-walk | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| minipi-motion | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| minipi-rl | operation | 独立课程正文 | 待按样板逐页重写与实测 |
| raicom-scene | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| penalty-prepare | auto | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| slalom-prepare | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| sprint-prepare | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| tonypi-dance-beats | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| tonypi-dance-cues | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| minipi-dance-clip | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| minipi-dance-train | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| minipi-dance-replay | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| minipi-soccer-calibration | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| minipi-soccer-ball | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| ssl-ball-freshness | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| ssl-referee-gate | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| embodied-task | auto | 独立课程正文 | 待按样板逐页重写与实测 |
| hardware-video | video | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| raicom-video | video | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| penalty-video | video | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| slalom-video | video | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| sprint-video | video | 目录内容与配套课包 | 待按样板逐页重写与实测 |
| embodied-video | video | 目录内容与配套课包 | 待按样板逐页重写与实测 |

## 通用基础首关硬件与镜像

首关沿用 safety 关卡 ID 和预约、签到入口。使用《第一关 授课PPT》第 2、3、4 页原图及本地《镜像烧录》中的 Rufus 4.6 截图，补齐五种机器人的外观、两类主控、舵机、电池与上位机。按教具版本讲解树莓派 5 写卡和 Jetson Orin 厂商流程。验收为 11 道单选，旧版 scenario-v2 的验收定义保留归档。

在独立 Edge 试用库检查 390 与 1440 px 视口中的 12 张素材、放大查看和 Rufus 按钮顺序。用错误顺序提交后收到反馈，修正后通关，刷新可查两次记录。首次学习后可预约、通过后方可签到。记录目录 .runtime/goal-hardware-basics-edge-vq7Xhp。

## 通用基础三关实测

在隔离 Edge 试用站以 390 与 1440 px 视口检查三关。七个练习面板均出现在相应步骤内，每个只渲染一次。三关正式验收共通过 19 个检查项，证据见 `.runtime/goal-foundations-three-edge-NLfQt2/evidence.json`。

| 关卡 | 课包与验收版本 | 实测证据 |
| --- | --- | --- |
| [Python](http://127.0.0.1:3183/#/training?track=foundations&lesson=python) | 1.0.6 · `python-motion-plan-v1` | 往返基线净位移和总路程为 0.000 和 0.200 m。缩短后退后为 0.050 和 0.150 m。复现并修复 `KeyError`。独立函数通过七个检查项。 |
| [ROS 1](http://127.0.0.1:3183/#/training?track=foundations&lesson=ros) | 1.0.8 · `ros1-twist-30hz-v1` | 三终端练习复现连接失败并恢复。在 Noetic 独立订阅端把约 5 Hz 调为约 10 Hz。正式验收收到 91 帧，实测 30.00 Hz，覆盖 3.00 s，最大帧间隔 34 ms。 |
| [Linux](http://127.0.0.1:3183/#/training?track=foundations&lesson=linux) | 1.0.5 · `bash-stop-log-v1` | 对比两份同名文件，复现路径缺引号并修正。脚本通过含空格路径、零停车记录、已有报告三个检查项。 |

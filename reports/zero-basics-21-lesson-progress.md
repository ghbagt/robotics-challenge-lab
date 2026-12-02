# 零基础通关课程逐关交接

本轮覆盖 A、B 两组 21 个独立关卡。下表的课包和验收版本来自隔离测试库。课程链接指向约定的 3183 入口。源资料、在用工程与环境说明可从各关的原理或源码栏查到。[Mini Pi+ 第 01–05 章](https://github.com/ghbagt/minipi-guide/tree/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs)

## 验收范围与证据

| 目标 | 核对结果 |
| --- | --- |
| A01–B21 的教程、互动、课包与独立提交 | 手机与桌面复验 45 个路线入口。16 个自动关和 5 个人工关均跑过退回或失败、重交和查看历史。[浏览器](../.runtime/goal-browser-all-bQIwj2/browser-results.json) · [实际提交记录](../.runtime/goal-assessment-all-P8qafQ/full-assessment-verification.json) |
| SSH、VPN 与机器人实操 | 本机隔离工位已实跑 SSH 和 WireGuard，带签名回执通过平台审核。ROSMan、TonyPi 和小派在对应课内练习验证参数、停步与零速记录。[SSH](../.runtime/goal-loopback-ssh-5gzgRy/evidence.json) · [VPN](../.runtime/goal-vpn-wireguard-HipsAr/evidence.json) |
| 零基础到选定赛道开发 | 同一隔离账号通过训练营 10 关，再从手机进入点球起步。五条赛道的 Python 终端可运行并下载，下载后本机独立复跑。[训练营到赛道](../.runtime/goal-rookie-handoff-browser-l2kGTX/evidence.json) · [起步代码复跑](../.runtime/goal-competition-starter-live-xy2dig/evidence.json) |
| 代码缩进与考试 | 课程浏览器验收 18 个代码入口。考试验证定时作答、草稿、审阅、分数发布与排名。193 道题可从教师题库组卷。[代码输入](../.runtime/goal-code-indent-live-2e9mJA/evidence.json) · [考试](../.runtime/goal-exam-python-wF4SO9/evidence.json) · [题库](../.runtime/goal-exam-bank-69IF46/evidence.json) |
| 学习币、统一人员与文档 | 新账号 200 币，流通后按 1 币 1 元申请，老师接单登记，人员页按账号汇总。已核对总 README 和 10 个子系统 README 的链接。[角色与钱包](../.runtime/goal-bank-coins-live-OIiPS9/evidence.json) · [兑换](../.runtime/goal-coin-exchange-exkH5i/evidence.json) · [总 README](../README.md) |

两套 3183 预览库目前均无已启用的正式 SSH/VPN 工位，也没有训练营「首次实机」和「模拟赛」的已录入真机放行或现场提交。上述两道现场关使用合成预约、设备和视频验证审核流程。课堂核验仍需管理员录入授权工位、放行实际设备，并由课程参与者提交真实样本。

全量 188 项通过。课程实跑覆盖 41 个关卡、40 组本机示例和 50 组课包工具。Python Wasm 复验正常、错误、超时、输出及隔离边界。ROS Noetic 独立订阅端实收并核对话题、消息类型、六个分量及频率。[全量测试](../.runtime/goal-exam-rubric-regression.log) · [课程实跑](../.runtime/goal-completion-curriculum.log) · [Python 运行时](../.runtime/goal-completion-wasm.log) · [ROS 运行时](../.runtime/goal-completion-ros.log)

## 3183 发布状态

- 3183 已使用原预览库重新启动。核对 21 关课包摘要和验收版本，全部与隔离验收一致。A01 已发布 foundations 1.0.7，学生下载 ZIP 的 SHA-256 与清单一致，管理员仍可下载旧 ZIP。B16 已加载新验收，B20 的视频复跑说明字段和 B21 的新教程配置已生效。Python 五关的隔离终端均返回预期输出，B20 线上拒绝缺复跑说明的上传。3183 当前无未删除的答卷，旧答卷延续另见隔离演练。[3183 发布与接口核对](../.runtime/goal-3183-release-jVmk5Z/evidence.json)
- 隔离演练使用同一测试库从 A01 和 B16 的旧规则切到新规则，两关分别保留旧通过及错答记录，新规则错答不覆盖旧成绩。教师可读取原判分规则，桌面与手机都能打开历史答卷。A01 发布 1.0.7 后校验 ZIP 的 SHA-256，再次重启仍显示该版本。演练的 21 关课包摘要和验收版本均与浏览器复验一致。[切换与发布记录](../.runtime/goal-preview-cutover-k551M6/evidence.json) · [重启后的页面记录](../.runtime/goal-preview-cutover-ui-pdYAnx/evidence.json)
- SSH 和 VPN 的验收状态机已用隔离数据验证。3183 的操作工位和分配列表目前均为空。实际课程接入需要教师分配环境及学生本人授权。正式成绩以真实操作和审核记录为依据。

## 逐关实施与证据

| 关卡及入口 | 前置与环境 | 可观察目标 | 课包 | 验收 | 已验证的正反例 | 待补条件 | 下一关 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A01 [rookie-first](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=rookie-first)<br>零基础第一课 · 打开终端并运行程序 | 普通电脑，PowerShell 或 Bash | 区分终端和源码，保存名字并从正确目录启动 Python | foundations 1.0.7 | `rookie-first-scenario-v2` | 拖选和点选、错目录预测、未保存及解释器排查、改名后两行正确、错答后重交 | 3183 已发布并核对 ZIP | safety |
| A02 [safety](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=safety)<br>设备入门与电池安全 | 先辨认工位设备，普通电脑可练 | 根据电池、空间与记录决定是否进入助教复核 | devices 1.0.0 | `scenario-v2` | 俯视图辨认人手、电源线、工具盒与运动范围，三种异常反馈、错误答案判退、开始学习后可预约、通关前拒绝签到、通过后允许签到 | 实际设备按当地助教的工位流程 | linux |
| A03 [linux](http://127.0.0.1:3183/#/training?track=foundations&lesson=linux)<br>Linux · 终端、文件与日志 | 了解目录，隔离 GNU/Linux Bash | 从给定目录生成逐字节一致的副本和停车日志 | foundations 1.0.5 | `bash-stop-log-v1` | 浏览器终端可用管道和重定向写三份报告，核对精确匹配、零匹配、覆盖与追加和 600 权限。正式验收覆盖带空格路径、CRLF 导入及已有报告 | — | ssh |
| A04 [ssh](http://127.0.0.1:3183/#/training?track=foundations&lesson=ssh)<br>SSH 登录课程练习环境 | 基础路径，OpenSSH 或站内离线 | 区分本机与远端并核对身份，提交本次操作证据 | deployment 1.0.2 | `manual-operation-v1` | 站内逐条输入连接、指纹确认、目录读写与退出命令。保留双终端观察与命令位置答题。复验三种连接故障及旧验收流程 | 真实验收待课程工位与授权 | vpn |
| A05 [vpn](http://127.0.0.1:3183/#/training?track=foundations&lesson=vpn)<br>学校与课程授权网络 | 浏览器及已获准的接入环境 | 从标题和标记区分两类 HTTP 200 页面 | deployment 1.0.2 | `manual-operation-v1` | 模拟终端逐条输入接入、访问及退出命令。核对同一 URL 的超时、两类 HTTP 200、403 和错误路径。保留原判断题及核验码流程 | 真实验收待课程 VPN 和本人有权限的核验页 | python |
| A06 [python](http://127.0.0.1:3183/#/training?track=foundations&lesson=python)<br>Python · 动作列表与运动量 | 基础数值和列表，Python 3 | 计算净位移、路程、偏航及末段停车 | foundations 1.0.6 | `python-motion-plan-v1` | 可编辑运行 Python，载入当前动作计划，查看输出、错误与退出状态。保留往返预测、右转和零时长练习及 7 项正式判据 | 3183 已验证代码终端 | python-function |
| A07 [python-function](http://127.0.0.1:3183/#/training?track=foundations&lesson=python-function)<br>Python 编程验收 · 位移函数 | 数值与变量，Python 3 | 编写可从调用者得到数字的 travel | foundations 1.0.3 | `auto-python-v1` | 参数、调用和返回点选，正反向手算预测，交互对照 print、字符串和 return。真实评测覆盖错函数名、无返回、字符串、提前舍入、误差边界 | — | rookie-python-travel |
| A08 [rookie-python-travel](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=rookie-python-travel)<br>第一段 Python 控制计算 · 写位移函数 | 知道方向、速度和秒，Python 3 | 计算一段有符号位移并提交本关的函数 | foundations 1.0.3 | `auto-python-v1` | 位置标记、反向和零时长预测，错符号退回以及源码上传通过。与 A07 分别存档 | — | git |
| A09 [git](http://127.0.0.1:3183/#/training?track=foundations&lesson=git)<br>Git 记录一次可复查修改 | 基本目录，Git 本地库 | 用差异区分工作区、暂存区与 HEAD | foundations 1.0.1 | `scenario-v2` | 终端可输入编辑、暂存、提交、状态与两种差异命令。保留三快照预测与队友检出判断。复验提交记录可读、漏暂存及 20／10／5 Hz 与 30／15／8 Hz 实仓库 | — | docker |
| A10 [docker](http://127.0.0.1:3183/#/training?track=foundations&lesson=docker)<br>Docker 镜像、容器和可复现环境 | 基本文件，Python 离线 OCI 实验 | 比较同名归档并区分镜像、容器和退出状态 | foundations 1.0.2 | `scenario-v2` | 可输入命令创建、运行、查看、停止和删除容器。对照成功与失败、清理与保留、错误平台。保留实际 OCI 摘要对照及原题 | 课堂容器引擎实操为选做 | ros |
| A11 [ros](http://127.0.0.1:3183/#/training?track=foundations&lesson=ros)<br>ROS 1 Noetic · 节点、话题与 Twist | 基本命令和 Python，隔离 ROS 1 Noetic | 从独立订阅测得 Twist 六字段与约 30 Hz | perception 1.0.8 | `ros1-twist-30hz-v1` | A／B／C 可输入启动、订阅、发布、查询、测速与停止命令，保留端口、话题与类型故障预测。模拟读数 10→5 Hz。真实收包验收覆盖正确、错话题、错类型、单字段错误、10 Hz、短时突发和只打印 | 3183 新终端脚本已可获取 | rookie-message |
| A12 [rookie-message](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=rookie-message)<br>控制消息 · 核对速度、单位与方向 | 速度单位与方向，普通电脑及 Python 3 | 根据日志判定显式停车并实现 angular_z | perception 1.0.7 | `python-rookie-angular-z-v1` | 正转、反转、零值、停车覆盖，显式全零与超时归零 | — | vision-hsv |
| B13 [vision-hsv](http://127.0.0.1:3183/#/training?track=foundations&lesson=vision-hsv)<br>经典视觉 · 红球二值化与质心 | 像素坐标，Python 与锁定 OpenCV | 以行优先识别掩膜并报告质心 | perception 1.0.6 | `dataset-v2` | 同一图的 BGR、HSV、双窗掩膜、外接框和中心。验证单窗预测、阈值边界、低亮度、坐标互换与空掩膜 | — | vision-line |
| B14 [vision-line](http://127.0.0.1:3183/#/training?track=foundations&lesson=vision-line)<br>经典视觉 · 白线拟合与方向 | 图像坐标与选区，锁定 OpenCV 可选 | 解释支撑行和残差何时允许报告线方向 | perception 1.0.5 | `scenario-v2` | 近竖直、反光、两条等亮白线、遮挡和空选区。滑块单改选区或亮度下限，核对方向、支撑行和拒绝原因 | — | vision-yolo |
| B15 [vision-yolo](http://127.0.0.1:3183/#/training?track=foundations&lesson=vision-yolo)<br>YOLO · 检测框与置信度 | 图片、矩形与比例，CPU 加锁定 NumPy/OpenCV | 按置信度和同类 IoU 判断框保留顺序 | perception 1.0.2 | `dataset-v2` | 固定框同分、阈值相等、不同类、空框，教学模型实跑 4 候选保留 2 框 | 外部比赛权重另按授权条件使用 | ai-tools |
| B16 [ai-tools](http://127.0.0.1:3183/#/training?track=foundations&lesson=ai-tools)<br>用 AI 辅助读代码与排错 | 会读终端与输入输出，站内离线 | 提交最小排错记录并判断回归 | foundations 1.0.0 | `ai-tools-evidence-v3` | 三道情境，加基线、唯一改动、同输入复测与回归四项。验证漏交记录、同时改两项、忽略回归、修正和历史回看 | 3183 新规则已生效 | project-repro |
| B17 [project-repro](http://127.0.0.1:3183/#/training?track=foundations&lesson=project-repro)<br>复现 GitHub 具身智能项目 | Git 基础，联网 Git 和 Python 3 | 从固定提交复跑基线及变体，并留下验收证据 | deployment 1.0.3 | `manual-operation-v1` | 命令终端复验固定提交、基线、变体及不同目录复跑，保留步骤排序。真实归档核对覆盖错版本、缺输入、改两项和仅 PNG。隔离验收覆盖核验码异常及退回补交 | 课程师生按实际账户复核作业证据 | rookie-route |
| B18 [rookie-route](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=rookie-route)<br>桌面模拟 · 编排第一条机器人路线 | 整数坐标和 JSON，普通浏览器 | 先预演再提交按序到达和停车的路线 | perception 1.0.0 | `auto-robot_route-v1` | 五组预演，逐格与原地转向回放，区分撞墙与越界并指出待到目标。六个验收反例均判退，正确重交后可刷新回看 | — | rookie-vision-record |
| B19 [rookie-vision-record](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=rookie-vision-record)<br>视觉实作 · 找到球与场地线 | HSV 与白线，普通电脑和锁定 OpenCV | 给常规、暗光、无球三次检测留下可复核录屏 | perception 1.0.1 | `manual-video-v1` | 三组证据选择，填写并核对暗光前后记录，真实脚本四次运行。练习录屏审核走过三种退回、补交通过及历史回看 | — | rookie-reproduce |
| B20 [rookie-reproduce](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=rookie-reproduce)<br>项目复现 · 从 GitHub 运行到改动 | 会检出和运行基线，Git、Python 与录屏 | 只改变一项，提供可复制的复跑说明和视频 | perception 1.0.0 | `manual-video-v1` | 六个交接判断，四种教师退回。上传缺复跑说明会被后端拒绝。补交后取回说明，在新目录复跑所得源码摘要和六行输出一致 | 3183 已核对缺说明时的拒绝 | rookie-decision |
| B21 [rookie-decision](http://127.0.0.1:3183/#/training?track=rookie-to-race&lesson=rookie-decision)<br>比赛程序实作 · 让机器人知道下一步做什么 | 理解方向与单位，Python 3 | 按观察状态和边界返回五种动作 | foundations 1.0.0 | `auto-python-v1` | 站内教程、五动作预测、两侧边界及过期观测、ZIP 本机自测、Wasm 错答再上传通过及历史 | 3183 已加载新教程 | 3183 发布复验 |

## 复验证据

- Edge 在 1440 与 390 px 复验 21 关，从 45 个路线入口打开教程。逐关检查互动或地图预演、源码文件预览、ZIP 下载、验收页及横向尺寸。逐个共享入口、测试版本和 ZIP 摘要见[浏览器记录](../.runtime/goal-browser-all-GnkpDn/browser-results.json)。
- A01 在 1440 与 390 px 复验代码卡拖选和点选、预测、排错、下载及重交。实际运行覆盖 Windows 基线、改名与错目录，以及 WSL 的改名结果。[编辑器与终端截图](../public/assets/lessons/source-rookie-terminal-editor.png) · [Windows 与 WSL 输出](../.runtime/goal-a01-python-sZA8Jq/evidence.json)
- A03 在 3183 的手机与桌面用 `grep`、`awk`、管道、输入与输出重定向完成两套模拟报告。复验 `STOP ` 与 `STOPPED`、误用追加、无匹配的退出状态和空文件、报告计数及 600 权限。原命令练习与真实 Bash 提交已回归。[3183 管道实操](../.runtime/goal-linux-live-pipeline-dnKing/evidence.json) · [隔离终端](../.runtime/goal-linux-pipeline-IzTZOq/evidence.json) · [Linux 正式验收回归](../.runtime/goal-a06-edge-b58Q88/linux-review-desktop.png)
- A04 与 A05 的离线练习在 390 与 1440 px 验证，答对命令位置或页面观察后，同标签页刷新仍保留练习计数。deployment 1.0.2 的 10 项离线测试通过，OpenSSH 读取样例配置时启用严格指纹检查，VPN 回环用例区分目标页、登录页与重定向。另通过授权核验码和 VPN 签名回执的两项隔离集成测试。[课包与回环输出](../.runtime/goal-a04-a05-offline.log)
- A04 新终端复验 PowerShell 与 Bash 提示符切换、拒绝和接受示例指纹、读写指定练习文件、退出及再次登录。切换条件后复验超时、认证失败、指纹变化后三种输出。原题可继续回答，模拟操作不会创建提交记录。[两种屏宽的命令和输出](../.runtime/goal-ssh-console-z720cg/evidence.json) · [手机页面](../.runtime/goal-ssh-console-z720cg/ssh-terminal-390.png)
- A05 新终端在两种屏宽验证接入前与退出后均超时，接入后区分核验页 200、登录页 200、403 与错误路径 404。保留原题，输入不发出实际网络请求，也不生成验收记录。3183 实际页面已复验。共享终端接入后 A04 已回归。[3183 命令与输出](../.runtime/goal-vpn-live-console-2UTl6F/evidence.json) · [隔离预览](../.runtime/goal-vpn-console-3cIEfI/evidence.json) · [SSH 回归](../.runtime/goal-ssh-console-zXJWB0/evidence.json)
- A06 在浏览器验证往返预测、零速末段、零时长非零速度、负偏航及空计划。真实 Wasm 验证正确解、总路程算法错误、整数 0 代替布尔、提前舍入及只打印，错误反馈定位到对应字段。 [实验台移动截图](../.runtime/goal-a06-edge-k8O62e/python-practice-mobile.png) · [浏览器验收截图](../.runtime/goal-a06-edge-k8O62e/python-review-desktop.png) · [隔离运行测试](../.runtime/goal-a06-grader.log)
- A06 代码终端在两种屏宽实际运行，覆盖输入修改、载入空计划、语法故障、变量错误及修正。超时和长输出被限制，会话间无变量残留，练习后无验收记录。原预测题仍可作答。[终端和沙箱验证](../.runtime/goal-python-console-1JlsGw/evidence.json) · [练习与正式评测回归](../.runtime/goal-python-console-regression.log)
- A07/A08 使用同一 travel 执行契约。各关分别跑了 6 次 Wasm，正确解通过，错函数名、只打印、带单位字符串、过早舍入和恰达误差上限均被拒绝。课包公开自测 5 例通过。Edge 在两种宽度验证预测和练习，分别走过提交错符号、上传正确 .py、刷新后回看，两关的尝试 ID 各自独立。 [两关浏览器历史](../.runtime/goal-travel-edge-9nY2nD/evidence.json) · [Wasm 判分](../.runtime/goal-a07-a08-wasm.json) · [公开自测](../.runtime/goal-a07-a08-selftest.log)
- A07、A08、A12 与 B21 已加入可编辑函数和公开调用的 Python 终端。390 与 1440 px 均实跑骨架、典型错误及修正，核对 `None`、带单位字符串、反向符号、停车覆盖和决策优先级。可修改公开调用，恢复时还原骨架与样例。原互动仍可访问，练习不生成验收记录。[四关八次浏览器复验](../.runtime/goal-python-functions-console-P0MClY/evidence.json) · [A06 原终端回归](../.runtime/goal-python-console-Jlu9jS/evidence.json)
- A09 在 390 与 1440 px 验证修改、漏暂存、暂存、再次修改与提交。两次实际运行分别记录了 10 Hz 与 15 Hz 的完整提交号及差异，独立检出均读到该提交中的值，且工作区干净。[Git 提交与复跑记录](../.runtime/goal-a09-git-uBYkoT/evidence.json)
- A09 在 3183 复验新终端，覆盖漏暂存提交、`MM`、同时核对工作区与暂存区差异、读取模拟旧提交及恢复仓库。终端与原按钮同步，原三份快照和队友检出判断仍可作答。[Git 命令实操记录](../.runtime/goal-git-live-console-1QyayG/evidence.json)
- A10 在 390 与 1440 px 展开在用课包 1.0.2 的 OCI 对照结果并验证预测及重置。两份真实归档同名、同平台，正文只差一个字节，五个被比较的摘要均变化。按原输入重建字节一致，指定错误平台被拒绝。另用课程评测已缓存的 Python 镜像，在本机 WSL Podman 核对运行输出、退出码 0、容器自动清理和镜像仍可检查。 [浏览器复验](../.runtime/goal-browser-all-WOuEjo/browser-results.json) · [归档核对](../.runtime/goal-a10-oci-JwDSIF/evidence.json) · [容器退出记录](../.runtime/goal-a10-oci-JwDSIF/container-lifecycle.json)
- A10 新增容器生命周期终端。3183 两种屏宽实操复验 Created、运行中、退出 0 与 1、`--rm` 自动清理后仍可查看镜像，以及平台与参数位置错误。原 OCI 摘要仍读取在用课包，原预测和判断题仍可作答。[3183 Docker 终端](../.runtime/goal-docker-live-console-hrLSy9/evidence.json) · [隔离复验](../.runtime/goal-docker-console-9hUSxu/evidence.json)
- 路线预演与后台执行同一条逐格判定。另行检查了撞墙、越界、缺少停车、提前停车、字段类型和指令数上限。[路线边界记录](../.runtime/goal-route-boundaries.json)
- B16 追加的最小排错记录已在 390 与 1440 px 复验。四项记录随原情境答案一起保存，旧 `scenario-v2` 规则保留归档。[B16 浏览器及提交记录](../.runtime/goal-b16-edge-Y7TDM9/evidence.json)
- B18 在 390 与 1440 px 复验五组预演，390 px 可完整看到地图七列。隔离服务拒绝撞墙、越界、漏停、仅到第三目标、格数字段为字符串和 19 条动作。浏览器完成撞墙退回、正确路线重交及刷新查看历史。[两种屏宽与七次提交](../.runtime/goal-b18-edge-zV09P2/evidence.json) · [移动端回放](../.runtime/goal-b18-edge-zV09P2/route-practice-390.png) · [刷新后的验收历史](../.runtime/goal-b18-edge-zV09P2/route-review-history-390.png)
- B19 用在用课包重跑四次，页面的三张原图与 12 张处理输出逐字节一致。暗光红球像素数由 0 增至 1789，两份白线掩膜一致，无球图仍有有效白线。在 390 与 1440 px 核对填表及无球双项判断。用合成视频走通截图证据不足、漏无球和同时改多项的人工退回、重交通过及历史回看。[实际脚本报告](../.runtime/goal-b19-pipeline-7bcb3de2d00b4c3ebf8ae2ae78218ca1/evidence.json) · [浏览器审核记录](../.runtime/goal-b19-edge-6vqW1x/evidence.json) · [移动端记录表](../.runtime/goal-b19-edge-6vqW1x/vision-comparison-390.png)
- B20 在 390 与 1440 px 核对四份缺项记录和两份变量对照。用合成视频与文本走过版本、改动、输入、基线四种退回和补交通过。独立目录只凭教师审核页取得的文字说明，重新从 GitHub 检出指定提交，得到相同入口摘要和六行输出。学生刷新后可展开原说明。[审核记录](../.runtime/goal-b20-handoff-mlIogO/evidence.json) · [教师页取回的说明](../.runtime/goal-b20-handoff-mlIogO/teacher-replay-note.txt) · [新目录复跑](../.runtime/goal-b20-replay-9f039f0171a840229749cdcde5c8be43/peer-evidence.json)
- 当前代码在隔离库的 16 个自动验收关均检查拒绝、纠错、通过与回看历史。其中 Linux 用 Bash 容器，Python 用 Wasm，ROS 用 Noetic 的独立订阅端。3 个操作关及 2 个视频关验证了待审、退回、补交和通过，使用合成证据。B20 另验证缺复跑说明的上传被拒绝且不生成记录，有效说明随视频保存。[逐关验收记录](../.runtime/goal-assessment-all-96Zl5A/full-assessment-verification.json) · [B20 浏览器复验](../.runtime/goal-b20-handoff-JhJlLK/evidence.json)
- 安全关使用合成工位和位置复验预约及签到准入。录屏复跑关使用合成视频，浏览器确认学生与教师均能读到同一份文字说明。 [安全关移动截图](../.runtime/goal-a02-edge-Gzzyxe/practice-390.png) · [复跑说明历史截图](../.runtime/goal-b20-edge-5sloA0/replay-notes-history.png)
- A11 在隔离预览从源码查看、三终端练习走到上传及历史。Noetic 正例收到 90 帧，实测 30.00 Hz，覆盖 2.97 s，最大帧间隔 34 ms。真实单字段反例仅判 angular.y 不通过，10 Hz 反例仅判频率不通过。 [三终端移动截图](../.runtime/goal-a11-sim-vueOSJ/practice-mobile.png) · [真实收包浏览器结果](../.runtime/goal-a11-edge-f2PwgZ/review-desktop.png) · [真实运行时测试](../.runtime/goal-ros-a11-grade.log)
- A11 新增三窗命令输入。两种屏宽逐条输入并复验端口不一致后的修正、解析并收取六字段 Twist、错误话题、错误类型、重复字段、10 Hz 和 5 Hz、Ctrl+C 及退出后查询。原按钮和故障预测复验通过。[命令与输出](../.runtime/goal-ros-console-YFjJIk/evidence.json) · [原互动复验](../.runtime/goal-a11-sim-Nuhrd3/practice-mobile.png)
- 复现关用两个独立目录重新检出固定提交，第二次生成 `independent_replay` 与 `source_rechecked=true`。 [复跑日志](../.runtime/goal-project-repro.log) · [四组归档核对反例](../.runtime/goal-b17-negative-9cLSba/evidence.json)
- B17 与 B20 共享固定版本复跑终端。浏览器逐条输入 Git 和 Python 命令，复验错误分支、路径错误、遗漏参数、基线及变体的六行输出、归档核对与独立目录复跑。两种屏宽均核对终端和原题。模拟输出与先前实际复跑记录逐行一致。[3183 终端复验](../.runtime/goal-repro-live-console-QEUbSQ/evidence.json) · [隔离复验](../.runtime/goal-repro-console-sS0UJ4/evidence.json)
- 使用锁定 NumPy 2.2.6 与 OpenCV 4.11.0.86 执行教学校验。轻量检测模型实跑产生两个不同类别的框。暗光样本只改 V 下限，球掩膜由 0 增至 1789，白线有效。 [课程验收矩阵](curriculum-verification.md) · [检测报告](../.runtime/goal-yolo-cpu-047d3f2a56ad4bdd81be4d2ddf141fa0/report.json) · [暗光调整报告](../.runtime/goal-record-vision-f01bb38cf2eb4ddb9f4c4cf4da076479/dark-adjusted/report.json)
- B13 的 OpenCV 教学样例中，两个色相窗分别保留 921 和 876 像素，合并后为 1797，开运算后为 1789。两个原始候选只留下球轮廓。实际判分接受现行固定数据集，拒绝 x/y 互换及空掩膜坐标填 0。 [四格图](../public/assets/lessons/source-hsv-ball-mask-boxes.png) · [OpenCV 输出](../.runtime/goal-b13-opencv.json) · [判分反例](../.runtime/goal-b13-grading.json)
- B14 的教学图验证了等亮双线只改选区、单条暗线只改阈值以及空选区记方向缺失。课包 OpenCV 实跑显示基线 123 行，遮挡后 90 行，竖直线 90°，双线歧义及过曝均留空。 [移动端练习](../.runtime/goal-browser-all-23XcHD/vision-line-mobile.png) · [五组课包输出](../.runtime/goal-b14-line-a0b4c4bc18d54886a1faa83739608e35/summary.json)
- B15 用同一份 120×96 输入对照检测框和传统颜色掩膜。OpenCV 实测红色 210 像素、蓝色 361 像素，各有一个连通域。[颜色掩膜](../public/assets/lessons/source-yolo-two-markers-color.png)
- B21 的真实 Wasm 评测验证 8 个输入覆盖五种动作，六份反例分别产生边界、优先级或返回类型反馈。新教程在 Edge 逐步走过五动作预测、下载并解压 ZIP、本机执行示例和边界检查、错误答复、上传 `.py` 通过及刷新历史。[Wasm 七次提交](../.runtime/goal-b21-wasm.json) · [浏览器及历史](../.runtime/goal-b21-refresh-edge-Ku1zwa/evidence.json) · [本机示例](../.runtime/goal-b21-refresh-edge-Ku1zwa/local-example.json) · [本机边界检查](../.runtime/goal-b21-refresh-edge-Ku1zwa/local-check.txt)
- 启用 Wasm 和 WSL Podman 后，`npm test` 共 185 项通过，无跳过。`node scripts/verify-curriculum.mjs --execute --report` 核验 41 关、53 个候选发布、40 套离线示例和 50 套解包后的现场工具。[自动测试](../.runtime/goal-npm-test-upload-contract-final.log) · [课程执行校验](../.runtime/goal-curriculum-b21-refresh.log) · [Wasm 运行时验证](../.runtime/goal-b21-refresh-wasm-runtime.log)

- 本轮重新运行全量测试，186 项通过。课程验证实跑 40 组本机示例和 50 组课包工具用例。Python Wasm 另验正确解、错误结果、超时、输出和内存限制，以及宿主文件隔离。[测试日志](../.runtime/goal-3183-release-jVmk5Z/npm-test.log)

## 站内实操与待核实事项

站内输入式实操已补 A04、A05、A06、A07、A08、A11、A12 和 B21。Linux 已有可输入命令的 Bash 练习台。3183 已提供与当前工作区一致的 SSH、VPN、ROS 终端静态脚本。3183 后端已加载 Python 运行接口和当前验收版本。

- ROSMan 专项 `rosman-actions` 新增 `GaitManager.set_step` 课内调用模拟。可验证原地 8° 两步、连续演练显式停止、关闭步态控制及回到站姿。两条路线在 390 和 1440 px 都通过复验，覆盖错误比例、错误接口名及未关闭步态就切换动作组。原 `scenario-v2` 用隔离学生账号提交错答再修正，3183 仅复验页面和模拟实操。[厂商 ROSMan 巡线示例](https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/8.AI_Autonomous_Patrolling.html) · [3183 模拟终端](../.runtime/goal-rosman-live-gait-UqbvST/evidence.json) · [隔离验收](../.runtime/goal-rosman-gait-cQyred/evidence.json)
- TonyPi Pro 专项 `tonypi-actions` 增加动作表编辑和逐帧预览，可复制、换序、删帧。模拟样例与 devices 1.0.4 的 18 路动作表相同，课堂判据会指出帧索引、时长、舵机越界和首末姿态问题。独立练习只改第二帧，成功后总时长由 1000 ms 变为 900 ms。3183 的 TonyPi 与仿人点球路线均在两种屏宽复验，原题在隔离环境错答后可纠正通过。[厂商动作组课程](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html) · [3183 动作表复验](../.runtime/goal-tonypi-live-editor-U3eieH/evidence.json) · [隔离验收](../.runtime/goal-tonypi-editor-27ZJtB/evidence.json)
- 小派专项 `minipi-motion` 已加入 `run_plan` 调用编辑及发布端、接收端双日志。独立练习用连续两段实现直行和右转，并核对收尾零速；另可对照预览、Ctrl+C、订阅中断、无监听及话题不匹配。3183 小派与仿人障碍跑路线在两种屏宽均通过，原位移互动保留，原超时 JSON 验收可在隔离环境错答后重新提交通过。[小派运控课件](https://github.com/ghbagt/minipi-guide/blob/main/docs/06-minipi-motion.md) · [3183 双终端输出](../.runtime/goal-minipi-live-motion-rV7nzs/evidence.json) · [隔离验收](../.runtime/goal-minipi-motion-jwAdKO/evidence.json)
- A09 Git、A10 Docker、B17 项目复现和 B20 复跑交接已可在模拟终端逐条执行命令。继续核对其余需要本机运行的关卡，优先补能够在站内输入并核对结果的步骤。保留原有互动答题。
- B13 红球检测、B14 白线拟合与 B19 视觉实作已加入 `pipeline.py` 模拟终端。学生可输入样图、调整参数并查看 `report.json`，终端回放 18 组实际 OpenCV 输出。三种课包各抽查一组实际命令，输出与存档逐项一致。3183 在 390 和 1440 px 均通过复验，原滑块、图示和答题保留。[3183 浏览器复验](../.runtime/goal-vision-live-terminal-e9ptRQ/evidence.json)
- B15 目标检测已加入 `infer.py` 模拟终端，回放课包 1.0.2 的 8 次实际运行。双目标图基线 4 个候选保留 2 个，仅设 IoU 为 1 时保留 4 个，仅将置信度提高到 0.99 时无候选。浏览器核对了空图、蓝方标、参数越界、报告读取和原滑块。四个视觉关在 3183 通过 8 个桌面及手机视口复验。[3183 联合复验](../.runtime/goal-yolo-live-terminal-KxP1Rz/evidence.json)
- B13、B14、B15 和 B19 的终端可通过 `open` 打开原图、掩膜与叠加图，或并排比较两次输出。B19 的暗光对照验证了红球掩膜改变、白线掩膜逐字节相同。26 份报告和图像取自实际课包运行，额外按 1.0.5、1.0.1 复跑 20 次并核对对应图像。3183 上的 43 张去重 PNG 均与原始文件逐字节一致，四关在桌面和手机的 8 个视口测试通过。[浏览器实操](../.runtime/goal-vision-images-live-86FFwW/evidence.json) · [图像核验](../.runtime/goal-vision-images-live-86FFwW/image-verification.json)

- A01 的模拟 PowerShell 支持逐条输入命令查看文件、切换目录、检查解释器和运行 hello.py。3183 的手机和桌面复验均覆盖错目录、保存前后的输出差异、解释器故障以及原运行按钮。[3183 初次运行复验](../.runtime/goal-first-live-terminal-7uscev/evidence.json)
- B16 加入 case.json 编辑与复跑终端。基线含新增白线回归，移除回归后仍有反光用例失败，最后确认全部通过的判定。3183 手机和桌面的三组终端结果均与课包实际 Python 输出一致，原情境答题保留。[3183 回归练习复验](../.runtime/goal-ai-debug-live-pUT46E/evidence.json)
- B19 与 B20 的提交页可录制另一个操作窗口，结束后先预览，再使用原提交按钮。录屏只含画面，学生可在录制窗口内写下解释，也可上传已有文件。3183 验证两关的录制与预览。隔离浏览器用画布流代替系统窗口选择，实际编码的 WebM 在两关均提交为待审核。另验证取消、停止共享、离开页面释放录制及无录屏能力时的文件入口。B20 同时保存复跑说明。[3183 验证](../.runtime/goal-video-recording-live-6m4qKb/evidence.json) · [隔离上传验证](../.runtime/goal-video-recording-Ts39Wj/evidence.json)

SSH 和 VPN 获取教师分配的课程环境后，依次核实真实登录或访问、签名回执（如该工位启用）及教师复核结果。

- 提交与验收页可原地刷新课程分配。获分配的 VPN 学生可从页面打开授权核验页，其他学生无法查看该地址。分配到期、撤销或停用时显示具体状态，处理撤销后清除旧任务。签名配置缺失或状态读取失败时，等待重新确认后再开放领取和提交。隔离浏览器验证未分配、分配、撤销、缺少签名和连接中断重试，隔离 HTTP 测试核对签名配置就绪和回执验收。3183 的桌面 SSH 和手机 VPN 入口及模拟练习已复验，两套预览库的工位和当前分配均为零。[隔离浏览器](../.runtime/goal-operation-guidance-B2PmVw/evidence.json) · [3183 入口](../.runtime/goal-operation-guidance-live-vRx87H/evidence.json) · [188 项全量测试](../.runtime/goal-operation-guidance-regression.log)
- A04 新增真实协议验收证据。把临时 SSH 工位绑定本机回环地址，用 OpenSSH 核对主机公钥指纹和个人练习身份，并读取临时服务器上的练习文件。实测错误主机公钥和错误签名均被拒绝。将实际读取结果签发回执后，隔离平台接收、教师审核通过并写入学生历史。VPN 隔离回执用例也复跑通过。正式 SSH、VPN 工位仍待课程分配。[本机 SSH 验收](../.runtime/goal-loopback-ssh-5gzgRy/evidence.json) · [回环 SSH 服务实现参考](https://docs.paramiko.org/en/4.0/api/server.html)
- A05 在 WSL 隔离网络内实跑 WireGuard，独立 HTTPS 页只在隧道接入后返回 200。核对了 TLS、线路握手、双向字节数、断开后重新不可达。把实际页面标记签发回执，错误观察值被拒绝，正确回执进入教师审核并在学生历史显示通过。[本机 VPN 验收](../.runtime/goal-vpn-wireguard-HipsAr/evidence.json) · [WireGuard 网络隔离原理](https://www.wireguard.com/netns/)

- TonyPi 动作表新增当前帧的时长和 18 路通道编辑。可定位越界值就地修正并同步 JSON，也可撤回导致总时长超限的复制。TonyPi 与仿人点球入口在手机和桌面通过，原情境验收可打开。[3183 逐帧纠错](../.runtime/goal-tonypi-live-frame-editor-P2BEnm/evidence.json)
- ROSMan 步态请求列出实际带入的修改项。只改步高仍完成原定两步，恢复示例同时清空运行结果。ROSMan 与睿抗人形场景应用入口在手机和桌面通过。[3183 参数对照](../.runtime/goal-rosman-live-gait-feedback-aJf6MA/evidence.json)
- 小派运控指出第一处不符的动作段、字段和单位。把右转误写成正值时，明确指出第二段应为 −0.15 rad/s。还可用既有发布、接收日志对照预览与连接故障。小派与绕桩入口在手机和桌面通过。[3183 参数与收尾反馈](../.runtime/goal-minipi-live-motion-feedback-dZIWYr/evidence.json)
- A01 新增完整 `hello.py` 的隔离 Python 执行。源码与 1.0.7 课包一致，可修改后运行、读报错行和恢复示例。3183 手机和桌面均复验基线、中文名字符数、缺引号、未定义变量、修正和原情境题，且练习未生成提交记录。原 PowerShell 的目录与保存练习可继续使用。重启后核对 1.0.7 和 `rookie-first-scenario-v2`，最新隔离浏览器回归覆盖 21 关、45 个路线入口。[3183 完整程序练习](../.runtime/goal-first-python-live-BmMLsI/evidence.json) · [全部入口回归](../.runtime/goal-browser-all-Y0YD7R/browser-results.json)
- 本次更新后全量测试 186 项通过，课程验证实跑 40 组本机示例和 50 组课包工具，Python Wasm 运行时复验通过。3183 的操作工位及分配记录仍为空。[最新测试日志](../.runtime/goal-first-python-npm-test.log)
- B18 每格回放关联 JSON 指令序号。撞墙时在地图标出目标格，越界时保留最后合法位置并显示尝试进入的坐标。验收版本一致的历史答卷可在刷新后展开原指令并逐步回放，各答卷和练习地图独立。3183 手机和桌面通过练习复验，隔离浏览器重跑六个反例、修正通过和历史回放。现有路线判分与平台测试通过。[3183 练习](../.runtime/goal-b18-trace-live-5pSq3Z/evidence.json) · [隔离验收与轨迹](../.runtime/goal-b18-trace-edge-9DoCnH/evidence.json)
- B16 增加最小复现记录练习。学生填写单项改动、预期与最早偏差，页面引用上次运行的命令、两份失败清单和回归结果。候选仍有失败时要求改正接受判断。3183 手机和桌面验证生成前必须实跑、白线回归、反光仍失败、全部通过和恢复示例。命令输出与课包实际 Python 结果一致，原情境题与验收入口保留。[3183 最小复现练习](../.runtime/goal-ai-debug-report-live-niv9IV/evidence.json)
- A03 原命令练习后增加完整 Bash 脚本编辑与隔离执行。两个公开用例核对带空格目录、精确停车行、零匹配、权限和计数。3183 手机和桌面均验证漏引号、权限 644 及修正通过，练习未新增验收记录。重启后核对课包 1.0.5 与正式三组验收 `bash-stop-log-v1`，基础代码测试五项通过。[3183 Bash 实跑](../.runtime/goal-linux-script-live-D1AMw3/evidence.json) · [隔离复验](../.runtime/goal-linux-script-JHkBnb/evidence.json)
- A11 增加可编辑的 Noetic 发布节点。隔离环境启动独立订阅端，报告话题、类型、六字段、收包速率、覆盖时长和最大间隔。公开练习用独立话题，依次修正偏航和速率，实测 5.00 Hz 与 10.00 Hz。3183 手机和桌面实跑通过，练习未新增提交记录，课包 1.0.8 和正式规则 `ros1-twist-30hz-v1` 仍生效。[3183 实收证据](../.runtime/goal-ros1-publisher-live-ytq3p4/evidence.json) · [两次单变量改动](../.runtime/goal-ros1-publisher-tlg4Lz/evidence.json)
- ROS 1 运行时回归通过，包括正式 30 Hz、错话题、错类型、错字段、低频、短时突发及仅打印，以及独立练习话题的 10 Hz 正例。[运行时测试](../.runtime/goal-ros1-publisher-tests.log)
- A09 模拟终端新增队友目录的克隆、按提交号检出和逐条复核。独立练习暂存 8 Hz 后把原工作区改为 5 Hz，再提交并克隆。3183 手机和桌面验证队友读到 8 Hz、原工作区仍为 5 Hz，以及检出较早提交、无效提交号和恢复练习。另在临时真实 Git 仓库执行同一流程并核对提交差异。原情境题保留。[3183 队友复跑](../.runtime/goal-git-live-peer-j1dgHB/evidence.json) · [真实本地 Git](../.runtime/goal-git-local-peer-bJbsF8/evidence.json)
- A10 对照区新增可输入命令的 OCI 终端。可比较两份归档、分别查看描述符、复现平台不匹配、重建固定样例并查看归档 SHA-256。3183 手机和桌面核对浏览器回放与在用课包的真实 Python 输出一致，归档原对照、容器练习及情境题均可继续使用。[3183 OCI 命令核对](../.runtime/goal-docker-live-oci-OlXokq/evidence.json)
- 学生代码编辑框统一加入自动缩进。Python 和 Bash 按 4 个空格缩进，JSON 按 2 个空格缩进。支持 Enter、Tab、Shift+Tab、行首 Backspace 和 JSON 闭合符对齐，Esc 后可 Tab 离开。3183 验证 18 个练习与正式验收入口、撤销与移动端输入事件、中文输入组合事件、多行字符串、Python 实跑和单行终端的 Enter。[3183 键盘验证](../.runtime/goal-code-indent-live-jOnbOH/evidence.json)
- Python 的分支及异常子句、Bash 的 `fi`、`done`、`esac` 在可识别的匹配代码块中换行时自动对齐。3183 复验嵌套块、已对齐行、多行字符串、找不到块时保留原缩进，并实际运行所输入的 Python 分支。[块缩进回归](../.runtime/goal-code-block-indent-live-wXwd19/evidence.json)

## 考试系统

- 3183 顶栏和教学后台加入考试入口。教师可新建、编辑和发布包含单选、填空及编程题的考试，设置开放时段和个人限时。学生答案自动保存，服务端按个人限时与全场截止中的较早时间锁定答卷。编程题复用自动缩进。
- 单选和填空交卷后给出初评分，编程题由教师评分。教师可调整各题得分并填写评语，截止且所有已交答卷评分后发布成绩。教师查看统计与排名，学生查看本人得分和名次，同分并列。
- 隔离浏览器走通三题考试从发布、作答、刷新恢复到教师评分和成绩发布，验证定时交卷、学生隔离、答案键保护、编辑冲突、并列第一，以及重启后保留答卷、得分与排名。3183 验证桌面教师入口和移动学生入口，未在预览库添加测试考卷。21 关、45 个路线入口回归通过，全量测试 187 项通过。[隔离考试全流程](../.runtime/goal-exams-e2e-6U2QBf/evidence.json) · [3183 入口](../.runtime/goal-exams-live-080rii/evidence.json) · [课程回归](../.runtime/goal-browser-all-maJQII/browser-results.json) · [测试日志](../.runtime/goal-exams-npm-test.log)
- 考试保存新增标签页内的待同步草稿。隔离浏览器模拟保存请求断网，刷新后恢复尚未上送的代码，联网后合并另一页对不同题的修改。同一题发生冲突时展示服务器答案，学生明确选择采用服务器版或继续提交本页版。浏览器复验两种选择、交卷清理草稿及原评分流程，3183 核对师生入口。[断网与冲突复验](../.runtime/goal-exam-recovery-3Mkam6/evidence.json) · [3183 入口](../.runtime/goal-exams-live-8P0UvP/evidence.json)
- 教师端增加逐题统计。作答人数以已交卷的非空答案为准，逐题平均分和满分人数按实际评分计算，待评分与得零分分别计数。隔离测试验证未批改、批改、超时交卷与排名同分等状态，教师手机页表格通过浏览器复验。3183 已加载新版，验证师生入口时没有新增考卷。[逐题统计复验](../.runtime/goal-exam-statistics-oprIK1/evidence.json) · [3183 入口](../.runtime/goal-exams-live-CzeHWU/evidence.json)
- 题库按 A01–B21、ROSMan、TonyPi、小派及其余课程的顺序组织，汇集当前目录 41 个关卡的 176 道题。现有选择、代码和结构化验收题可选入试卷，人工操作和录屏题以简答形式供教师评分。教师可搜索、选题、调整顺序及分值后发布。隔离浏览器验证教师组卷、学生作答和答案键隔离。[题库组卷和发布](../.runtime/goal-exam-bank-AnRNmp/evidence.json)
- 教师可在 Python 编程题启用试运行。学生在有效考试时段执行代码，读取隔离运行输出或报错。运行练习与计时、交卷和评分分别记录。隔离浏览器实跑代码及错误示例，并复验成绩、断网草稿、编辑冲突、重启恢复和管理员人员汇总。[Python 考试验收](../.runtime/goal-exam-python-ZbQDY3/evidence.json)
- ROSMan 原地转向和连续步态、小派双段运控入卷后，可由教师开启课内模拟，在答题页读取步数、停步状态和收尾零速帧。TonyPi 题带入课程原动作表，教师可查阅只修改第二帧的参考表。含 JSON 或地图参数的题干保留原换行。隔离浏览器核对七题组卷、模拟正反例和参考答案权限，3183 核对新版题库。[机器人题目组卷与试运行](../.runtime/goal-exam-bank-FAZwuI/evidence.json) · [3183 复验](../.runtime/goal-bank-coins-live-C5PSmC/evidence.json)
- 固定互动题对照后，41 个关卡的题库增至 186 道。补入 A01 三张代码卡与三种故障诊断、A10 的 OCI 归档判别、A11 的端口、话题与消息类型三种故障定位。A06 往返预测沿用课堂单选项。A01 和 A06 的课堂练习与题库共用选项及答案，隔离浏览器核对两处一致。3183 核对 186 道题及 A01 两种屏宽的原终端流程，全量 188 项通过。[互动题对照](../.runtime/goal-exam-bank-biS1m5/evidence.json) · [3183 题库](../.runtime/goal-bank-coins-live-G2PJFJ/evidence.json) · [A01 终端](../.runtime/goal-first-live-terminal-kKvzb2/evidence.json) · [测试日志](../.runtime/goal-fixed-quiz-bank-regression.log)
- 操作和录屏验收转简答时保留原关卡量表为教师评分参考。批阅页区分题库来源、评分参考和学生答卷。单个 JSON 案例提供只含该案例 ID 的起步格式，参考结果使用同一格式。隔离浏览器用八题试卷完成组卷、发布、作答提交及手机教师审阅，验证量表和参考结果对学生隐藏。3183 再核对新版题库。[隔离批卷](../.runtime/goal-exam-bank-uPPjTZ/evidence.json) · [3183 教师入口](../.runtime/goal-bank-coins-live-OIiPS9/evidence.json)

## 学习币与人员管理

- 新账号注册一次获赠 200 学习币。钱包明示「学习币仅流通后可找老师兑换，1 币 = 1 元」。目前以论坛悬赏被采纳到账认定流通，钱包分列可用余额、占用金额和可兑换金额。旧账号的历史赠送分录保留原额，已锁定的历史兑换沿用原报价。
- 教师在独立工作台处理兑换。申请先占用可兑换学习币，教师接单并登记线下付款后扣账。测试覆盖纯赠送币无法兑换、真实悬赏到账、重复占用拦截、撤回、接单、登记和只扣账一次。手机视口验证教师接单、结算表单以及处理后的列表更新。测试使用隔离数据库。[教师手机复验](../.runtime/goal-coin-exchange-exkH5i/evidence.json)
- 管理后台的人员页按平台账号汇总通关、线下实训、考试已交卷与已发布成绩场次、学习币账本余额。3183 用桌面教师、手机学生和管理员身份复验新入口、题库题数、200 币注册赠送和角色隔离。[3183 浏览器复验](../.runtime/goal-bank-coins-live-fSXqvi/evidence.json)
- 本轮全量 188 项通过。课程校验覆盖 41 个关卡、20 个基础课包、53 个替代版本，实跑 40 组本机示例及 50 组课包工具用例。[全量测试日志](../.runtime/goal-bank-coins-final-regression.log) · [课程回归日志](../.runtime/goal-bank-coins-curriculum.log)
- 机器人考试更新后，全量 188 项再次通过，21 关的 45 个路线入口在桌面和手机复验。隔离库的 16 个自动关逐关验证拒绝、纠错通过和历史，3 个操作关及 2 个视频关用合成证据重跑教师审核。3183 正式与试用库仍无已启用的授权工位，真实 SSH、VPN 验收待教师分配环境。[全量测试](../.runtime/goal-robot-exam-regression.log) · [课程入口](../.runtime/goal-browser-all-bQIwj2/browser-results.json) · [逐关验收](../.runtime/goal-assessment-all-P8qafQ/full-assessment-verification.json)

## 零基础到赛道开发

- 总 README 按入门、补齐工具、选赛道及交付第一个任务组织，并索引 10 个子系统 README。逐一核对 61 个项目内链接。[总 README](../README.md)
- 睿抗、点球、绕桩、赛跑和具身任务的赛道页新增「第一个开发任务」，逐赛道给出可先离线完成的最小任务、小成果及起步关卡入口。隔离浏览器用通过状态样例检查训练营转入赛道，5 条赛道在两种屏宽打开。隔离库实测赛跑计时题错答、纠正与历史，3183 复验 5 个入口。[隔离学员流程](../.runtime/goal-competition-starter-FB3vRn/evidence.json) · [3183 赛道入口](../.runtime/goal-competition-starter-live-ofxWZJ/evidence.json)
- 五条起步路线接入站内隔离 Python，可编辑示例和公开输入。隔离浏览器实跑每条路线的基线和一个修改案例，覆盖目标丢失、容差、检测延迟、时间戳反序及同时异常的优先级。正式验收历史在练习时保持空白，赛跑另验证独立提交。3183 重跑五条基线。五项边界或异常改写为选卷简答，题库增至 191 道。[隔离学员流程](../.runtime/goal-competition-starter-cT4zZE/evidence.json) · [3183 运行](../.runtime/goal-competition-starter-live-ed78ar/evidence.json) · [3183 题库](../.runtime/goal-bank-coins-live-qruiOF/evidence.json)
- 五条赛道起步终端可下载上一轮的完整 `.py` 和对应输出。3183 浏览器下载五组实际运行结果，在新目录使用本机 Python 复跑，标准输出与记录逐行一致。另验证后续未运行的编辑不改变已运行代码，恢复示例会收起下载按钮。学习续学及备赛联动 12 项通过。[下载与复跑](../.runtime/goal-competition-starter-live-xy2dig/evidence.json) · [联动测试](../.runtime/goal-competition-replay-tests.log)
- 使用同一隔离学生账号，从训练营第一关起顺序完成 10 关。6 个自动关逐一纠错重交，4 个视频关退回、补交且经教师通过。首次实机和模拟赛使用合成视频、课包放行与预约凭证，确认实训关联及机型限定生效。最后一项视频待审时为 7/8 项必修通过。通过后用同一账号在 390 px 浏览器沿实际进度进入点球赛道和起步终端，运行得到未检球应等待的输出。[同一账号的全程提交](../.runtime/goal-rookie-full-journey-1dMTdQ/full-assessment-verification.json) · [手机交接流程](../.runtime/goal-rookie-handoff-browser-l2kGTX/evidence.json)
- 基础必修全过且只剩实机关时，训练营和实机课页显示「查看离线起步任务」。新账号未达到条件时无该入口。隔离账号实测 6/8 时出现链接，7/8 待审时在手机从该入口运行点球起步代码，正式进度仍为 7/8。教师审核通过后才显示 8/8 通关。3183 静态脚本与工作区一致，两套库目前均无已启用授权工位或这两道课的放行。[逐关流程](../.runtime/goal-rookie-full-journey-caGJ5G/full-assessment-verification.json) · [待审期间进入点球](../.runtime/goal-rookie-handoff-browser-am9E2y/evidence.json) · [审核通过后切换状态](../.runtime/goal-rookie-handoff-browser-vsuGrd/evidence.json) · [9 项回归](../.runtime/goal-rookie-offline-handoff-tests.log)
- 「首次实机」新增站内 Python 停稳复算。现用 devices 1.0.6 的第二轮无遮挡样例在 900 ms 确认停稳，遮挡和仅有动作日志均无法确认。手机与桌面验证恢复一帧仍不足、恢复两帧可确认，输出与原课包三组记录一致。正式视频验收入口保留，练习运行未生成提交。相关证据判别题已入题库。[3183 停稳终端](../.runtime/goal-stop-evidence-live-Mzml6J/evidence.json)
- 「模拟赛」新增已运行四轮记录下载，包含控制器、课堂规则、挡板条件、四轮结果和逐步事件。3183 在 390 和 1440 px 下载基线与绕行两组，用学生所见的 competition 1.0.7 课包重跑。两组的得分、用时、检查点与逐步事件一致。尚未运行的编辑只影响「当前控制器」下载，不改变四轮记录。针对挡板、失分与单变量复跑的简答题已入库。[跨环境复跑](../.runtime/goal-scrimmage-export-live-UYUKdT/evidence.json) · [3183 教师题库](../.runtime/goal-bank-coins-live-eCG2Li/evidence.json)
- Python 和 JSON 在本行起括号且同一行已有元素时会继续缩进。3183 复验 18 个输入入口、移动换行和整段输入，隔离 Python 运行输出正确。另在隔离考试验证移动换行后的 Python 列表能试运行。[课程输入回归](../.runtime/goal-code-indent-live-2e9mJA/evidence.json) · [考试隔离复验](../.runtime/goal-exam-python-mCfPvg/evidence.json)

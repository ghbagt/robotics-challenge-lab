# 课程验收矩阵

50 关，15 条路线，20 个真机相关关卡。图示列为自绘原理图加来源图数量。逐关检查图源、参考资料、操作步骤与预期结果、源码入口和验收要求。真机状态以平台正式库中与源码包哈希匹配的复测记录为准。

已解包检查 50 个真机 ZIP 的离线工具与测试。矩阵列明基础样例、配套命令及现场步骤各自的检查结果。

| ID | 关卡 | 图示 | 资料来源 | 实操步骤 | 工程 | 通关方式 | 工程验证 | 基线真机状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| rookie-first | 零基础第一课 · 打开终端并运行程序 | 1＋1 | 7 | 6 | foundations 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；2 条配套命令符合预期 | 本机或仿真实验 |
| rookie-route | 桌面模拟 · 编排第一条机器人路线 | 1＋0 | 1 | 3 | perception 1.0.0 | 路线自动验收 | 基础样例和离线测试通过 | 本机或仿真实验 |
| rookie-python-travel | 第一段 Python 控制计算 · 写位移函数 | 1＋0 | 3 | 4 | foundations 1.0.0 | 隔离 Python 评测 | 基础样例和离线测试通过 | 本机或仿真实验 |
| rookie-message | 控制消息 · 核对速度、单位与方向 | 1＋0 | 5 | 3 | perception 1.0.0 | 隔离 Python 评测 | 基础样例和离线测试通过 | 本机或仿真实验 |
| rookie-vision-record | 视觉实作 · 找到球与场地线 | 1＋2 | 5 | 3 | perception 1.0.0 | 证据视频审核 | 基础样例和离线测试通过 | 本机或仿真实验 |
| rookie-reproduce | 项目复现 · 从 GitHub 运行到改动 | 1＋0 | 2 | 3 | perception 1.0.0 | 证据视频审核 | 基础样例和离线测试通过 | 本机或仿真实验 |
| rookie-decision | 比赛程序实作 · 让机器人知道下一步做什么 | 1＋0 | 2 | 3 | foundations 1.0.0 | 隔离 Python 评测 | 基础样例和离线测试通过 | 本机或仿真实验 |
| rookie-physical | 首次实机 · 低速动作、停机与排障 | 1＋2 | 6 | 4 | devices 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| rookie-scrimmage | 模拟赛 · 把规则变成测试与验收 | 1＋2 | 4 | 4 | competition 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| safety | 设备入门与电池安全 | 1＋2 | 3 | 1 | devices 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| linux | Linux · 终端、文件与日志 | 1＋0 | 5 | 2 | foundations 1.0.0 | bash | 基础样例和离线测试通过；1 条配套命令符合预期 | 本机或仿真实验 |
| ssh | SSH 登录课程练习环境 | 1＋0 | 2 | 1 | deployment 1.0.0 | 操作凭证核验 | 基础样例和离线测试通过；1 条配套命令符合预期；教务分配的实际环境待核验 | 本机或仿真实验 |
| vpn | 学校与课程授权网络 | 1＋0 | 1 | 1 | deployment 1.0.0 | 操作凭证核验 | 基础样例和离线测试通过；教务分配的实际环境待核验 | 本机或仿真实验 |
| python | Python · 动作列表与运动量 | 1＋0 | 2 | 2 | foundations 1.0.0 | 隔离 Python 评测 | 基础样例和离线测试通过 | 本机或仿真实验 |
| python-function | Python 编程验收 · 位移函数 | 1＋0 | 4 | 3 | foundations 1.0.0 | 隔离 Python 评测 | 基础样例和离线测试通过 | 本机或仿真实验 |
| git | Git 记录一次可复查修改 | 1＋0 | 4 | 3 | foundations 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；1 条配套命令符合预期 | 本机或仿真实验 |
| docker | Docker 镜像、容器和可复现环境 | 1＋0 | 4 | 3 | foundations 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；需 Docker 引擎和镜像 | 本机或仿真实验 |
| ros | ROS 1 Noetic · 节点、话题与 Twist | 1＋0 | 2 | 1 | perception 1.0.0 | 隔离 Python 评测 | 基础样例和离线测试通过；需实际 ROS 2；实际 ROS 2 节点通信待核验 | 本机或仿真实验 |
| vision-hsv | 经典视觉 · 红球二值化与质心 | 1＋4 | 10 | 3 | perception 1.0.0 | 结构化结果 | 基础样例和离线测试通过 | 本机或仿真实验 |
| vision-line | 经典视觉 · 白线拟合与方向 | 1＋2 | 7 | 4 | perception 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| vision-yolo | YOLO · 检测框与置信度 | 1＋4 | 6 | 1 | perception 1.0.0 | 结构化结果 | 基础样例和离线测试通过；需授权权重和外部样图 | 本机或仿真实验 |
| ai-tools | 用 AI 辅助读代码与排错 | 1＋0 | 1 | 1 | foundations 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| project-repro | 复现 GitHub 具身智能项目 | 1＋0 | 4 | 3 | deployment 1.0.0 | 操作凭证核验 | 基础样例和离线测试通过；需课程指定仓库 | 本机或仿真实验 |
| device-motion | 机器人驱动与控制方式 | 1＋3 | 9 | 1 | devices 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| image-setup | 官方镜像、版本与首次启机 | 1＋0 | 12 | 3 | devices 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项；需授权设备镜像 | 需现场复核 |
| rosman-actions | ROSMan · 基础动作组与启停 | 1＋1 | 5 | 1 | devices 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| tonypi-actions | TonyPi Pro · 动作组和阈值调试 | 1＋2 | 7 | 1 | devices 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| sixleg-walk | SpiderPi / ROSpider · 六足步态 | 1＋2 | 9 | 3 | devices 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| minipi-motion | Mini Pi+ · 第一条 Twist 与停车 | 1＋0 | 3 | 1 | devices 1.0.0 | 结构化结果 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| minipi-rl | Mini Pi+ · 强化学习仿真复现 | 1＋1 | 6 | 3 | deployment 1.0.0 | 操作凭证核验 | 基础样例和离线测试通过；2 条配套命令符合预期；外部仿真与训练待核验 | 本机或仿真实验 |
| raicom-scene | 睿抗 · 人形场景任务分解 | 1＋2 | 4 | 1 | competition 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| penalty-prepare | 点球 · 球心、方向与对正 | 1＋0 | 3 | 1 | competition 1.0.0 | 结构化结果 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| slalom-prepare | 绕桩 · 标线、障碍与转向 | 1＋2 | 4 | 1 | competition 1.0.0 | 结构化结果 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| sprint-prepare | 赛跑 · 起步、直行与停车 | 1＋2 | 7 | 3 | competition 1.0.0 | 结构化结果 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| tonypi-dance-beats | TonyPi 舞蹈 1 · 拍点、提前量与动作时长 | 1＋0 | 4 | 3 | tonypi-dance 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| tonypi-dance-cues | TonyPi 舞蹈 2 · 语音与视觉动作触发 | 1＋0 | 2 | 3 | tonypi-dance 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| minipi-dance-clip | 小派舞蹈 1 · 从人体视频到参考动作 | 1＋0 | 4 | 3 | minipi-dance 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| minipi-dance-train | 小派舞蹈 2 · 策略观测、奖励和终止 | 1＋0 | 2 | 3 | minipi-dance 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| minipi-dance-replay | 小派舞蹈 3 · 仿真回放、误差和部署核对 | 1＋0 | 2 | 3 | minipi-dance 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| minipi-soccer-calibration | 小派足球 1 · 相机标定与地面投影 | 1＋0 | 4 | 3 | minipi-soccer 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| minipi-soccer-ball | 小派足球 2 · 找球、对正与丢球停车 | 1＋0 | 5 | 3 | minipi-soccer 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| ssl-ball-freshness | 小型组足球 · 裁判消息与视觉时效 | 1＋0 | 5 | 3 | ssl-soccer 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| ssl-referee-gate | 小型组足球 · 裁判包乱序与重启决策 | 1＋0 | 2 | 3 | ssl-referee 1.0.0 | 情境／证据题 | 基础样例和离线测试通过 | 本机或仿真实验 |
| embodied-task | 具身任务 · 感知到动作闭环 | 1＋2 | 6 | 1 | competition 1.0.0 | 情境／证据题 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| hardware-video | 机型实训验收 · 首次开机与停止 | 1＋2 | 7 | 1 | devices 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| raicom-video | 睿抗场景实训视频验收 | 1＋2 | 5 | 1 | competition 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| penalty-video | 点球实训视频验收 | 1＋3 | 8 | 3 | competition 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| slalom-video | 绕桩实训视频验收 | 1＋1 | 2 | 1 | competition 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| sprint-video | 赛跑实训视频验收 | 1＋0 | 3 | 1 | competition 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |
| embodied-video | 具身任务实训视频验收 | 1＋2 | 5 | 1 | competition 1.0.0 | 证据视频审核 | 基础样例和离线测试通过；离线跳过 1 项 | 需现场复核 |

## 候选源码版本

管理员可在源码发布中选择候选版本进行暂存或发布。各版本的真机复测记录按实际使用的包摘要登记。

| 关卡 ID | 工程版本 | 真机候选机型 | 工程验证 |
| --- | --- | --- | --- |
| rookie-first | foundations 1.0.7 | 无真机包 | 基础样例和离线测试通过 |
| rookie-python-travel | foundations 1.0.3 | 无真机包 | 基础样例和离线测试通过；1 条配套命令符合预期；空白练习会提示学生实现 |
| rookie-message | perception 1.0.4 | 无真机包 | 基础样例和离线测试通过；5 条配套命令符合预期 |
| rookie-message | perception 1.0.7 | 无真机包 | 基础样例和离线测试通过；5 条配套命令符合预期 |
| rookie-vision-record | perception 1.0.1 | 无真机包 | 基础样例和离线测试通过；离线跳过 3 项；1 条配套命令符合预期 |
| rookie-physical | devices 1.0.6 | ROSMan、TonyPi Pro、SpiderPi、ROSpider、Mini Pi+ | 基础样例和离线测试通过；离线跳过 1 项；2 条配套命令符合预期 |
| rookie-scrimmage | competition 1.0.7 | ROSMan、TonyPi Pro、SpiderPi、ROSpider、Mini Pi+ | 基础样例和离线测试通过；2 条配套命令符合预期 |
| linux | foundations 1.0.4 | 无真机包 | 基础样例和离线测试通过；2 条配套命令符合预期 |
| linux | foundations 1.0.5 | 无真机包 | 基础样例和离线测试通过；1 条配套命令符合预期 |
| ssh | deployment 1.0.2 | 无真机包 | 基础样例和离线测试通过；2 条配套命令符合预期；教务分配的实际环境待核验 |
| vpn | deployment 1.0.2 | 无真机包 | 基础样例和离线测试通过；3 条配套命令符合预期；教务分配的实际环境待核验 |
| python | foundations 1.0.6 | 无真机包 | 基础样例和离线测试通过 |
| python-function | foundations 1.0.3 | 无真机包 | 基础样例和离线测试通过；1 条配套命令符合预期；空白练习会提示学生实现 |
| git | foundations 1.0.1 | 无真机包 | 基础样例和离线测试通过；2 条配套命令符合预期 |
| docker | foundations 1.0.2 | 无真机包 | 基础样例和离线测试通过；2 条配套命令符合预期；可选引擎运行待实测 |
| ros | perception 1.0.3 | 无真机包 | 基础样例和离线测试通过；3 条配套命令符合预期；实际 ROS 2 节点通信待核验 |
| ros | perception 1.0.8 | 无真机包 | 基础样例和离线测试通过；实际 ROS 1 环境通信另行核验 |
| vision-hsv | perception 1.0.1 | 无真机包 | 基础样例和离线测试通过；离线跳过 3 项；1 条配套命令符合预期（含视觉 1 条） |
| vision-hsv | perception 1.0.6 | 无真机包 | 基础样例和离线测试通过；离线跳过 6 项；2 条配套命令符合预期（含视觉 2 条） |
| vision-line | perception 1.0.1 | 无真机包 | 基础样例和离线测试通过；离线跳过 3 项；2 条配套命令符合预期（含视觉 2 条） |
| vision-line | perception 1.0.5 | 无真机包 | 基础样例和离线测试通过；离线跳过 5 项；3 条配套命令符合预期（含视觉 3 条） |
| vision-yolo | perception 1.0.2 | 无真机包 | 基础样例和离线测试通过；离线跳过 6 项；2 条配套命令符合预期（含视觉 2 条） |
| project-repro | deployment 1.0.3 | 无真机包 | 基础样例和离线测试通过；1 条配套命令符合预期 |
| image-setup | devices 1.0.5 | ROSMan、TonyPi Pro、SpiderPi、ROSpider、Mini Pi+ | 基础样例和离线测试通过；离线跳过 1 项 |
| rosman-actions | devices 1.0.3 | ROSMan | 基础样例和离线测试通过；2 条配套命令符合预期 |
| tonypi-actions | devices 1.0.4 | TonyPi Pro | 基础样例和离线测试通过；离线跳过 2 项；3 条配套命令符合预期 |
| sixleg-walk | devices 1.0.1 | SpiderPi、ROSpider | 基础样例和离线测试通过；离线跳过 1 项；1 条配套命令符合预期 |
| sixleg-walk | devices 1.0.7 | SpiderPi、ROSpider | 基础样例和离线测试通过；离线跳过 1 项；5 条配套命令符合预期 |
| minipi-motion | devices 1.0.2 | Mini Pi+ | 基础样例和离线测试通过；离线跳过 2 项；1 条配套命令符合预期 |
| minipi-rl | deployment 1.0.1 | 无真机包 | 基础样例和离线测试通过；1 条配套命令符合预期；外部仿真与训练待核验 |
| minipi-rl | deployment 1.0.4 | 无真机包 | 基础样例和离线测试通过；2 条配套命令符合预期；独立仿真重跑需可选依赖 |
| raicom-scene | competition 1.0.1 | ROSMan | 基础样例和离线测试通过；离线跳过 1 项 |
| raicom-scene | competition 1.0.6 | ROSMan | 基础样例和离线测试通过；离线跳过 3 项；1 条配套命令符合预期 |
| penalty-prepare | competition 1.0.1 | TonyPi Pro | 基础样例和离线测试通过；离线跳过 1 项 |
| penalty-prepare | competition 1.0.3 | TonyPi Pro | 基础样例和离线测试通过；离线跳过 2 项 |
| slalom-prepare | competition 1.0.1 | Mini Pi+ | 基础样例和离线测试通过；离线跳过 1 项 |
| slalom-prepare | competition 1.0.2 | Mini Pi+ | 基础样例和离线测试通过；离线跳过 1 项；1 条配套命令符合预期 |
| sprint-prepare | competition 1.0.1 | Mini Pi+、ROSMan | 基础样例和离线测试通过；离线跳过 1 项 |
| sprint-prepare | competition 1.0.4 | Mini Pi+、ROSMan | 基础样例和离线测试通过；离线跳过 2 项；1 条配套命令符合预期 |
| sprint-prepare | competition 1.0.8 | Mini Pi+、ROSMan | 基础样例和离线测试通过；离线跳过 2 项；2 条配套命令符合预期 |
| embodied-task | competition 1.0.1 | SpiderPi、ROSpider | 基础样例和离线测试通过；离线跳过 1 项 |
| embodied-task | competition 1.0.5 | ROSpider、SpiderPi | 基础样例和离线测试通过；离线跳过 3 项；1 条配套命令符合预期；空白练习会提示学生实现 |
| raicom-video | competition 1.0.1 | ROSMan | 基础样例和离线测试通过；离线跳过 1 项 |
| raicom-video | competition 1.0.6 | ROSMan | 基础样例和离线测试通过；离线跳过 3 项；1 条配套命令符合预期 |
| penalty-video | competition 1.0.1 | TonyPi Pro | 基础样例和离线测试通过；离线跳过 1 项 |
| penalty-video | competition 1.0.3 | TonyPi Pro | 基础样例和离线测试通过；离线跳过 2 项；1 条配套命令符合预期 |
| penalty-video | competition 1.0.9 | TonyPi Pro | 基础样例和离线测试通过；离线跳过 2 项；3 条配套命令符合预期 |
| slalom-video | competition 1.0.1 | Mini Pi+ | 基础样例和离线测试通过；离线跳过 1 项 |
| slalom-video | competition 1.0.2 | Mini Pi+ | 基础样例和离线测试通过；离线跳过 1 项 |
| sprint-video | competition 1.0.1 | Mini Pi+、ROSMan | 基础样例和离线测试通过；离线跳过 1 项 |
| sprint-video | competition 1.0.4 | Mini Pi+、ROSMan | 基础样例和离线测试通过；离线跳过 2 项；1 条配套命令符合预期 |
| embodied-video | competition 1.0.1 | SpiderPi、ROSpider | 基础样例和离线测试通过；离线跳过 1 项 |
| embodied-video | competition 1.0.5 | ROSpider、SpiderPi | 基础样例和离线测试通过；离线跳过 3 项；1 条配套命令符合预期 |

## 测试运行明细

标准库模式执行基础样例和单元测试。依赖模式只在检测到指定版本的 NumPy 与 OpenCV 时执行。依赖模式仍可能跳过仅随真机 ZIP 提供的工具测试。外部训练环境、官方仓库、指定 ROS 或 VPN 环境和现场运行的状态在表中单独提示。

视觉依赖检测结果为NumPy 2.2.6 / OpenCV 4.11.0.86。可使用 CURRICULUM_VISION_DEPS 指定项目内已安装的锁定依赖目录。

课堂模拟赛网页版与解包后的 Python 工程 1.0.7 逐项比对了 24 轮和 347 条事件，覆盖示例、绕行、提前停车、越界、缺少停车和超时，事件、位置、时间及分数一致。

| 共享工程 | 标准库测试 | 视觉依赖测试 |
| --- | --- | --- |
| competition@1.0.0 | 5 项通过，1 项跳过 | 无此专项 |
| competition@1.0.1 | 5 项通过，1 项跳过 | 无此专项 |
| competition@1.0.2 | 7 项通过，1 项跳过 | 无此专项 |
| competition@1.0.3 | 6 项通过，2 项跳过 | 7 项通过，1 项跳过 |
| competition@1.0.4 | 5 项通过，2 项跳过 | 6 项通过，1 项跳过 |
| competition@1.0.5 | 8 项通过，3 项跳过 | 10 项通过，1 项跳过 |
| competition@1.0.6 | 8 项通过，3 项跳过 | 10 项通过，1 项跳过 |
| competition@1.0.7 | 7 项通过 | 无此专项 |
| competition@1.0.8 | 11 项通过，2 项跳过 | 12 项通过，1 项跳过 |
| competition@1.0.9 | 12 项通过，2 项跳过 | 13 项通过，1 项跳过 |
| deployment@1.0.0 | 5 项通过 | 无此专项 |
| deployment@1.0.1 | 5 项通过 | 无此专项 |
| deployment@1.0.2 | 10 项通过 | 无此专项 |
| deployment@1.0.3 | 6 项通过 | 无此专项 |
| deployment@1.0.4 | 10 项通过 | 无此专项 |
| devices@1.0.0 | 4 项通过，1 项跳过 | 无此专项 |
| devices@1.0.1 | 9 项通过，1 项跳过 | 无此专项 |
| devices@1.0.2 | 7 项通过，2 项跳过 | 无此专项 |
| devices@1.0.3 | 11 项通过 | 无此专项 |
| devices@1.0.4 | 8 项通过，2 项跳过 | 9 项通过，1 项跳过 |
| devices@1.0.5 | 6 项通过，1 项跳过 | 无此专项 |
| devices@1.0.6 | 7 项通过，1 项跳过 | 无此专项 |
| devices@1.0.7 | 15 项通过，1 项跳过 | 无此专项 |
| foundations@1.0.0 | 4 项通过 | 无此专项 |
| foundations@1.0.1 | 4 项通过 | 无此专项 |
| foundations@1.0.2 | 7 项通过 | 无此专项 |
| foundations@1.0.3 | 9 项通过 | 无此专项 |
| foundations@1.0.4 | 4 项通过 | 无此专项 |
| foundations@1.0.5 | 2 项通过 | 无此专项 |
| foundations@1.0.6 | 3 项通过 | 无此专项 |
| foundations@1.0.7 | 2 项通过 | 无此专项 |
| minipi-dance@1.0.0 | 10 项通过 | 无此专项 |
| minipi-soccer@1.0.0 | 7 项通过 | 无此专项 |
| perception@1.0.0 | 4 项通过 | 无此专项 |
| perception@1.0.1 | 6 项通过，3 项跳过 | 9 项通过 |
| perception@1.0.2 | 2 项通过，6 项跳过 | 8 项通过 |
| perception@1.0.3 | 7 项通过 | 无此专项 |
| perception@1.0.4 | 6 项通过 | 无此专项 |
| perception@1.0.5 | 6 项通过，5 项跳过 | 11 项通过 |
| perception@1.0.6 | 6 项通过，6 项跳过 | 12 项通过 |
| perception@1.0.7 | 6 项通过 | 无此专项 |
| perception@1.0.8 | 1 项通过 | 无此专项 |
| ssl-referee@1.0.0 | 9 项通过 | 无此专项 |
| ssl-soccer@1.0.0 | 5 项通过 | 无此专项 |
| tonypi-dance@1.0.0 | 6 项通过 | 无此专项 |

## 真机 ZIP 离线工具检查

逐个解包并运行自带测试。采集命令使用本地离线样本生成清单，检查 ZIP 和原件摘要。现场状态由后台实测复核确定。

| 关卡和版本 | 标准库测试 | 视觉依赖测试 | 采集命令 |
| --- | --- | --- | --- |
| devices@1.0.0-rookie-physical | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.6-rookie-physical | 8 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.0-rookie-scrimmage | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.7-rookie-scrimmage | 7 项通过 | 无此专项 | 验收脚本未直接调用 |
| devices@1.0.0-safety | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.0-device-motion | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.0-image-setup | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.5-image-setup | 7 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.0-rosman-actions | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.3-rosman-actions | 11 项通过 | 无此专项 | 验收脚本未直接调用 |
| devices@1.0.0-tonypi-actions | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.4-tonypi-actions | 9 项通过，1 项跳过 | 10 项通过 | 验收脚本未直接调用 |
| devices@1.0.0-sixleg-walk | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.1-sixleg-walk | 10 项通过 | 无此专项 | 验收脚本未直接调用 |
| devices@1.0.7-sixleg-walk | 16 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.0-minipi-motion | 5 项通过 | 无此专项 | 精确摘要复现 |
| devices@1.0.2-minipi-motion | 9 项通过 | 无此专项 | 验收脚本未直接调用 |
| competition@1.0.0-raicom-scene | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-raicom-scene | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.6-raicom-scene | 9 项通过，2 项跳过 | 11 项通过 | 验收脚本未直接调用 |
| competition@1.0.0-penalty-prepare | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-penalty-prepare | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.3-penalty-prepare | 7 项通过，1 项跳过 | 8 项通过 | 验收脚本未直接调用 |
| competition@1.0.0-slalom-prepare | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-slalom-prepare | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.2-slalom-prepare | 8 项通过 | 无此专项 | 验收脚本未直接调用 |
| competition@1.0.0-sprint-prepare | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-sprint-prepare | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.4-sprint-prepare | 6 项通过，1 项跳过 | 7 项通过 | 验收脚本未直接调用 |
| competition@1.0.8-sprint-prepare | 12 项通过，1 项跳过 | 13 项通过 | 精确摘要复现 |
| competition@1.0.0-embodied-task | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-embodied-task | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.5-embodied-task | 9 项通过，2 项跳过 | 11 项通过 | 验收脚本未直接调用 |
| devices@1.0.0-hardware-video | 5 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.0-raicom-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-raicom-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.6-raicom-video | 9 项通过，2 项跳过 | 11 项通过 | 验收脚本未直接调用 |
| competition@1.0.0-penalty-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-penalty-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.3-penalty-video | 7 项通过，1 项跳过 | 8 项通过 | 验收脚本未直接调用 |
| competition@1.0.9-penalty-video | 13 项通过，1 项跳过 | 14 项通过 | 精确摘要复现 |
| competition@1.0.0-slalom-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-slalom-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.2-slalom-video | 8 项通过 | 无此专项 | 验收脚本未直接调用 |
| competition@1.0.0-sprint-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-sprint-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.4-sprint-video | 6 项通过，1 项跳过 | 7 项通过 | 验收脚本未直接调用 |
| competition@1.0.0-embodied-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.1-embodied-video | 6 项通过 | 无此专项 | 精确摘要复现 |
| competition@1.0.5-embodied-video | 9 项通过，2 项跳过 | 11 项通过 | 验收脚本未直接调用 |

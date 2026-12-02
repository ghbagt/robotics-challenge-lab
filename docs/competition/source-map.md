# 竞赛规则、本地归档与课程入口

规则按主办方、届次、分组和阶段核对。表里的本地相对路径从 `E:/文件` 起算，供课程维护者定位原件。平台发布讲义、可授权的课包和官方来源。队伍提交的材料以项目现有权限管理。

| 赛道与机型 | 赛规或任务书 | 本地代码、复现入口和课程 |
| --- | --- | --- |
| CRAIC 仿人短跑 · Mini Pi+ | 2026 省赛任务书《机器人及人工智能-仿人短跑赛》。正式版与场地任务书单独留档 | `人工智能大赛26年资料整理/赛跑`。一组国赛交付从 `国赛短跑/src/move_forward_ball20260526` 读起，先看 `move_forward_sprint_node.py` 的起跑与停止，再读 `lane_detector_node.py` 的画面观测。另一组从 `仿人短跑省赛国赛mini pi/aaaroborun_all_run_0716_8/README.md` 读集成方式，对照 `zedlane.py` 与头部姿态脚本。教学复核起跑、纠偏、计时和停稳。现有课 `sprint-prepare`、`sprint-video`。 |
| CRAIC 仿人障碍跑 · Mini Pi+ | 2026 省赛任务书《机器人及人工智能-仿人障碍跑》 | `人工智能大赛26年资料整理/绕桩`。国二归档的 `README_TRANSFER_OFFICIAL_SPRINT.md` 和 `docs/源码结构说明.md` 是入口。先读 `competition_pillar_xy_node.py` 和 `pillar_distance/projection.py`，再读 `compat_cmd_vel_to_joy.py` 和 `competition_legacy_joy_sprint_node.py`。从录制数据复算测距，再对照桩序、转向状态和丢失观测停车。国一队 ZIP 单列版本。现有课 `slalom-prepare`、`slalom-video`。 |
| CRAIC 舞蹈 · Mini Pi+ | 第 28 届公布仿人单人舞、仿人多人舞。本地四份湖北省赛任务书覆盖其他项目，舞蹈设备、音乐和计分仍待对照对应赛区细则 | `miniPi机械手/高擎技术资料` 的《HT-Pi Plus 强化学习舞蹈动作训练baseline》和《20260122真机部署使用文档》。专线 `minipi-dance` 有参考裁剪、策略跟踪和回放部署核对三关。真机交付继续校验主控、实际 launch 文件、自由度及关节顺序。 |
| RoboCup 足球 · 小型组 SSL | 2026 中国赛官方 PDF，第 2.1 和 2.3 节说明十一台移动机器人和 0.18 m × 0.15 m 圆筒限界。国际赛事另按当届分区规则 | 以 SSL-Vision、Game Controller、grSim 和 Sumatra 的模拟链路为课程来源。先完成场地坐标和球观测时效，再用裁判包字段和合成回放做开放比赛的状态判断。后续接走位、传球、射门、守门和多机器人角色分配。小型组使用符合该组规则的移动机器人。 |
| 小派人形足球 · 备赛参考 | 2026 中国赛「类人组」第 2.3 节单列 Small，允许直立高度至 110 cm、质量至 15 kg。还需按实际工位测腿长、臂展、头高、质量、电池容量与计算单元位置，并核对当届报名通知 | `robocup&智能机器人大赛/robocup1-master` 的 `识别/football_detectcpp` 用 D455、YOLO、DDS，`定位/robocup_locator_v1.1` 用作本地化阅读，`roboCup_sdk/roboCup_sdk` 用作行为树和接口阅读。这份是 G1 方向示例，训练小派时另用小派的相机标定、运动接口和踢球执行契约。 |
| 中国机器人大赛暨 RoboCup 中国赛 · 舞蹈表演 · TonyPi 系列 | 2026 年度选拔赛、总决赛各有规则版本，归属中国机器人大赛赛区。RoboCupJunior OnStage 另有报名与规则 | `桌面文件/机器人跳舞` 的 `README_dance_by_beat.md`、`dance_by_beat.py`、`run_with_mock_beat.py`。动作原件位于 `桌面文件/TonyPi/ActionGroups`。现有课 `tonypi-dance-beats`、`tonypi-dance-cues`，另复用动作组基础。技术依据另查 `实验教学大赛/TonyPi Pro人形机器人专业开发套件（2025版）`。 |
| CRAIC 仿人点球 · TonyPi 系列 | 2026 省赛任务书《机器人及人工智能-仿人点球》 | `人工智能大赛26年资料整理/点球` 的国二 README、国三技术文档和动作包。用球心偏差、置信度、接近及对正串接已授权动作组。遮挡时核对从上次观测到停止的分支。现有课 `penalty-prepare`、`penalty-video`。 |
| 睿抗 · ROSMan 人形场景 | 本地 `robocom/培训/同学拷贝文件/睿抗赛人形比赛文件` 已定位。核对现场科目和竞赛通知 | 站内教学以识别标志、越过低障碍、状态切换和停机为主。现有课 `rosman-actions`、`raicom-scene`、`raicom-video`。 |
| CRAIC 具身智能任务 · SpiderPi / ROSpider | 2026 省赛任务书《机器人及人工智能-具身智能任务赛》 | `人工智能大赛26年资料整理/具身智能` 内按设备分开。ROSpider 读 `craic_competition.py`、`shape_recognition.py`、`slidelines_avoid.py`、`s_path_move.py`。SpiderPi 从 `六足/main.py`、`match.py` 和 `catch.py` 追踪入口。使用课堂回放分开验证 ROS 2 服务受理与完成消息、子进程退出与方向解析、独立动作观测。回放中的请求编号由课程记录统一标注，现场代码的 Bool 完成消息只含布尔量。现有课 `sixleg-walk`、`embodied-task`、`embodied-video`。 |

四份 CRAIC 省赛文件均位于 `桌面文件/2026机器人及人工智能大赛`。点球 5 页、短跑 6 页、障碍跑 6 页、具身任务 8 页。第 28 届公告和分赛区任务书同时留作来源。[CRAIC 第 28 届规则公告](https://www.caairobot.com/post/competition-rules-craic2026/)。

## 足球技术与选读项目

- 场地视觉。SSL 使用离线俯视相机标定和共享球、机器人观测。课堂按图像像素、场地坐标、单位、置信度和采集时间拆字段。丢帧时依据上次观测时间限速或停止。
- 小派机载视觉。将球、门和线从像素变成相机坐标或地面坐标。用重投影误差和实际距离误差分别验证标定。读取模型输出时确认坐标缩放、类别筛选和空帧逻辑。公开教材可先用 OpenCV 官方教程的棋盘采集、覆盖度和重投影流程。[OpenCV 交互式相机标定](https://docs.opencv.org/4.13.0/d7/d21/tutorial_interactive_calibration.html)。
- 小派类人足球现有两关。`minipi-soccer-calibration` 学地面投影，`minipi-soccer-ball` 学有效球位与规则判断。两关共用 `minipi-soccer@1.0.0`。G1 的检测入口和用到机身变换的定位函数可定位到 `football_detectcpp/main.cpp` 和 `Locator.cpp`。后续技能参考 [Hamburg Bit-Bots](https://github.com/bit-bots/bitbots_main) 的感知、定位与决策分工，以及 [B-Human 2026](https://docs.b-human.de/coderelease2026/changelog/2026/) 的感知、运动和球队通信设计。B-Human 使用 Booster 配置，阅读和复用按 [上游许可](https://github.com/bhuman/BHumanCodeRelease/blob/master/License.md) 对照。
- 策略。先写裁判状态门和找球、接近、对正、合法射门、回防的有限状态机。进入团队层再练角色分配、球预测、传球通道、路径避障、回放与策略回归。机器人动作发布、实际执行及结果观测分别留证。
- SSL 的正式规则、识别、比赛控制和仿真分别用相应上游实现。[2026 中国赛小型组 PDF](https://rcccaa.drct-caa.org.cn/image/file/20260319/1773889021734186.pdf) · [SSL 技术总览](https://ssl.robocup.org/technical-overview-of-the-small-size-league/) · [SSL-Vision](https://github.com/RoboCup-SSL/ssl-vision) · [Game Controller](https://github.com/RoboCup-SSL/ssl-game-controller) · [grSim](https://github.com/RoboCup-SSL/grSim) · [Sumatra](https://github.com/TIGERs-Mannheim/Sumatra)。
- 指定的两个代码项目分别用于读 Unitree Go2/G1 的 Isaac Sim、ROS 2 和数字孪生，以及 G1 足球的感知、定位、舵机服务和比赛 SDK。讲义引用实际文件和接口。复用源码前核对相应目录的许可。原 robocup1 链接已重定向至当前仓库。[go2_omniverse](https://github.com/abizovnuralem/go2_omniverse) · [robocup 当前仓库](https://github.com/WLYU11/robocup) · [2026 中国赛类人组 PDF](https://rcccaa.drct-caa.org.cn/image/file/20260319/1773889021567373.pdf)。
- 指定的 51CTO 页面未返回可读正文，飞书标定页面未能打开。两项都保留来源，课程的标定参数需等到能读到正文并与相机版本对应后引用。[51CTO](https://blog.51cto.com/u_15950621/14373819) · [指定标定页](https://booster.feishu.cn/wiki/NmXiwnYJAimyaHkU2VCcRPBEnCd?from=from_copylink)。

## 舞蹈技术与赛规

Mini Pi+ 先用高擎适配的 BeyondMimic 走动作重定向、对齐、奖励和终止，再接导出与 MuJoCo 对照。TonyPi 先练音频节拍、动作帧长度和起止姿态。两条训练路径分别依据对应赛事规则核验。[高擎 BeyondMimic](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic) · [GMR](https://github.com/YanjieZe/GMR) · [2026 中国机器人大赛舞蹈表演赛 PDF](https://rcccaa.drct-caa.org.cn/image/file/20260526/1779761892862082.pdf)。

本地实践材料记录单目人体运动恢复、GMR 重定向、Isaac Lab 跟踪训练和检查点回放。已将过程写进小派强化学习课程，并加入三段只有仿真画面的检查点视频副本。课堂回放用于记录动作和建立评估方法。原始报告封面、旁白与现场录屏留在个人资料中。

舞蹈独立课包的三项站内验收使用课堂数值。高擎本机章节按固定提交核对裁剪、转 NPZ、训练与跨仿真。原脚本的 CSV 裁剪验证了 12–42 帧共 31 帧。回放参数 save_json 导出的是参考数据，评估实际误差需独立记录仿真状态。[湖北赛区通知](https://www.caairobot.com/post/notification-hubei-craic2026/) · [高擎固定版本](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic/tree/df3fcf16bf2cf645b8e3c24ee1e395d453f78f80)。

以 2026 中国机器人大赛专项赛规则为例，TonyPi 课程需覆盖语音、视觉肢体动作和音乐韵律三个独立环节。用录制输入分别留出识别、动作触发和完成证据。音乐练习记录起止同步、节奏与动作幅度。工位体检按规则第 2.3 节记录站立尺寸与可动自由度，办理资格认证前核对规则第 2.5 节的技术文档材料。[2026 中国机器人大赛舞蹈表演赛 PDF](https://rcccaa.drct-caa.org.cn/image/file/20260526/1779761892862082.pdf)。

备赛时对照相应阶段的材料。2026 总决赛修订版与选拔版的尺寸和陈述时长存在差别，训练路线保留总决赛版本的明确来源。合成四拍用于课堂改参，正式指定音乐从赛事发布页获取。现场交接包括识别、动作和复位记录。[2026 总决赛修订规则](https://rcccaa.drct-caa.org.cn/image/file/20260911/1789105713653066.pdf) · [总决赛音乐公告](https://rcccaa.drct-caa.org.cn/article_info.php?id=150)。

# 从选赛道到第一个可复跑任务

[竞赛赛道](http://127.0.0.1:3183/#/training?category=%E7%AB%9E%E8%B5%9B%E8%B5%9B%E9%81%93) · [备赛工作台](http://127.0.0.1:3183/#/team-prep) · [返回平台 README](../../README.md)

[竞赛规则与本地源码索引](./source-map.md) 记录各赛道的组别、归档位置和教学入口。小派强化学习课、独立舞蹈第一关、类人足球标定关和小型组足球第一课共用 [Windows 与 Ubuntu 双系统教程](../../content/guides/windows-ubuntu-dual-boot.md)。独立舞蹈共三关，复用匿名仿真检查点视频。既有强化学习日志验收仍在小派强化学习课。

完成零基础训练后，按想做的任务和可用机型选择一条路线。读取赛道页的赛规来源和必修要求，打开「第一个开发任务」的起步练习。展开「逐行读懂起步程序和公开调用」，核对参数、单位和异常分支。运行关内 Python 基线，再编辑代码或公开调用，用输出验证一次异常或边界。课堂样图、轨迹、动画或离线话题可以用于准备输入。

小派短跑的终线回放可核对新帧计数、过线窗口与零速请求。绕桩的三时刻诊断分开计算检测到请求、请求到运动与最小净空。具身智能回放提供 ROSpider 服务与完成消息、SpiderPi 子进程与动作观察两套课堂记录。三类回放都能修改 JSON、复现故障、恢复和导出记录。

| 赛道 | 起步练习 | 独立编程验收新增条件 |
| --- | --- | --- |
| [睿抗人形场景](http://127.0.0.1:3183/#/training?track=raicom) | 正常、目标丢失和超时三条状态记录 | 核对短动作所需时间是否超出剩余时间 |
| [点球](http://127.0.0.1:3183/#/training?track=penalty) | 四类图片输入的球心偏差和动作表 | 先筛检测置信度，并返回偏差及状态字典 |
| [绕桩](http://127.0.0.1:3183/#/training?track=slalom) | 单桩检测时刻、转向请求时刻和停车条件 | 路径阻挡时优先停止转向 |
| [赛跑](http://127.0.0.1:3183/#/training?track=sprint) | 用原始帧时间计算一次跑道计时 | 时间倒序或超出窗口时返回无有效时长 |
| [具身任务](http://127.0.0.1:3183/#/training?track=embodied) | 一项感知功能的正常、缺失与超时输出 | 时限内收到完成回执时结束请求 |
| [RoboCup 小型组足球](http://127.0.0.1:3183/#/training?track=robocup-ssl) | 先按裁判命令和球可见状态判断是否接近 | 检查捕获时间倒序、年龄上限和观测缺失，再用裁判包的乱序、冲突和重启设计策略。见[裁判通信离线课包](../../content/kits/ssl-referee/README.md) |
| [RoboCup 类人组足球（小派）](http://127.0.0.1:3183/#/training?track=robocup-minipi) | 投影球接地点，使用米制坐标作对正请求 | 换矩阵验收退化，再验收裁判、姿态、丢球与时效 |
| [人工智能大赛 · 小派仿人舞蹈](http://127.0.0.1:3183/#/training?track=minipi-dance) | 从裁剪、关节映射和采样率得到可核对的参考 | 三关分别验收裁剪、单步奖励与终止、误差和覆盖率。可下载 [三关复跑课包说明](../../content/kits/minipi-dance/README.md) |
| [中国机器人大赛 · TonyPi 舞蹈表演](http://127.0.0.1:3183/#/training?track=tonypi-dance) | 听四拍，手算窗口，再核对真实动作时长 | 两关分别验收提前量、窗口和语音／视觉事件门控。[离线课包说明](../../content/kits/tonypi-dance/README.md) |

终端运行后，下载「已运行代码」和「终端记录」。`.py` 包含那一次运行的函数和公开调用，随后在编辑器中尚未运行的改动不进入下载。把两个文件放入一个新目录，按记录里的 `python …-practice.py` 运行并对照输出。Windows 使用 Python Launcher 时，可将命令开头换成 `py -3`。交接时再记下课包或提交号、外部输入和失败条件。

在「提交与验收」先做原关卡题，再完成新函数。可在编辑器运行公开用例，读退出状态与报错行，修正后再提交。正式验收由隔离 Python 调用函数并检查公开与额外输入，两部分均通过才通关。试用可用 [Windows 本机启动脚本](../../start-local.cmd)，其他环境依赖已有的隔离 Python 评测配置。

展开通关记录，下载 `-replay.py` 和 `-assessment.json`，把它们放到一个新目录。运行 JSON 里 `command` 对应的命令，Windows 可使用 `windowsCommand`。脚本会重跑已提交函数和公开用例。逐项对照 `publicCases` 中的 `arguments`（调用实参）、`expected`（预期返回）、`actual`（隔离评测实收返回）及 `passed`（是否匹配）。记录也包含验收版本和该次源码。

按赛道完成必修关卡后可创建或加入队伍。队长在备赛工作台建任务、填负责人和验收条件。队员关联课程成果或已审核演练，教师退回时按反馈复测。

赛道起步任务在 [competition-first-task.js](../../public/competition-first-task.js)，正式题面在 [competition-assessment.js](../../public/competition-assessment.js)，额外判分用例在 [competition-python.mjs](../../server/competition-python.mjs)。[team-prep.mjs](../../server/team-prep.mjs) 与 [team-tasks.mjs](../../server/team-tasks.mjs) 管理备赛和分工。运行 `node --test tests/team-prep.test.mjs tests/team-tasks.test.mjs` 验证组队后的记录流转。

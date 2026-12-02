# 赛项与机型来源

| 来源 | 本课程用途 |
| --- | --- |
| 本地 `比赛文件_最终版/比赛文件/competition比赛版11.16` | `competition_controller.py` 与 `competition_config.yaml` 用于核对顺序、色标、四种颜色、面积、红色检测区例外、两帧窗口和曼哈顿距离。 |
| 本地 `go_around_node.py` | 归档配置中有 3 秒的丢失参数，原节点的实际分支使用连续丢失帧计数。课堂独立定义 3 秒停止并用于可重复的边界练习。 |
| 本地 `ActionGroups比赛版11.16` | 只读抽取 `calib.d6a` 与 `climb_stairs.d6a` 的 Index、Time 字段。课程按原件摘要或 CSV 复算时间，无舵机值。 |
| 本地技术资料关联录像 | 仅保存文件摘要、容器报读的宽高、帧数、帧率及首帧解码结果。没有按画面标注官方赛次、动作表现、计时器与包版本。 |
| ROSMan 厂商与本地机型资料 | 厂商页面给出树莓派 5 和 MCU 的产品配置，本地《自主巡线＋上下阶梯＋跨栏》用于理解工位。实际版本逐台记录。[ROSMan 产品资料](https://www.wondernex.com/pages/rosman) |
| RAICOM 赛项资料 | 了解赛项设置与报名入口，具体场次、赛区、计分和通过判据向正式规则与现场裁判记录核对。[赛项参与方公开介绍](https://www.tiscon.com.cn/sys-nd/10.html)、[RAICOM 官方入口](https://www.raicom.com.cn/match.html) |
| OpenCV 4.11 | [颜色阈值](https://docs.opencv.org/4.11.0/da/d97/tutorial_threshold_inRange.html)、[形态学](https://docs.opencv.org/4.11.0/d9/d61/tutorial_py_morphological_ops.html) |

15 张课包图片由 `build_fixtures.py` 合成。课程使用独立的 LAB 色区间、300 ms 两帧间隔以及按时长判定的停止规则。阶段标签梳理自档案，合成演示的时间轴仅用于教学。ZIP 实机放行需用此版本重新核验 ROSMan 目标工位的真实证据。原始动作文件、竞赛录像和个人材料留在其归档位置。

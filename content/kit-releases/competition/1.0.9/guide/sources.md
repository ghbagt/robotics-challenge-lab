# 来源和证据边界

实验中心提供的点球资料中，`82.py` 与 `727.py` 都使用紫色阈值和目标轮廓。两份程序分别选择了不同的紫色阈值。`82.py` 的文档给出了接近球、切换到白线识别和停机顺序。原件名称、编目编号和摘要见 [provenance.json](../fixtures/provenance.json)。

课程选取 `82.py` 的 320 × 240 工作尺寸、HSV 范围 `H=130～165`、面积和圆度门槛、白线竖直几何与四帧稳定规则。历史实现还包含 Hough 候选、边缘拟合、三色域白线、追踪平滑与机器人线程。课堂版本独立实现掩膜和几何筛选，并用可观察的连续帧规则核对证据。TonyPi 资料支持算法复算，TonyPi Pro 的硬件适用性需走自己的工位复测。

前置识别 PNG 的纹理种子、形状、HSV 和位置由 [图样参数](../fixtures/blueprint.json) 定义。检测结果与这些 PNG 的 SHA‑256 见 [检测清单](../fixtures/vision/detections.json)。本地资料提供代码和备赛说明。课程时间轴是为教学构造的样本，数据中 `source=synthetic_course_fixture`。

独立结果练习新增的门线投影由 `build_goal_frames.py` 从 `fixtures/goal-*.json` 生成。两类图样分别对应触球前控制观测和触球后外部观测。像素和连续观测规则是原创课堂设计，当期比赛规则与录像原件由指导员另行核对。

在安装了锁定依赖的环境运行以下命令可生成一份新图样和检测清单。

```powershell
.\.vision-venv\Scripts\python.exe -B build_fixture.py --output regenerated
```

用 `regenerated/detections.json` 替代读入结果，看看基线输出能否复现。图像编码在不同系统上可能产生不同字节，比较基线时还应核对坐标、面积和拒绝原因。验证随包原件时请以其对应 SHA‑256 为准。

工位型号、连接和动作预览对照厂商资料。 [TonyPi Pro 动作组课程](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html) · [TonyPi Pro 视觉课程](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/5_ai_vision_course.html)

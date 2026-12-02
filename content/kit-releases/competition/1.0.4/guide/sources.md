# 仿人短跑来源与版本说明

| 资料 | 本课采用的内容 | 使用范围 |
| --- | --- | --- |
| `aaaroborun_all_run_0716_8/README.md` | Mini Pi+ 工程和 ZED 图像主题的归档范围 | 项目说明，无比赛计时数据 |
| `aaaroborun_all_run_0716_8/scripts/zedlane.py` | 320×180、35%–88% ROI、HSV/Lab 掩膜、3×3 开闭运算、双边扫描和终点 ROI 的历史参数 | 归档默认关闭终点逻辑；课堂独立实现白横条观测和反光反例 |
| `仿人短跑校赛Rosman/sprint_node_5271.py` | 校赛 ROSMan 分支使用 160×120、从约 30% 处开始的 ROI，HSV 上限 S=60、下限 V=180 以及单线偏置 | 保留独立工位流程，现场按该设备核对固件、系统、相机与实际控制器 |
| OpenCV 文档 | 掩膜及形态学操作 | [阈值](https://docs.opencv.org/4.11.0/da/d97/tutorial_threshold_inRange.html)、[形态学](https://docs.opencv.org/4.11.0/d9/d61/tutorial_py_morphological_ops.html) |
| 中国人工智能学会竞赛规则公告 | 2026 年的赛项查阅入口 | [规则公告](https://www.caairobot.com/post/competition-rules-craic2026/)，实际验收需登记参赛场次和正式规则版本 |

本地资料来自 `人工智能大赛26年资料整理/赛跑`。源文件的摘要随 `fixtures/provenance.json` 保存，本包未分发历史动作节点。图片全部由 `build_fixture.py` 重建，包括标为反光的单帧、遮挡、过曝和彩色干扰。折线中心、三帧门限及 160 ms 间隔是教学实现。13 张图片的运行报告适用于这些合成画面，无法替代真机帧率、跨线成绩和现场验收。两机型的放行依据均等待本版本包对应的现场复测。

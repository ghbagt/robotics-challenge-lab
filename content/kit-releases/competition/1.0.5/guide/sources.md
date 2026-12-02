# 来源与实测范围

| 来源 | 采用方式 |
| --- | --- |
| 本地《具身智能任务赛实现引导手册》 | 核对 ROSpider 节点结构、标定目标与阶段名称 |
| ROSpider 队伍归档 `craic_competition.py` | 对照先靠近圆柱、S 形路径、滑线绕避、形状识别的进入与完成顺序 |
| SpiderPi 队伍归档 `catch.py`、`main.py`、`match.py` | 采用 LAB 阈值、轮廓面积下界和明确的处理段参考。相机配置、子脚本和板载 SDK 由不同来源与实际工位核对 |
| 幻尔 ROSpider 手册 | 核对 Jetson Nano 版本的 Ubuntu 22.04、ROS 2 Humble 与传感器架构。其他硬件修订查各自手册。[官方机型手册](https://wiki.hiwonder.com/projects/ROSpider/en/jetson-nano-version/docs/1_ROSpider_User_Manual.html) |
| 幻尔 SpiderPi 手册 | 对照相机、LAB 和动作组。在已核定的原版机型工位操作。[原版 SpiderPi 文档](https://docs.hiwonder.com/projects/SpiderPi/en/latest/index.html) |
| 第二十八届赛会组委会公告 | 公告提供当届完整规则与仲裁材料的下载入口，现场登记具体赛次的规则版本及分阶段判据。[规则公告](https://www.caairobot.com/post/competition-rules-craic2026/) |
| OpenCV 4.11 | LAB 掩膜与掩膜去噪。[阈值](https://docs.opencv.org/4.11.0/da/d97/tutorial_threshold_inRange.html)、[形态学](https://docs.opencv.org/4.11.0/d9/d61/tutorial_py_morphological_ops.html) |

本地来源的文件摘要见 `fixtures/provenance.json`。课堂使用自行绘制的流程图与 9 张合成样图。最小面积和三种 LAB 范围参考 SpiderPi 归档。分阶段使用的短路径、颜色与形状门限、回执超时和恢复规则构成独立教学模拟。历史工程中部分接口、依赖和控制节点需要实际工位配置，原始操作图片及电脑屏幕信息留在原资料。工具提取的图形仅用于观察，无法从二维轮廓断定三维物体。实机发布等待同一新包、机型和工位的现场记录。

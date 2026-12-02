<!-- materials -->
# 一帧发生了什么

动作组是按时间顺序排列的一组帧。每帧包含一段时长以及 18 路目标刻度。舵机目标刻度随帧改变，帧时长决定在本段结束前走多久。示例只改变第二帧的一个通道，末帧回到原始刻度。

这堂课的表格采用 TonyPi Pro 教学包约定。刻度与机械角度之间的对应关系由舵机和工位标定决定。若机身、镜像或动作文件版本不同，先核对列数、起始姿态与通道对应关系。[幻尔 TonyPi Pro 动作组编辑](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html)

<!-- practice -->
# 只改一个输入并读前后差异

先预览示例的三帧。只把第 2 帧 `Time` 从 300 改为 200，预计总长减少 100 ms，舵机目标不变。恢复后只改 `Servo1`，预计总时长不变。再把目标填为 511 观察越界反馈，按帧号修复。也可从 JSON 编辑到选帧控件，检查两处显示的值是否一致。

在 `devices/1.0.4` 课包中，从包含下列脚本的解包目录运行这些对照。Windows 可将 `python3` 换为 `py -3`。

```bash
python3 -B lab.py tonypi-actions
python3 -B action_preview.py --fixture fixtures/action-rows.example.json --limits fixtures/action-limits.example.json
python3 -B vision_preview.py --fixture fixtures/lab-pixels.example.json
```

| 命令 | 参数与结果 |
| --- | --- |
| 第一条 | `python3` 启动解释器，`-B` 禁止写模块字节码缓存。`lab.py` 是课包入口，`tonypi-actions` 选择比较两组设置。`changed` 列出改动项，`controlled` 说明是否保持单变量，`detected_delta` 是检测计数差。 |
| 第二条 | `action_preview.py` 是动作表检查程序。`--fixture` 使用给定的课堂动作行，`--limits` 读取与之对应的课堂边界。两个路径均从现在的课包目录解析。输出列出总时长、首末姿态和各帧各通道的越界项。 |
| 第三条 | `vision_preview.py` 运行阈值对照。`--fixture` 选定 3×3 像素输入。`L`、`a`、`b` 是三个 Lab 分量，程序逐通道核对上下界，再统计上下左右相连的最大区域。亮例最大区域为 3，暗例为 1。 |

<!-- review -->
# 核对动作数据和光照判断

按正式任务只改第 2 帧的指定时长与通道。预演后核对总长和末帧，再回答原有的灯光对照与动作回退题。点球准备可沿用同一方法先核对动作组末帧，再独立测试视觉条件。

# TonyPi 舞蹈表演离线课包

在解包目录打开 Windows PowerShell，Ubuntu 可把 py -3 换成 python3。脚本使用标准库，运行时只输出 JSON，可以无网络练习。

```powershell
py -3 -B lab.py tonypi-dance-beats
py -3 -B lab.py tonypi-dance-cues
py -3 -B -m unittest -v
```

py 选 Windows Python 启动器，-3 选第三版解释器，-B 不写缓存。lab.py 是包内脚本。两条关卡参数分别选择节拍窗口、识别触发。-m unittest 直接运行 Python 测试模块，-v 显示测试名称，预期 6 项和 OK。路径找不到时检查当前目录，入口写错会打印用法和非零退出。

| 示例 | 应读到的结果 |
| --- | --- |
| 节拍 | 第 2 拍到第 4 拍，420 ms 发送、1500 ms 预计结束、余量为 0、状态 fit。 |
| 触发 | 正在视觉环节，事件 v1 符合时效和置信边界，返回 accepted 与 pose_up。 |

## 检查自己设备配套的动作文件副本

先选择设备已放行的 .d6a 副本。示例把副本放到解包目录，名为 dance-sample.d6a。执行下面的命令之前核对同名文件实际存在。

```powershell
py -3 -B lab.py --inspect-action dance-sample.d6a
```

--inspect-action 切换到 SQLite 只读入口，后面是要读的文件名。空格路径要加引号。结果有 frames、total_ms、min_ms、max_ms。它们依次是帧数、Time 合计、最短帧和最长帧。缺文件、无 ActionGroup、空表和非正帧时长都输出错误。此功能只看时长，设备上的通道、限位、起始和末尾姿态仍需用动作组课核对。

fixtures/action-timings.json 来自本地四套动作组的只读统计。完整动作时间 50.40、67.14、81.10 和 55.50 s，可用来练习拒绝放不进窗口的动作。课堂短窗口仍用人工样例。beats_ms 从音频播放起点以毫秒计，duration_beats 是区间数。事件来源、年龄、置信度和允许标签依站内签名给出。

# Mini Pi+ 舞蹈三关离线复跑

在解包后的目录用 Windows PowerShell 逐行运行。Ubuntu Bash 将 py -3 换为 python3。三项基线使用 Python 3 标准库和课堂数值。

```powershell
py -3 -B lab.py minipi-dance-clip
py -3 -B lab.py minipi-dance-train
py -3 -B lab.py minipi-dance-replay
py -3 -B -m unittest -v
```

py 是 Windows Python Launcher，-3 选 Python 3，-B 禁用字节码缓存。前三条的 lab.py 是当前目录脚本，最后的名字选择课程入口。第四条按 -m 运行标准库 unittest，-v 展开每个测试名和结果。预期 10 项与 OK。找不到脚本时先核对当前目录，入口写错时会显示有效关卡名。

| 入口 | 基线字段 | 改一个参数与预期 |
| --- | --- | --- |
| minipi-dance-clip | count=4 帧，span_s=0.10 s，first_rad=0 与 last_rad=0.6 | fps 从 30 改 60，跨度减半。将 end 从 4 改成 3，最后保留索引 2。 |
| minipi-dance-train | target_rad=0.425，reward=0.6875，ending=running | 只把上一动作改成本步动作，平滑惩罚为零，总奖励变为 0.75。 |
| minipi-dance-replay | coverage=0.25，mae_rad=0，status=fallen | 保留相同实测，去掉跌倒标记，状态变为 incomplete，覆盖率和误差保持。 |

裁剪输入用零起点索引，start 包含，end 排除。fps 的单位是帧每秒。映射参数 sign 为 ±1，offset_rad 用弧度，公式先乘再加。至少两个样本才能比较端点跨度。

训练输入的默认角、缩放、误差均用弧度，动作是无量纲量。仅跟踪分数做非负截断。跌倒优先于达到给定时间的正常终止。追踪公式为课堂示意，真实策略可从上游配置核对完整项。

回放先对齐参考与实测。coverage 是实测数除以参考数，mae_rad 只除以实际对齐帧数。空实测没有误差值。发生跌倒的片段应带着已有数据和状态一起交接。

运行测试能看到越界、非整索引、无效帧率、误差对称、提前摔倒与空实测。网站中的独立任务有不同输入。正式 GPU 训练、仿真模型与实机配置参见课程的本机章节。

# Mini Pi+ 强化学习仿真 · 1.0.1

先从固定小样本复算指标，再用厂商发布的 AMP 步行策略和 20 自由度模型做本机仿真，最后从逐帧数据验证两组结果。完整步骤在[课程讲义](guide/minipi-rl.md)。

| 文件 | 用途 |
| --- | --- |
| `lab.py`、`mini_balance_trace.py` | 用标准库复算指标，或生成一份用于练习的玩具轨迹 |
| `amp_replay.py`、`official_amp_lock.json` | 核对策略和模型资源，运行 MuJoCo 回放并记录逐帧数据 |
| `compare_amp.py` | 检查两份报告口径一致，并从原始数据复算前行距离和姿态 |
| `fixtures/amp-hold.json`、`fixtures/amp-forward.json` | 在 Windows CPU 上回放厂商示例策略所得的原始报告，每组 250 个控制周期 |
| `requirements-amp.lock`、`UPSTREAM-LICENSE.txt` | 回放依赖版本与上游源码许可 |

无需安装第三方软件即可运行 `python -B lab.py minipi-rl`、`python -B -m unittest -v`，以及 `python -B compare_amp.py fixtures/amp-hold.json fixtures/amp-forward.json`。MuJoCo 回放单独安装依赖，厂商模型和策略由讲义固定的仓库提交提供。

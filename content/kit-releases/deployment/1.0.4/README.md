# Mini Pi+ 强化学习仿真 · 1.0.4

本课可以用随包的 MuJoCo 逐帧记录完成独立分析，也可以用固定厂商模型与策略自行重跑仿真。任选一种提交，填写证据范围。普通电脑复算只需 Python 标准库。

```powershell
py -3 -B analyze_amp.py
py -3 -B analyze_amp.py --start-s 1 --end-s 4
py -3 -B -m unittest -v
```

在 Linux/macOS 用 `python3` 代替 `py -3`。完整操作和排查见[课程讲义](guide/minipi-rl.md)。

| 文件 | 用途 |
| --- | --- |
| `analyze_amp.py`、`fixtures/amp-archive.json` | 核对三份实际归档日志后，按自己的窗口复算 |
| `fixtures/amp-hold.json`、`fixtures/amp-middle.json`、`fixtures/amp-forward.json` | Windows CPU 的三组原始结果，每组 250 周期及一个起始状态 |
| `fixtures/expected-analysis.json` | 1–4 秒窗口的对照输出 |
| `lab.py`、`mini_balance_trace.py` | 玩具轨迹和最小手算练习 |
| `amp_replay.py`、`official_amp_lock.json` | 核对厂商资产，自行执行可选 MuJoCo 仿真 |
| `compare_amp.py` | 重跑后检查不同前向指令的两组报告 |
| `submission-template.txt` | 组织验收码、观察和输出 |
| `requirements-amp.lock`、`UPSTREAM-LICENSE.txt` | 独立重跑的依赖与上游许可 |

独立重跑的模型、网格和策略按讲义从固定提交获取。此包提供课程源码、图和实测仿真结果。

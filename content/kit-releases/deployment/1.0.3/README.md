# 小派 GitHub 项目复现实验

从一份真实仓库的固定提交跑通普通电脑示例，改变一次时长，用原始输出让队友独立复跑。适用于「复现 GitHub 具身智能项目」，也可作为零基础训练营「从 GitHub 运行到改动」的实例。

| 用途 | 文件 |
| --- | --- |
| 准备环境、检出、操作与交付 | [实验讲义](guide/project-repro.md) |
| 学生自己的对照计划 | [练习单](starter/README.md) |
| 仓库、提交、入口及摘要 | [固定来源](source-lock.json) |
| 完整采集与复跑实现 | [lab.py](lab.py) |
| 依赖与测试 | [环境版本](requirements.lock)、[test_lab.py](test_lab.py) |
| 已记录的参考输出 | [基线](fixtures/reference/baseline.txt)、[变体](fixtures/reference/variant.txt)、[参考记录](fixtures/reference/record.json) |

解压课件，在含 `lab.py` 的目录打开终端。在 Windows 用 `py -3`，macOS 或 Linux 使用 `python3`。需要 Python 3.12，程序使用标准库。自行检出与独立复跑另需 Git 和用于第一次下载的网络连接。

```powershell
py -3 -B lab.py project-repro
py -3 -B -m unittest -v
```

以上两条命令可完全离线执行。参考记录输出 `mode=reference_fixture`。自行检出的运行会另存原始输出与核对信息。两个实验只计算理想位移与转角，证据用于课程桌面复现审核。

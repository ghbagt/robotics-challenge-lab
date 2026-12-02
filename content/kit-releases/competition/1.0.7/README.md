# 模拟赛 · 从规则到四轮证据

你将用一台电脑运行整场课堂模拟赛，给每一次经过检查点、撞到挡板、超时和停车留下能复核的记录。完成示例后，独立改一份控制器，让机器人绕过训练挡板。最后把同一份压缩包和记录交给队友，从空目录复跑。

## 五分钟开始

1. 下载「本机 / 仿真源码包」并全部解压。保留原始 ZIP。
2. 在解压目录打开终端。Windows 用 `py -3 --version`，macOS 或 Linux 用 `python3 --version`。需要 Python 3.11 或更新版本，依赖见 `requirements.lock`。
3. Windows 执行下面四条。macOS 或 Linux 将每处 `py -3` 换成 `python3`。

```powershell
py -3 -B lab.py rookie-scrimmage
py -3 -B lab.py rookie-scrimmage --export baseline-evidence
py -3 -B lab.py rookie-scrimmage --verify baseline-evidence
py -3 -B -m unittest -v
```

预期三轮得分均为 9，三轮都在 2500 ms 停在终点。变化轮在 1200 ms 安全停止，得 1 分。程序使用规则约定的模拟时间，和电脑运行快慢无关。

## 从哪里读起

| 文件 | 内容 |
| --- | --- |
| [guide/rookie-scrimmage.md](guide/rookie-scrimmage.md) | 格点原理、操作、结果复核和故障排查 |
| [figures/scrimmage-arena.svg](figures/scrimmage-arena.svg) | 固定场地、变化轮和首次故障的位置 |
| [fixtures/rookie-scrimmage.json](fixtures/rookie-scrimmage.json) | 一份布局、一份控制器和一个变化 |
| [route.py](route.py) | 每格移动、转向、计时和事件源 |
| [lab.py](lab.py) | 四轮试验、评分记录、摘要与重放 |
| [test_lab.py](test_lab.py) | 正常、故障、边界和证据篡改用例 |
| [starter/README.md](starter/README.md) | 独立练习、公开判题和队友冷启动 |
| [guide/sources.md](guide/sources.md) | 课程与历史竞赛资料的出处和使用范围 |

真实实训请从课程的实机区按配置下载对应包，在已预约、有教师或助教监督的工位按 `hardware/README.md` 操作。课程视频审核沿用平台原有流程。桌面实验可作为讲解素材，现场复测由教师依据设备、版本、原始录像和判据单独确认。

# 从固定提交到队友独立复跑

## 目标和实验原理

从课程实际推荐的小派 GitHub 仓库找到一个最小例子。先固定版本和输入，在普通电脑运行两次，只把时长从 0.8 s 改成 1.0 s。队友使用新目录重新检出，用同一课件核对实际输出。

![完整提交与入口摘要先核对，随后比较 0.8 秒和 1.0 秒的输出，由队友重新检出复跑。](../figures/reproduction.png)

图 1 为本课自绘。(位移 = 前向速度 × 时长)，(转角 = 偏航角速度 × 时长)。示例在终端输出这两个理想量。这些数字属于桌面计算。

| 固定项 | 本实验的取值 |
| --- | --- |
| Git 仓库与提交 | 小派教学仓库，完整提交见 [固定来源](../source-lock.json) |
| 入口 | `examples/basics/motion_values.py` |
| 系统与解释器 | 本课用 Windows、CPython 3.12.10、Git 2.55.0.windows.4 核验。脚本只用 Python 标准库 |
| 改变项 | `--seconds`。基线 0.8 秒，变体 1.0 秒 |
| 保持项 | `--turn left`、仓库提交、文件内容、解释器以及每条运动的预设速度 |

## 1. 下载课件和固定仓库

先解压课件。Windows 开始时在解压文件夹地址栏输入 `powershell` 回车。用 `Get-ChildItem` 确认当前目录有 `lab.py`、`source-lock.json` 和 `fixtures`。macOS、Linux 打开同一目录的终端，用 `ls` 核对，将文中的 `py -3` 换成 `python3`。

运行 `git --version` 和 `py -3 --version`。分别核对 Git 可用、Python 为 3.12。若 Python 3.12 已安装，而 `py -3` 选中了其他版本，使用 `py -3.12`。

进入课件目录后逐条执行。选尚不存在的 `minipi-guide` 目录。如果已有作业，请为新仓库另命名，并同步替换后续的目录名。

```text
git init minipi-guide
git -C minipi-guide config core.autocrlf false
git -C minipi-guide remote add origin https://github.com/ghbagt/minipi-guide.git
git -C minipi-guide fetch --no-tags --depth 1 origin 2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8
git -C minipi-guide checkout --detach FETCH_HEAD
git -C minipi-guide rev-parse HEAD
```

最后一条命令应打印完整的 40 位提交号，与上面获取的提交相同。`-C` 让 Git 临时在仓库目录工作，当前终端仍留在课件目录。`checkout --detach` 直接打开这个提交。可查看 [固定提交的入口源码](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/examples/basics/motion_values.py)。

## 2. 先预测，再运行并保存

先算出 0.8 秒和 1.0 秒的前向位移与左转转角。前进示例的速度固定为 0.05 m/s，左转示例的角速度固定为 0.15 rad/s。停止行用零速度。

```powershell
py -3 -B lab.py project-repro --checkout minipi-guide --output my-run
py -3 -B lab.py project-repro --verify my-run
```

第一条命令核对 Git 顶层、原仓库地址、完整提交和入口 SHA-256。程序从这个 Git 对象读取已核对的源码字节，使用隔离 Python 进程分别传入两组参数，原样保留两次标准输出。第二条命令读取保存的材料，按参数、摘要、顺序和单位核对输出。此时报告的 `source_rechecked` 为 `false`，因为复核只读取记录。

| 观察行 | 0.8 s 基线 | 1.0 s 变体 |
| --- | --- | --- |
| 前向 | 0.040 m，0.000 rad | 0.050 m，0.000 rad |
| 左转 | 0.000 m，0.120 rad | 0.000 m，0.150 rad |
| 停止 | 0.000 m，0.000 rad | 0.000 m，0.000 rad |

打开 `my-run/baseline.txt`、`my-run/variant.txt` 和 `my-run/record.json`。原始输出包含三个动作和两个单位。记录包含原仓库网址、完整提交、Python 与 Git 版本、两组参数，以及各原件 SHA-256。保留整个目录，重做时改用新的输出目录名。

也可以在同一课件目录直接读取上游示例的输出。下面给出基线命令，变体只改最后的时长参数。

```powershell
py -3 -I -S -B minipi-guide/examples/basics/motion_values.py --turn left --seconds 0.8
```

## 3. 队友独立复跑

把原始课程 ZIP、`my-run` 和环境说明交给队友。练习者从头解压课件，在新目录检出同一提交。例如使用 `minipi-guide-peer`，并在第 1 节的六条命令中将名称同步替换。回到队友的课件目录执行：

```powershell
py -3 -B lab.py project-repro --verify my-run --checkout minipi-guide-peer
```

看到 `mode=independent_replay` 与 `source_rechecked=true` 后，逐行对照原始记录。程序同时核对原始文件自身的摘要，并在新检出中重新执行固定入口。Windows 与 Linux 的换行可以不同，比较采用相同的行顺序、数值、精度和单位。解释一次你遇到的路径、版本或结果差异。

## 4. 暂无网络时的练习

```powershell
py -3 -B lab.py project-repro
py -3 -B lab.py project-repro --verify fixtures/reference
```

随包的参考文件来自前述 Windows 环境的公开示例输出，转存时采用 LF 换行。练习先核对三行数值和摘要。校园网恢复或取得课程授权的检出副本后，再完成本人运行和队友复跑。

## 5. 读源码、处理故障和提交

1. [lab.py](../lab.py) 的 `checked_source` 从 Git 读取完整提交、远程仓库和入口字节。用 `source-lock.json` 中的摘要交叉核对。
2. `capture` 只运行已核对的纯 Python 示例。它在两次运行中只换 `--seconds`。`verify_outputs` 按动作及单位核对三行，记录前向、左转和停止。
3. `save_capture` 保存两份原始标准输出，最后写 `record.json`。`load_capture` 用实际文件字节重新计算摘要。
4. 若 Git 找不到提交，确认网址与完整提交，重试原 fetch 命令。若提示原文件变化，先核对 `core.autocrlf=false`，再在新目录重新检出。若提示找不到入口，确认 `--checkout` 是仓库顶层。
5. 完成 [练习单](../starter/README.md) 的预测和一次复核。回到网站领取验收码，填写完整提交、自己的两条命令、两组实际输出和唯一的参数变化。保留原始记录给教师复核。若用于新手视频，录下检出版本、基线、变体和队友可复跑的步骤。

这份证据记录同一固定代码在普通电脑上的结果。实机的驱动、ROS、控制与停机验证按相应机型课程和实验工位要求完成。

## 来源

- [小派入门示例的固定提交](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/examples/basics/motion_values.py)
- [GitHub 固定文件链接说明](https://docs.github.com/en/repositories/working-with-files/using-files/getting-permanent-links-to-files)
- [Git 获取指定提交](https://git-scm.com/docs/git-fetch)

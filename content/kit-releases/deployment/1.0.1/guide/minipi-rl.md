# 小派强化学习仿真记录

这关要做两次实验。先在普通电脑练习从轨迹复算指标，再使用 Mini Pi+ 厂商 AMP 步行示例，在两个仿真速度指令下记录机身前进距离和姿态。最后用原始帧验证差异。

## 1. 从小样本复算

解压课程包，打开同时包含 `lab.py` 和 `fixtures` 的目录。在 Windows 资源管理器地址栏输入 `powershell` 打开该目录的终端。macOS 或 Linux 可用文件管理器打开终端。在命令中的 `python` 不可用时，按零基础第一课核对启动命令，Windows 也可用 `py -3`。

```text
python -B lab.py minipi-rl
python -B -m unittest -v
```

打开 `fixtures/minipi-rl.json`。`dt_s` 的单位为秒，`trace` 记录每帧是否稳定和它的回报。三帧每帧 0.1 秒，共 0.3 秒，其中 2 帧稳定，稳定率约 0.6667，三帧的回报总和 0.75。对照 `lab.py` 的 `summarize_trace`，先确认分母是帧数，再检查取整位置。

`mini_balance_trace.py` 可生成可重复的玩具轨迹。固定种子与帧数，仅换增益，用 `--input` 读取两次日志并比较。两组命令中的 `--gain` 分别填 2 和 3，输出文件分别取名 `gain2.json` 和 `gain3.json`。在旧 Windows PowerShell 中用 `Out-File -Encoding utf8` 保存，`lab.py` 可读 UTF‑8 BOM。

```powershell
python -B mini_balance_trace.py --seed 7 --gain 2 --frames 30 | Out-File -Encoding utf8 gain2.json
python -B lab.py minipi-rl --input gain2.json
```

## 2. 准备厂商仿真资源

本课程回放使用 [Mini-Pi-Plus_AMP 固定提交](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_AMP/tree/6a71f08177e0488122264250dbd1bfd4af70097f)的 `Exported_policy/model_40000.pt` 和 `legged_lab/assets/hightorque/pi_plus/pi_plus.xml`。模型是 20 自由度的 Mini Pi+，并绑定 XML 使用的 32 份网格。它适用于本课的平地走路策略。Mini Pi、Mini Pi+ Pro、舞蹈和足球策略使用各自的资料与验证流程。

在已解压课程的目录下载固定提交。`git config` 只写新下载的仓库，用于保存原始文件字节。

```text
git init mini-pi-plus-amp
git -C mini-pi-plus-amp config core.autocrlf false
git -C mini-pi-plus-amp remote add origin https://github.com/HighTorque-Robotics/Mini-Pi-Plus_AMP.git
git -C mini-pi-plus-amp fetch --depth 1 origin 6a71f08177e0488122264250dbd1bfd4af70097f
git -C mini-pi-plus-amp checkout --detach FETCH_HEAD
python -B amp_replay.py --official-root mini-pi-plus-amp --verify-only
```

预检输出应包含 `files_verified: true`、`verified_file_count: 34` 和完整提交号，含策略、XML 和 32 个 XML 绑定网格。文件摘要全在 `official_amp_lock.json`。这个步骤只读文件，依赖 Python 3.12 标准库。步骤报缺失文件时，确认 `--official-root` 指向厂商仓库顶层并完成 Git 检出。摘要变化时按固定提交重新检出文件，再做预检。

本课程无窗口回放的实测环境为 Windows x86_64、Python 3.12.10、MuJoCo 3.3.2、PyTorch 2.13.0+cpu、NumPy 2.5.5。用独立环境安装同版本软件。下列两组命令任选一组，后续回放也使用同一个解释器。完整训练使用厂商注明的 Linux x86_64、NVIDIA GPU、Python 3.10、Isaac Sim 4.5.0 和 Isaac Lab 2.1.0，需要另配训练环境。 [厂商 AMP 文档](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_AMP/blob/6a71f08177e0488122264250dbd1bfd4af70097f/README.md) · [Isaac Lab 2.1.0 安装](https://isaac-sim.github.io/IsaacLab/v2.1.0/source/setup/installation/index.html) · [MuJoCo 3.3.2 Python 文档](https://mujoco.readthedocs.io/en/3.3.2/python.html)

在 Windows PowerShell 中运行。

```powershell
py -3.12 -m venv .amp-venv
$AmpPython = '.\.amp-venv\Scripts\python.exe'
& $AmpPython -m pip install --index-url https://download.pytorch.org/whl/cpu 'torch==2.13.0+cpu'
& $AmpPython -m pip install -r requirements-amp.lock
& $AmpPython -m pip check
```

在 Linux x86_64 中使用 Python 3.12 环境。下列命令按该平台提供的 CPU 轮子安装，课程附带的参考数据来自 Windows。

```bash
python3.12 -m venv .amp-venv
amp_python='./.amp-venv/bin/python'
"$amp_python" -m pip install --index-url https://download.pytorch.org/whl/cpu 'torch==2.13.0+cpu'
"$amp_python" -m pip install -r requirements-amp.lock
"$amp_python" -m pip check
```

## 3. 比较站立和前行

下面给出 Windows 回放命令。Linux 写法将每行最前面的 `& $AmpPython` 换成 `"$amp_python"`。程序保留已有输出，重跑时把 `--output` 换成新文件名。

```powershell
& $AmpPython -B amp_replay.py --official-root mini-pi-plus-amp --seconds 5 --vx 0 --output hold.json
& $AmpPython -B amp_replay.py --official-root mini-pi-plus-amp --seconds 5 --vx 0.5 --output forward.json
& $AmpPython -B compare_amp.py hold.json forward.json
```

本次 Windows CPU 仿真参考值如下。稳定帧要求基座高度至少 0.30 m 且倾角不超过 45°。这是教学记录所用判据。

| 前向速度指令 | 模拟时长 | X 向净位移 | 基座最低高度 | 最大倾角 | 稳定帧 |
| --- | --- | --- | --- | --- | --- |
| 0 m/s | 5 s | 0.001399 m | 0.354236 m | 1.065234° | 250/250 |
| 0.5 m/s | 5 s | 2.413803 m | 0.320279 m | 11.391965° | 250/250 |

以脚本结果和逐帧证据为准。不同仿真运行环境可能出现数值差异，优先核对策略版本、初始姿势、仿真时长和 250 个控制周期，再解释任何显著误差。没有完整回放环境时，可用 `python -B compare_amp.py fixtures/amp-hold.json fixtures/amp-forward.json` 复算随课附带的原始样本。

### 读懂控制循环

```text
MuJoCo 角速度、重力方向、关节状态
       + 前向速度指令 + 上一帧动作
                     ↓
          69 个值 × 最近 5 帧
                     ↓
          厂商 actor 输出 20 个动作值
                     ↓
          按关节名字重排并换算目标角度
                     ↓
          PD 控制器驱动 MuJoCo 十步
                     ↓
          记录基座位移、高度与倾角
```

1. `observe` 依次拼接角速度、机身坐标下的重力方向、命令、关节角度偏差、关节角速度与上次动作。前 9 项加上三组 20 项，共 69 项。五帧展开成 345 维向量。
2. `load_actor` 从固定摘要的厂商检查点恢复 `345 → 512 → 256 → 128 → 20` 网络。仿真只使用 actor 权重。加载器在 `weights_only=True` 下读取旧文件，训练用归一化器只由本地空类接收数据。
3. `reorder_indices` 通过关节名称互换 Isaac 和 MuJoCo 的顺序。策略输出乘 `0.25` 再叠加到默认关节角。PD 用角度误差和角速度算力矩。
4. `mj_step` 每步 0.002 秒，每执行十步更新一次 actor，控制周期 0.02 秒。五秒记录 250 个控制周期，日志另含 t=0 的起始帧。`compare_amp.py` 从逐帧记录独立复算位移和稳定帧，并校验提交号和模型、策略摘要。

## 4. 提交可核对的结果

保留两份原始 JSON 和对照摘要。记录自己使用的 Python、MuJoCo、PyTorch、场景、检查点版本和唯一改动。说明为什么 0.5 m/s × 5 s 的理想值 2.5 m 与测得净位移存在偏差，并结合一段基座高度或倾角数据解释走路时的姿态变化。用 `--vx 0.25` 做一次独立变体，只修改速度，仍保存逐帧数据。完成网页验收时根据自己的数据作答。

本课交付的是软件仿真记录。它无需 ROS、机器人固件、遥控器或上机连接。要进入 Mini Pi+ 实训，先在现场确认设备台账、主控、固件、ROS 版本、控制模式和独立停机手段。对照原入门教程的 `motion-orin-2.1.2-20260203` ROS 1 Noetic 单机运控参考，然后由教师选择机型、工位和已批准的实机课程。 [小派入门教程固定版本](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/06-minipi-motion.md) · [Mini Pi+ 厂商手册入口](https://www.hightorquerobotics.com/book/20)

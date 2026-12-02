<!-- materials -->
# 帧号什么时候能用来计时

一段视频由多张画面组成。从第 50 帧的开始时刻到第 175 帧的开始时刻，中间经过 125 个帧间隔。若每秒恰好有 25 个等长间隔，结果就是 `125 ÷ 25 = 5 s`。若手机录像的帧间隔变化，直接读两帧在原片上的呈现时间，再用终点减去起点。

计时需要在两道线使用同一观察点。课堂动画使用橙色标记中心。终线后另取一帧判断停稳，避免把停稳所花的时间加进通过两条线的成绩。

2026 湖北省赛任务书第 3 节按脚与线的关系标记比赛起止。起点记录任一脚完全越过起跑线，终点记录任一脚到达终点线。课堂动画的标记用于练习时间差。车道视觉发现终线、身体实际到达终线、运控请求零速、机器人实际停稳分别记录。[CRAIC 第 28 届规则公告](https://www.caairobot.com/post/competition-rules-craic2026/)

<!-- practice -->
# 先站内跑函数，再核对课程动画

## 从本地交付源码学习终线确认

0716 短跑交付的 `move_forward_sprint_node.py` 在 `compute_rgb_ey_guarded_velocity` 中先检查新的视觉序号，再累计有效终线帧。控制循环可能比相机快，同一帧被读取两次时保持计数。终线确认后进入有时长的过线状态，到期请求零速。课堂回放沿用这一分层，真实纠偏和起跑后的识别抑制由实机配置核对。

| 字段 | 怎样填写 |
| --- | --- |
| t_ms | 当前控制周期的本地时钟，逐行递增。 |
| seq、captured_ms | 相机帧编号与采集时间。重复帧保留同一采集时间和识别值。 |
| finish_seen | 是否看见终线，JSON 用 true 或 false。 |
| max_age_ms、confirm_frames | 相机帧允许年龄，以及确认所需的新终线帧数。 |
| cross_ms | 课堂过线窗口，自确认的控制周期开始计。 |

1. 运行「终线确认与过线回放」。120 ms 再读第 7 帧，计数仍是 1。150 ms 收到第 8 帧才到 2。269 ms 仍处于过线窗口，270 ms 请求零速。
2. 只把 cross_ms 改为 119，预测并复跑。首次零速请求移到 269 ms。
3. 把第 2 行的 captured_ms 改为 110，复现同帧内容被改写的报错。恢复后下载输入与诊断，供队友复跑。

在下面的 Python 编辑器运行示例。`start_ms` 和 `finish_ms` 都从同一时间轴读出，单位为毫秒。把起点改成 `110`、终点改成 `935`，先手算 `825 ÷ 1000`，预期输出 `0.825 s`。对调两个时间再运行，读出 `ValueError` 后将先后顺序恢复。

在「完整源码」打开 competition 1.0.8 的 `frame_clock.py`，点击第 76 行讲解，跟踪 `elapsed` 如何先记录当前帧的显示起点，再加上该帧自己的时长。若当前课包为 1.0.0，可先打开 `lab.py` 的计时函数验证恒定帧率算法。课堂动画实验使用标明的 1.0.8 版本。

## 1.0.8 课包复跑手册

本机终端从解包目录运行。`py` 启动解释器，`-3` 选 Python 3，`-B` 禁写字节码缓存。macOS 或 Linux 可用 `python3` 代替 `py -3`。每条命令的相对路径以当前解包目录为起点。

| 命令 | 参数与观察 |
| --- | --- |
| `py -3 -B frame_clock.py --start 1 --finish 5` | `frame_clock.py` 读取帧时间。`--start`、`--finish` 按从 0 起算的索引选择帧。默认读课包动画。`start_s` 为 0.08，`finish_s` 为 0.66，`elapsed_s` 为 0.58。 |
| `py -3 -B build_timing_fixture.py my-delay --hold-frame 2 --delay-ms 340` | 生成课堂动画。`my-delay` 是要新建的输出目录，已有目录时换新名字。`--hold-frame 2` 选择要延长的帧，`--delay-ms 340` 将该帧显示时长设为 340 毫秒。 |
| `py -3 -B frame_clock.py --apng my-delay/sprint-variable.png --start 1 --finish 5` | `--apng` 指定上一条生成的动画，保持同样的起止索引。第 2 帧增加的 100 ms 处于计时区间，`elapsed_s` 预期变为 0.68。只增加第 6 帧的时间时，结果保持 0.58。 |
| `py -3 -B frame_clock.py --probe-json fixtures/probe-example.json --start 1 --finish 5` | `--probe-json` 切到原片时间戳格式，该路径提供课堂样例。结果的 `scope` 变为 `ffprobe_timestamp_export`，`elapsed_s` 仍为 0.58。某帧缺少 `pts_time` 或时间重复时，先修复证据来源再计算。 |

若需要从获准的本机录像提取时间戳，按课包讲义的 `ffprobe -v error -select_streams v:0 -show_frames -show_entries frame=pts_time -of json "original.mp4"` 在原片目录运行。`ffprobe` 读取媒体信息，`-v error` 只打印错误日志，`-select_streams v:0` 选第一个视频流，`-show_frames` 枚举画面，`-show_entries frame=pts_time` 选择各画面的呈现时间，`-of json` 设输出格式。最后的双引号包住文件路径。把标准输出保存成 UTF-8 JSON 后使用 `--probe-json` 复跑。路径有误时先打开原片目录核对文件名。

<!-- review -->
# 核对两个计时任务的输入口径

原题给出稳定帧率，使用帧差除以 fps。独立编程使用两帧的毫秒时间，先检查顺序与最大时间窗，再返回秒数或 `None`。通过后下载复跑脚本和验收 JSON，按 `command` 或 `windowsCommand` 在新目录运行，和 `publicCases` 的实收返回值逐个对照。

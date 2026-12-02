<!-- materials -->
# 从步态转到动作组

步态控制按节奏重复脚步。动作组按顺序播放事先录好的关节姿态。一次运行可以先走几步，再回到 `stand` 动作组。进入「动手实操」前，先想想如果步态仍在控制舵机，动作组是否也应开始控制同一批舵机。

在模拟台里，有限步数会按请求完成后返回，连续步态要收到停止调用。关闭步态控制后才能切到动作组。真实动作组的内容由工位安装版本决定。设置步态的 Python 方法名用小写和下划线 `set_step`。[幻尔 ROSMan 步态与动作组课程](https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/4.ROS_Robot_Motion_Advanced_Control_Course.html)

| `walking_param` 字段 | 阅读与对照 |
| --- | --- |
| `body_height` | 机身高度相关偏置，先读当前参数。课内可观察字段复读。 |
| `step_height` | 抬脚高度（m）。示例的 0.02 m 对应 2 cm。 |
| `pelvis_offset` | 骨盆偏置。不同厂商页面的示例和参数表对口径描述有差异，上机以安装 SDK 的定义为准。 |
| `hip_pitch_offset` | 髋部前后俯仰偏置，从当前步态字典读取初始值。 |
| `z_swap_amplitude` | 步态竖直摆动幅度（m）。它描述竖直周期变化，和单脚抬起的高度分别记录。 |

终端只记录这些数值和步态状态。需要知道机械动作时，对照工位的控制器文档和实测记录。[厂商巡线示例的步态参数](https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/8.AI_Autonomous_Patrolling.html)

<!-- practice -->
# 从模拟日志走到课包检查

1. 运行基线，记下参数复读和四步完成日志。只把步数从 4 改到 2，预测末尾仍会回到站姿。
2. 删除 `disable()`，重跑并找到提示冲突的代码行。恢复后比较日志。
3. 将步数设为 0，添加 `stop()`，验证请求停止、关闭控制、回站姿的顺序。缺少停止时，连续运行期间发出的下一条步态会被拒绝。

使用 ROSMan 课包 `devices/1.0.3` 时，可在电脑上打开含 `lab.py` 的解包目录。Windows 示例使用 `py -3`，macOS 或 Linux 可用 `python3` 替换。

```powershell
py -3 -B lab.py rosman-actions
py -3 -B lab.py rosman-actions --input attempt.json
```

`py` 是 Windows 启动器，`-3` 选择 Python 3，`-B` 禁止写模块字节码缓存。`lab.py` 是课程入口，`rosman-actions` 选中角度检查实验。没有 `--input` 时读自带样例。第二条用 `--input` 读取新文件 `attempt.json`。先把 `fixtures/rosman-actions.json` 另存为该文件，再只把第 2 帧的膝关节角度从 22° 改成 20°。帧列表按顺序读，限值两端包含在允许范围内。`ready` 从 `false` 变为 `true` 说明课堂检查通过。再次移除膝关节限值，检查 `unsafe` 报告，再恢复文件。

角度样例的单位是度。D6A 动作组的帧值是舵机协议刻度，与角度样例使用不同数据。实际设备需要按型号、零点和方向确认映射。

<!-- review -->
# 完成两段不同类型的步态调用

先读本页的独立任务，再写自己的调用。预演中先确认连续阶段真的收到 `stop()`，再确认有限步数、步态关闭和最后的 `stand`。在题目中另作出有关越界、依赖状态和恢复措施的判断。验收历史保留当次脚本和模拟结果。睿抗路线可用这种顺序把短步态与任务结束动作衔接起来。

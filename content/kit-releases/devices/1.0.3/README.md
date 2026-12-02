# ROSMan 动作组与只读预检

本工程提供「ROSMan · 基础动作组与启停」的桌面角度检查、动作组时长与舵机刻度检查，以及现场环境留证。`1.0.3` 对应本地原厂资料核对过的树莓派 5 与 ROS 1 分支，当前真机状态为待复测。

## 解包后运行

打开 ZIP 解包后的目录，确认能看到 `lab.py`、`preflight.py` 和 `fixtures`。Windows 在该目录的资源管理器地址栏输入 `powershell` 后回车。macOS / Linux 从终端进入该目录。桌面样例使用 Python 3.12 和标准库。

```powershell
py -3 -B lab.py rosman-actions
py -3 -B action_preview.py --fixture fixtures/action-rows.example.json --limits fixtures/action-limits.example.json
py -3 -B preflight.py --scope ros-container --fixture fixtures/ros-container.example.json
py -3 -B -m unittest -v
```

macOS / Linux 把 `py -3` 改为 `python3`。第一个样例报告第 2 帧的 `knee` 越界。动作行演练输出 `frame_count: 3`、`valid_duration_sum_ms: 1000` 和 `preview_complete: true`。环境演练输出的 `source` 为 `fixture`，`hardware_verification` 为 `pending`。`unittest` 应报告 `OK`。

## 继续实操

- [实验讲义](guide/rosman-actions.md)解释角度与舵机刻度、输入、边界和独立练习。
- `action_preview.py --action <文件.d6a> --limits <台账限值.json>` 读取完成导出的动作组并报告问题。线上示例限值只用于桌面输入。
- `preflight.py` 分别在主机和厂商 ROS 1 容器中采集版本与示例文件摘要。
- 真机 ZIP 的 `hardware/README.md` 提供工位步骤、停机判据、原始材料模板与出处。

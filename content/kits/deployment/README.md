# 授权连接与可复现环境工程

练习身份核对、前后状态测量、仓库版本锁与仿真日志，不需要在讲解环境中连接任何主机。配套命令需使用教师分配的课程环境。

## 运行环境

- Python 3.12，核心演示仅用标准库。
- 在解包后的目录运行。Windows 使用 `py -3 -B lab.py <关卡ID>`，Linux 使用 `python3 -B lab.py <关卡ID>`。
- 更换输入 `py -3 -B lab.py <关卡ID> --input fixtures/<关卡ID>.json`。
- 核对所有示例和边界 `py -3 -B -m unittest -v`。

## 文件结构

- `lab.py` 为所有入口，内部按关卡执行独立演示函数。
- `fixtures/` 为每关样例输入及一份预期结果集合。
- `guide/` 为任务、输入输出、参数、步骤、预期、排查和交付要求。
- `test_lab.py` 汇总验证样例，并对关键边界做独立断言。

## 关卡入口

- [核对课程主机再登录](guide/ssh.md) · `py -3 -B lab.py ssh`
- [课程授权网络前后对照](guide/vpn.md) · `py -3 -B lab.py vpn`
- [锁定版本并复现一次改动](guide/project-repro.md) · `py -3 -B lab.py project-repro`
- [小派强化学习仿真记录](guide/minipi-rl.md) · `py -3 -B lab.py minipi-rl`

## 参考资料

- [OpenSSH ssh_config 参考](https://man.openbsd.org/ssh_config)
- [ROS Noetic 消息定义](https://docs.ros.org/en/noetic/api/geometry_msgs/html/msg/Twist.html)

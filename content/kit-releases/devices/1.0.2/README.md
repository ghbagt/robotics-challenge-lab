# Mini Pi+ · 第一条 Twist 与停车

本包提供三个入口。普通电脑先运行桌面预览和超时边界用例。已准备 Noetic 教学环境时，再启动只在本机通信的 ROS 练习。现场包另带 Mini Pi+ Orin 版本预检与证据整理工具。

## 从干净目录开始

下载后解压 ZIP。打开能看见 `lab.py` 的目录。Windows 可在文件夹地址栏输入 `powershell` 后回车，用 `py -3 --version` 检查 Python。macOS 或 Linux 可在终端用 `cd` 进入该目录，用 `python3 --version` 检查。预览与自动测试只使用 Python 标准库。

```powershell
py -3 -B lab.py minipi-motion
py -3 -B first_twist.py --motion turn
py -3 -B -m unittest -v
```

macOS 或 Linux 使用相同参数，将 `py -3` 改为 `python3`。第一条命令应得到 `linear_x=0`、`angular_z=0`、`stale=true`。第二条应显示转向阶段前向速度 `0`、偏航速度 `0.12 rad/s`，之后是全零阶段。它只在终端预览计划。

| 文件 | 用途 |
| --- | --- |
| [逐步实验讲义](guide/minipi-motion.md) | 字段、方向、三终端步骤、输入变体、排障及交付 |
| `lab.py` 和 `fixtures/` | 超时计算教学源码、样例输入和预期结果 |
| `first_twist.py`、`listen_velocity.py`、`ros_course.py` | 本地 ROS 练习代码和隔离条件 |
| `course_env.sh`、`requirements.lock` | 课程 ROS 环境与 Python 依赖说明 |
| `test_lab.py` | 样例、边界、练习消息与停止分支的本机测试 |
| 实机包 `hardware/` | 按机型和版本做只读预检、整理原始材料和摘要 |

三终端练习参考 [小派教程 06](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/06-minipi-motion.md)。本包的台架流程仍需在实验室按实物复测。

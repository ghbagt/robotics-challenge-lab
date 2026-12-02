<!-- materials -->
# 一次策略输出改变什么

每个控制周期先读参考及实际状态，由策略输出各关节动作并转换成目标位置。环境推进一步，算跟踪奖励、平滑惩罚与结束原因，下一周期再观测。分别核对观测顺序、动作顺序、控制周期、默认站姿和终止逻辑。

一份本地 22 关节实践配置使用 119 个观测量。参考角、参考角速度、当前相对角、相对角速度和上周期动作各 22 项，参考相对朝向 6 项，三轴基座角速度 3 项。输出是 22 个动作。实际维度和顺序随配置和模型变化。单项例子是 0.30 + 0.50 × (−0.20) = 0.20 rad。默认角和缩放用 rad，动作无量纲。

厂商 BeyondMimic 跟踪人体参考位置、朝向和速度，也有动作变化、关节范围、非期望接触的惩罚。课堂用线性误差分数与平方惩罚理解一帧。PPO 用多步采样估计动作的收益，再限制新旧策略差异以避免一步更新过大。分开记录摔倒、姿态偏离和达到正常时限。

<!-- practice -->
# 复算一帧，再读本机训练日志

1. 在浏览器 Python 固定动作 −0.20，只把缩放 0.50 改 0.25，目标由 0.20 变为 0.25 rad。
2. 复算正式公开输入。误差 0.125 rad 对应跟踪 0.75，动作差 0.50 的惩罚 0.0625，总奖励 0.6875。只把误差变号，总奖励相同。把上一动作改为本步动作，惩罚变为零。
3. 让跌倒和到时同时出现，核对结束优先级。另外检查跟踪项最低为零、总奖励可以为负的用例。

本机训练需在 Ubuntu 的 Bash 进入仓库根目录，激活安装了 Isaac Lab 的 Python 环境。厂家推荐组合为 Isaac Sim 5.0.0、Isaac Lab 2.2.0、rsl_rl 2.3.1。先检查显卡驱动及版本，确保上一关的 work/clip.npz 已经用对应机器人资产回放通过。

```bash
python -m pip install -e source/whole_body_tracking
python scripts/rsl_rl/train.py --task=Tracking-Flat-PI-Plus-Wo-v0 --motion_file work/clip.npz --headless --logger tensorboard
```

第一条中 python 启动当前环境，`-m pip` 加载当前解释器的包管理模块，install 发起安装，`-e` 表示可编辑安装，最后传源码目录。第二条运行训练脚本，`--task` 按注册名选择机器人与环境，`--motion_file` 提供同一参考，`--headless` 关闭交互画面，`--logger tensorboard` 将训练日志写到本地。记录参考、维度、日志与检查点路径。任务未注册时先检查安装目录和当前 Python。形状不匹配时核对资产、控制周期和关节顺序。[Isaac Lab 2.2 本机配置](https://isaac-sim.github.io/IsaacLab/v2.2.0/source/setup/installation/index.html) · [高擎训练项目](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic)

<!-- review -->
# 分开交付目标、奖励和终止

实现 tracking_step，保留三个字段。用公开样例验证取绝对值、平方惩罚和负奖励。独立验收另检查超时前、同时跌倒和提前摔倒。实际 GPU 训练另记随机种子、配置差异、检查点和回报曲线，带入下一关。

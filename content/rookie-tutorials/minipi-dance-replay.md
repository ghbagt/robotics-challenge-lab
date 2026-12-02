<!-- materials -->
# 回报变好以后，检查动作有没有跟上

用同一参考、时钟、机器人模型和初始化比较检查点。对齐帧后，参考 0、0.50 rad 和实测 0.125、0.375 rad 虽然误差方向相反，绝对误差都是 0.125 rad。相加有符号误差会得到零，低估跟踪偏差。

覆盖率是已对齐实测帧数除以参考总帧数。参考 8 帧只覆盖 2 帧时，覆盖率是 25%。即使前两帧误差小，后面的动作也未完成。先保存跌倒或提前终止，再单独统计已有帧的误差。视频不能直接给出关节误差，画面、原始轨迹及计算指标各自登记来源。

<!-- practice -->
# 对齐三个匿名回放，并复算验证指标

1. 打开三段仿真回放，跳到 5、15、25 秒。分别记录支撑脚能否辨认、躯干是否明显摆动、动作是否连续。视角不够或无法确认相同参考时，标为无法判断。
2. 从 8 帧全覆盖的终端例子改成对齐 2 帧。另在「舞蹈轨迹复算」用课堂 JSON 核对逐点绝对误差。两个练习分别使用声明的课堂输入。
3. 将对齐轨迹交给 replay_metrics。实测为空，覆盖率为零，误差是 None。只开头对齐且随后跌倒时，报告短覆盖率、已有帧误差和跌倒原因。

本机回放在 Ubuntu Bash 的高擎仓库根目录中用训练环境执行。work/checkpoint.pt、work/model.xml 与 work/policy.onnx 都需先换成核对后的实际文件或同名副本。work/clip.npz 用训练时那一份。

```bash
python scripts/rsl_rl/play.py --task=Tracking-Flat-PI-Plus-Wo-v0 --checkpoint work/checkpoint.pt --num_envs=1 --motion_file work/clip.npz
python scripts/sim2sim.py --robot pi_plus --motion_file work/clip.npz --xml_path work/model.xml --policy_path work/policy.onnx --save_json
```

第一条的 play.py 回放训练结果，`--task` 与训练相同，`--checkpoint` 选训练权重，`--num_envs=1` 使用一个实例，`--motion_file` 选同一参考。确认实际导出文件的位置与时间。第二条用 sim2sim.py 在另一仿真器测试，`--robot` 选机型，`--motion_file` 保持参考，`--xml_path` 选与策略相符的模型，`--policy_path` 给 ONNX。`--save_json` 保存**参考** NPZ 中的身体位置、四元数、关节角和关节速度，示例会写到 work/clip.json。这份 JSON 有助于部署未来帧。计算策略误差还需要独立采集仿真实际关节状态并对齐。形状不符时依次核对模型类型、观测、关节顺序和输出维度。[高擎回放、导出及 MuJoCo 说明](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic) · [固定版本回放脚本](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic/blob/df3fcf16bf2cf645b8e3c24ee1e395d453f78f80/scripts/sim2sim.py)

<!-- review -->
# 交付评估结果与现场配置

完成情境题和 replay_metrics。独立用例检查无效、低覆盖、跌倒和全覆盖高误差。交接注明参考、检查点、模型、时钟、统计范围和结束原因。

上机前按《20260122 真机部署使用文档》核对主控、策略文件和关节规格。RK 主控对应 RKNN，Orin 对应 TRT。BeyondMimic 另需未来帧 JSON。第 3–6 页给出动作 YAML、base_policy.yaml 与 custom_action.yaml 的关系，分别声明策略和参考、登记入口、设置动作触发。手册末页两种主控写了同一个 launch 名称，按现场工位实际安装包确认。记录部署版本与复原办法，确认急停与可用空间后进入正式实训。站内通过记录回放评估技能。

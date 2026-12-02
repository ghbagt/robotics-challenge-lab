<!-- materials -->
# 先把动作做成有时间和方向的参考

视频只有像素。人体运动恢复从固定机位的视频估计每帧骨架姿态，输出人体模型参数和根部运动。GMR 再把人体姿态换成小派的基座和关节轨迹。重定向后先播放参考，检查左右、接地、关节越限和动作突变。异常时先看源视频和模型映射。[GVHMR](https://github.com/zju3dv/GVHMR) · [GMR](https://github.com/YanjieZe/GMR)

CSV 是可逐行检查的文本表，记录帧号、时间、根部轨迹和各关节。转换成 NPZ 数组文件后，将关节名称、正方向、零位和顺序随文件登记。假设记录角 0.25 rad，机型关节正方向相反，参考零点偏移 0.125 rad，则目标是 −1 × 0.25 + 0.125 = −0.125 rad。变号调整方向，偏置调整原点。

时间以采样点为准。30 fps 时相邻帧相隔 1/30 秒，4 帧只有 3 个间隔，首尾相隔 0.10 s。若误把帧率填为 60 fps，角度样本不变，但动作被解释为 0.05 s。变帧率文件需要可靠时间戳或统一重采样。

<!-- practice -->
# 站内裁剪，再跟做本机转换

1. 先运行站内 Python。只改 end 为 3，索引 3 的帧被排除，跨度变成 2/30 s。
2. 恢复右端 4，只把帧率改到 60。先预测跨度，再运行。按零位规则手算一个首角和末角。
3. 在正式公开测试中先故意把 end 当成包含端点或允许一帧，读取反馈，修正后再用新输入复跑。

本机在 Ubuntu Bash 执行。先进入高擎仓库根目录，激活已安装依赖的 Python 环境。将已重定向且有 frame 列的授权 CSV 放到仓库下的 work/input.csv。示例假定实际有 12 到 42 帧，源帧率为 30 fps。先对照源文件，不一致时换成实际数值。

本文参数核对基于上游提交 `df3fcf16bf2cf645b8e3c24ee1e395d453f78f80`。在仓库根目录运行 `git rev-parse HEAD` 读取当前完整提交号。git 是版本工具，rev-parse 解析版本引用，HEAD 表示当前检出状态。看到不同提交时先核对本机的命令参数和格式。[所用版本](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic/tree/df3fcf16bf2cf645b8e3c24ee1e395d453f78f80)

```bash
python scripts/csv_cut_pi_plus.py --input_csv work/input.csv --output_csv work/clip.csv --start_frame 12 --end_frame 42 --remove_frame_column
python scripts/csv_to_npz.py --robot pi_plus --input_file work/clip.csv --input_fps 30 --output_fps 50 --output_name work/clip --no_wandb
python scripts/replay_npz.py --robot pi_plus --motion_file work/clip.npz
```

三条均以 python 运行已激活环境的解释器，脚本路径从仓库根目录找。第一条的 `--input_csv` 与 `--output_csv` 选择输入和新输出，`--start_frame` 与 `--end_frame` 指原表帧号。**高擎脚本两端均包含**，传 12 和 42。课堂 Python 采用右端排除，等价写法是 12 和 43。厂商脚本重置时间与帧号，`--remove_frame_column` 最后去掉独立帧号列。先确认得到 31 帧及新文件，遇到输入路径或范围错误时直接回查原表。

第二条的 `--robot pi_plus` 选择小派资产和关节解释，`--input_file` 指裁剪文件，`--input_fps 30` 告知源采样率，`--output_fps 50` 指定转换的目标采样率。插值后帧数可能不同，应同时看两者的端点时间。`--output_name` 传输出文件名的基础部分，脚本会追加 .npz。`--no_wandb` 将动作文件留在本机。确认生成 NPZ 后再跑第三条。第三条保留同一机型，`--motion_file` 选择刚生成的参考。回放核对手脚方向、时长和接地。[厂商转换与回放](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic) · [固定版本裁剪脚本](https://github.com/HighTorque-Robotics/Mini-Pi-Plus_BeyondMimic/blob/df3fcf16bf2cf645b8e3c24ee1e395d453f78f80/scripts/csv_cut_pi_plus.py)

<!-- review -->
# 交付首末帧与参考版本

完成三道情境题和 clip_summary。独立验收覆盖越界、小数索引、反向和偏置、非法帧率和末帧保留。复跑记录注明源动作、帧率、左右映射、偏置和端点时间。真实项目的 NPZ 在下一关作为训练参考。

<!-- materials -->
# 从接触记录推断平面支撑范围

想象俯视六个落脚点。先找出真正接触地面的脚，再像用橡皮筋套住这些点一样，连出最外侧轮廓。质心投影是质心沿竖直方向落到地面的点。它在区域内时距离带正号，区域外带负号，正好落在边界上时为 0。开启下面的样例时，预测三个接触点与六个接触点各有多大的边界距离。

六足肉眼看起来都很近，也可能只有同侧的脚接触。三脚相位的编号和接触点分布要一起核对。实际机器的质心位置和停止状态需要现场独立证据。课堂观测只包含平面坐标和接触标注。

| JSON 字段 | 读法和修改结果 |
| --- | --- |
| `scope` | 输入数据的模型标记，固定为 `classroom_planar_support`。字符串由双引号包住。 |
| `case` | 实验记录的名称。选样例时自动填写，独立任务保留原名便于复跑。 |
| `feet_mm` | 六个脚标对应的 `[x, y]` 整数坐标。方括号里先写横坐标，再写纵坐标。两分量均在 −10000 到 10000 mm 内，脚点不得重合。 |
| `observation_error_mm` | 误差带，允许 0–100 的整数，示例取 4 mm。距离的绝对值小于或等于该值时，输出 `within_observation_band`。 |
| `frames` | 依时间排列的 1–200 个观测对象。逗号隔开相邻对象，末尾不加逗号。 |
| `time_ms` | 从片段起点累计的整数毫秒。首帧可为 0，后续帧必须严格递增，上限为 3600000 ms。 |
| `projection_mm` | 当帧给定的质心投影坐标，写法与脚点坐标一致。只改数组第一项就只改变 x。 |
| `contacts` | 每帧为六个脚标各填一次状态。`contact` 是已看到接触地面，`swing` 是已看到离地，`unknown` 是被遮挡或未取得证据。 |

# 手算边界附近的一帧

在「边界内外」样例中，左前和左后脚的 x 都是 −45 mm，连成竖直的一条边。第一帧投影为 `(−43, 0)`，它在这条边右侧 2 mm，也在三角形内部，所以距离是 `+2 mm`。第二帧的 x 等于 −45，距离为 `0 mm`。第三帧在左边 2 mm，距离为 `−2 mm`。三个绝对值都不大于 4 mm，程序为三帧标出误差带。遮挡时记录 `undetermined` 和 `contact_hidden`，距离无值。可确认的接触点少到围不出面积时，输出 `no_area`。

<!-- practice -->
# 在站内改参数，然后在课包核对同一算法

在「动手实操」选择样例，再点「复算支撑观测」。每个时刻有两行，第一行列出接触脚、未知脚和投影，第二行显示计算得到的边界顶点、区域关系、带符号距离和证据标记。`退出码 0` 表示输入已成功分析，分析结果可能仍提示越界或遮挡。`退出码 2` 表示输入需要修正。

在本机复跑时进入 `devices/1.0.7` 解包目录，确认其中有 `support_geometry.py` 和 `fixtures`。下列命令只读取样例。在 Windows 可用 `py -3` 代替 `python3`，其中 `-3` 选用 Python 3。

```bash
python3 -B support_geometry.py
python3 -B support_geometry.py --input fixtures/support-same-side.json
python3 -B support_geometry.py --input fixtures/support-edge.json
python3 -B support_geometry.py --input fixtures/support-occluded.json
```

| 命令 | 参数与读结果 |
| --- | --- |
| 第一条 | `python3` 启动解释器。`-B` 禁止解释器写 `.pyc` 字节码缓存。`support_geometry.py` 是运行入口，省略 `--input` 时读脚本旁边的 `fixtures/support-baseline.json`。检查 `frames` 的距离约为 +25.63、+52、+25.63、+52 mm。 |
| 第二条 | `--input` 为脚本选定其他输入。`fixtures/support-same-side.json` 由当前目录解析，两个同侧三脚相位的 `signed_distance_mm` 为 −45。 |
| 第三条 | `--input` 读同目录下的临边记录。验证距离为 +2、0、−2 mm，三帧 `geometry_evidence` 都是 `within_observation_band`。 |
| 第四条 | `--input` 读遮挡记录。找到 `unknown_contacts` 中被遮挡的脚，再看 `geometry_evidence` 是否为 `contact_hidden`，以及 `signed_distance_mm` 是否为 `null`。路径写错时从当前目录检查 `fixtures` 中的文件名。 |

课包源码入口 `main()` 解析 `--input`，`load` 读取 JSON，`inspect` 校验字段并按时间处理各帧。`convex_hull` 从已确认的接触点计算外边界，`cross` 判断投影位于各条有向边哪一侧，`distance_to_segment` 算投影到一段有限边线的最近距离。`estimate` 取最短距离，给它加上内外符号，再判断是否落入误差带。

<!-- review -->
# 留下可以复跑的新观测

在「提交与验收」读出第 1 帧和第 3 帧的修改要求，保留中间一帧作对照。预演后从三帧中分别找出 `clear_outside`、`within_observation_band`、`contact_hidden`。再完成三道原有情境题，区分几何边界、动作越界和现场记录。提交后可在历史下载 JSON 与复算日志。课包的 `--input` 可以复算下载的原始 JSON。

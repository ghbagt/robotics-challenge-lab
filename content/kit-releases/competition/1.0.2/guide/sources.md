# 资料来源与结果边界

实操数据来自实验中心提供的 `2026-07-30 绕桩交付材料`，其中 `reference_official_race_logs` 收录 `2026-05-31` 历史归档。两份完整原始材料的名称、SHA‑256 与提取结果列在 [provenance.json](../fixtures/archive/provenance.json)。教学包仅含相对时间和用于复算的字段，省去绝对墙钟、控制通道配置和图像等内容。

- 事件源为 `competition_legacy_joy_sprint_20260531_130252.jsonl`，原件 186 行。投影从开局开环事件开始，保留 18 个过程节点。课程索引的 `final_stand_done` 来自终局最后一条 `primitive_done`，当时 `name=stand`。
- 距离源为 `competition_legacy_joy_sprint_20260531_130252_rush_distance.csv`，原件 48 条记录。保留每帧时刻、任务序号、目标、滤波判定和估算距离。
- 确认规则取自同一交付归档的 `competition_legacy_joy_sprint_node.py` 中 `_confirm_turn_threshold`。重算使用事件中已记录至两位小数的样本。若未来新样本贴近边界，应核对量化精度与记录器的原始样本。

教师若已取得两份原件，可以在解压目录输入下列指令，输出目录需是新目录。

```powershell
py -3 -B extract_archive.py "原件路径/competition_legacy_joy_sprint_20260531_130252.jsonl" "原件路径/competition_legacy_joy_sprint_20260531_130252_rush_distance.csv" --output reproduced
Get-FileHash reproduced/events.jsonl,reproduced/distances.csv -Algorithm SHA256
```

将输出摘要和随包文件 `projected_sha256` 字段比较。工具会先核对两个原件摘要。换用后续采集资料时，需按对应数据格式和版本另建测量记录。

现场操作和安全规程以高擎动力产品资料及实验室审核为准。若场地布置或硬件、固件与历史归档不同，需要重新标定。历史源材料和本课输出用作备赛分析。 [高擎动力 Mini Pi+ 产品使用手册](https://www.hightorque.cn/chapter/mini-pi%E4%BA%A7%E5%93%81%E4%BD%BF%E7%94%A8%E6%89%8B%E5%86%8C)

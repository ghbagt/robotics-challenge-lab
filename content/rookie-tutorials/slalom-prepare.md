<!-- materials -->
# 先把绕桩拆成可测量的阶段

2026 湖北省赛任务书第 3 节要求按规定 S 形经过障碍，记录是否触碰障碍或踏到边界。先在现场照片或俯视图标注障碍顺序、绕行方向和终点，再给每次单桩试验记录最窄净空。净空取身体扫过范围与障碍之间的最小距离，稳定转向仍可能净空不足。[CRAIC 第 28 届规则公告](https://www.caairobot.com/post/competition-rules-craic2026/)

本地 provincial_slalom_2026 交付分成相机标定、障碍观测、运控和记录。先从 README_TRANSFER_OFFICIAL_SPRINT.md 定位工程入口。读 competition_pillar_xy_node.py 和 pillar_distance/projection.py 查看相机观测与地面估距。读 competition_legacy_joy_sprint_node.py 的 _pillar_callback、_filter_target_distance 和 _write_rush_distance_log，理解视觉编号、距离与状态怎样进入调试记录。现场日志如果缺收到请求后实际转向的证据，从同步录像补标。

交付附带的 0531 距离日志有 48 条记录。第 151 号视觉帧的 filter_accepted 为 False，原因是 low_quality_increase；后续第 152 号帧记录为 accepted。第 151 号的 filtered_distance_cm 字段仍有数值。读该版本时需要同时核对筛选标记、原因与控制状态，单看有数值不足以确认这帧被接纳。该日志没有每次实际抬步或转向开始的独立时标，课堂三时刻用合成数据演练。

<!-- practice -->
# 用三个时刻定位转向为什么慢

用同一毫秒时钟记录 detected_ms、requested_ms、moving_ms，分别来自检测、请求和独立观察到的实际开始。第一个时差为请求减检测，第二个为开始减请求。把不同时钟混用可能产生负数。

1. 运行「绕桩三时刻诊断」。第 2 次为 181−100=81 ms，超过课堂请求阈值 80 ms。第 3 次为 211−160=51 ms，超过课堂响应阈值 50 ms。
2. 第 4 次两个时间差都合适，净空只有 16 cm，低于课堂的 18 cm。优先排查距离标定、转向轨迹或场地记录。
3. 只把 request_limit_ms 改为 81。等于阈值时不再报告偏晚，最小净空仍是 16 cm。未知事件填 null。第 5 次会显示证据不全，且总体 clearance_complete 为 false。
4. 把第 1 次的 moving_ms 改为 159，复现顺序错误。恢复为 200 后下载诊断，区分已有观测、假设和未知量。

这些数值是课堂阈值。真机从不同起点重复单桩，保持相机姿态和记录时钟一致，再验证 S 形顺序和每个桩的最窄距离。

<!-- review -->
# 完成转向请求的独立验收

继续使用原有公开与额外用例写转向条件，核对阻挡、遮挡、时间倒序和超过等待上限。交接独立代码、课堂诊断与工位记录时保留来源。真实绕行、无碰撞和实际停稳按现场验收分别提交。

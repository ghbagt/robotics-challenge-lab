<!-- materials -->
# 从识别到动作完成，照着实际接口留证

2026 湖北省赛任务书第 188–189 页将任务分为避障、物体识别、语音播报，并要求提交技术报告。避障从起点和通道进入 S 形绕行。进入识别区后，根据裁判给出的标签顺序辨认三件物体，移动到对应标志处，并核对播报。课堂先选一个阶段跑出可重复证据，再在实机阶段串联。各次比赛按报名阶段的任务书核对。[CRAIC 第 28 届规则公告](https://www.caairobot.com/post/competition-rules-craic2026/)

| 机型 | 阅读入口 | 分开观察的证据 |
| --- | --- | --- |
| ROSpider | 本地 craic_competition.py 的 _start_pillars、send_request 和各 finish 回调。交付顺序为接近标记、S 形路线、边线避让、形状识别。 | /enter 是服务请求。Trigger.success 表示服务应答。各 /finish 是独立的 Bool 阶段信号。代码里的服务可用等待与 send_request 响应倒计时分开。 |
| SpiderPi | 本地六足/main.py 调度各脚本。match.py 的 run_script、parse_shape_three、resolve_direction_from_shape 和 run_text_recognition 依次查进程、解析和决策。 | 退出码为 0 表示进程成功结束，还需解析到有效方向。运动、抓取与播报另记完成。catch.py 可用于阅读颜色中心、校准和抓取前位置调整。 |

ROSpider 源码包含 Bool 完成消息。Bool 自身只有真假，课堂 JSON 的 request_id 来自回放标注，用于演练关联。现场调试可对阶段或动作增加唯一编号，或单独采集起止和触发证据再做人工归属。避免把上一阶段迟到的完成信号算进当前阶段。SpiderPi 的课堂方向用 left、center、right。观测、业务解析、请求和执行成功分别保留，不给识别进程额外授予动作完成含义。[Python 3.12 子进程接口](https://docs.python.org/3.12/library/subprocess.html)

<!-- practice -->
# 在同一回放中对照两种机型

1. 选择「ROSpider 服务与完成消息」，运行 JSON。50 ms 得到受理，100 ms 的真值属于上一请求，忽略，200 ms 才完成本次任务。先预测，再把最后时间改为 300 ms。课堂到达时限优先，应请求停止。把 success 单独改为 false，验证失败请求不会进入下一阶段。
2. 选择「SpiderPi 识别进程与动作观察」。80 ms 退出码为 0，且有有效方向，进入动作阶段。将 direction 改为空文本，即使退出码没变也应拒绝。恢复方向后再把完成事件改为 tick，只剩等待或到时停止。
3. 逐行读 t_ms 与 event。所有时刻沿同一回放时钟递增或相等。同一时刻按输入顺序检查。tick 只推进课堂时钟。其余事件要保留 request_id。limit_ms 从 start_ms 起算，是课堂阈值。导出本次输入和诊断供队友复跑。

<!-- review -->
# 验收故障优先级与下一阶段

先用一段失败回放说明程序停在哪一层，再完成原来的情境题和独立 Python。记录运行日志、出口与是否现场停稳。上机证据按两个机型各自的命令和工位留存，现场完成需要从相机、运控及实际画面交叉核对。

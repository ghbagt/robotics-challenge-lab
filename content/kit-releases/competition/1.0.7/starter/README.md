# 独立练习 · 修复新增挡板

你是接手最后一轮的程序员。沿用原始的场地、规则和计分，只提交新的动作序列。它在基线和变化轮都应按顺序经过三点，并在第三个点作最后一次停车。先用失败示例学会定位，再换自己的路线。四轮必须使用同一份新控制器。

1. 将 `starter/controller.json` 复制到 `my-controller.json`。第一次运行 `py -3 -B starter/check.py my-controller.json`，前三轮显示 `passed`，第四轮显示 `blocked`。
2. 在纸上画出 7 × 5 场地。从 `[0,2]` 起向东。在 `x=3` 的一列，挡板占据 `[3,1]`、`[3,2]`、`[3,3]`。先取得第 1 个检查点，再思考从最上或最下方绕到第 2 个点。
3. 修改自己的 JSON。一次 `move` 可走 1–5 格，`turn` 可用 −90（左）、90（右）或 180（掉头）。每轮最多 18 条命令，最后一条写成 `{"op":"stop"}`。
4. 再运行检查器。四次通过时终端退出码为 0。练习结果正常应全取得 9 分，具体耗时由动作决定。先看拟经过位置，再看实际的 `move`、`checkpoint` 和 `stop` 事件。

```powershell
py -3 -B starter/check.py my-controller.json
py -3 -B lab.py rookie-scrimmage --plan my-controller.json --export detour-evidence
py -3 -B lab.py rookie-scrimmage --verify detour-evidence
```

5. 交给一位没看过你的解法的队友。从空目录解压原 ZIP、带入 `my-controller.json`，再通过检查器运行并重放 `detour-evidence`。若第一轮记录使用了 `--archive`，在重放时也提供同一份该 ZIP。
6. 提交自己的控制器、四轮 CSV、变化轮一次失败及修复后的两份 JSONL，并写明尝试进入的格、实际停止格、扣分理由和绕行增加的时间。按原课程视频验收一并呈现队友能否接手和现场执行情况。

思考题。如果你把截止设为 2499 ms，默认基线控制器会得到什么结果？先按 400 ms 与 100 ms 逐项核算，再复制样例输入并只改 `timeout_ms`，使用 `--input` 运行第二轮对照，且保留原评分规则与输入。测试覆盖恰好 2500 ms、2499 ms、越界、乱序过点、缺少停机和证据被修改。

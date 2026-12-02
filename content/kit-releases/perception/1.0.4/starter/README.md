# 变体 · 先测反向转向，再补出明确的全零

1. 在解包目录运行 `py -3 -B lab.py rookie-message --input starter/turn-right.json --export right-missing`。
2. 从收到的第一帧记录 `linear.x` 和 `angular.z` 的值、单位和方向。再读取 `received_zero` 与 `simulator_zeroed`。
3. 复制 `turn-right.json` 到解包层，命名为 `your-right.json`。保留第一帧和话题；新增时刻 100 ms 的全零记录。本课的其他轴由工具保持为零。
4. 运行 `py -3 -B lab.py rookie-message --input your-right.json --export right-result --require-pass`，然后执行 `py -3 -B lab.py rookie-message --verify right-result --require-pass`。
5. 对照两个 `receipt.json`，解释为什么两次模拟器都清零，收到的全零证据却不同。保存两次目录，带着你自己的解释通过网站的两道题。

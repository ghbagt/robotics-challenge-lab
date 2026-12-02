# 独立练习 · 找出两处停止失败

你的起步输入故意有两处错误：发布者发送到另一个课堂话题，然后最后一帧又晚于时间界限。保留前两帧速度与时间，用同一份程序定位并修正两个问题。

1. 将 `starter/controller.json` 复制为 `my-controller.json`。先从原样输入导出 `exercise-wrong-topic`，在捕获里标出第一个不匹配的主题。
2. 仅编辑 `topic`，使它与订阅者一致。把结果另外导出到 `exercise-late-stop`。计算最后两帧相差多少 ms，找出触发的实际原因。
3. 只改最后一帧逻辑时刻，使它仍大于第二帧时刻，两帧间隔不超过 250 ms。零速度字段全部保留。将结果导出并校验。
4. 写一段简短说明，给出两次故障的证据、修复后的真正接收零速和故障时模拟器自己清零的区别。带着截图或 JSON 报告完成网站情境题。

```powershell
py -3 -B lab.py ros --input my-controller.json --export exercise-wrong-topic
py -3 -B lab.py ros --input my-controller.json --export exercise-late-stop
py -3 -B lab.py ros --input my-controller.json --export exercise-fixed --require-pass
py -3 -B lab.py ros --verify exercise-fixed --require-pass
```

完成判据为接受 3 帧、最后一条是真正的全零帧、`passed` 为 `true`。在故障对照中，最后一帧是否到达传输层和解析器是否接受它必须分别记录。macOS 或 Linux 使用 `python3` 代替 `py -3`。

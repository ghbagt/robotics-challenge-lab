# 独立练习 · 由两张图片判定目标稳定

输入 `earlier_ms`、`later_ms` 和对应的 `earlier_center`、`later_center`。时间单位为毫秒。中心为 `[x,y]` 整数数组，未识别时为 `null`。按以下顺序返回结果。

1. 任意一帧缺少中心，返回 `{"ready":false,"reason":"missing"}`。
2. 时间差不大于 0 或超过 300 ms，返回 `stale`。
3. 两帧中心的曼哈顿距离达到或超过 50 px，返回 `unstable`。
4. 其他合法输入返回 `{"ready":true,"reason":"stable"}`。

后两种拒绝的 `ready` 也填 `false`。合成图实算的两次中心为 [80,92] 和 [105,102]，曼哈顿距离 35 px，预期为 `stable`。完成后运行公开测试，另存自己的失帧或越界输入，回答平台情境题。

```powershell
py -3 -B starter/qualify.py fixtures/starter-input.json
py -3 -B starter/check.py
```

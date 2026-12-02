# 首次实机 · 低速动作、停机与排障

先在普通电脑练习分辨停车请求、控制回执和画面停稳，然后在教师安排下完成两轮正式实机操作。本工程提供只读证据检查，不加载机器人控制接口。

```powershell
py -3 -B lab.py rookie-physical
py -3 -B stop_evidence.py --input fixtures/occluded.json
py -3 -B stop_evidence.py --history fixtures/historical-stop.json
py -3 -B -m unittest -v
```

Linux/macOS 将 `py -3` 换为 `python3`。阅读[逐步讲义](guide/rookie-physical.md)，对照一个课堂标注样例、一个遮挡对照和一段已有历史事件数据。老师使用的现场包包含现场表格和证据清单功能。平台视频通关需要经过已安排的预约、签到签退及教师审核。

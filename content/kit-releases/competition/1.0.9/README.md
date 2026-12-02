# 点球视频验收 · 对正、结果与停机的独立证据

普通电脑可以离线验证预检日志和门线画面的不同作用。课程使用自己生成的投影视图和标注，保留实验中心原有点球视觉资料的出处。

```powershell
py -3 -B lab.py penalty-video
py -3 -B goal_review.py
py -3 -B goal_review.py --case fixtures/goal-occluded.json
py -3 -B -m unittest -v
```

建议 Python 3.11 或更新版本。macOS/Linux 用 `python3` 替换 `py -3`。 [图文讲义](guide/penalty-video.md) · [本地与厂商资料来源](guide/sources.md)

- `lab.py` 原有连续帧时序说明接触前对正与停止标注是否完整。
- `goal_review.py` 独立说明经过门线的画面依据、遮挡和边界不足。
- `build_goal_frames.py` 从随包坐标重建五张原始课堂图。
- `vision.py` 和 `session.py` 保留图像检测。选做时使用 `requirements-vision.lock` 锁定的 CPU 依赖。
- 教师核查真实录像和适用规则。现场表单与准确的包摘要采集脚本在工位 ZIP 中。

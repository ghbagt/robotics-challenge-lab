# 桌面指令编排与碰撞回放

在独立训练小地图内逐格执行，每步核对边界、墙和目标顺序，最后验证停车。

## 输入与输出

- 输入 width
- 输入 height
- 输入 start
- 输入 heading
- 输入 walls
- 输入 targets
- 输入 plan
- 输出 success
- 输出 last_cell
- 输出 reached
- 输出 reason

## 关键参数与实现代码

- `degrees` 在图像坐标系顺时针为右转，使用 ±90 或 180。
- `cells` 移动 1–5 格，程序逐格判障。
- `plan` 最后一个指令应是 stop。网站验收使用另外的地图。

阅读 [lab.py](../lab.py) 中的 `route`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- 方向数组按北东南西排列，转向修改方向索引。
- 每一步逐格检查越界和障碍。目标编号按指定顺序增计，stop 且停在最终目标才算通过。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 把一格设为墙，并改原计划绕行。确认经过全部目标而且终点停车。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py rookie-route
py -3 -B -m unittest -v
```

预期结果：`{"success":true,"last_cell":[1,2],"reached":2,"reason":"passed"}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。

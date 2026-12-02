# ROS Twist 消息结构

从两个有单位的标量组装线速度与角速度向量，核对只有约定轴发生改变。

## 输入与输出

- 输入 linear_x
- 输入 angular_z
- 输出 linear
- 输出 angular
- 输出 stopped

## 关键参数与实现代码

- `linear_x` 前向线速度，单位 m/s。
- `angular_z` 绕竖轴角速度，单位 rad/s。

阅读 [lab.py](../lab.py) 中的 `twist`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- twist 按 x、y、z 三轴组装两组向量，前向速度写 linear.x，偏航速度写 angular.z。
- ros2_local.py 先检查本机域，再在教学主题内回环收发，最后发送全零。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 只调整角速度分量，并说明为什么 linear.x 不受这次调整影响。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py ros
py -3 -B -m unittest -v
```

预期结果：`{"linear":[0.04,0,0],"angular":[0,0,-0.1],"stopped":false}`。

## 排查

- 可选 ROS 2 实验需在助教核准的本机域运行。
- ROS 1 方向定义相同；跨设备连接须按对应厂家文档确认话题、坐标系和权限。

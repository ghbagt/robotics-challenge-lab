"""计算分段动作的净位移、总路程、偏航与末段停车状态。"""


def summarize_plan(steps):
    # TODO: 遍历每段字典。用 vx、wz 和 seconds 计算每段的两个增量。
    # TODO: 分别累计有符号位移、绝对位移和偏航。
    # TODO: 用末段的两项速度判断 ends_stopped，处理空输入。
    # 返回恰含 displacement_m、distance_m、yaw_rad、ends_stopped 的字典。
    raise NotImplementedError

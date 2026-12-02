# 复现环境与容器生命周期

先读构建文件，再用离线样例判断运行结束会释放哪些对象。

## 输入与输出

- 输入 command
- 输入 known_durations
- 输出 remove_container
- 输出 remove_image
- 输出 observed_total_minutes

## 关键参数与实现代码

- `--rm` 进程结束后移除该容器。
- `PYTHON_IMAGE` 正式发布填入已经核对的官方基础镜像摘要。

阅读 [lab.py](../lab.py) 中的 `container_lifecycle`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- Dockerfile 先固定工作目录，再只复制主代码、测试和样例。
- docker run 中 --rm 作用于本次运行的容器。镜像仍可用于后续重跑。
- 按课程环境记录实际基础镜像的摘要，构建成功才能记录为容器验证通过。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 去掉样例命令中的 --rm，预测结果并比较生命周期字段。可选按助教分配的容器环境验证。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py docker
py -3 -B -m unittest -v
```

预期结果：`{"remove_container":true,"remove_image":false,"observed_total_minutes":2.75}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。

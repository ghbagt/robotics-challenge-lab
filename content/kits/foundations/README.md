# Python、终端与可复现实验工程

用可运行源码学习终端、Python、状态机和版本控制，把实验现象落实到固定输入、输出和测试。核心实验仅使用 Python 标准库。

## 运行环境

- Python 3.12，核心演示仅用标准库。
- 在解包后的目录运行。Windows 使用 `py -3 -B lab.py <关卡ID>`，Linux 使用 `python3 -B lab.py <关卡ID>`。
- 更换输入 `py -3 -B lab.py <关卡ID> --input fixtures/<关卡ID>.json`。
- 核对所有示例和边界 `py -3 -B -m unittest -v`。

## 文件结构

- `lab.py` 为所有入口，内部按关卡执行独立演示函数。
- `fixtures/` 为每关样例输入及一份预期结果集合。
- `guide/` 为任务、输入输出、参数、步骤、预期、排查和交付要求。
- `test_lab.py` 汇总验证样例，并对关键边界做独立断言。

## 关卡入口

- [运行第一段 Python](guide/rookie-first.md) · `py -3 -B lab.py rookie-first`
- [当前目录、相对路径与读文件](guide/linux.md) · `py -3 -B lab.py linux`
- [控制量的单位换算](guide/python.md) · `py -3 -B lab.py python`
- [抽取可测试的位移函数](guide/python-function.md) · `py -3 -B lab.py python-function`
- [位移函数的零值与方向](guide/rookie-python-travel.md) · `py -3 -B lab.py rookie-python-travel`
- [把修改放进一次可复查的提交](guide/git.md) · `py -3 -B lab.py git`
- [复现环境与容器生命周期](guide/docker.md) · `py -3 -B lab.py docker`
- [用基线与回归验证修改建议](guide/ai-tools.md) · `py -3 -B lab.py ai-tools`
- [状态机与边界输入](guide/rookie-decision.md) · `py -3 -B lab.py rookie-decision`

## 参考资料

- [Python 3.12 教程](https://docs.python.org/zh-cn/3.12/tutorial/)
- [Git 参考手册](https://git-scm.com/docs)
- [Docker 容器指南](https://docs.docker.com/get-started/)

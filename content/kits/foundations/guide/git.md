# 把修改放进一次可复查的提交

对照工作区与暂存区，判断哪些文件会进入下次 commit。

## 输入与输出

- 输入 changed
- 输入 staged
- 输出 in_next_commit
- 输出 unstaged
- 输出 clean

## 关键参数与实现代码

- `staged` 经过 git add 的文件。
- `clean` 工作区是否没有变化。

阅读 [lab.py](../lab.py) 中的 `revision`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- revision 函数先检查暂存文件能否在修改集合中找到，再输出交集和差集。
- git_local.py 创建临时仓库并提交基线，然后只暂存一个文件。status 与 diff --cached 输出应该不同。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 改写 git_local.py 的暂存文件并重新运行，检查 staged 列表和 ?? 标志如何变化。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py git
py -3 -B -m unittest -v
```

预期结果：`{"in_next_commit":["README.md"],"unstaged":["config/demo.json"],"clean":false}`。

## 排查

- 在自己的练习仓库运行 Git 命令。先用 git status 确认分支和变更。
- git diff --cached 显示待提交的版本。

# 同一个 README，三个版本

## 目标与原理

在传递机器人参数前，能回答三个问题：当前编辑器里是什么，下一次提交会包含什么，队友按提交号会看到什么？这里用普通文本里的传感器采样频率模拟配置记录，不连接硬件。

![工作区、暂存区、HEAD 与队友检出](../figures/git-snapshots.png)

- 工作区是目录里正在编辑的文件。暂存区（index）保存 `git add` 当时选中的内容。HEAD 对应当前已提交的版本。
- `git diff` 比工作区和暂存区。 `git diff --cached` 比暂存区与 HEAD。短状态两列分别标记暂存区和工作区，`MM` 说明同一文件两处均有差异。
- 普通 `git commit -m ...` 将当前暂存内容记录进一次提交。课堂命令省略路径参数和 `-a`。用 `git show HEAD:README.md` 追溯实际保存的内容。

## 先复现，再自行操作

先在解包根目录确认 `git --version`。输入为 `baseline_hz=20`、`staged_hz=10` 和 `later_hz=5`，分别是三次写入的 ASCII 文本值。运行：

```powershell
py -3 -B git_snapshot.py --workspace my-git-practice
```

读取 `my-git-practice/report.json`。选择性提交前，`before_commit` 的 HEAD 为 20 Hz、暂存区为 10 Hz、工作区为 5 Hz。提交后的 HEAD 为 10 Hz，工作区仍为 5 Hz，普通笔记文件仍未跟踪。重新暂存并另行提交后，源仓库 HEAD 变成 5 Hz。第二个仓库独立检出的较早提交仍为 10 Hz。用 `git -C my-git-practice/peer status --short` 应看到空输出。

自己运行下面的 PowerShell 流程。站在解包根目录开始，`manual-git` 和 `peer-manual` 应是新目录。也可用文本编辑器保存那一行，并保证每次保存后再执行对应 Git 命令。

```powershell
mkdir manual-git
cd manual-git
git init
git config --local user.name "Course Fixture"
git config --local user.email "course@fixture.invalid"
Set-Content -LiteralPath README.md -Encoding Ascii -Value "sensor_rate_hz=20"
git add -- README.md
git commit -m "Record baseline"
Set-Content -LiteralPath README.md -Encoding Ascii -Value "sensor_rate_hz=10"
git add -- README.md
Set-Content -LiteralPath README.md -Encoding Ascii -Value "sensor_rate_hz=5"
Set-Content -LiteralPath notes.local.txt -Encoding Ascii -Value "Sample untracked course note"
git status --short
git diff --cached -- README.md
git diff -- README.md
git commit -m "Record staged frequency"
git show HEAD:README.md
git rev-parse HEAD
```

在 Bash 用 `printf '%s\n' 'sensor_rate_hz=20' > README.md` 代替该次 `Set-Content`，其他写入按同样格式更换值与文件名。查看短状态应出现 `MM README.md` 和未跟踪的普通笔记。保存最后那行完整提交号，接着在源仓库执行：

```powershell
git add -- README.md
git commit -m "Record later frequency"
git clone --local --no-hardlinks . ../peer-manual
git -C ../peer-manual checkout --detach <刚才保存的提交号>
git -C ../peer-manual rev-parse HEAD
git -C ../peer-manual show HEAD:README.md
git -C ../peer-manual status --short
```

把尖括号及其中内容换成实际提交号后再执行。第二个仓库与当前工作区应给出不同的频率。脚本版本还会移除第二个仓库的本地 `origin` 引用，用于验证本次复查只读已复制的对象。练习目录中的文件可用于检查，真实账号或个人文件请放在课程仓库之外。

## 测试变体、验收与排查

用新的目录把参数改为 30、15、8 Hz，先预测三处数值，再运行：

```powershell
py -3 -B git_snapshot.py --input fixtures/git-snapshots-variant.json --workspace my-git-variant
```

`git_snapshot.py` 的 `capture_state` 分别读取三个来源，`commit` 记录提交后 HEAD 中的文本及文件列表。练习报告要对照 `MM` 对应的两段差异、两次提交和第二次检出的结果。回网站完成情境验收。之后在具身项目复现课用完整提交号核对真正的项目版本。

若提示找不到 Git，确认当前终端执行 `git --version` 能输出版本，然后重新打开终端。若 `git diff --cached` 没有期望的内容，确认终端所在的练习目录并重读 `git status --short`。如保留路径已存在，给下一次试验指定新目录。任何网络账户配置都无需参与本课。

## 参考文档

[Git add](https://git-scm.com/docs/git-add) · [Git diff](https://git-scm.com/docs/git-diff) · [Git commit](https://git-scm.com/docs/git-commit) · [Pro Git 工作区与暂存区](https://git-scm.com/book/en/v2/Git-Basics-Recording-Changes-to-the-Repository)

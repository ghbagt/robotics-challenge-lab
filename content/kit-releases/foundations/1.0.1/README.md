# Git · 记录一次可复查修改

用个人本地仓库体验同一文件同时存在三个版本。需要 Python 3.10 或更新版本、Git 2.29 或更新版本。不需账号或远程仓库。解压后在有 `git_snapshot.py` 的根目录运行：

```powershell
git --version
py -3 -B git_snapshot.py
py -3 -B -m unittest -v
```

macOS 和 Linux 用 `python3` 代替 `py -3`。`git_snapshot.py` 创建源仓库和独立副本。添加 `--workspace my-git-practice` 可以保留两个仓库和报告，目录必须尚未存在。详细操作与跨终端命令请打开[讲义](guide/git.md)。

- `lab.py git` 和 `fixtures/git.json` 是不依赖 Git CLI 的热身题。
- `git_snapshot.py`、`fixtures/git-snapshots.json` 和 `fixtures/git-snapshots-variant.json` 是真实仓库实操和变体。
- `test_lab.py` 验证工作区、暂存区、提交及第二个仓库中的观察结果。

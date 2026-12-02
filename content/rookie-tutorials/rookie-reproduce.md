<!-- materials -->
# 为什么项目要记录提交号
GitHub 是托管页面，Git 负责保存项目历史。分支名称会移动，完整提交号标识某一次代码快照。README 写项目入口，依赖文件列出需要的库和版本，样例输入与预期输出用于确认版本能运行。复现的标准是能用写清的条件得到同样结果，页面打开或安装完成只代表其中一步。

# 读清输入、运行环境和输出
先找项目支持的系统、解释器与依赖，再选最小的离线用例。虚拟环境可将此项目的库与其他工程隔开。给基线保存输入、命令和实际输出。实验改一个变量，保持其他条件一致，就能对照得出变化是否与这次改动有关。

```powershell
git rev-parse HEAD
git status --short
py -3 --version
```

- `git rev-parse HEAD` 让 `git` 把当前检出的 `HEAD` 解析为完整提交号。将输出与课程给定的 40 位提交号核对。
- `git status --short` 检查仓库状态。`--short` 用紧凑形式列出变动。空白表示 Git 未发现未提交的工作区变动。
- `py -3 --version` 用 Windows 的 `py` 选择 Python 3，`--version` 输出版本并退出。在没有 `.git` 的课程 ZIP 目录，前两条会提示当前目录不是仓库，这时登记 ZIP 版本与 SHA‑256。 [Pro Git 中文版 · 取得 Git 仓库](https://git-scm.com/book/zh/v2/Git-基础-获取-Git-仓库)

<!-- practice -->
# 从可运行基线开始

先在本页的「固定版本复跑终端」练习。展开命令参考，将命令逐条输入。比较 0.8 秒和 1.0 秒的输出，保存后用 `ls` 查看记录目录，再用 `cat` 逐一读 `record.json`、`baseline.txt`、`variant.txt`。若尝试在两次运行前保存，终端会提示先补齐输出。再试一次从 `main` 获取版本，查看完整提交核对的结果。完成后进入「提交与验收」，换目录名独立完成模拟检出、对照和复跑。下面的本机步骤可用于实际 Git 项目与录屏交接。

1. 解压本课程 ZIP。在含 `lab.py` 的目录运行 `py -3 -B lab.py rookie-reproduce`。记录输出里的两组计数与质心。对照 `fixtures/rookie-reproduce.json` 和 `requirements.lock`，标出入口、依赖及阈值。
2. 复制该样例为 `my-repro.json`，只改 `variant.v_min`。运行 `py -3 -B lab.py rookie-reproduce --input my-repro.json`，记录前后差异和没有变化的条件。复原后应能得到原结果。
3. 在含 `examples` 的固定版本检出目录执行下方两条 Python 命令。变体只把时长从 `0.8` 改成 `1.0`。运行前用 `git status --short` 确认基线干净。若通过修改文件实现变体，保存 `git diff HEAD`，并记录如何在新目录应用这份差异。若只改命令参数，保留两条命令，执行 `git diff HEAD --stat` 核对源码无改动。
4. 把系统、解释器版本、仓库版本或 ZIP 摘要、依赖、命令、输入和两份输出写成说明。让队友只凭这份说明，在新目录检出版本并重跑。课上可按下方步骤演练，先在 PowerShell 进入可写的父目录，确认还没有 `peer-replay` 子目录。逐行运行，遇到报错先处理再继续。

```powershell
git init peer-replay
Set-Location peer-replay
git config core.autocrlf false
git remote add origin https://github.com/ghbagt/minipi-guide.git
git fetch --no-tags --depth 1 origin 2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8
git checkout --detach FETCH_HEAD
git rev-parse HEAD
git status --short
py -3 --version
py -3 -I -S -B examples/basics/motion_values.py --turn left --seconds 0.8
py -3 -I -S -B examples/basics/motion_values.py --turn left --seconds 1.0
git diff HEAD --stat
```

Linux / WSL 把 `Set-Location` 换成 `cd`，把 `py -3` 换成 `python3`。这个脚本只用 Python 标准库。`git rev-parse HEAD` 应与上面请求的完整提交号相同。基线的前进位移为 `0.040 m`、左转偏航为 `0.120 rad`。变体应分别得到 `0.050 m` 和 `0.150 rad`。两次都记录停止行，`git diff HEAD --stat` 应无输出。文件找不到时，先核对当前目录和提交号。[小派固定提交的 Python 示例](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/examples/basics/motion_values.py)

- `py -3 -B lab.py rookie-reproduce` 在课程 ZIP 根目录进入本关的视觉对照示例。`-B` 禁止生成导入模块的字节码缓存，`lab.py` 为入口，`rookie-reproduce` 选中该课。加 `--input my-repro.json` 切换为当前目录的自定义输入。`variant.v_min` 是变体中的亮度下限，降低它会允许更暗的像素进入候选。
- `Set-Location peer-replay` 进入新建的队友检出目录。后续直接在该目录执行的 Git 命令可以省略 `-C`。`git diff HEAD` 对比当前改动与 `HEAD`，加 `--stat` 只报告变更文件和行数统计。只改变时长参数时应没有源码文件差异。
- `git config core.autocrlf false` 在当前仓库关闭自动换行转换。先设置，再检出文件。若程序提示入口原件字节变化，用新目录重新检出后核对。

<!-- review -->
# 视频要能让队友接手

站内验收通过后，展开「提交记录」中的本次内容，下载命令与结果。需要教师核对本机实际运行时，录制以下材料。
录屏展示实际版本、基线与变体命令、输入、两份输出、唯一改动和队友在新目录的复跑结果。在「队友可复制的复跑说明」用短行填入实际值。可复制下方模板，删去示例中的占位词后提交。

```text
来源与版本：仓库地址和完整提交号，或 ZIP 名与 SHA-256
环境：系统、解释器版本、依赖文件或仅用标准库
新目录准备：检出与运行目录，使用的样例路径和固定输入
基线：完整命令 → 实际输出
变体：唯一改动、完整命令 → 实际输出
差异与复跑：文件差异或参数变化，写下新目录复跑结果
```

上传后在历史展开复跑说明。若退回因版本无法确认，补提交号及检出输出。若找不到改动，补上 `git diff HEAD` 或两条完整命令。若输入不一致，在同一份输入上重跑两次。若只展示了最终结果，补录基线和新目录复跑。

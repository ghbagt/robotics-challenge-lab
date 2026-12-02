# 锁定版本并复现一次改动

固定提交号、随机种子和场景，比较基线与单变量修改，形成可复查的版本记录。

## 输入与输出

- 输入 commit
- 输入 baseline
- 输入 updated
- 输出 commit
- 输出 changed_parameters
- 输出 controlled

## 关键参数与实现代码

- `commit` 使用教师给定仓库的实际 git 提交号。
- `baseline` 可复现的起点配置。
- `updated` 尝试改变一项后的配置。

阅读 [lab.py](../lab.py) 中的 `compare_reproduction`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- compare_reproduction 拒绝把分支名当作不可变提交号。
- 比较前后 JSON 的所有字段；只有一个差异才通过受控改动核查。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 固定一个批准的场景和种子，换一项参数后记录两次输入、实际输出和仓库版本。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py project-repro
py -3 -B -m unittest -v
```

预期结果：`{"commit":"123abc0","changed_parameters":["gain"],"controlled":true}`。

## 排查

- 首次复现先跑官方最小入口。
- 保存环境版本和完整输出，输出中如含账号、设备标识或凭据，提交前遮盖。

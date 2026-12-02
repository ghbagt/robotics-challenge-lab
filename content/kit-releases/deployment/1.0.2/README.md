# 课程连接验证

在电脑上用公开样例练习 SSH 主机身份核对和 VPN 页面前后对照，再到教师分配的环境完成网页验收。

## 从下载包开始

1. 解压 ZIP，打开同时含有 `lab.py` 和 `fixtures` 的目录。Windows 可在资源管理器地址栏输入 `powershell` 打开终端。macOS、Linux 可在该目录中打开终端，也可以用 `cd` 进入。
2. Windows 运行 `py -3 --version`，macOS 或 Linux 运行 `python3 --version`。本包在 Python 3.12.10 上验证，核心练习只用标准库。
3. 下列命令可在 Windows 运行。其他系统将 `py -3` 换成 `python3`。

```powershell
py -3 -B lab.py ssh
py -3 -B lab.py vpn
py -3 -B -m unittest -v
```

| 关卡 | 讲义 | 可观察结果 |
| --- | --- | --- |
| SSH | [讲义与核对步骤](guide/ssh.md) | 公钥指纹、身份一致性、是否可继续 |
| VPN | [讲义与对照步骤](guide/vpn.md) | 同一路径的 HTTP 结果、课程页面是否出现 |

## 工程文件

- [lab.py](lab.py) 含本地公钥摘要和结构化输入比较。
- [vpn_loopback.py](vpn_loopback.py) 在任意空闲本机回环端口运行一次 HTTP 对照，输出后自动关闭。
- [course_report.py](course_report.py) 按课程验收格式整理人工观察，输出只保留指定字段。
- [test_lab.py](test_lab.py) 检查正确样例、格式错误、异常状态和报告字段。
- [fixtures/expected.json](fixtures/expected.json) 列出两个默认案例的预期输出。

本机结果用于练习。正式验收记录来自教师分配的环境，并由助教结合当次验收码和实测内容审核。

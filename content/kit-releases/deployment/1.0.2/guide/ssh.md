# SSH 主机身份核对与授权读取

目标是判断客户端面对的主机是否为课程分配的那一台。核对主机身份以后，在自己的课程练习目录读取指定文件，记录可提交的结果并退出。

## 1. 学会读出指纹

主机公钥是服务器用来证明身份的公开数据。指纹是根据公钥计算的短摘要，便于把客户端观察结果与教师通过独立渠道发布的预期值对照。

```text
教师发布的完整 SHA256 指纹 ──┐
                           ├── 逐字符比对 ── 匹配且已获课程授权 ── 读取指定文件
客户端显示或本地公钥算出指纹 ─┘
```

先完成本机练习。解压后在包含 `lab.py` 的目录打开 PowerShell，运行以下命令。macOS、Linux 用 `python3` 替换 `py -3`。

```powershell
py -3 -B lab.py ssh
py -3 -B lab.py ssh --input fixtures/ssh-mismatch.json
py -3 -B lab.py ssh --public-key fixtures/offline-host.pub
```

1. 默认样例 `identity_match` 和 `may_proceed` 都为 `true`。
2. 更换客户端指纹的样例两个值都为 `false`。试着把[默认样例](../fixtures/ssh.json)复制成自己的记录，再将 `authorized` 改为 `false`。身份仍一致，`may_proceed` 变为 `false`。
3. 公钥样例使用 RFC 8032 的公开测试向量。运行结果应与默认样例的教师指纹相同。课程上的真实核对使用教师独立发给你的信息。 [RFC 8032 §7.1](https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1)

[lab.py](../lab.py) 中的 `public_fingerprint` 解码公钥的 Base64 字段，检查标记和 32 字节 Ed25519 公钥长度，再对完整的 SSH 公钥结构计算 SHA‑256。比较函数 `verify_host` 单独检查授权。 [SSH Ed25519 公钥格式](https://www.rfc-editor.org/rfc/rfc8709.html#section-4)

## 2. 可选的 OpenSSH 本机交叉检查

打开同一目录的终端。安装了 OpenSSH 客户端时可以运行以下命令。它们读取本机样例并打印信息。

```text
ssh-keygen -l -E sha256 -f fixtures/offline-host.pub
ssh -G -F example-ssh.conf training-example
```

用第一个命令对照 Python 指纹。第二个命令应显示 `hostname lab.example.invalid`、`stricthostkeychecking true` 或 `yes`，以及课程专用密钥文件路径。保留 `-G` 以查看生效配置。[例子配置](../example-ssh.conf)使用保留示例域名。[OpenSSH ssh 选项](https://man.openbsd.org/ssh.1#G) · [OpenSSH ssh-keygen](https://man.openbsd.org/ssh-keygen.1) · [主机密钥配置](https://man.openbsd.org/ssh_config#StrictHostKeyChecking)

## 3. 在指定课程环境完成读取和验收

1. 从教师渠道取得本次环境的主机信息、登录方式、完整主机指纹、允许访问的个人目录及可公开的读文件标记。使用教师提供的客户端或专用配置。若客户端需要确认主机身份，核对完整摘要和算法。指纹不同或发生变更时停止，并请教师核对。启用严格检查的专用配置需先由教师提供经核对的 `known_hosts` 记录。
2. 在平台开始本关并领取本次核验任务。用自己获分配的账号进入指定主机。运行 `pwd` 查看位置，按任务说明找自己的练习文件。若当次任务要求写入核验码，只在分配给自己的文件中按老师说明完成，再用 `cat` 读取。下列路径是课件占位，填你实际获分配且允许读取的相对路径。
3. 记录相对路径、可公开的读取结果和主机身份核对方式。运行 `exit` 退出。提交本次验证码与上述内容，保留主机名、账号、凭据和绝对路径在本机。

例如教师给了专用配置 `course-ssh.conf`，并在其中配置了 `course-lab` 这个别名。先将终端切到配置所在目录，再按教师说明用 `ssh -F ./course-ssh.conf course-lab` 登录。配置名和别名以当次课程为准。

```sh
pwd
cat -- lab-practice/connection-check.txt
exit
```

用下列命令预览[记录模板](../fixtures/ssh-report.example.json)。正式提交时复制模板为 `my-ssh-report.json`，将 `source` 改成 `course_assigned`，用本次页面发放的八位码替换占位码。填入实际观察，并根据使用方式选择 `instructor_key` 或 `instructor_fingerprint`。确认真实退出后，将报告粘贴到网页验收框。

```powershell
py -3 -B course_report.py ssh --input fixtures/ssh-report.example.json --sample
py -3 -B course_report.py ssh --input my-ssh-report.json
```

## 4. 三个复查点

| 现象 | 先核对 |
| --- | --- |
| 终端找不到脚本 | 在解压后的目录运行 `dir` 或 `ls`，找 `lab.py` |
| 指纹变化或无法核对 | 保留原信任记录，联系课程教师确认设备状态 |
| 找不到练习文件或拒绝读取 | 核对 `pwd`、老师下发的相对路径及自己的权限 |

结束后检查验收码、相对路径、公开标记、主机核对方法和退出记录是否齐全。

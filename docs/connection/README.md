# SSH 与 VPN 连接实训

[SSH 关卡](http://127.0.0.1:3183/#/training?track=foundations&lesson=ssh) · [VPN 关卡](http://127.0.0.1:3183/#/training?track=foundations&lesson=vpn) · [返回平台 README](../../README.md)

在「动手实操」的终端中逐条输入命令，打开「逐条读懂命令和输出」核对参数、输入位置及预期输出。随后打开「提交与验收」，从新模拟会话独立完成任务。站内验收使用平台自带的模拟环境，可直接提交并获得结果。

| 关卡 | 平台检查的操作 |
| --- | --- |
| SSH | 输入课程给出的完整指纹，核对远端账号和练习目录，读到课程核验文件，写入并回读自己的标记，退出到本机提示符。 |
| VPN | 在接入前、接入时和断开后访问同一地址。接入时读取 HTTP 响应头及正文中的课程标记，最后恢复断开状态。 |

点击「提交站内验收」后，服务器从初始状态重放本次命令。逐项结果和终端记录保存在本关历史中。可用「重置模拟环境」从头重试。

## 授权连接实训

实验室组织实际连接时，从「提交与验收」展开工位入口。领取本次核验任务后，将对应核验码和运行记录提交给教师或助教。

管理员在「训练连接环境」录入已授权的 SSH 主机或 VPN 核验页，按学生设置有效期。课程要求签名时，实验室为该工位配置签发和验签，再向学生分配。口令、私钥和 VPN 配置从课程授权渠道取得。工位到期、撤销、停用或签名未配置时，学生可看到对应状态。

[connection-assessment.js](../../public/connection-assessment.js) 和 [connection-simulation.mjs](../../server/connection-simulation.mjs) 管理站内验收和重放判分。[operation-training.js](../../public/operation-training.js)、[operation-stations.mjs](../../server/operation-stations.mjs) 和 [operation-receipts.mjs](../../server/operation-receipts.mjs) 管理授权实训页面、工位和回执。

在项目根目录运行 `node --test --test-name-pattern="connection simulations|provisioned VPN" tests/access-mode.test.mjs`。`node` 启动 Node.js，`--test` 启用测试运行器，`--test-name-pattern` 筛选站内模拟和既有授权 VPN 两项测试，引号内的 `|` 表示匹配其中任一名称，末尾路径指定测试文件。两项通过时输出 `pass 2` 和 `fail 0`。

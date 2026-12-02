# 课程授权网络前后对照

本关要用同一个课程资源做两次观测。每次都记下页面身份与实际响应，再判断接入后是否看到了教师指定的内容。

## 1. 理解观测

```text
同一教师指定资源
  ├─ 接入前：状态码或连接失败 + 页面种类
  └─ 接入后：状态码或连接失败 + 页面种类
                      ↓
       命中指定课程标记时才算看见课程页
```

初次练习在 Python 本机回环环境完成。脚本在 `127.0.0.1` 启用临时端口，观察两个响应后自动结束。Windows 使用 `py -3`，macOS 或 Linux 使用 `python3`。

```powershell
py -3 -B lab.py vpn
py -3 -B vpn_loopback.py --after ready --output ready.json
py -3 -B lab.py vpn --input ready.json
py -3 -B vpn_loopback.py --after login
py -3 -B vpn_loopback.py --after redirect
```

| 样例 | 接入前模拟 | 接入后模拟 | 逐次比较 |
| --- | --- | --- | --- |
| `ready` | 403 拒绝 | 200 与核验标记 | 同一资源出现了指定内容 |
| `login` | 403 拒绝 | 200 与登录提示 | 登录页可以打开，课程内容状态仍待确认 |
| `redirect` | 403 拒绝 | 302 跳转 | 应记录跳转，并核对最后是否看见教师指定内容 |

HTTP 状态说明单次响应的含义。观察到 200 时，还应结合页面实际内容区分课程核验结果和登录页。 [RFC 9110 HTTP 状态码](https://www.rfc-editor.org/rfc/rfc9110.html#name-status-codes)

## 2. 读源码和做一个对照

- [vpn_loopback.py](../vpn_loopback.py) 的 `exercise` 用同一个本机路径分先后两次读取。端口由操作系统选择。客户端显式保存返回码和正文标记。
- [lab.py](../lab.py) 的 `verify_network` 先核对资源代号一致，再比较两次的 `course_page` 状态，最后结合授权字段。
- 把[样例](../fixtures/vpn.json)另存为 `changed.json`，只把 `after.resource_alias` 改成 `another-check`，重跑 `py -3 -B lab.py vpn --input changed.json`。得到 `same_resource: false` 和 `observed_authorized_access: false` 后，解释为什么两处资源不能用来作前后对照。
- 保存样例时使用 UTF‑8。若运行器提醒 `ready.json` 已存在，可以换一个文件名再运行。

## 3. 课程环境下的真实步骤

1. 使用教师或学校官方发放的连接入口、客户端和自己的账号。取得教师指定的一个核验页面、简短代号及预期公开标记。先保持课程 VPN 未连接，打开核验页，用表格记下实际看到的页面种类。
2. 按正式提示接入 VPN，再打开同一个页面。确认看到教师指定的公开标记，或者如实记录登录页、状态页、访问被拒绝等现象。如果老师要求状态码，可以在浏览器开发工具的“网络”查看该次页面请求的状态。提交仅保留状态与公开摘要，完整请求、响应头、Cookie 和私有链接留在本机。
3. 结束操作后按课程要求断开 VPN。领取本关的验收码，提交同一资源代号、接入前后看到什么、观察到的公开标记和结论。无法看到标记时如实描述现象，供助教排查。

| `result` 值 | 实际观察 | `status` 记录 |
| --- | --- | --- |
| `no_response` | 连接失败或超时 | `null` |
| `course_page` | 看到了指定的公开标记 | 200 |
| `login_page` | 页面打开但显示登录界面 | 200 |
| `redirect` | 观察到重定向响应 | 实际 3xx |
| `denied` | 浏览器显示访问被拒绝 | 401 或 403 |
| `other_response` | 其他 HTTP 响应 | 实际状态码 |

[报告模板](../fixtures/vpn-report.example.json)可在离线练习时预览格式。正式记录另存为 `my-vpn-report.json`，把 `source` 改为 `course_assigned`，录入本关八位验收码和实际观测。仅课程页已显示明确公开标记时才填 `page_marker`。若只有浏览器页面摘要、无法确认状态码，可以直接在网页验收框说明，保留实测现象和已获授权的目标代号。

```powershell
py -3 -B course_report.py vpn --input fixtures/vpn-report.example.json --sample
py -3 -B course_report.py vpn --input my-vpn-report.json
```

## 4. 排查与回收

| 现象 | 做什么 |
| --- | --- |
| 连接前后都出现课程内容 | 如实报告两次结果，说明本次看不出接入对可达性的改变 |
| 接入后仍只有登录页 | 核对目标、允许使用的学校身份和教师发放的账号范围 |
| 请求超时没有状态码 | 记录超时现象，检查 VPN 的提示与课程维护状态 |
| 收尾 | 按课堂要求结束 VPN 会话，核对提交没有个人身份或连接凭据 |

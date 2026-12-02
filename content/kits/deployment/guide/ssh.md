# 核对课程主机再登录

模拟独立渠道提供的指纹与客户端记录比对。现场仅连接教师分配的设备，并提交本关核验码和可复查摘要。

## 输入与输出

- 输入 instructor_fingerprint
- 输入 client_fingerprint
- 输入 authorized
- 输出 identity_match
- 输出 may_proceed

## 关键参数与实现代码

- `instructor_fingerprint` 从教师公布的独立渠道抄录的指纹占位值。
- `client_fingerprint` 客户端显示的指纹摘要。
- `authorized` 课程环境授权已确认。

阅读 [lab.py](../lab.py) 中的 `verify_host`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- verify_host 分开计算身份一致和可否继续两个结果；后者还要求现场已授权。
- 示例配置强制主机密钥检查，另设练习专用 known_hosts。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 用不同的客户端指纹复测，记录预期拒绝。到真实授权课后仅记录指纹摘要和核验码。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py ssh
py -3 -B -m unittest -v
```

预期结果：`{"identity_match":true,"may_proceed":true}`。

## 排查

- 主机密钥有差异时联系教师核对，等确认后再连接。
- 练习代码与提交材料保留摘要即可。

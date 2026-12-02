# 课程授权网络前后对照

比较接入授权网络前后对同一课程资源的可用状态。

## 输入与输出

- 输入 authorized
- 输入 before
- 输入 after
- 输出 same_resource
- 输出 access_changed
- 输出 observed_authorized_access

## 关键参数与实现代码

- `resource_alias` 教师提供的课程资源代号。
- `status` 由课程页面观察到的状态码。

阅读 [lab.py](../lab.py) 中的 `verify_network`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- 同资源对比使用 resource_alias，避免把不同站点的返回码误作网络改变。
- observed_authorized_access 还需授权成立，返回 200 本身只说明练习资源可达。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 把接入前后的资源代号改成不同值，解释为什么不能据结果判断网络连通性变化。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py vpn
py -3 -B -m unittest -v
```

预期结果：`{"same_resource":true,"access_changed":true,"observed_authorized_access":true}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。

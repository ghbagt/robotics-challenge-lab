# 运行第一段 Python

从命令行把 JSON 交给函数，区分读取输入、处理数据和打印结果。

## 输入与输出

- 输入 name
- 输出 message
- 输出 characters

## 关键参数与实现代码

- `name` 输入文本先去除两端空白，中间空格计为一个字符。

阅读 [lab.py](../lab.py) 中的 `greeting`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- greeting 用 strip 拿掉输入边缘的空白，再用 len 统计显示文本。
- hello.py 的默认值只在没有提供参数时使用。参数解析完成后实际输出由 print 产生。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 尝试在名字两端加空白、在中间加空格，分别比对两种入口的行为。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py rookie-first
py -3 -B -m unittest -v
```

预期结果：`{"message":"hello, robot team","characters":10}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。

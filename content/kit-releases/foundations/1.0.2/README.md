# Docker · 为什么同一标签能有不同内容

先从两个真实编码的 OCI 归档理解镜像内容、平台和描述符。使用普通电脑，Python 3.10 或更高版本，无第三方依赖。解压后进入包含 `oci_lab.py` 的目录运行：

```powershell
py -3 -B lab.py docker
py -3 -B oci_lab.py inspect fixtures/baseline.oci.tar
py -3 -B -m unittest -v
```

macOS/Linux 将 `py -3` 换成 `python3`。用 [图文讲义](guide/docker.md) 对照原件、自己重建一份归档，再在网页答题。

- `fixtures/observation-a.txt` 和 `observation-b.txt` 是完整输入，长度相同，只改变一个数字。
- `fixtures/baseline.oci.tar` 和 `variant.oci.tar` 包含 OCI 布局和实际层数据，核对后显示 `scope=offline_oci_layout`。
- `oci_lab.py` 提供构建、检查与比较源码。输出的摘要来自实际字节。
- 可选 Docker Engine 活动与离线部分独立。课程归档中的层只有文本，适合读结构，运行生命周期使用教师批准的独立镜像。

# 从文件一致走到正确启机

## 任务目标

在接触物理介质前，自己说明镜像文件、主控板型号、目标介质分别怎样核对。再用单变量对照理解为什么相同大小的两个文件仍可能不同。

![文件一致性、主控和介质、首次冷启动三处核对](../figures/image-preflight.png)

## 输入输出

批准参考 `fixtures/reference.json` 保存给定的 SHA-256、文件字节数、主控、介质和标签。独立观察 `fixtures/observation.json` 记录到手设备量到的对应值和目标是否为系统盘、启动盘。程序读入指定文件并按字节计算 SHA-256，输出实际字节数、逐项布尔检查和不一致项目。退出状态 0 表示对照相符，1 表示判据不符，2 表示资料缺项或文件无法读取。

## 操作与预期结果

1. 跑 `py -3 -B lab.py image-setup`。定位 `image_bytes`、实际 `image_sha256`、`preflight_match` 和 `scope`。对照 `fixtures/expected.json`。
2. 只换成同尺寸的样例，批准参考和观察均保留：
   ```powershell
   py -3 -B lab.py image-setup --image fixtures/altered.txt --approval fixtures/reference.json --observation fixtures/observation.json
   ```
   `byte_size` 仍为 `true`，`sha256` 变为 `false`，`mismatches` 只有 `sha256`。可另外运行 `Get-FileHash -LiteralPath fixtures/altered.txt -Algorithm SHA256` 核对真实摘要。
3. 把 `fixtures/observation.json` 复制为 `my-observation.json`。只把 `controller` 改成 `Jetson Orin Nano`，用原样例与新的观察文件再跑一次。只有 `controller` 不匹配。将主控恢复后，只改目标标签或系统盘标识，各观察一次。退出码为 1。
4. 记录两次单变量对比：改动了什么、哪一条失败、为什么必须停下来核对。回网页完成情境验收。

## 代码讲解与排查

`load` 解析两个独立 JSON 对象。`digest_file` 仅打开普通文件进行流式 SHA-256，报告记录真实字节数。`check` 逐项验证来源范围、设备身份、介质和回退；一项不相符就列入 `mismatches`。实际 SHA 应与独立给定的可信参考比较，同时计算待测文件的两份摘要只能说明两次读取相同。现场镜像若有压缩包与解出的两种文件，选定同一个阶段并使用对应的可信字节数与摘要。

找不到文件时先确认终端当前目录和完整文件名。若发布页未提供可信摘要或板卡分支，向工位指导员核验有记录的基准。发现系统盘、标签不一致或原件未保留，停止并回报。用完把练习副本留在自己的目录；现场由指导员更新台账。

## 参考资料

- [ROSpider 树莓派分支用户手册](https://wiki.hiwonder.com/projects/ROSpider/en/raspberry-pi-version/docs/1_ROSpider_User_Manual.html)
- [ROSpider Jetson Orin Nano 分支用户手册](https://wiki.hiwonder.com/projects/ROSpider/en/jetson-orin-nano-version/docs/1_ROSpider_User_Manual.html)
- [Microsoft PowerShell Get-FileHash](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/get-filehash)

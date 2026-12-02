# 官方镜像、版本与首次启机

本工程在普通电脑上比较文件真实字节、批准参考和独立观察记录。默认示例使用两份同尺寸课程文本，练习时无需连接机器人或存储设备。使用 Python 3.11 或更新版本，无第三方依赖。

将 ZIP 解压到自己的练习目录。在终端进入含有 `lab.py` 的目录后运行：

```powershell
py -3 -B lab.py image-setup
py -3 -B -m unittest -v
```

macOS 或 Linux 使用 `python3` 代替 `py -3`。输出 `scope=classroom_fixture`、`preflight_match=true`；完整预期记录见 `fixtures/expected.json`。接着按 [逐步讲义](guide/image-setup.md) 运行同尺寸负例，观察哪一项变化。两个文本都是练习文件，没有启动能力。

现场人员在取得获准的对应工位包后，使用其中的 `hardware/README.md`。写盘和冷启动属于实际工位操作。离线练习、网页情境通关和教师真机验证各有独立证据。

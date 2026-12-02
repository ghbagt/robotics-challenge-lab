# SpiderPi / ROSpider 六足步态工程

这套工程用于「六足步态」关卡。先把实际接触画成平面支撑图，区分编号、足端目标和支撑区域，再在指导人员带领下按主控分支完成实训。`1.0.7` 的本机样例可立即复现，现场复测等待工位记录。

## 从 ZIP 运行第一个样例

1. 下载当前关卡的 ZIP 并解压。打开解压结果，找到同时包含 `lab.py` 和 `fixtures` 的一层。
2. Windows 在该目录的资源管理器地址栏输入 `powershell` 并回车。输入 `dir`，确认能看到 `lab.py`。macOS / Linux 打开终端，通过 `cd` 进入该目录，用 `ls` 确认文件。
3. Windows 使用 `py -3 --version`，macOS / Linux 使用 `python3 --version`。桌面复现使用 Python 3.12，只依赖 Python 标准库。
4. 按系统选择一组命令。先看样例输出，再核对测试结果。

```powershell
py -3 -B lab.py sixleg-walk
py -3 -B support_geometry.py
py -3 -B preflight.py --profile rospider-pi5 --fixture fixtures/preflight-pi.example.json
py -3 -B -m unittest -v
```

```bash
python3 -B lab.py sixleg-walk
python3 -B support_geometry.py
python3 -B preflight.py --profile rospider-pi5 --fixture fixtures/preflight-pi.example.json
python3 -B -m unittest -v
```

`lab.py` 的结果为 `alternating_support: true`、`out_of_bounds_steps: [2]`、`ready: false`。预检演练标记为 `source: fixture`、`prerequisites_detected: true`、`hardware_verification: pending`。`unittest` 应报告 `OK`。现场摘要的测试只在含有 `hardware` 目录的版本中运行。

## 文件和练习入口

- `guide/sixleg-walk.md` 讲解输入、代码、边界、改动练习和网站验收。
- `lab.py` 读取 `fixtures/sixleg-walk.json`。`fixtures/expected.json` 保存基线结果。
- `preflight.py` 读取环境元数据。无 `--fixture` 时，现场人员在已选设备的终端中执行并保存 JSON。
- `support_geometry.py` 区分典型三点支撑、同侧支撑、边界不确定和接触遮挡。源码无设备调用。
- `test_lab.py` 验证桌面运算、错误输入、主控识别、ROS 2 覆盖顺序和现场材料摘要。
- 真机包 `hardware/README.md` 提供按主控选择的工位手册、复测记录表和摘要工具。

找不到 `lab.py` 时先核对是否进入解压后的工程层。输入文件改名后，用 `--input` 指定实际路径。动手前保留一份样例输入，方便恢复和对照。

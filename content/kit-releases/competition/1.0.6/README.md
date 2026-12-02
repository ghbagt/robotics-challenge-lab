# 睿抗 · ROSMan 场景观测与分段验收

从摄像机色块开始，练习辨认同一目标、在失去目标时停止本轮，再审核带明确时间点的场景录像。课程关卡为 [任务分解](guide/raicom-scene.md) 与 [录像验收](guide/raicom-video.md)，真实数据与合成内容各自在[来源页](guide/sources.md)注明。

## 本地复现

基础回放与档案时间表只用 Python 3.11+ 标准库。macOS 或 Linux 可将 `py -3` 更换为 `python3`。

```powershell
py -3 -B lab.py raicom-scene
py -3 -B lab.py raicom-video
py -3 -B timing.py fixtures/action-timing.csv
py -3 -B -m unittest -v
```

第一个实验预期在 100 ms 确认红色目标，接下来的 50 px 跳动无法延续确认，3100 ms 达到丢失期限。第二个实验比较六段完整记录和丢失目标中止记录。档案时间工具得到校准 3 帧、3000 ms，上台阶 15 帧、8000 ms，数值是脚本中的帧配置。

## 从图片复算

可选图像依赖使用 Python 3.11 或 3.12 的官方二进制轮子。安装到项目虚拟环境。

```powershell
py -3 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements-vision.lock
.venv/Scripts/python.exe -B vision.py fixtures/vision/frames/red-a.png --color red
.venv/Scripts/python.exe -B build_fixtures.py --check
.venv/Scripts/python.exe -B -m unittest -v
```

| 入口 | 内容 |
| --- | --- |
| `vision.py` 与 `build_fixtures.py` | LAB 掩膜、坐标、面积和合成画面的复算 |
| `scene.py` 与 `lab.py` | 严格时间轴、两帧判定、超时和录像记录 |
| `timing.py` | 档案 SQLite 动作文件的时间列与摘要对照 |
| `clip_info.py` | 本地录像文件摘要、容器字段和首帧解码 |
| `starter/` | 独立练习与七个公开用例 |
| `hardware/` | 现场 ZIP 中的 ROSMan 工位步骤、表单及证据绑定工具 |

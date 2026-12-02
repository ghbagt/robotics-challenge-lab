<!-- materials -->
# 从图像到可核对的数字
图像可以看成一个网格，左上像素坐标为 `(0,0)`。每一点可用 RGB 三个通道描述。OpenCV 读取常见彩色图像时默认顺序为 BGR，转换时用 `cv2.COLOR_BGR2HSV`。HSV 中 H 表示色相、S 表示饱和度、V 表示亮度。常用的 8 位 OpenCV 转换中 H 为 0–179，S 与 V 为 0–255；课程 JSON 则把 S、V 归一到 0–1。红色跨 H 刻度的首尾，实际要分别考虑低端和高端两个区间。

# 颜色掩膜、质心和场地线
掩膜中每个像素只回答“落在指定范围内吗”。通过筛选的点求平均，得到掩膜质心。没有前景时报告空值，空值和坐标 0 的意义不同。掩膜中出现红色柱子等干扰时，质心也会移动，所以还要查看连通区域、形状或原图。场地线由另外选择的线像素拟合，要同时看支撑点多少和偏差大小。线条在图像中的方向依赖拍摄角度，后续用于运控时要先完成相机标定与验证。

```python
def centroid(points):
    if not points:
        return None
    return [sum(x for x, _ in points) / len(points),
            sum(y for _, y in points) / len(points)]

print(centroid([(1, 1), (3, 1)]))
print(centroid([]))
```

第一行输出 `[2.0, 1.0]`，第二行输出 `None`。函数输入是已经从掩膜取出的 `(x,y)` 点，输出坐标仍为像素。下载工程的 `lab.py`、`fixtures/rookie-vision-record.json` 和测试覆盖了掩膜、质心和线拟合。[OpenCV 颜色范围阈值教程](https://docs.opencv.org/4.x/da/d97/tutorial_threshold_inRange.html)说明如何从彩色图生成掩膜。

`def` 定义名为 `centroid` 的函数，`points` 是位置点列表。`if not points` 判断列表为空，`return None` 结束当前调用，表示无坐标。两个 `sum` 分别累加横坐标和纵坐标，下划线占住这一遍暂不用的另一分量。分别除以 `len(points)`，以像素为单位返回 `[x, y]`。两个 `print` 依序运行函数，第一条传两个像素坐标，第二条用 `[]` 传一个空列表。把第一条的 `(3, 1)` 改为 `(5, 1)`，先算出新横坐标 3 再核对。

<!-- practice -->
# 用三组输入作对照
先在互动区切换正常、暗光和无球。每组同时显示原图、红球掩膜、白线掩膜和检测叠加。记下暗光图的基线，然后只把 V 下限从 `70` 改成 `45`（OpenCV 8 位尺度）。用「核对实验记录」比较两次红球像素数及白线掩膜。最后切到无球图，分别判断球和白线应怎样记录。

使用 perception 1.0.1，在课包解压目录安装 `requirements-vision.lock` 指定依赖，然后在 Windows PowerShell 运行下列命令。Linux / WSL 用 `python3` 替代 `py -3`。每次使用一个尚不存在的输出目录。

```powershell
py -3 -B pipeline.py fixtures/vision/frames/reference.png --out-dir run-reference
py -3 -B pipeline.py fixtures/vision/frames/dark-ball.png --out-dir run-dark
py -3 -B pipeline.py fixtures/vision/frames/dark-ball.png --value-min 45 --out-dir run-dark-adjusted
py -3 -B pipeline.py fixtures/vision/frames/no-ball.png --out-dir run-no-ball
```

各次输出均有 `red-mask.png`、`white-mask.png`、`overlay.png` 和 `report.json`。无球图的 `ball.center_px` 为 `null`，白线依然可拟合。若找不到图片，先在终端列出 `fixtures/vision/frames`，确认当前目录含 `pipeline.py`，再重新执行。

`py` 是 Windows 的 Python 启动器，`-3` 选 Python 3，`-B` 禁止导入时写字节码缓存。`pipeline.py` 后接从解包目录起算的图片路径。`--out-dir` 指定要新建的输出目录，目录已存在时换新名字再运行。第三条命令用 `--value-min` 将红球亮度下限改为 45。同一暗光图的 S 下限和白线区域保持原参数。查看 `report.json` 的 `source_sha256` 确认暗光输入相同，再比较 `ball.active_pixels` 和 `line`。在站内用 `open 暗光目录/red-mask.png 新目录/red-mask.png` 并排打开红球掩膜，对白线文件也做同样操作。`open` 后的两个路径对应两次运行所存的图片。

# 补充练习 · 用 JSON 检查量化和空结果
1. 解压后运行 `py -3 -B lab.py rookie-vision-record`。找到各场景的球质心和线拟合结果，对照 `fixtures/expected.json`。macOS/Linux 把 `py -3` 换为 `python3`。
2. 复制该 JSON 为 `my-vision.json`。保留常规场景，再复制一个场景只降低选中颜色的像素亮度，修改名称并保留颜色范围；保留一个无球场景。复制文件可避免覆盖基线。
3. 比较同一输入在两次亮度阈值下的结果。用 `py -3 -B lab.py rookie-vision-record --input my-vision.json` 运行。每次记录找到或未检出、位置、阈值与线条结果。阈值调得太松时，也要看背景是否一起入选。
4. 有经允许的相机时，用相同机位拍常规、改变照明、移开球三张图，画面避开无关人员。手机录屏或电脑录屏时，把输入、命令与输出放在同一段记录中。

<!-- review -->
# 上传录屏并看教师反馈
先完成站内模拟验收，提交三类输入、暗光同图的 70→45 对照、两对掩膜及结论。通过后从提交记录下载运行结果。需要教师查看本人本机操作时，可按下面步骤补交视频。

上传一段连续的 MP4、WebM 或 MOV 电脑录屏。依次展示启动命令、三种输入的原图和检测结果、同一暗光图的两次运行，以及无球图的球和白线结果。打开 `report.json`，读出球心坐标或 `null`，并说明白线是否有效。上传后在提交记录查看审核结果。

只有结果截图时，从命令入口到输出重新录制。漏了无球对照时，补录无球原图、球质心与白线输出，并在新视频保留其余两组。若同时改了多个阈值，恢复基线，在同一暗光图上仅修改 `--value-min`，重新对照并录下两条命令及输出。

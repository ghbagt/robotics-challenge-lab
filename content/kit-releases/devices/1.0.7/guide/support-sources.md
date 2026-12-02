# 参考材料与使用范围

- [幻尔 ROSpider 树莓派版运动控制，第 2.2.1 节](https://wiki.hiwonder.com/projects/ROSpider/en/raspberry-pi-version/docs/2_Motion_Control_Course.html#_2-2-1-tripod-gait-description)。原厂示意 A 由 2、4、6 支撑，B 六脚接触，C 改由 1、3、5 支撑，D 再为六脚接触。课堂几何独立生成。
- [幻尔 SpiderPi 上位机与动作组](https://wiki.hiwonder.com/projects/SpiderPi/en/latest/docs/8.upper_computer.html)。用于核对该机型的软件教具，实际型号和版本先在台账确认。
- [CPG-Based Gait Generation of the Curved-Leg Hexapod Robot with Smooth Gait Transition，第 2.2 节](https://www.mdpi.com/1424-8220/19/17/3705)。原始研究说明准静态支撑多边形及投影距边界的含义，课程使用独立制作的图形、课堂尺寸和输入。
- 本地实验教学材料《8.1.1 上位机功能说明.pdf》和《8.3.1 动作编辑教学.pdf》分别对应 SpiderPi 上位机及动作编辑。核对源件的 SHA-256 分别为 `243eb5a720aa506487389a57d22f90c2261c52e86bb33082ed98d91b1cd0a0df` 和 `2aa264d57d5497c9f3f9e1b87c02099f4b23c3e6018c56d19d9b25c4f8413a52`。此包提供原创讲解，含原厂资料的阅读入口。

图中的 LF、LM、LR、RF、RM、RR 是实验规定的左/右前、中、后位置标签。它们供阅读平面样本，不能替代真实设备厂商的数字腿号或线路标签。图中坐标、质心和观测误差都由课程生成。

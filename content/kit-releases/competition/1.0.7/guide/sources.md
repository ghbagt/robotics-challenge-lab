# 来源与适用场景

| 材料 | 使用方式 |
| --- | --- |
| 平台格点课程 `server/robot-route.mjs` 与 `content/kits/perception/lab.py` | 本课沿用方向顺序、每格移动、转向、按序检查点和末尾停止语义，扩展时钟、事件与报表。 |
| 平台 `content/field-guide.json` 的 `rookie-scrimmage` | 沿用三轮固定布置及一轮变化、队友冷启动、真实场地与视频量表。 |
| 本课 `fixtures/rookie-scrimmage.json` | 合成场地与课堂打分 `classroom-v1`，图 1 为依据该文件自绘。 |
| 本项目 `competition/1.0.2` 中的 `fixtures/archive/provenance.json` | 2026 年 5 月的 Mini Pi+ 绕桩归档可学如何保存原始遥测与来源。该包记录一轮，且有无法从原始记录确认的机体净距字段。本课使用独立模拟布局、规则、运行编号和证据，并保留两处版本各自的用途。 |
| [高擎动力 Mini Pi+ 足球开发指南](https://hightorque-robotics.github.io/mini-pi-soccer-docs/tutorials/) | 对照真机版本、裁判通信和测试流程。 |
| [RoboCup 人形组官方裁判盒项目](https://github.com/RoboCup-HumanoidSoccerLeague/GameController) | 了解正式比赛的比赛状态和裁判接口。参赛时另附当届、组别和具体条款。 |

实机环境在本地设备资料、资产登记和工位记录确认后填写。课堂图、评分和故障样本用于练习，可在实训规程允许的范围内再设计独立场测。

# 用裁判消息决定是否开放追球

这份课包训练一个接收端。假定上游已选定同一场比赛、同一个可信控制器，并把包的发送时间换算到同一个毫秒时钟。每行依次是指令编号、发送毫秒和指令名。列表顺序是接收顺序，编号用来识别新旧指令。发送时刻用来检查目前是否还可相信它。协议中的包发送时间以微秒表示。重启流程及受限移动按当届规则另行判断。[裁判消息定义](https://github.com/RoboCup-SSL/ssl-game-controller/blob/master/proto/state/ssl_gc_referee_message.proto) · [小型组官方规则](https://ssl.robocup.org/rules/)

## 第一次运行

解包后在 PowerShell 打开该目录，逐行运行。Ubuntu 的 Bash 把开头的 `py -3` 换为 `python3`。它们都选用 Python 3。

```powershell
py -3 -B lab.py ssl-referee-gate
py -3 -B -m unittest -v
```

- 第一行的 `py -3` 从 Windows 启动 Python 3，`-B` 避免写字节码缓存，`lab.py` 是当前目录的文件，最后一项是这份课包的入口名。应看到 `{"status": "open_play"}`，表示上层可以继续核对视觉输入。找不到脚本时核对是否在解包目录。入口拼错时，终端显示用法。
- 第二行的 `-m unittest` 运行 Python 自带测试模块，从当前目录收集 `test_lab.py` 中的公开用例。`-v` 输出每一项。预期 9 项通过并显示 `OK`。出现 `FAIL` 时按失败名称和实收、预期状态复查。

## 手算再改参

基线先接受编号 7 的 STOP，再接受编号 8 的 FORCE_START。最后到达的编号 7 被忽略。有效发送时间为 100 ms，当前 110 ms，年龄恰等于 10 ms，用 `open_play` 开放上层。把末尾函数调用中的 110 改成 111，复跑第一条命令，会得到 `hold_stale`。恢复 110，再把最后一个包的编号 7 改为 8，观察 `hold_conflict`。若改成 9，应得到 `hold_stop`。每次只改一处并记下恢复结果。

`status` 是课程策略门状态。HALT 对应完全停止运动，STOP 需要遵守停赛限制，NORMAL_START 进入专门的开球或点球重启逻辑。通过本门以后仍须检查视觉质量和本队策略。这里用合成记录，不向比赛网络发包。

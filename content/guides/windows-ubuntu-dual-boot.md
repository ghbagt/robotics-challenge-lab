# 在 Windows 电脑准备 Ubuntu 双系统

备份个人文件，确认能从另一台设备找回 Windows 的 BitLocker 恢复密钥。在 Windows 搜索「系统信息」，打开后查看「BIOS 模式」，记录是否为 UEFI。再打开「磁盘管理」，按容量和型号核对 Windows 系统盘和预留空间。优先使用额外的已确认空盘。选单盘安装时，先在 Windows 的磁盘管理中确认可缩小的 Windows 卷。恢复分区和 EFI 系统分区留给现有启动和恢复功能。

在另一台设备保留 Windows 恢复入口和这份文档。从 Ubuntu 官方下载安装镜像和适用于 Windows 的制作步骤。选择符合课程依赖的 Ubuntu 版本。准备空的安装 U 盘，按容量核对写入对象，制作介质会清除该 U 盘当前内容。

重启进入设备的启动菜单，以 UEFI 模式从安装 U 盘启动。先选「试用 Ubuntu」，验证屏幕、键盘、网络和显卡能被识别。进入安装器后选择与 Windows 并存的方式，或选择已核对的专用空盘。安装摘要应明确显示将改变哪块盘及哪些分区。出现 BitLocker 提示、无法确认磁盘、安装摘要涉及 Windows 系统分区的擦除时，退出安装并返回前一步排查。校管电脑的加密、启动和分区由管理员处理。

取出 U 盘重启，用启动菜单分别进入 Windows 和 Ubuntu。验证 Windows 原文件与 Ubuntu 网络。打开 Ubuntu 终端，逐行检查操作系统、计算架构和 GPU。

```bash
cat /etc/os-release
uname -m
nvidia-smi
```

`cat` 将指定文本文件写到屏幕。路径从根目录开始，`/etc/os-release` 的 `VERSION_ID` 是后续安装依赖需要填写的版本。找不到文件时先确认终端在 Ubuntu。 `uname` 显示内核相关信息，`-m` 只显示机器架构，例如 `x86_64`。 `nvidia-smi` 查询 NVIDIA GPU 和已加载的驱动，记录 GPU 名称及 Driver Version。命令不可用或报驱动错误时，核对 GPU 型号、已安装驱动、系统更新及重启状态。舞蹈训练按高擎推荐组合再核对 Isaac Sim、Isaac Lab 与 rsl_rl，足球策略仿真单独维护自己的依赖。[Ubuntu 官方桌面安装和双启动教程](https://ubuntu.com/desktop/docs/en/latest/tutorial/install-ubuntu-desktop/)

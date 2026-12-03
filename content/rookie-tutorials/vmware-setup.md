<!-- materials -->
## 软件下载

这节课先在 **Windows 电脑**上安装 VMware Workstation Pro 17.6，做到能打开工作台，再往里装 Ubuntu 或打开机器人虚拟机。

| 安装前 | 到哪里核对 |
| --- | --- |
| Windows 10 或 Windows 11，x64 | 打开「设置 → 系统 → 关于」，看「系统类型」。 |
| CPU 支持硬件虚拟化 | 打开「任务管理器 → 性能 → CPU」，查看「虚拟化」是否已启用。 |
| 内存和磁盘 | 厂商建议主机有 4 GB 或更多内存。Workstation 程序约需 2.5 GB 磁盘空间，后续装 Ubuntu 和导入机器人镜像还要另留空间。 |
| 安装权限 | 确认能在 Windows 上以管理员身份运行安装程序。 |

[Broadcom · Workstation 17 主机条件](https://knowledge.broadcom.com/external/article?legacyId=90112)

1. 打开 Broadcom 官方下载说明，点击 **VMware Workstation Pro** 进入下载目录。有登录或注册提示时，按页面要求完成。
2. 在产品列表展开 **VMware Workstation Pro 17.0 for Windows**。这是一组版本，进入后选择 **17.6.x**，例如 **17.6.4**。按页面提示确认下载条款，保存 Windows 安装程序到「下载」文件夹。
3. 下载完，右击安装程序，打开「属性 → 数字签名」。选中签名，点击「详细信息」，确认数字签名正常。记住文件所在目录，第 1 步从这里开始。

[Broadcom · 官方下载与许可](https://knowledge.broadcom.com/external/article/368667/download-and-license-information-for-vmw.html) · [Broadcom · 下载页面图解](https://knowledge.broadcom.com/external/article/368734/download-desktop-hypervisor-workstation.html)

## 软件介绍

Windows 是电脑本身正在运行的**主机系统**。VMware 在 Windows 里面运行，可以为一台虚拟电脑分配 CPU、内存、虚拟硬盘和网络。装到虚拟电脑里的 Ubuntu 是**来宾系统**。一个 Workstation 工作台可以管理多台独立的虚拟机，例如一台干净的 Ubuntu 22.04 和一台预装了机器人软件的虚拟机。建好基础环境后可以用快照保存当前状态。做联网练习时，通常先用 NAT，等课程要求与实体机器人同网段时再核对桥接设置。

![Windows 主机、VMware Workstation Pro 与 Ubuntu 虚拟机的关系](/assets/lessons/vmware-setup.png)

下载完成后，打开本关的 **动手实操**，从安装步骤 1 开始。

<!-- practice -->
## 安装步骤

在 **Windows** 上按编号操作。每个步骤下方都有一张配图，可以点击放大。界面截图来自「软件管家」的公众号教程。第 12、13 步按 Broadcom 官方免费安装流程配图。[公众号原文 · VMware17.6 安装教程](https://mp.weixin.qq.com/s/MExyhukU8mr-mTumBQ5nYA)

### 1. 打开下载文件夹，准备安装程序

如果拿到的是已核对来源的课堂 ZIP，在资源管理器右击压缩包，选「全部解压缩」，等解压结束再打开新文件夹。看到类型为「应用程序」的 VMware 安装文件再继续。官方下载直接得到 `.exe` 时，打开它所在的文件夹即可。

![图 1 · Windows 右键菜单中找到压缩包的解压选项](/course-figures/vmware-setup/wechat-step-01.png)

### 2. 右击安装程序，以管理员身份运行

右击 `VMware-workstation-full-…exe`，选「以管理员身份运行」（`Run as administrator`）。出现用户账户控制窗口后，核对这是刚才选择的安装程序，再点击「是」。机房电脑要求输入管理员凭据时，请联系老师。

![图 2 · 右击 VMware 安装程序，选择以管理员身份运行](/course-figures/vmware-setup/wechat-step-02.png)

### 3. 在欢迎页点「下一步」

等安装程序准备完成。窗口标题应显示 **VMware Workstation Pro**。看到欢迎页后，点击窗口底部的「下一步」（`Next`）。

![图 3 · VMware Workstation Pro 安装向导欢迎页，点击下一步](/course-figures/vmware-setup/wechat-step-03.png)

### 4. 阅读并接受许可协议

在许可协议页阅读条款。接受后，勾选页面下方的同意项，再点「下一步」（`Next`）。如果「下一步」是灰色的，先看同意项有没有勾上。

![图 4 · 最终用户许可协议，勾选同意条款后点击下一步](/course-figures/vmware-setup/wechat-step-04.png)

### 5. 在自定义安装页找到「更改」

自定义安装页（`Custom Setup`）会列出程序安装位置。要把 VMware 程序换到其他目录时，点路径旁的「更改」（`Change`）。用默认目录的同学可以直接到第 7 步。

![图 5 · 自定义安装页，点击程序路径旁的更改按钮](/course-figures/vmware-setup/wechat-step-05.png)

### 6. 选好目标目录，点击「确定」

在弹出的目录选择窗口里选目标文件夹，例如 `D:\Apps\VMware Workstation`。点「确定」（`OK`）回到上一页，确认安装位置已经更新。此处设置的是 **VMware 程序安装位置**，后面新建 Ubuntu 时还会单独选虚拟机目录。

![图 6 · 更改目标文件夹时确认路径，点击确定](/course-figures/vmware-setup/wechat-step-06.png)

### 7. 从自定义安装页继续

在自定义安装页再检查一次程序目录。普通课堂安装保留现有组件选择，点击「下一步」（`Next`）。下一页通常显示用户体验设置。

![图 7 · 回到自定义安装页，核对目录后点击下一步](/course-figures/vmware-setup/wechat-step-07.png)

### 8. 核对开机更新和客户体验计划

用户体验设置（`User Experience Settings`）里通常能看到启动时检查产品更新、加入 VMware 客户体验计划这两个选项。原文示范取消勾选这两项再继续。教室统一维护版本时按老师的设置操作，个人电脑可以保留更新检查。选好后点击「下一步」（`Next`）。

![图 8 · 用户体验设置中的启动更新检查与客户体验计划选项](/course-figures/vmware-setup/wechat-step-08.png)

### 9. 选择桌面和开始菜单快捷方式

在快捷方式页（`Shortcuts`）找到「桌面」和「开始菜单」选项。跟着原文第 15 步从桌面启动的同学，确认已勾选桌面快捷方式。选择完成后点「下一步」（`Next`）。

![图 9 · 快捷方式设置页，选择桌面或开始菜单入口](/course-figures/vmware-setup/wechat-step-09.png)

### 10. 到准备页点击「安装」

页面切换到「准备安装」（`Ready to Install`）后，点击「安装」（`Install`）。看到安装进度条，就表示向导已开始写入文件。

![图 10 · 准备安装页，点击安装](/course-figures/vmware-setup/wechat-step-10.png)

### 11. 等待进度结束

安装程序会写入 VMware 组件并配置虚拟网络。期间保持向导打开。进度结束后，等待出现安装完成页。有报错时，先记下屏幕上的错误提示。

![图 11 · VMware Workstation Pro 安装进度页](/course-figures/vmware-setup/wechat-step-11.png)

### 12. 在完成页识别许可证入口

如果完成页同时显示「许可证」（`License`）和「完成」（`Finish`），许可证按钮用于已有许可证的用户。课程使用 Broadcom 官方免费版本，可以留在完成页。

![图 12 · 安装完成页的两个入口，找到官方免费版使用的完成按钮](/course-figures/vmware-setup/windows17-license-choice.png)

### 13. 确认当前版本可以免费使用

Broadcom 官方免费版本无需序列号。安装器若显示免费使用选项，选该选项即可。如果误打开了序列号窗口，返回完成页。若页面只提供输入密钥的流程，先核对下载的安装器版本及来源。[Broadcom · 官方免费版本说明](https://knowledge.broadcom.com/external/article/368667/download-and-license-information-for-vmw.html)

![图 13 · 官方免费版本示意，直接完成或选择免费使用](/course-figures/vmware-setup/windows17-license-free.png)

### 14. 点击「完成」，按提示重启

点击「完成」（`Finish`）退出向导。如果提示重启 Windows，保存手头的文件后按提示重启，再打开 VMware。

![图 14 · 安装向导完成页，点击右下角的完成按钮](/course-figures/vmware-setup/wechat-step-14.png)

### 15. 启动 VMware Workstation Pro

双击第 9 步创建的 **VMware Workstation Pro** 桌面图标。若桌面没有图标，按 Windows 键，搜索 `VMware Workstation Pro` 并打开。首次启动出现协议或免费使用选项时，按屏幕提示完成即可。

![图 15 · Windows 桌面上的 VMware Workstation Pro 快捷方式](/course-figures/vmware-setup/wechat-step-15.png)

### 16. 检查工作台和版本号

进入工作台首页，确认能看到「创建新的虚拟机」和「打开虚拟机」等入口。再打开「帮助 → 关于 VMware Workstation」（`Help → About VMware Workstation`），确认版本为 `17.6.x`。到这里，Windows 上的 VMware 已经装好。

![图 16 · 关于 VMware Workstation 17 Pro 页面，查看产品信息中的版本号](/course-figures/vmware-setup/wechat-step-16.png)

图中使用 17.6.0 示范版本查看位置，安装维护版本的同学以自己的版本号为准。

[Broadcom · Windows 安装与首次启动说明](https://knowledge.broadcom.com/external/article/387947)

## 下一步 · 选 Ubuntu 或机器人镜像

现在开始准备虚拟机。拿到官方 Ubuntu ISO 的同学走路线 A。拿到老师发的机器人虚拟机文件的同学走路线 B。两种环境都需要时，各用一个目录，之后在 Workstation 左侧列表切换。

## 第 5 步 · 路线 A：用官方 ISO 安装 Ubuntu 22.04

### A1 · 下载并校验官方桌面镜像

打开 Canonical 的 Ubuntu 22.04.5 LTS 发布页，选择 **64-bit PC (AMD64) desktop image**，保存为 `ubuntu-22.04.5-desktop-amd64.iso`。这个文件适用于常见的 64 位 Intel 或 AMD Windows 主机，大小约 4.4 GB。保留 ISO 文件，VMware 将它作为虚拟光盘读取。

下载结束后，在 ISO 所在目录打开 Windows PowerShell，手输下面这条。将输出的 `Hash` 与官方 `SHA256SUMS` 中同名文件那一行比较。大小写可忽略，全部字符需要一致。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath ".\ubuntu-22.04.5-desktop-amd64.iso"
```

[Canonical · Ubuntu 22.04.5 LTS 镜像与校验文件](https://releases.ubuntu.com/22.04/) · [Canonical · 直下桌面 ISO](https://releases.ubuntu.com/22.04/ubuntu-22.04.5-desktop-amd64.iso) · [Canonical · SHA256SUMS](https://releases.ubuntu.com/22.04/SHA256SUMS)

### A2 · 新建虚拟机并挂载 ISO

1. 在 VMware 首页选择「创建新的虚拟机」，选「典型」，然后点「下一步」。
2. 在来宾系统安装方式页面选择「稍后安装操作系统」。这样可以亲手走完 Ubuntu 安装向导。
3. 将来宾系统选为「Linux」，版本选 **Ubuntu 64 位**。将虚拟机命名为 `Ubuntu-22.04-Clean`，指定一个单独文件夹，例如 `D:\VMs\Ubuntu-22.04-Clean`。只有 C 盘时也可以新建自己的 VM 文件夹。
4. 创建一块新的虚拟磁盘。基础练习可以从 40 GB 最大容量起步。宿主机空间有限时，核对 ISO、虚拟磁盘实际占用和后续快照空间。
5. 完成向导，打开该虚拟机的「编辑虚拟机设置」。主机资源充足时，课堂起点可设为 **2 个虚拟 CPU 核心、4 GB 内存**。核对主机仍有足够内存运行 Windows。
6. 在「CD/DVD」选择「使用 ISO 映像文件」，浏览到刚下载的 `ubuntu-22.04.5-desktop-amd64.iso`，勾选「启动时连接」。网络适配器先设 **NAT**。保存后点击「开启此虚拟机」。

### A3 · 在 VMware 窗口里安装 Ubuntu

1. 等待 Ubuntu 的试用／安装界面。选语言，点「安装 Ubuntu」。若已经进入试用桌面，双击桌面的安装图标继续。
2. 选键盘布局并在测试框试打。首次做基础实验可选「正常安装」。网络慢时可稍后再更新。
3. 进入安装类型页，核对当前窗口仍是 **VMware 中的 `Ubuntu-22.04-Clean`**，并且向导显示的是刚建的空白虚拟磁盘。确认后在虚拟机窗口选「清除整个磁盘并安装 Ubuntu」，核对写入的是该虚拟磁盘，再点继续。
4. 选择自己的时区，创建 Ubuntu 账户。建议给用户名用易输入的小写字母，例如 `student`。记下自己设置的登录密码，之后打开终端执行需要权限的命令时也可能用到。
5. 完成后重启虚拟机。若提示移走安装介质，在 VMware 的虚拟机设置里断开 CD/DVD 中的 ISO 或取消「启动时连接」，回到 Ubuntu 窗口按回车。用刚创建的账户登录桌面。

[Canonical · Ubuntu Desktop 安装流程](https://ubuntu.com/tutorials/install-ubuntu-desktop) · [Broadcom · 新建虚拟机时选择稍后安装](https://knowledge.broadcom.com/external/article?legacyId=2010196)

## 第 6 步 · 路线 B：导入本地机器人镜像

### B1 · 先确认文件类型

在 Windows 资源管理器开启「查看 → 显示 → 文件扩展名」。从老师给的机器人镜像目录查看后缀。拿到压缩包时，先解压到独立目录，并保留子文件夹和分卷。

| 解压后看到的内容 | 操作 |
| --- | --- |
| `.vmx` 和一个或多个 `.vmdk` | 拷贝整套文件夹，再从 VMware 打开 `.vmx`。`.vmx` 记录虚拟机设置，`.vmdk` 保存虚拟磁盘内容。 |
| 单个 `.ova`，或 `.ovf` 搭配 `.vmdk` 等文件 | 在 VMware 中打开 `.ova` 或 `.ovf` 并导入。使用 `.ovf` 时，伴随的磁盘与清单文件应留在原相对位置。 |
| 只有 `.vmdk` | 先确认课程提供的来宾系统、固件和磁盘控制器要求，再请老师补齐 `.vmx` 或按镜像说明挂到新建虚拟机的现有磁盘选项。 |
| `.iso` | 按路线 A 的挂载流程使用，系统及版本按这份 ISO 的说明核对。 |
| 树莓派用的 `.img`／`.img.xz` | 查镜像说明中的目标硬件和 CPU 架构。给机器人控制板用的 ARM 烧录包应走对应赛道的烧录流程。若要在 Windows 的 x64 VMware 中练习，准备老师发的 PC 版 VMware 环境。 |

### B2 · 把机器人环境加入 VMware

1. 给这台机器人虚拟机准备目录，例如 `D:\VMs\Robot-Lab`。若有多个型号或版本，每套各用一个目录，保留原始镜像包作为备份。
2. **手里是 `.vmx`。** 进入「文件 → 打开」，选解压目录中的 `.vmx`。选中这台机后点击开机。若 VMware 询问文件是移动还是复制，**为课程建立独立副本**时选「我复制了它」。如果只是把同一台原有虚拟机搬到另一个目录而要保留其标识，选「我移动了它」。
3. **手里是 `.ova`／`.ovf`。** 进入「文件 → 打开」并选择该文件。按导入向导填写新名称和目标位置，等磁盘导入完成，再从左侧列表开机。如果兼容性检查报错，先记录错误提示，并核对包是否完整和导出版本。
4. 用课程随镜像给出的账户信息登录。先在 Ubuntu 终端核对系统版本和预装环境，再按当前赛道讲义找到机器人项目目录。老师镜像里已配置的 Ubuntu 和 ROS 版本以讲义为准。
5. 已确认环境正常后，可以在「虚拟机 → 快照」保存一个基线，例如 `首次开机检查通过`。在更改网络或安装赛道依赖前，也可以创建带日期和用途的快照。

[Broadcom · 复制并打开 Workstation 虚拟机](https://knowledge.broadcom.com/external/article/310359/copy-workstation-virtual-machine-from-on.html) · [Broadcom · OVF／OVA 导入说明](https://knowledge.broadcom.com/external/article/341189)

## 第 7 步 · 保留多台虚拟机并切换

下面是同时保留干净系统和两套机器人环境的目录示例。名称可按你的镜像和赛道修改。

```text
D:\VMs\
  Ubuntu-22.04-Clean\   第 1 台，手动安装的干净 Ubuntu
  Robot-Lab-A\         第 2 台，导入的机器人环境 A
  Robot-Lab-B\         第 3 台，导入的机器人环境 B
```

每导入一套新镜像，在 Workstation 左侧列表确认虚拟机名称，再查看虚拟机设置中的磁盘文件是否位于各自目录。选中左侧条目后可以开机或切换到对应的 Ubuntu 窗口。练习结束，从 Ubuntu 系统菜单正常关机。主机资源有限时，可以只开当前课用的一台。

| 网络模式 | 什么时候用 |
| --- | --- |
| NAT | 刚开始联网装依赖或做桌面实验。Ubuntu 通常通过 Windows 主机访问外网。 |
| 桥接 | 老师安排与实验网络内的实体机器人联机时使用。按赛道说明选择主机网卡和网段。同一实验网同时打开多个复制镜像时，分别核对来宾内的静态 IP 等网络设置。 |
| 仅主机 | 只需要 Windows 主机与 Ubuntu 在本机的虚拟网络内通信时使用。默认没有外网出口。 |

## 第 8 步 · 在 Ubuntu 窗口手输命令

先看 VMware 标签上的虚拟机名称。点击 Ubuntu 桌面内部，按 `Ctrl + Alt + T` 打开 **Ubuntu 终端**。键盘或鼠标要回到 Windows 时，按 `Ctrl + Alt` 释放输入。每输入一行按一次回车。

```bash
cat /etc/os-release
pwd
whoami
python3 --version
```

| 命令 | 看到什么 |
| --- | --- |
| `cat /etc/os-release` | 系统名称和版本。路线 A 的 `PRETTY_NAME` 应包含 Ubuntu 22.04，路线 B 按机器人镜像说明核对。 |
| `pwd` | 终端当前目录，刚打开时通常为 `/home/你的用户名`。 |
| `whoami` | 当前登录的 Ubuntu 用户。 |
| `python3 --version` | 当前虚拟机的 Python 3 版本，后续 Python 练习在这台机上执行。 |

再亲手做一次建目录、写文件、读文件的练习。`~` 指当前 Ubuntu 用户的主目录。`mkdir -p` 负责建目录，`cd` 负责进入目录，`>` 将输出写入后面的文件。这里使用专门的练习文件 `vm-check.txt`，再次执行写入命令会覆盖这个文件。

```bash
mkdir -p ~/robot-lab-practice
cd ~/robot-lab-practice
echo 'Ubuntu terminal ready' > vm-check.txt
cat vm-check.txt
pwd
```

你会看到 `Ubuntu terminal ready`，并在下一行看到以 `/robot-lab-practice` 结尾的目录。能在 Ubuntu 终端完成这一步，就可以开始后续命令行练习。

<!-- review -->
## 第 9 步 · 验收和排查

1. 在 Windows 的 VMware 版本页看到 `17.6.x`。
2. Workstation 库里能找到你建立的虚拟机。两条路线都完成时，能分别打开干净的 Ubuntu 与机器人环境，各自的存放目录独立。
3. 进入本次课程指定的虚拟机，打开 Ubuntu 终端，看到正确的 `PRETTY_NAME`、当前目录及练习文件输出。路线 A 按 Ubuntu 22.04 核对，路线 B 按镜像随附说明核对。

| 遇到的现象 | 先检查哪里 |
| --- | --- |
| Workstation 报硬件虚拟化不可用 | 回到 Windows 任务管理器核对 CPU 虚拟化状态，并记录 VMware 的完整提示。 |
| 新虚拟机提示找不到可启动介质 | 检查 CD/DVD 是否选中正确的桌面 ISO、是否勾选启动时连接，再用官方摘要校验下载。 |
| 已安装 Ubuntu，开机又进入安装向导 | 在 VMware 设置里断开虚拟光驱中的 ISO，再重新启动这台虚拟机。 |
| 机器人虚拟机报找不到虚拟磁盘 | 核对 `.vmx`、`.vmdk` 及分卷是否全部解压，各文件相对位置是否与原镜像一致。 |
| Ubuntu 能上网，但连不到实体机器人 | 按赛道说明核对是否需要桥接、选中的主机网卡和实际机器人网段。 |
| Python 或 ROS 版本与赛道要求对不上 | 先核对 VMware 中打开的虚拟机名称及 `PRETTY_NAME`，再查看老师提供的镜像说明。 |

# 一期平台验收记录

2026 年 12 月 1 日。验收使用本机回环地址、独立测试数据库和合成账号。现有预览的数据继续保存在原试用库。真实比赛照片和录像节选按各课程注明的来源用于离线教学。

全套 175 项自动测试通过，覆盖校邮与试用隔离、预约与实训、统计、论坛、组队、课程发布、资源权限及通关币审批。学生、教师与管理员的门户及工作台在四个宽度共检查 108 个视图。 [门户浏览器记录](../.runtime/phase1-portal-final-edge-v1JYol/portal-layout-verification.json)

## 课程工作台与通关

| 检查范围 | 结果 | 证据 |
| --- | --- | --- |
| 11 条路线、41 个关卡的网页入口 | Edge 在 320、390、768、1440 px 四个尺寸共检查 44 个路线目录、164 个关卡页面。每关打开原理、源码、实操、验收四栏，解码并放大原理图，查看资料来源、源码和预期结果，确认 ZIP 响应含摘要。未发现整页横向溢出、脚本异常或本机 HTTP 错误。 | [390 和 1440 px](../.runtime/full-curriculum-edge-6UUdB5/curriculum-browser-verification.json) · [320 和 768 px](../.runtime/full-curriculum-edge-3n4Vzl/curriculum-browser-verification.json) |
| 27 个自动验收关卡 | 全部通过错误提交、正确提交和历史记录检查。3 个 Python 关在本机 WebAssembly 隔离环境实际运行。桌面路线先验证越界失败，再按当前验收地图通过。 | [逐关验收记录](../.runtime/full-assessment-qa-XhhOIw/full-assessment-verification.json) |
| 4 个操作验收关卡 | 核验码缺失被拒绝。学生提交后，教师必须逐项勾选才能通过。已用码无法再次提交。使用课程流程合成记录。 | [逐关验收记录](../.runtime/full-assessment-qa-XhhOIw/full-assessment-verification.json) |
| 10 个视频验收关卡 | 真实 WebM 容器完成上传、教师逐项审核和校验字节回读，其中 8 个实机关使用合成设备、预约与放行记录验证精确关联。无效预约和无效视频格式被拒绝。 | [逐关验收记录](../.runtime/full-assessment-qa-XhhOIw/full-assessment-verification.json) |
| 可下载工程 | 在干净解包目录运行教学入口和测试。矩阵记录各关图源、步骤、验收方式、配套命令和 50 个真机 ZIP 的离线工具检查。 | [课程验收矩阵](./curriculum-verification.md) |

本机隔离评测验证了正确解、错误解、语法错误、阈值边界、超时、输出量和内存限制，以及环境缺失时的提示。

键盘可直接将焦点移动到当前关卡正文，保留赛道、关卡和验收栏链接，刷新后继续原位置。 [键盘验收记录](../.runtime/keyboard-skip-route-edge-qBbUCF/results.json)

访客可搜索公开课程目录；验收要求、正文、图片及下载入口由登录状态保护。4 个来源共编目 4,051 条资料，学生原件下载依据所处环境的审核发布状态。 [访客与学生权限验证](../.runtime/guest-course-projection-edge-uurL8C/result.json)

## 实训和教师工作台

- 「我的实训」直接定位进行中的记录、待还内存卡和近期预约。Edge 390 px 和 1440 px 分别验证定位签到、借还卡、签退以及提交关联报修。使用合成位置和设备。 [实训验收记录](../.runtime/lab-record-access-verified-gQgjCR/lab-record-access-verified.json)
- 教师退回实践作业时，个人中心展示当时的验收版本与未确认项。补交待审时可以查看新旧记录；原位刷新同步账户统计并保留未保存的档案。 [审核补交记录](../.runtime/review-retry-edge-FBgi1C/result.json)
- 教师可在工作台直接播放上传视频。两种尺寸均验证了解码、视频分段请求和下载。模拟到期后，普通视频已清理，审核记录保留，教学归档仍可下载。 [播放、归档与清理记录](../.runtime/phase1-review-video-edge-NkJXuY/video-review-playback.json)
- 验收工作台可分别筛选实机视频、录屏或实操视频、操作凭证。未关联预约的早期实机视频显示提示，旧审核继续可查。 [凭证类型筛选验证](../.runtime/phase1-review-filters-edge-MZyoWY/video-type-filters.json)
- 管理员可按当前公开 ZIP 核验放行原件和设备状态。缺失或内容变化的原件会暂停学生下载。教师可从备份上传同一字节文件恢复，系统核验摘要并留痕，原审核依然可追溯。 [放行核验记录](../.runtime/field-readiness-edge-TLH1O0/field-readiness.json)
- 使用独立的合成数据备份并恢复带 WAL 的 SQLite、课程工程、视频和复测原件。恢复后的应用可启动，两库完整性检查通过，41 关成绩保留，10 份视频逐字节一致，8 条合成放行重新核验有效，Python 隔离评测自检通过。 [恢复演练记录](../.runtime/phase1-backup-rehearsal-HpwWwB/rehearsal.json)

## 现场上线条件

| 项目 | 状态与验证条件 |
| --- | --- |
| 正式校邮 | 本机预览使用免邮箱测试。正式库目前未配置 SMTP 或管理员、教师邮箱名单。上线前需配置正式 HTTPS 入口，由管理员验证真实校邮收件并测试学生与教师登录。 |
| 签到定位 | 预览未录入实验室定位参数。需使用现场实测坐标、签到半径和允许定位误差，在真实手机与正式网址完成一次成对签到签退。 |
| SSH 和 VPN | 两关均无已启用正式工位或已核验签名回执。需登记课程授权环境并完成现场分配、连接和回执核验。 |
| 真机 | 正式库当前有 20 个默认真机包，已放行设备和复测批次均为 0。当前默认课包的适配缺口包括 TonyPi Pro 路线的首次开机与停止、点球实训视频的 TonyPi，以及具身任务实训视频的 ROSpider 和 SpiderPi。具身赛道的兼容候选已在本机试用选择，正式发布与现场复测独立记录。 |
| 备份 | 已在独立合成环境完成整套恢复演练。正式环境仍需按实际数据目录、部署版本和密钥管理方式，做一致备份并在独立目标核验。 |

实机分批记录应包括 ZIP 的 SHA-256、设备编号和机型、固件、系统与 ROS 版本、工位与条件、通过判据、原始输出或视频、记录人和日期。 [现场复测表](./field-validation-form.md)

TonyPi 基础版和 TonyPi Pro 的开合手配置及固件适用范围有区别。历史点球程序可用于算法复核。要为基础版开放首次启停和点球验收，先按铭牌、主控和镜像核对实际资产，再单独适配并复测两个关卡。 [机型配置说明](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/3_remote_desktop_tool_installation_and_connection.html) · [基础版说明](https://wiki.hiwonder.com/projects/TonyPi/en/latest/docs/1.getting_ready.html)

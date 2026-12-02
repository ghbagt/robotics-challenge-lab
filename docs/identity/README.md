# 人员、登录与权限

[个人中心](http://127.0.0.1:3183/#/account) · [管理员人员页](http://127.0.0.1:3183/#/admin?tab=people) · [返回平台 README](../../README.md)

本机可用独立试用身份。对学生开放时使用正式校邮验证。学生、教师、管理员沿用同一平台账号体系。正式角色由已验证邮箱和后台名单确定，启用正式模式前由管理员验证收件。详细切换步骤见主 README。

学生读取自己的进度、答卷、预约和钱包。教师按模块权限审课、批改、核对备赛和处理兑换。管理员在人员页按姓名、学号、邮箱或学院搜索，从同一账号查看通关、线下实训、考试交卷和已发布成绩场次以及学习币余额。各业务继续使用独立记录。

[auth.mjs](../../server/auth.mjs) 处理登录。[access-config.mjs](../../server/access-config.mjs) 管理运行模式。[progress-report.mjs](../../server/progress-report.mjs) 生成管理员进度报告。运行 `node --test tests/access-mode.test.mjs tests/progress-report.test.mjs` 核对权限与进度导出。

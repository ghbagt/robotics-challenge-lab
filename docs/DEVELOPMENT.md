# 机器人通关实验室与竞赛培训平台 · 开发文档

本项目是面向武汉大学机器人教学、线下实训和竞赛备赛的平台。学生从赛道选关、学习和提交验收进入实训、考试及队伍备赛。教师处理验收与教学任务，管理员维护账号权限、课程、资料、设备和运营记录。

## 1. 本机开发

在包含 `package.json` 和 `server/index.mjs` 的项目根目录打开 PowerShell。项目需要 Node.js 24 或更高版本，使用其内置 `node:sqlite`、HTTP 服务和测试框架。前端由浏览器直接加载 ES Modules 和 CSS。依赖用仓库的 `package-lock.json` 安装。

```powershell
node --version
npm ci
npm start
```

默认入口为 `http://127.0.0.1:3180/`。开发时可用 `npm run dev` 代替 `npm start`，它使用 Node 的 `--watch` 模式。编辑课程 JSON、Markdown 或静态配图后，手动重启一次服务并刷新浏览器可确保使用本次内容。用 `Ctrl+C` 停止。前端页面必须经平台的 HTTP 服务打开，登录、教程图片、课程接口和提交回执都依赖这个服务。

Windows 也可运行根目录的 [start-local.cmd](../start-local.cmd) 打开 3183 预览。脚本在依赖缺失时尝试安装，使用 `.runtime/v1-preview-3183`、测试登录和自己的 WASM 评测配置。该脚本直接运行 `node server/index.mjs`，`npm start` 和 `npm run dev` 则通过 `--env-file-if-exists=.env` 读取配置。两种入口的端口和数据目录不同，测试前先核对地址。

建议开发者使用独立的数据目录。下面的变量只影响当前 PowerShell 进程和它启动的子进程。

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '3184'
$env:APP_ORIGIN = 'http://127.0.0.1:3184'
$env:DATA_DIR = '.runtime/dev-3184'
$env:AUTH_MODE = 'test'
npm run dev
```

打开 `http://127.0.0.1:3184/`，选择测试学生体验教程及提交。打开 `http://127.0.0.1:3184/#/admin`，使用测试管理员核对后台和课件发布。用独立浏览器配置文件或无痕窗口同时检查不同角色。直接回环访问才提供免校邮的试用登录，携带转发头的代理访问不走此入口。

## 2. 配置、数据与运行方式

| 配置 | 使用方式 |
| --- | --- |
| `HOST`、`PORT`、`APP_ORIGIN` | 监听地址、端口和浏览器访问的完整来源。正式部署使用实际 HTTPS 来源，并核对反向代理和写接口来源校验。 |
| `AUTH_MODE`、`ADMIN_EMAILS`、`TEACHER_EMAILS` | 部署时提供访问模式和名单初值。后台保存的运行模式和校邮配置会跨重启生效，排查时先看生效值。正式登录校验武大 `whu.edu.cn` 邮箱。 |
| `SMTP_*` | 正式验证码邮件所需。应用把 SMTP 连通性检查和收件回执分开记录。更换配置时通过后台验证实际收件，再保存新设置。 |
| `DATA_DIR` | 默认为 `.runtime/data`。正式库为 `<数据目录>/lab.sqlite`。启用本机试用时，试用库为 `<数据目录>/trial/lab.sqlite`。两套业务数据及视频、实机证据分别存放。 |
| `DEVICES_FILE`、`LAB_*` | 设备、实验室坐标、定位精度、开放时段和预约周期。后台的实验室位置及开放时段可覆盖部署默认值。两种预约界面都以北京时间核算。 |
| `MATERIAL_ACCESS_FILE` | 原资料访问配置，默认读取根目录的 `material-access.json`。开发机上的源文件路径需要按本机实际情况填写。 |
| `MAX_VIDEO_MB`、`VIDEO_RETENTION_DAYS` | 上传上限和视频保留默认值。教学归档、审核中暂留和清理结果由后台及文件模块共同管理。 |
| `GRADER_BACKEND`、`GRADER_IMAGE`、`GRADER_WASM_PROFILE`、`LINUX_GRADER_ENGINE`、`ROS1_GRADER_ENGINE` | Python 支持 WASM 或 Docker，Bash 和 ROS 1 使用对应的容器评测。换环境后查看后台固定样例自检和当次执行环境摘要。 |
| `OPERATION_KEYS_FILE` | 授权工位验收回执密钥文件的路径，和数据目录、邮件凭据一样由部署侧管理。 |

完整配置入口见 [环境示例](../.env.example)、[主 README](../README.md) 和 [人员、登录与权限](identity/README.md)。`.env`、原件访问配置、设备台账、运行库和凭据留在部署或本机环境。生产上线前确认正式来源与回环试用边界，使用校邮实际收件测试，查看后台「运行准备」，核对备份和恢复路径。迁移前保留 SQLite 的一致性备份及相应的上传和实机证据文件。运行中的 SQLite 使用 WAL，备份使用一致性快照，或停止服务后再复制数据文件。

### 正式部署与恢复

1. 在运行主机准备 Node.js，用 `npm ci` 安装锁定依赖。配置独立的 `DATA_DIR`，预留数据库、上传和证据文件的空间。正式模式设置 `AUTH_MODE=email`，填写校邮域内的教师和管理员名单，并配置 SMTP 及所需评测环境。
2. 由进程管理器从项目根目录启动 `npm start`。如果由同机反向代理负责 HTTPS，将应用限制在回环地址，代理转发到配置的监听端口，`APP_ORIGIN` 使用浏览器实际访问的 HTTPS 来源。先检查代理、应用和浏览器三者的域名、路径和请求来源一致，再用真实校邮及实际评测样例核对。
3. 发布前备份一致的业务数据、同一时点的关联文件及部署配置。需要验证恢复时，将备份放到独立的 `DATA_DIR`，以单独的回环端口启动，核对资源下载、历史关卡记录和审批状态。在恢复结果确认前保留原数据目录。

## 3. 项目结构与请求流

| 位置 | 职责 |
| --- | --- |
| [public/index.html](../public/index.html)、[public/app.js](../public/app.js) | SPA 入口、站点导航、账号、主页、路由和 bootstrap 请求。 |
| [public/training.js](../public/training.js)、[public/learning.css](../public/learning.css) | 学习、课程页、实训及资料区的渲染与交互，配合专项实操模块。 |
| [public/booking/](../public/booking/) | 独立的预约前台、查看管理和超级管理页面，和 SPA 共用登录及后端业务。 |
| [server/index.mjs](../server/index.mjs)、[server/http.mjs](../server/http.mjs) | 启动、合并课程目录、建立 API 上下文、分派请求、统一错误、静态文件和缓存策略。 |
| [server/storage.mjs](../server/storage.mjs) | 打开 SQLite、启用 WAL 和外键、初始化核心表、提供事务。各业务模块管理对应的附加表。 |
| [content/](../content/) | 课程和路线目录、教程、手册清单、图示元数据、验收升级和课包文件。 |
| [scripts/](../scripts/)、[tests/](../tests/)、[reports/](../reports/) | 内容校验、评测构建、库存编目、自动化测试和历史核验报告。 |

浏览器读取 `/#/<页面>?<参数>`，`app.js` 解析 `location.hash`，按需加载 `/api/bootstrap`，将当前用户、导航、请求、转义和提示函数传给页面的 `render`／`bind`。路由渲染以 `epoch` 和最新 bootstrap 请求避免较慢的旧响应覆盖当前页面。`api()` 用同源凭据请求，服务错误以 `{error: ...}` 返回并转成带状态码的异常。新增页面时同时处理默认入口、直接打开链接、刷新、前进后退和角色变化。

例如 `/#/training?track=foundations&lesson=vmware-setup&section=materials` 直接打开 VMware 的教程资料。常用应用路由还有 `/#/lab`、`/#/resources`、`/#/exams`、`/#/wallet`、`/#/exchanges`、`/#/community`、`/#/awards`、`/#/team-prep`、`/#/field`、`/#/kits-admin` 和 `/#/admin`。新增样式优先使用对应页面的 CSS，公共样式查看 `app.css`，跨训练页面查看 `training.css`。课程 Markdown 的段落、表格和图片放大使用 `kit-markdown.js` 和 `learning.css`。模板里的文本、链接和值沿用各自的转义和校验，动态事件尽量绑定在页面根节点或既有面板。

后端 `/api/` 路径先做来源检查，再从 Cookie 取会话。`activeSession()` 选择该请求应使用的数据库及文件目录。`ctx` 集中提供 `needUser()`、`needTeacher()`、`needAdmin()`、`body()`、`json()`、`fail()` 和事务入口。域处理器根据路径和方法接管请求，全部未匹配时返回 404。会话 Cookie 使用 `HttpOnly`、`SameSite=Lax`，正式 HTTPS 按生效来源附加 `Secure`。改动受限路由时应在服务端验证角色、资源归属、当前发布记录和所选赛道，前端负责适配相应的 401、403、404 或冲突状态。

| 接口 | 调用时机和源码 |
| --- | --- |
| `GET /api/bootstrap` | 页面初始化和业务动作后刷新会话、目录与进度。访客收到可公开的数据，课程正文随符合权限的目录响应返回。[index.mjs](../server/index.mjs) |
| `POST /api/auth/code`、`POST /api/auth/verify`、`POST /api/auth/test` | 校邮验证码申请和校验，或仅在允许试用的本机环境中创建测试会话。[auth.mjs](../server/auth.mjs) |
| `POST /api/learn/start`、`POST /api/learn/challenge`、`POST /api/learn/submit` | 开始学习、领取适用的验收题与提交结果。历史和判定规则由学习模块读取。[learning.mjs](../server/learning.mjs) |
| `GET /api/learn/kits/<关卡 ID>` | 获取用户可访问的课程工程，按生效发布状态和访问权限返回。[kits.mjs](../server/kits.mjs) |
| `POST /api/booking/rpc`、`GET /api/lab/availability` | 预约网格调用及训练平台时段查询。[booking.mjs](../server/booking.mjs) · [lab.mjs](../server/lab.mjs) |

## 4. 课程开发与发布

### 4.1 课程目录、路线和关卡状态

- [catalog.json](../content/catalog.json) 保存常规赛道、关卡、设备和成果等基础数据。[field-guide.json](../content/field-guide.json) 提供「零基础到上场」训练营，服务启动时合并到基础目录。编辑前按 `id` 同时查两份文件，复用跨路线关卡时保留同一 ID。
- 赛道的 `lessons` 定义展示顺序，`requiredLessons` 定义必过集合。当前基础目录合并后有 15 条路线、51 个不同关卡，其中训练营 11 个关卡、8 个必过。训练营、通用基础和若干设备路线前置 `vmware-setup`。VMware 安装关是 `kind: "read"`，作为阅读入口。选修实操同样可以加入 `lessons`，按课程用途决定是否加入 `requiredLessons`。
- 机型入口分别是 `rosman`、`tonypi`、`sixleg` 和 `minipi`。`sixleg` 共用路线，原教程按 SpiderPi 与 ROSpider 分节。TonyPi 与 TonyPi Pro 的版本须在图注和操作说明中区分。竞赛路线及原始赛事入口见 [竞赛课程](competition/README.md) 和 [竞赛资料来源表](competition/source-map.md)。
- 公开目录和有效关卡会合并数据库中已发布的教案覆盖。修改 JSON 后如果页面仍显示旧内容，先在「关卡教案」查看当前发布版本。服务端 [learning-paths.mjs](../server/learning-paths.mjs) 按关卡所属路线、必过集合和适配机型识别进度。通用课可以跨路线复用，适配真机的视频通过记录要匹配该路线要求的机型及有效证据。

| 字段或文件 | 作用 |
| --- | --- |
| `id`、`title`、`kind`、`minutes`、`description` | 稳定标识、入口名称、验收方式、预计时长和概要。基础类型包括 `read`、`auto`、`video`、`operation`。 |
| `body`、`objectives`、`steps`、`deliverable`、`rubric`、`sources` | 讲清概念、图文步骤、预期现象、应交材料、审核标准和出处。视图按字段和关卡类型选取内容。 |
| [lesson-visuals.json](../content/lesson-visuals.json) | 按关卡 ID 补充 `diagram`、`figures`、`checklist` 等公共图示信息。基础目录自带部分阅读课的图示。 |
| [assessment-upgrades.json](../content/assessment-upgrades.json) | 自动评测升级、案例和任务说明。调整后核对当前版本及学生可见的公开字段。 |
| [content/rookie-tutorials/](../content/rookie-tutorials/) | 以关卡 ID 命名的教程 Markdown。已有模板使用 `<!-- materials -->`、`<!-- practice -->`、`<!-- review -->` 三段，每段有正文，服务启动会检查分段完整性。 |
| [content/kits/](../content/kits/)、[content/kit-releases/](../content/kit-releases/)、[kit-teaching.json](../content/kit-teaching.json) | 课程工程、既有工程的版本目录和教学元数据。工程由发布状态决定学生可见版本。 |

### 4.2 整理图文到每个关卡

1. 核实资料版本、机型名称及适用系统。教程按「要完成什么 → 去哪里操作 → 参数是什么 → 应看到什么 → 出错怎样排查」组织。
2. 将课程图放入 public/course-figures 下对应的课程目录，用 Markdown 引用图片路径。检查图片顺序、出处、替代说明、放大、窄屏和课程访问权限。
3. 校内本地手册按原件权限管理。公开课引用前核对资料版本和发布权限。

### 4.3 课程实操、评测与历史

「教程资料」「完整源码」「动手实操」「提交与验收」的显示由关卡类型和可用工程决定。编写实操时区分文件内容与终端命令，先给学生手写目标、文件名和保存位置，再逐段解释变量、输入、输出和关键逻辑。保存后让学生在正确工作目录运行，例如 `python hello.py` 或 `./run_forward.sh`，同时标明所用系统、解释器、脚本权限及预期输出。教师完整示例放到既有源码或示例区，评测用例的答案、内部规则与学生的起步代码维持各自的可见范围。阅读课可以没有自动提交和工程包。[VMware 安装课](../content/rookie-tutorials/vmware-setup.md) 的核对重点是主机上的 Workstation Pro、从官方 Ubuntu 22.04 Desktop ISO 新建虚拟机、导入现成的机器人虚拟机、管理多台虚拟机和用终端确认系统。

[learning.mjs](../server/learning.mjs) 管理开始、在线计时、题目、提交、历史和实训材料。[grade.mjs](../server/grade.mjs) 分发选择、结构化数据、桌面路线、Python 与 Bash 等验收，ROS、视觉、连接和赛事模拟等有独立模块。程序可在授权隔离环境执行时，结果需包含逐项判定、错误提示和评测版本。视频关由教师按当次量表审核，记录应交证据和退回原因。正式实机凭证还校验 SHA-256、机型、当前公开的工程和与预约匹配的有效实训。

发布前先用管理员查看「关卡教案」的当前教案，核对题目与资料链接，保存后再分别用学生、教师身份复读和提交。评测规则变动时更新对应版本，保留历史规则快照和原提交。更新课包时按 `content/kit-releases/<既有工程 ID>/<版本>/` 新建候选版本，维护同目录的 `kit.json` 和该工程的文件清单。后台「源码发布」核对版本、ZIP 摘要和适用机型，再发布或恢复部署默认版本。涉及真机的变更需在对应机型上留复测证据，再按后台发布流程放行。详见 [学习通关](learning/README.md)、[课包、资料与实机发布](content/README.md) 和 [连接实训](connection/README.md)。

自动验收草稿按账号、关卡、赛道和评测版本在 `sessionStorage` 保存在同一标签页，通过后清理该草稿。重做验收保留历史，后来失败不会覆盖原有通关。调整教案或评测时，应实际核对未通过、已通过后重做、视频待审及退回这几种状态。不要把浏览器模拟或教学样例运行计入真实比赛成绩。

### 4.4 原件、课程图和学生上传

[inventory.json](../content/inventory.json) 用于后台编目，[material-readers.json](../content/material-readers.json) 提供部分资料的站内阅读正文。[files.mjs](../server/files.mjs) 和 [material-releases.mjs](../server/material-releases.mjs) 管理 `/api/resources` 和 `/api/admin/materials` 对应的下载、审核和版本状态。新增校内原件先配置本地根目录，再在后台「资料发布」核对教学用途、标题、版本、机型和 SHA-256，经关卡教案关联。原件修改后重新核对。发布撤回后学生入口按最新状态更新。源资料路径、敏感报名资料和未经审查的备份留在部署侧。

公开图使用站点已有公开资源。`/course-figures/` 和 `/assets/lessons/` 由路径规则识别为受保护课程图，需要有效会话并使用 `private, no-store`。课程视频、音频和学生上传另由受控路径提供。检查时分别核对已登录图片能打开、退出后直接访问返回 401、撤回的原件下载不可继续使用、原文仍能在允许范围内阅读。若要公开某张图片，先核实其发布授权与标注，再选择对应的资源位置。

## 5. 业务模块与联动

| 业务 | 入口与规则 |
| --- | --- |
| 账号、教务、后台 | [auth.mjs](../server/auth.mjs)、[access-config.mjs](../server/access-config.mjs)、[community.mjs](../server/community.mjs)、[progress-report.mjs](../server/progress-report.mjs)。角色源于实际校邮和已保存名单。个人中心聚合进度、预约、考试和钱包。后台还分教案、审核、资料、学生与队伍、设备与位置、校邮及运行准备等工具。 |
| 学习验收与教务审核 | [training.js](../public/training.js)、[learning.mjs](../server/learning.mjs)、[review-inbox.mjs](../server/review-inbox.mjs) 和 [manual-reviews.mjs](../server/manual-reviews.mjs)。进度、计时、规则快照和审核过程可追溯，页面入口的续学与必过关卡都使用路线进度。 |
| 考试和题库 | [exams.js](../public/exams.js)、[exams.mjs](../server/exams.mjs)、[exam-bank.mjs](../server/exam-bank.mjs)。教师组卷并发布，学生在开放时段内答卷。服务器按个人剩余时长和统一截止中较早的时间收卷，教师确认评分后发布成绩。题库来源和评分参考遵守各自权限。详见 [考试系统](exams/README.md) 和 [关卡题库](question-bank/README.md)。 |
| 预约和线下实训 | [booking.mjs](../server/booking.mjs)、[lab.mjs](../server/lab.mjs)、[lab-location.mjs](../server/lab-location.mjs)。`/booking/` 的网格通过 `POST /api/booking/rpc` 访问预约，`/#/lab` 使用 `/api/lab/...`。两边共用设备和冲突校验。开始安全课后可以预约，通过安全验收后才可签到。签退、归还内存卡、报修与时段临时停用须保持既有记录。详见 [预约与线下实训](lab/README.md)。 |
| 课包与实机证据 | [kits.mjs](../server/kits.mjs)、[field.mjs](../server/field.mjs)、[field-evidence.mjs](../server/field-evidence.mjs)、[operations-readiness.mjs](../server/operations-readiness.mjs)。`/api/learn/kits/<关卡 ID>` 提供课程包入口，学生跟随当前发布版本，教师与管理员可在权限范围内追溯历史。课程工程的发布摘要与复测、机型和预约证据互相对应。真机证据和仿真评测使用各自的判定条件。 |
| 社区、成果和备赛 | [community.js](../public/community.js)、[community.mjs](../server/community.mjs)、[team-prep.mjs](../server/team-prep.mjs)、[team-tasks.mjs](../server/team-tasks.mjs)。社区承接公告、论坛、答疑、成果和组队，队伍备赛维护任务与提交凭证，教师按模块授权审核。被备赛审核引用的原视频按待审保留规则处理。详见 [竞赛社区](community/README.md) 和 [竞赛与备赛](competition/README.md)。 |
| 钱包和学习币 | [learning-coins.mjs](../server/learning-coins.mjs)、[wallet-report.mjs](../server/wallet-report.mjs)。代码中当前新注册奖励常量为 200 币，历史赠送和已锁定报价依各自记录。论坛悬赏先占用余额，采纳后按规则流通，教师在兑换工作台核对和登记线下付款。报表保留来源、付款日期和流水。详见 [学习币](learning-coins/README.md)。 |

改动跨业务功能时检查同一个用户 ID 的访问边界及同一个动作是否可能重试。预约并发冲突、学习币预留和实付扣账、教案发布与规则快照，应使用各自模块的既有事务流程。需要修改表结构时查找初始化或迁移入口，分别用新建隔离数据和含旧记录的测试数据验证。

## 6. 验证与排查

### 6.1 命令

以下命令从项目根目录运行。集成测试通常创建独立的临时数据目录和进程。未配置容器引擎时，部分 Bash、ROS 1 测试会跳过。WASM、容器、真实发信与实机的可用性还要在相应环境核对。

| 命令 | 用途 |
| --- | --- |
| `npm test` | Node 测试入口，覆盖权限、关卡、考试、预约、课包、视频、钱包、备赛及运营流程。 |
| `node --test tests/student-resume.test.mjs tests/assessment-drafts.test.mjs` | 核对续学状态、验收草稿和隔离规则。 |
| `node --test tests/assessment-upgrades.test.mjs tests/kit-releases.test.mjs` | 核对验收升级及课程课包发布。 |
| `node --test tests/access-mode.test.mjs tests/material-releases.test.mjs` | 核对账号模式、受限资料、审查后的下载和撤回。 |
| `node --test tests/exams.test.mjs tests/lab-lifecycle.test.mjs tests/team-tasks.test.mjs` | 核对考试、实训和队伍任务主流程。 |
| `npm run verify:grader:wasm` | 用已有 WASM 产物检查评测环境及样例行为。`npm run build:grader:wasm` 会构建产物，按 [主 README 的评测说明](../README.md) 先准备工具链。 |
| `npm run inventory -- --check` | 核对当前配置的源目录和库存索引。`npm run inventory` 会更新编目文件，适用于明确需要同步原件的工作。 |
| `node scripts/verify-curriculum.mjs` | 在内存 SQLite 检查课程目录、资料、图示、课包和现有课程结构。 |
| `npm run verify:curriculum` | 在静态核验通过后再按脚本执行课包，并生成 `reports/` 下的课程核验及来源库存报告。需要执行环境和可写报告目录。 |

课程核验按关卡类型检查。无需课包的阅读关检查教程分段、正文与本地图示引用，实操关继续检查配套工程、用例和证据。历史报告与截图对应生成时的课程版本。

### 6.2 页面验收顺序

1. **学生与课程**。走一次测试登录，进入零基础路线和设备路线，从第一课或 VMware 导读导航到教程。测试手册章节、图像加载和放大、手机窄屏、返回本关、同一关卡在不同路线的切换。检查选修阅读条目未进入必过分母。
2. **实操与反馈**。按教程手写代码并运行一个公开样例。在实际提交入口试正确和错误各一次，再核对个人中心续学链接、历史时间、评测版本、错误提示和重做后的通过状态。视频课用合规测试样片检查上传回执、教师退回、学生重交和审核记录。
3. **权限与下载**。用未登录、学生、教师和管理员的独立会话检查课程图、资料、考试答案、他人实训和后台。资料发布一次再撤回，验证保存过的旧链接和 SHA-256。用敏感数据的脱敏样本开展测试。
4. **关键业务**。如本次改动触及相应模块，回归预约冲突及签到签退、考试截止和发布、论坛悬赏与余额、组队任务与教师审核。正式开启新评测环境或允许真机使用前，实际核查后台固定样例自检和对应机型的复测证据。

### 6.3 常见故障

| 现象 | 排查路径 |
| --- | --- |
| `node:sqlite` 加载失败或服务启动报版本问题 | 检查当前 shell 实际使用的 Node 及路径，使用 Node.js 24 或更新版本，按 lockfile 重新安装必要依赖。 |
| 3180 或 3183 无法打开，测试状态与预期不同 | 核对启动终端输出、端口占用和当前 `DATA_DIR`，确认页面地址与启动方式相同。已有数据目录的后台设置会影响生效模式。 |
| 测试入口消失，或验证码未收到 | 检查是否直接回环访问、是否有代理头、当前有效运行模式、正式来源和校邮名单。发信问题分别看 SMTP 连接情况及真实收件回执。 |
| 刚编辑的课程未更新或启动报 `Incomplete lesson tutorial` | 检查文件名和关卡 ID、三段标记与正文、JSON 语法、赛道关联和后台已发布覆盖，重启后用无痕窗口打开精确关卡链接。 |
| 手册为空、图片 401／404 | 核对会话、`lessonIds`、`lessonTracks`、资源路径规则和图文件实际存在。课程手册出现在教程资料面板，进入别的分栏时不会请求该面板。 |
| Python、Linux 或 ROS 1 提交提示不可用 | 按错误指向查看对应运行时状态。Python 核对 WASM 文件或 Docker 镜像及后台自检，Linux／ROS 1 核对各自容器引擎和镜像，实训连接查看授权工位设置。 |
| 预约不可签入或真机课无法确认成绩 | 检查安全课通过状态、预约时间、设备维护、定位及工位状态，再核对机型、当前课包摘要与实机凭证。 |

## 7. 版本与维护

当前开发文档依据交接的源文件快照编写，公开版本通过 GitHub 仓库交付。采用分支协作时，以 `git status`、`git rev-parse --show-toplevel`、`git branch --show-current` 和 `git remote -v` 核对目录、分支和上游，再从已确认的主线开 `codex/...` 分支。按功能提交相关源码、文档和获准的静态资源。工作区的 `.env`、运行数据、本地资料路径和原始个人信息由部署侧保管。历史 `reports/` 可追溯当时的校验环境，更新时在记录中注明对应版本和证据来源。

发布记录写清受影响的赛道和角色、教案与验收版本、使用过的命令及各环境验证结果。文档或教学文字更新需检查教程入口、参考链接与配图，行为更新按第 6 节选择相关回归。备份和恢复应同时覆盖业务记录及其关联文件，测试恢复使用独立环境。

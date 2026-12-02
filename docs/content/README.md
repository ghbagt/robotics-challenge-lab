# 课包、资料与实机发布

[资料库](http://127.0.0.1:3183/#/resources) · [源码发布](http://127.0.0.1:3183/#/kits-admin) · [真机复测](http://127.0.0.1:3183/#/field) · [返回平台 README](../../README.md)

学生从关卡在线读源码、下载所用版本与查阅来源。管理员在关卡教案维护教学文本和验收规则，在源码发布页切换指定 ZIP 版本，在资料发布页按许可控制可预览与可下载范围。验收和已发布的档案保留原版本与证据。

在「完整源码」里展开「运行位置、命令参数与输出」查看已讲解的快捷命令。工程目录标有「有行号讲解」的文件可展开「逐行讲解」，点击行号定位到实际源码。讲解来自 [kit-teaching.json](../../content/kit-teaching.json)，按关卡、课包版本和文件路径维护，并核对统一换行后的文件摘要。共享文件可只讲本关相关范围。修改讲解后执行课程校验，检查摘要、行号和覆盖情况，并更新 [课包代码与指令覆盖盘点](../../reports/curriculum-source-inventory.md)。

要给指定课包放行实机练习，应按关卡、ZIP 摘要和具体设备完成现场复测，由教师核对证据。课包切换后，按当前版本和设备复核放行记录。学生视频需关联匹配的本人实训，教师可打开对应的提交快照。

[kits.mjs](../../server/kits.mjs)、[material-releases.mjs](../../server/material-releases.mjs) 与 [field.mjs](../../server/field.mjs) 分别管理课包、资料和实机证据。运行 `npm run verify:curriculum` 执行离线课包。现场使用 [复测记录单](../../reports/field-validation-form.md)。

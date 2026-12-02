# 预约与线下实训

[设备预约](http://127.0.0.1:3183/booking/) · [实训台](http://127.0.0.1:3183/#/lab) · [返回平台 README](../../README.md)

学生先开始设备安全课再预约，在实地签到前完成安全验收。按机型与设备选择开放时段，到场按实际地点签到，完成用前与用后检查、内存卡借还、签退或报修。若需要凭证，选择与关卡、机型和课包兼容的已完成实训记录。

教师在 `/booking/manager.html` 查询和导出。管理员在 `/booking/super_manager.html` 维护设备、开放时间、预约限制及停用状态。网格与实训台共用预约冲突检查，采用北京时间。改变开放配置后，原预约时间仍以已保存记录为准。

[booking.mjs](../../server/booking.mjs) 处理预约网格，[lab.mjs](../../server/lab.mjs) 管理实训，[lab-location.mjs](../../server/lab-location.mjs) 处理签到定位。运行 `node --test tests/lab-lifecycle.test.mjs tests/lab-location.test.mjs` 核对实训生命周期。

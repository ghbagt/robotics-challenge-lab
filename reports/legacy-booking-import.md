# 旧预约离线导入

本工具适用于 `robot-booking-v1-edgeone` 的预约、小时和可选的历史事件。平台维护人员提供项目内的脱敏快照、人工核对的映射和已经初始化的 `lab.sqlite` 副本。学生、教师与机器人先在当前平台完成登记，导入据此关联记录。

## 准备快照

在获准的旧数据操作环境复制下列字段［`supabase_setup_v1.sql`］。快照与映射按 UTF‑8 JSON 保存。旧库的 bigint 编号建议输出为十进制字符串，避免在 JSON 转换时变成不精确的数字。

| 数据 | 快照字段 |
| --- | --- |
| `rb_bookings` → `bookings` | `id`、`date`、`user_id`、`team`、`status`、`created_at`、`cancelled_at`，可选 `cancellation_reason` |
| `rb_booking_slots` → `slots` | `id`、`booking_id`、`date`、`robot_no`、`hour`、`active`、`created_at`、`cancelled_at` |
| `rb_booking_events` → `events` | 可选数组，使用 `id`、`booking_id`、`event_type`、`created_at`。当记录人有已知的旧用户 UUID 时可一并提供 `actor_user_id` |

将 `date` 与 `hour` 理解为上海当地时间。创建、取消及事件时间用带 `Z`、`+00:00` 或 `+08:00` 的 ISO 形式。活动预约的取消时间填 `null`。取消记录应保留对应时段并将 `active` 设为 `false`。复制前检查队名和取消原因中的私人数据。只保留表中的许可字段。旧库的邮箱、姓名、学号、命令、原始事件快照、认证数据及取消密钥或摘要无需进入导入文件。

下面的 UUID、设备和编号是示例。跨两个连续小时的活动预约保留一个子预约和两个网格小时。

```json
{
  "version": 1,
  "bookings": [{
    "id": "4fb01d67-3353-4758-8575-f7114bba3cc1",
    "date": "2025-10-18",
    "user_id": "0155f6a0-f724-4b76-a877-ff0c14b5cb20",
    "team": "示例队伍",
    "status": "active",
    "created_at": "2025-10-17T21:11:12.123456+08:00",
    "cancelled_at": null
  }],
  "slots": [
    {"id":"901","booking_id":"4fb01d67-3353-4758-8575-f7114bba3cc1","date":"2025-10-18","robot_no":3,"hour":9,"active":true,"created_at":"2025-10-17T21:11:12.123456+08:00","cancelled_at":null},
    {"id":"902","booking_id":"4fb01d67-3353-4758-8575-f7114bba3cc1","date":"2025-10-18","robot_no":3,"hour":10,"active":true,"created_at":"2025-10-17T21:11:12.123456+08:00","cancelled_at":null}
  ],
  "events": [{
    "id":"1201",
    "booking_id":"4fb01d67-3353-4758-8575-f7114bba3cc1",
    "event_type":"created",
    "created_at":"2025-10-17T21:11:12.123456+08:00",
    "actor_user_id":"0155f6a0-f724-4b76-a877-ff0c14b5cb20"
  }]
}
```

## 建立映射

`users` 的键是旧账号 UUID，值是现平台已完成武汉大学校邮核验且有姓名和学号的账号 ID。用于事件的 `actor_user_id` 也使用这张表。无法确认记录人时省略该字段。 `robots` 的键是旧机器号，值选择现有网格号 `robot_no` 或资产键 `device_id`，或同时给出。资产已经登记到当前预约网格时可以直接通过资产键映射。两个字段同时给出时必须指向同一登记项。

```json
{
  "version": 1,
  "users": {
    "0155f6a0-f724-4b76-a877-ff0c14b5cb20": "bc5ccfb7-96a8-4818-8ef2-d1901c021111"
  },
  "robots": {
    "3": { "robot_no": 12, "device_id": "rosman-12" }
  }
}
```

## 预检、写入和核验

停止使用目标副本的测试实例，按项目部署约定制作一致的离线 SQLite 副本。Windows PowerShell 从项目根目录运行以下示例。另行保留可恢复的导入前备份。

```powershell
node scripts/import-legacy-bookings.mjs --snapshot .runtime/import-example/snapshot.json --mapping .runtime/import-example/mapping.json --database .runtime/import-example/copy/lab.sqlite
```

缺少映射、编号冲突、时段重叠、同日身份重复、当前禁用时段和未结束预约的停用设备都会令批次停止。汇总输出显示输入、待导入、已导入的预约数及拟写的子预约、小时和旧事件数。快照最大 16 MiB，映射最大 4 MiB。需要分批时按完整预约切分，每笔的全部时段和可用事件放在同批。

预检通过且映射核对完毕后，在目标副本上加 `--apply`。同一批数据再次执行时，待导入数为零。已导入预约的来源或映射有变化时先核实原件、备份和现行流程，工具会停止整个批次。写入使用 SQLite 单个事务。

```powershell
node scripts/import-legacy-bookings.mjs --snapshot .runtime/import-example/snapshot.json --mapping .runtime/import-example/mapping.json --database .runtime/import-example/copy/lab.sqlite --apply
```

导入后用当前平台的预约管理页选择对应日期，核对历史 UUID、活动或取消状态、各小时和事件。旧时段、事件编号与微秒时间保存在 `legacy_booking_import_*` 关联表中，管理页面使用 UTC 毫秒。事件摘要根据脱敏事件和现有绑定重建并标明来源。未提供的事件保持缺失。如果需要取消导入的活动预约，由授权的预约超级管理员办理。旧取消凭证不适用于当前平台。

旧预约仅提供预约和取消记录。签到、签退、维修、内存卡借还、实训时长、课程进度及审核记录由平台实际记录提供依据。历史预约的日期和小时可超出今天的预约窗口。在目标副本验收完成后，按既有数据库恢复流程交接。开发核验只使用独立合成记录。

"use strict";

const {
  byId,
  padHour,
  escapeHtml,
  localDate,
  formatTime,
  bookingSlotText,
  setNotice,
  createDatabaseClient,
  openAccount
} = window.RobotBooking;

const db = createDatabaseClient();

const ui = {
  key: byId("keyInput"),
  platformLogin: byId("platformLoginBtn"),
  from: byId("dateFrom"),
  to: byId("dateTo"),
  load: byId("loadBtn"),
  lock: byId("lockBtn"),
  message: byId("message"),
  switchHour: byId("switchHour"),
  maxHours: byId("maxHours"),
  timezone: byId("timezoneText"),
  saveSettings: byId("saveSettingsBtn"),
  labScheduleForm: byId("labScheduleForm"),
  labScheduleFields: byId("labScheduleFields"),
  labScheduleSource: byId("labScheduleSource"),
  labScheduleUpdated: byId("labScheduleUpdated"),
  labOpenHour: byId("labOpenHour"),
  labCloseHour: byId("labCloseHour"),
  labSlotMinutes: byId("labSlotMinutes"),
  labBookingDays: byId("labBookingDays"),
  saveLabSchedule: byId("saveLabScheduleBtn"),
  resetLabSchedule: byId("resetLabScheduleBtn"),
  reloadLabSchedule: byId("reloadLabScheduleBtn"),
  labScheduleMessage: byId("labScheduleMessage"),
  robotBody: byId("robotBody"),
  newRobotDevice: byId("newRobotDevice"),
  newRobotNo: byId("newRobotNo"),
  newRobotName: byId("newRobotName"),
  newRobotOrder: byId("newRobotOrder"),
  addRobot: byId("addRobotBtn"),
  blockDate: byId("blockDate"),
  blockRobot: byId("blockRobot"),
  blockHour: byId("blockHour"),
  blockReason: byId("blockReason"),
  addBlock: byId("addBlockBtn"),
  blockBody: byId("blockBody"),
  bookingBody: byId("bookingBody"),
  newViewKey: byId("newViewKey"),
  newAdminKey: byId("newAdminKey"),
  changeKeys: byId("changeKeysBtn")
};

let adminKey = "";
let platform = null;
let isUnlocked = false;
let adminData = {
  settings: {},
  robots: [],
  blocked_slots: [],
  bookings: [],
  events: []
};
let requestInProgress = false;

function statusLabel(status, practice) {
  if (status === "active" && practice === "checked_in") return "已签到";
  if (status === "active" && practice === "completed") return "已签退";
  if (status === "active" && practice === "interrupted") return "实训已中止";
  return ({
    active: "有效",
    cancelled: "用户取消",
    admin_cancelled: "管理员取消"
  })[status] || status;
}

function slotText(slots) {
  return (slots || []).map(slot => bookingSlotText(slot) + (slot.active ? "" : "（已释放）")).join("；") || "—";
}

function explainAdminError(error) {
  if (error?.status === 401 || error?.status === 403) return error.message || "请使用平台管理员账号或输入已授权密钥。";
  const raw = [error?.message, error?.details, error?.hint, error?.code]
    .filter(Boolean)
    .join(" ");

  const rules = [
    [/INVALID_ADMIN_KEY/i, "管理员密钥错误。"],
    [/INVALID_DATE_RANGE/i, "日期范围无效，请检查开始和结束日期。"],
    [/DATE_RANGE_TOO_LARGE/i, "单次最多查询 366 天。"],
    [/ROBOT_NO_ALREADY_EXISTS/i, "新的机器人编号已经存在。"],
    [/ROBOT_HAS_BOOKING_HISTORY/i, "该机器人已有预约历史，不能永久删除。请关闭“开放预约”以停用该机器人。"],
    [/BOOKING_DEVICE_UNAVAILABLE/i, "该平台设备已被关联或不可用，请刷新后重新选择。"],
    [/ROBOT_NOT_FOUND/i, "机器人不存在，请刷新页面。"],
    [/INVALID_ROBOT_NO|INVALID_ROBOT_NAME|INVALID_ROBOT/i, "机器人编号或名称不符合要求。"],
    [/INVALID_HOUR/i, "小时应为 0—23。"],
    [/BOOKING_CONFLICT|duplicate key|23505/i, "数据冲突，请刷新后重试。"],
    [/VIEW_KEY_LENGTH/i, "新查看密钥至少 8 位。"],
    [/ADMIN_KEY_LENGTH/i, "新管理员密钥至少 10 位。"],
    [/ACCESS_KEYS_MUST_DIFFER/i, "查看密钥和管理员密钥需分别设置。"],
    [/BOOKING_IN_PRACTICE/i, "实训已经开始，不能取消该预约。"],
    [/LAB_HOURS_CHANGED/i, "开放设置已由其他管理员更新。请刷新设置后重新调整。"],
    [/INVALID_LAB_HOURS_ACTION|INVALID_LAB_HOURS_REVISION/i, "请刷新开放设置后再操作。"],
    [/INVALID_LAB_OPEN_HOUR/i, "开放时刻须为 0—23 时。"],
    [/INVALID_LAB_CLOSE_HOUR/i, "关闭时刻须为 1—24 时。"],
    [/INVALID_LAB_SLOT_MINUTES/i, "实训单段时长须为 15—360 分钟。"],
    [/INVALID_LAB_BOOKING_DAYS/i, "可预约天数须为 1—90 天。"],
    [/INVALID_LAB_OPENING_INTERVAL/i, "关闭时刻须晚于开放时刻，开放期内须能排下至少一个实训时段。"],
    [/INVALID_SWITCH_HOUR/i, "每日切换时间须为 0—23 时。"],
    [/INVALID_MAX_HOURS/i, "每条预约可设置 1—24 小时。"],
    [/INVALID_SORT_ORDER/i, "显示顺序须为整数。"],
    [/Could not find the function|PGRST202/i, "数据库函数尚未安装或缓存未刷新，请检查数据库脚本。"],
    [/Failed to fetch|NetworkError|fetch/i, "无法连接本项目的预约服务，请刷新重试。"]
  ];

  for (const [pattern, text] of rules) {
    if (pattern.test(raw)) return text;
  }
  return error?.message ? `操作失败：${error.message}` : "操作失败。";
}

function setRequestState(value) {
  requestInProgress = value;
  ui.load.disabled = value;
  ui.saveSettings.disabled = value || !isUnlocked;
  const schedule = adminData.lab_schedule;
  const scheduleLocked = value || !isUnlocked || !Number.isInteger(schedule?.revision);
  ui.labScheduleFields.disabled = scheduleLocked;
  ui.saveLabSchedule.disabled = scheduleLocked;
  ui.resetLabSchedule.disabled = scheduleLocked || schedule?.source !== "override";
  ui.reloadLabSchedule.disabled = value || !isUnlocked;
  ui.addRobot.disabled = value || !isUnlocked;
  ui.newRobotDevice.disabled = value || !isUnlocked;
  ui.addBlock.disabled = value || !isUnlocked;
  ui.changeKeys.disabled = value || !isUnlocked;
  document.querySelectorAll("button[data-action]").forEach(button => {
    button.disabled = value || !isUnlocked;
  });
}

function renderSettings() {
  ui.switchHour.value = adminData.settings?.switch_hour ?? 20;
  ui.maxHours.value = adminData.settings?.max_hours_per_booking ?? 3;
  ui.timezone.textContent = adminData.settings?.timezone || "Asia/Shanghai";
}

function renderLabSchedule() {
  const schedule = adminData.lab_schedule;
  ui.labOpenHour.value = schedule?.openHour ?? "";
  ui.labCloseHour.value = schedule?.closeHour ?? "";
  ui.labSlotMinutes.value = schedule?.slotMinutes ?? "";
  ui.labBookingDays.value = schedule?.bookingDays ?? "";
  ui.labScheduleSource.textContent = schedule ? (schedule.source === "override" ? "后台设置" : "部署默认值") : "尚未加载";
  ui.labScheduleUpdated.textContent = schedule?.updatedAt
    ? [formatTime(schedule.updatedAt), schedule.updatedBy].filter(Boolean).join(" · ") : "";
  ui.labScheduleUpdated.hidden = !ui.labScheduleUpdated.textContent;
  if (!schedule) ui.labScheduleMessage.hidden = true;
}

function renderRobotSelect() {
  const robotOptions = (adminData.robots || []).map(robot =>
    `<option value="${robot.robot_no}">${escapeHtml(robot.robot_name)}（编号 ${robot.robot_no}）</option>`
  ).join("");
  ui.blockRobot.innerHTML = `<option value="all">全部机器人</option>${robotOptions}`;
  const chosen = ui.newRobotDevice.value;
  const devices = adminData.available_devices || [];
  ui.newRobotDevice.innerHTML = '<option value="">新登记设备</option>' + devices.map(device =>
    `<option value="${escapeHtml(device.id)}">${escapeHtml(device.model)}（${escapeHtml(device.id)}）</option>`
  ).join("");
  if (devices.some((device) => device.id === chosen)) ui.newRobotDevice.value = chosen;
}

function renderRobots() {
  const robots = adminData.robots || [];
  if (!robots.length) {
    ui.robotBody.innerHTML = '<tr><td colspan="6" class="muted">暂无机器人</td></tr>';
    return;
  }

  ui.robotBody.innerHTML = robots.map(robot => `
    <tr data-original="${robot.robot_no}">
      <td>${robot.robot_no}</td>
      <td><input class="robot-no" type="number" min="1" max="999" value="${robot.robot_no}" /></td>
      <td><input class="robot-name" type="text" maxlength="80" value="${escapeHtml(robot.robot_name)}" /></td>
      <td><input class="robot-order" type="number" value="${robot.sort_order}" /></td>
      <td>
        <label class="inline" style="margin:0;">
          <input class="robot-enabled" type="checkbox" style="width:auto;" ${robot.is_enabled ? "checked" : ""} />
          开放
        </label>
      </td>
      <td>
        <div class="actions">
          <button class="btn-primary" data-action="save-robot">保存</button>
          <button class="btn-danger" data-action="delete-robot">删除</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function renderBlocks() {
  const blocks = adminData.blocked_slots || [];
  if (!blocks.length) {
    ui.blockBody.innerHTML = '<tr><td colspan="5" class="muted">查询范围内没有关闭时段</td></tr>';
    return;
  }

  ui.blockBody.innerHTML = blocks.map(block => `
    <tr>
      <td>${escapeHtml(block.date)}</td>
      <td>${escapeHtml(block.robot_name)}（${block.robot_no}）</td>
      <td>${padHour(Number(block.hour))}:00-${padHour(Number(block.hour) + 1)}:00</td>
      <td>${escapeHtml(block.reason || "—")}</td>
      <td><button class="btn-danger" data-action="remove-block" data-id="${escapeHtml(block.id)}">恢复开放</button></td>
    </tr>
  `).join("");
}

function renderBookings() {
  const bookings = adminData.bookings || [];
  if (!bookings.length) {
    ui.bookingBody.innerHTML = '<tr><td colspan="11" class="muted">查询范围内没有预约</td></tr>';
    return;
  }

  ui.bookingBody.innerHTML = bookings.map(booking => `
    <tr>
      <td>${escapeHtml(booking.date)}</td>
      <td><span class="badge ${escapeHtml(booking.status)}">${escapeHtml(statusLabel(booking.status, booking.practice_status))}</span></td>
      <td>${escapeHtml(booking.name)}</td>
      <td>${escapeHtml(booking.student_id)}</td>
      <td>${escapeHtml(booking.team)}</td>
      <td class="code">${escapeHtml(booking.email)}</td>
      <td>${escapeHtml(slotText(booking.slots))}</td>
      <td style="max-width:330px;white-space:pre-wrap;">${escapeHtml(booking.command || "—")}</td>
      <td>${escapeHtml(formatTime(booking.created_at))}</td>
      <td>${escapeHtml(booking.cancellation_reason || "—")}</td>
      <td>${booking.can_admin_cancel ? `<button class="btn-danger" data-action="cancel-booking" data-id="${escapeHtml(booking.id)}">管理员取消</button>` : "—"}</td>
    </tr>
  `).join("");
}

async function loadAdminData(showSuccess = true) {
  if (!db) {
    setNotice(ui.message, "前端配置未加载，无法连接预约服务。", "error");
    return;
  }

  const key = ui.key.value.trim() || adminKey;
  if (!ui.from.value || !ui.to.value) return setNotice(ui.message, "请选择查询日期范围。", "error");
  if (ui.from.value > ui.to.value) return setNotice(ui.message, "结束日期不能早于开始日期。", "error");

  try {
    setRequestState(true);
    const { data, error } = await db.rpc("super_get_data", {
      p_key: key,
      p_date_from: ui.from.value,
      p_date_to: ui.to.value
    });
    if (error) throw error;

    adminKey = key;
    isUnlocked = true;

    ui.key.value = "";
    adminData = data || adminData;

    renderSettings();
    renderLabSchedule();
    renderRobots();
    renderRobotSelect();
    renderBlocks();
    renderBookings();
    if (showSuccess) setNotice(ui.message, "管理员验证成功，配置与记录已加载。", "success");
  } catch (error) {
    lockPage();
    setNotice(ui.message, explainAdminError(error), "error");
  } finally {
    setRequestState(false);
  }
}

async function callAdminRpc(functionName, parameters, successMessage, notice = (message, type) => setNotice(ui.message, message, type)) {
  if (!isUnlocked) {
    notice("请先验证管理员权限并加载配置。", "error");
    return false;
  }

  try {
    setRequestState(true);
    const { error } = await db.rpc(functionName, parameters);
    if (error) throw error;

    notice(successMessage, "success");
    await loadAdminData(false);
    return true;
  } catch (error) {
    notice(explainAdminError(error), "error");
    return false;
  } finally {
    setRequestState(false);
  }
}

ui.saveSettings.addEventListener("click", () => {
  callAdminRpc("super_update_settings", {
    p_key: adminKey,
    p_switch_hour: Number(ui.switchHour.value),
    p_max_hours: Number(ui.maxHours.value)
  }, "预约规则已保存。");
});

function scheduleNotice(message, type) {
  ui.labScheduleMessage.hidden = false;
  setNotice(ui.labScheduleMessage, message, type);
}

ui.labScheduleForm.addEventListener("submit", event => {
  event.preventDefault();
  if (requestInProgress || ui.saveLabSchedule.disabled) return;

  const openHour = ui.labOpenHour.valueAsNumber;
  const closeHour = ui.labCloseHour.valueAsNumber;
  const slotMinutes = ui.labSlotMinutes.valueAsNumber;
  const bookingDays = ui.labBookingDays.valueAsNumber;
  if (closeHour <= openHour || (closeHour - openHour) * 60 < slotMinutes) {
    scheduleNotice("关闭时刻须晚于开放时刻，且开放期内须能排下至少一个实训时段。", "error");
    return;
  }

  callAdminRpc("super_update_lab_hours", {
    p_key: adminKey,
    p_action: "save",
    p_expected_revision: adminData.lab_schedule.revision,
    p_open_hour: openHour,
    p_close_hour: closeHour,
    p_slot_minutes: slotMinutes,
    p_booking_days: bookingDays
  }, "实验室开放设置已保存。", scheduleNotice);
});

ui.resetLabSchedule.addEventListener("click", () => {
  if (requestInProgress || ui.resetLabSchedule.disabled) return;
  callAdminRpc("super_update_lab_hours", {
    p_key: adminKey,
    p_action: "reset",
    p_expected_revision: adminData.lab_schedule.revision
  }, "已恢复部署默认值。", scheduleNotice);
});

ui.reloadLabSchedule.addEventListener("click", async () => {
  if (requestInProgress || !isUnlocked) return;
  await loadAdminData(false);
  if (isUnlocked && adminData.lab_schedule) scheduleNotice("已读取最新开放设置。", "success");
});

ui.newRobotDevice.addEventListener("change", () => {
  const device = (adminData.available_devices || []).find(item => item.id === ui.newRobotDevice.value);
  if (device && !ui.newRobotName.value.trim()) ui.newRobotName.value = device.model;
});

ui.addRobot.addEventListener("click", async () => {
  const robotNo = Number(ui.newRobotNo.value);
  const robotName = ui.newRobotName.value.trim();
  const sortOrder = Number(ui.newRobotOrder.value || robotNo);

  if (!robotNo || !robotName) {
    setNotice(ui.message, "请填写机器人编号和显示名称。", "error");
    return;
  }

  const saved = await callAdminRpc("super_save_robot", {
    p_key: adminKey,
    p_original_no: null,
    p_device_id: ui.newRobotDevice.value || undefined,
    p_robot_no: robotNo,
    p_robot_name: robotName,
    p_is_enabled: true,
    p_sort_order: sortOrder
  }, "机器人已新增。");

  if (saved) {
    ui.newRobotDevice.value = "";
    ui.newRobotNo.value = "";
    ui.newRobotName.value = "";
    ui.newRobotOrder.value = "";
  }
});

ui.robotBody.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const row = button.closest("tr");
  const originalNo = Number(row.dataset.original);

  if (button.dataset.action === "save-robot") {
    const robotNo = Number(row.querySelector(".robot-no").value);
    const robotName = row.querySelector(".robot-name").value.trim();
    const sortOrder = Number(row.querySelector(".robot-order").value);
    const isEnabled = row.querySelector(".robot-enabled").checked;

    if (!robotNo || !robotName) {
      setNotice(ui.message, "请填写机器人编号和显示名称。", "error");
      return;
    }

    await callAdminRpc("super_save_robot", {
      p_key: adminKey,
      p_original_no: originalNo,
      p_robot_no: robotNo,
      p_robot_name: robotName,
      p_is_enabled: isEnabled,
      p_sort_order: sortOrder
    }, "机器人配置已保存。");
    return;
  }

  if (button.dataset.action === "delete-robot") {
    const robotName = row.querySelector(".robot-name").value.trim() || `${originalNo}号机器人`;
    const confirmed = confirm(
      `确定永久删除“${robotName}”吗？\n\n` +
      "删除后无法恢复。\n" +
      "如果该机器人已有预约历史，系统会拒绝删除。"
    );
    if (!confirmed) return;

    await callAdminRpc("super_delete_robot", {
      p_key: adminKey,
      p_robot_no: originalNo
    }, "机器人已永久删除。");
  }
});

ui.addBlock.addEventListener("click", async () => {
  if (!isUnlocked) return setNotice(ui.message, "请先验证管理员权限并加载配置。", "error");
  if (!ui.blockDate.value) return setNotice(ui.message, "请选择日期。", "error");

  const robotSelection = ui.blockRobot.value;
  const hour = Number(ui.blockHour.value);
  const reason = ui.blockReason.value.trim();

  const all = robotSelection === "all";
  await callAdminRpc("super_set_block", {
    p_key: adminKey,
    p_date: ui.blockDate.value,
    p_robot_no: all ? "all" : Number(robotSelection),
    p_hour: hour,
    p_reason: reason
  }, all ? "该时段已对全部机器人关闭预约。" : "该时段已关闭预约。");
});

ui.blockBody.addEventListener("click", event => {
  const button = event.target.closest('button[data-action="remove-block"]');
  if (!button) return;
  if (!confirm("确认恢复该时段开放吗？")) return;

  callAdminRpc("super_remove_block", {
    p_key: adminKey,
    p_block_id: button.dataset.id
  }, "该时段已恢复开放。");
});

ui.bookingBody.addEventListener("click", event => {
  const button = event.target.closest('button[data-action="cancel-booking"]');
  if (!button) return;

  const reason = prompt("请输入管理员取消原因：", "管理员取消");
  if (reason === null) return;
  if (!confirm("确认取消该预约并释放全部时段吗？")) return;

  callAdminRpc("super_admin_cancel", {
    p_key: adminKey,
    p_booking_id: button.dataset.id,
    p_reason: reason
  }, "预约已由管理员取消。");
});

ui.changeKeys.addEventListener("click", async () => {
  const newViewKey = ui.newViewKey.value;
  const newAdminKey = ui.newAdminKey.value;

  if (newViewKey.length < 8 || newAdminKey.length < 10) {
    setNotice(ui.message, "查看密钥至少 8 位，管理员密钥至少 10 位。", "error");
    return;
  }
  if (newViewKey === newAdminKey) {
    setNotice(ui.message, "查看密钥和管理员密钥需分别设置。", "error");
    return;
  }
  if (!confirm("确认更换两个后台密钥吗？保存后当前页面会立即锁定。")) return;

  try {
    setRequestState(true);
    const { error } = await db.rpc("super_change_access_keys", {
      p_admin_key: adminKey,
      p_new_view_key: newViewKey,
      p_new_admin_key: newAdminKey
    });
    if (error) throw error;

    ui.newViewKey.value = "";
    ui.newAdminKey.value = "";
    lockPage();
    setNotice(ui.message, "密钥已更换。平台管理员可重新加载，其余授权人员须使用新密钥。", "success");
  } catch (error) {
    setNotice(ui.message, explainAdminError(error), "error");
  } finally {
    setRequestState(false);
  }
});

function lockPage() {
  adminKey = "";
  isUnlocked = false;
  adminData = { settings: {}, robots: [], blocked_slots: [], bookings: [], events: [] };

  renderSettings();
  renderLabSchedule();
  renderRobots();
  renderRobotSelect();
  renderBlocks();
  renderBookings();
  setRequestState(false);
  setNotice(ui.message, "页面已锁定，再次验证可重新加载。", "warning");
}

ui.load.addEventListener("click", () => loadAdminData(true));
ui.lock.addEventListener("click", lockPage);

async function initializeAdminPage() {
  const today = new Date();
  const from = new Date(today);
  const to = new Date(today);
  from.setDate(from.getDate() - 7);
  to.setDate(to.getDate() + 30);

  ui.from.value = localDate(from);
  ui.to.value = localDate(to);
  ui.blockDate.value = localDate(today);
  ui.blockHour.innerHTML = Array.from({ length: 24 }, (_, hour) =>
    `<option value="${hour}">${padHour(hour)}:00-${padHour(hour + 1)}:00</option>`
  ).join("");

  try {
    platform = await db.getPlatform();
    ui.platformLogin.textContent = platform.access?.testAvailable ? "以测试管理员进入" : "使用平台管理员账号登录";
    if (platform.user?.role === "admin") {
      ui.platformLogin.hidden = true;
      await loadAdminData();
    } else {
      setNotice(ui.message, "使用授权的平台账号或输入项目签发的密钥后加载。");
    }
  } catch (error) {
    setNotice(ui.message, error.message || "无法读取平台登录状态。", "error");
  }

}

ui.platformLogin.addEventListener("click", async () => {
  if (!platform?.access?.testAvailable) { openAccount(); return; }
  try {
    const { user } = await db.enterTest("admin");
    platform.user = user;
    ui.platformLogin.hidden = true;
    await loadAdminData();
  } catch (error) {
    setNotice(ui.message, error.message || "无法进入测试后台。", "error");
  }
});

initializeAdminPage();

"use strict";

const {
  byId,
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
  export: byId("exportBtn"),
  lock: byId("lockBtn"),
  message: byId("message"),
  total: byId("totalCount"),
  active: byId("activeCount"),
  cancelled: byId("cancelledCount"),
  slots: byId("slotCount"),
  status: byId("statusFilter"),
  keyword: byId("keywordInput"),
  bookingBody: byId("bookingBody"),
  eventBody: byId("eventBody")
};

let viewKey = "";
let platform = null;
let managerData = { bookings: [], events: [] };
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

function eventLabel(type) {
  return ({
    created: "提交预约",
    cancelled: "用户取消",
    admin_cancelled: "管理员取消"
  })[type] || type;
}

function explainManagerError(error) {
  if (error?.status === 401 || error?.status === 403) return error.message || "请使用平台管理员账号或输入已授权密钥。";
  const raw = [error?.message, error?.details, error?.hint, error?.code]
    .filter(Boolean)
    .join(" ");

  if (/INVALID_VIEW_KEY/i.test(raw)) return "查看密钥错误。";
  if (/INVALID_DATE_RANGE/i.test(raw)) return "日期范围无效，请检查开始和结束日期。";
  if (/DATE_RANGE_TOO_LARGE/i.test(raw)) return "单次最多查询 366 天。";
  if (/Could not find the function|PGRST202/i.test(raw)) return "数据库函数尚未安装或缓存未刷新，请检查数据库脚本。";
  if (/Failed to fetch|NetworkError|fetch/i.test(raw)) return "无法连接本项目的预约服务，请刷新重试。";
  return error?.message ? `加载失败：${error.message}` : "加载失败。";
}

function slotText(slots) {
  return (slots || []).map(slot => bookingSlotText(slot) + (slot.active ? "" : "（已释放）")).join("；") || "—";
}

function eventSlotText(snapshot) {
  return (snapshot?.slots || []).map(bookingSlotText).join("；") || "—";
}

function filteredBookings() {
  const status = ui.status.value;
  const keyword = ui.keyword.value.trim().toLowerCase();

  return (managerData.bookings || []).filter(booking => {
    if (status !== "all" && booking.status !== status) return false;
    if (!keyword) return true;

    const text = [
      booking.name,
      booking.student_id,
      booking.team,
      booking.email,
      booking.command,
      slotText(booking.slots)
    ].join(" ").toLowerCase();

    return text.includes(keyword);
  });
}

function renderBookings() {
  const bookings = filteredBookings();
  if (!bookings.length) {
    ui.bookingBody.innerHTML = '<tr><td colspan="11" class="muted">没有符合条件的预约</td></tr>';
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
      <td style="max-width:360px;white-space:pre-wrap;">${escapeHtml(booking.command || "—")}</td>
      <td>${escapeHtml(formatTime(booking.created_at))}</td>
      <td>${escapeHtml(formatTime(booking.cancelled_at))}</td>
      <td>${escapeHtml(booking.cancellation_reason || "—")}</td>
    </tr>
  `).join("");
}

function renderEvents() {
  const events = managerData.events || [];
  if (!events.length) {
    ui.eventBody.innerHTML = '<tr><td colspan="7" class="muted">暂无操作记录</td></tr>';
    return;
  }

  ui.eventBody.innerHTML = events.map(event => `
    <tr>
      <td>${escapeHtml(formatTime(event.created_at))}</td>
      <td><span class="badge ${escapeHtml(event.event_type === "created" ? "active" : event.event_type)}">${escapeHtml(eventLabel(event.event_type))}</span></td>
      <td>${escapeHtml(event.snapshot?.date || "—")}</td>
      <td>${escapeHtml(event.snapshot?.name || "—")}</td>
      <td class="code">${escapeHtml(event.actor_email || event.snapshot?.email || "—")}</td>
      <td>${escapeHtml(event.snapshot?.team || "—")}</td>
      <td>${escapeHtml(eventSlotText(event.snapshot))}</td>
    </tr>
  `).join("");
}

function renderKpis() {
  const bookings = managerData.bookings || [];
  ui.total.textContent = bookings.length;
  ui.active.textContent = bookings.filter(item => item.status === "active").length;
  ui.cancelled.textContent = bookings.filter(item => item.status !== "active").length;
  const minutes = bookings.flatMap(item => item.slots || []).filter(slot => slot.active).reduce((total, slot) => {
    const duration = (Date.parse(slot.end) - Date.parse(slot.start)) / 60_000;
    return total + (Number.isFinite(duration) ? Math.max(0, Math.round(duration)) : 60);
  }, 0);
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  ui.slots.textContent = remaining ? `${hours} 小时 ${remaining} 分` : `${hours} 小时`;
  ui.export.disabled = requestInProgress || !bookings.length;
}

function setRequestState(value) {
  requestInProgress = value;
  ui.load.disabled = value;
  ui.export.disabled = value || !(managerData.bookings || []).length;
}

async function loadManagerData() {
  if (!db) {
    setNotice(ui.message, "前端配置未加载，无法连接预约服务。", "error");
    return;
  }

  const key = ui.key.value.trim() || viewKey;
  if (!ui.from.value || !ui.to.value) return setNotice(ui.message, "请选择开始和结束日期。", "error");
  if (ui.from.value > ui.to.value) return setNotice(ui.message, "结束日期不能早于开始日期。", "error");

  try {
    setRequestState(true);
    const { data, error } = await db.rpc("manager_get_data", {
      p_key: key,
      p_date_from: ui.from.value,
      p_date_to: ui.to.value
    });
    if (error) throw error;

    viewKey = key;

    ui.key.value = "";
    managerData = data || { bookings: [], events: [] };

    renderKpis();
    renderBookings();
    renderEvents();
    setNotice(ui.message, `验证成功，已加载 ${ui.from.value} 至 ${ui.to.value} 的记录。`, "success");
  } catch (error) {
    lockPage();
    setNotice(ui.message, explainManagerError(error), "error");
  } finally {
    setRequestState(false);
  }
}

function csvCell(value) {
  if (/^[\t\r\n]|^\s*[=+@-]/.test(String(value ?? ""))) value = "'" + value;
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function exportCsv() {
  const rows = [["日期", "状态", "姓名", "学号", "队伍", "账号邮箱", "机器人与时段", "参加赛项", "预约时间", "取消时间", "取消原因"]];

  filteredBookings().forEach(booking => {
    rows.push([
      booking.date,
      statusLabel(booking.status, booking.practice_status),
      booking.name,
      booking.student_id,
      booking.team,
      booking.email,
      slotText(booking.slots),
      booking.command,
      formatTime(booking.created_at),
      formatTime(booking.cancelled_at),
      booking.cancellation_reason
    ]);
  });

  const csv = "\ufeff" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `机器人预约记录_${ui.from.value}_${ui.to.value}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function lockPage() {
  viewKey = "";
  managerData = { bookings: [], events: [] };

  renderKpis();
  renderBookings();
  renderEvents();
  setNotice(ui.message, "页面已锁定，再次验证可重新加载。", "warning");
}

ui.load.addEventListener("click", loadManagerData);
ui.export.addEventListener("click", exportCsv);
ui.lock.addEventListener("click", lockPage);
ui.status.addEventListener("change", renderBookings);
ui.keyword.addEventListener("input", renderBookings);

async function initializeManagerPage() {
  const now = Date.now();
  const from = new Date(now - 7 * 86_400_000);
  const to = new Date(now + 7 * 86_400_000);

  ui.from.value = localDate(from);
  ui.to.value = localDate(to);

  try {
    platform = await db.getPlatform();
    ui.platformLogin.textContent = platform.access?.testAvailable ? "以测试教师进入" : "使用平台教师或管理员账号登录";
    if (["admin", "teacher"].includes(platform.user?.role)) {
      ui.platformLogin.hidden = true;
      await loadManagerData();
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
    const { user } = await db.enterTest("teacher");
    platform.user = user;
    ui.platformLogin.hidden = true;
    await loadManagerData();
  } catch (error) {
    setNotice(ui.message, error.message || "无法进入测试后台。", "error");
  }
});

initializeManagerPage();

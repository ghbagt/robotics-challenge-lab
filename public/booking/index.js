"use strict";

const { byId, padHour, cleanText, escapeHtml, localDate, setNotice, createDatabaseClient, openAccount } = window.RobotBooking;
const db = createDatabaseClient();
const REFRESH_INTERVAL_MS = 15_000;

const ui = {
  login: byId("loginBtn"),
  logout: byId("logoutBtn"),
  loginBadge: byId("loginBadge"),
  account: byId("accountText"),
  authMessage: byId("authMessage"),
  name: byId("nameInput"),
  student: byId("studentInput"),
  team: byId("teamInput"),
  secret: byId("secretInput"),
  competition: byId("commandInput"),
  submit: byId("submitBtn"),
  cancel: byId("cancelBtn"),
  refresh: byId("refreshBtn"),
  message: byId("message"),
  targetDate: byId("targetDateText"),
  windowText: byId("windowText"),
  summary: byId("selectedSummary"),
  table: byId("bookingTable")
};

let currentSession = null;
let currentAccess = null;
let bookingContext = {
  target_date: "",
  server_now: "",
  settings: { max_hours_per_booking: 3, switch_hour: 20 },
  target_available: false,
  open_hours: [],
  robots: [],
  blocked_slots: []
};
let occupiedSlots = [];
let selectedSlots = [];
let requestInProgress = false;
let initialDataLoaded = false;

function slotKey(robotNo, hour) {
  return `${robotNo}-${hour}`;
}

function explainError(error) {
  const details = [error?.message, error?.details, error?.hint, error?.code]
    .filter(Boolean)
    .join(" ");

  const messages = [
    [/Failed to fetch|NetworkError|Load failed/i, "无法连接本项目的预约服务，请刷新重试。"],
    [/LOGIN_REQUIRED/i, "请先登录账号。"],
    [/BOOKING_CONFLICT|duplicate key|23505/i, "提交冲突：账号、姓名、学号、队伍名或所选时段已有有效预约，请刷新后重试。"],
    [/DATE_WINDOW_CHANGED/i, "预约日期窗口刚刚发生变化，页面会重新读取最新配置。"],
    [/SLOT_BLOCKED/i, "所选时段已被管理员关闭。"],
    [/SLOT_CLOSED/i, "所选时段超出实验室开放时间，请刷新后重新选择。"],
    [/SLOT_POLICY_CHANGED/i, "实验室开放设置已更新，请重新核对时段后提交。"],
    [/ROBOT_DISABLED_OR_NOT_FOUND/i, "所选机器人已停用或编号发生变化。"],
    [/PAST_HOUR/i, "所选时段已经过期。"],
    [/SLOT_COUNT_LIMIT/i, "选择时长超过管理员设置的上限。"],
    [/BOOKING_IN_PRACTICE/i, "实训已经开始，不能取消预约。请到实训记录完成签退。"],
    [/PROFILE_FIELDS_REQUIRED/i, "请填写姓名、学号和队伍名。"],
    [/COMMAND_TOO_LONG/i, "参加赛项最多 200 个字。"],
    [/CANCEL_SECRET_LENGTH/i, "取消密钥应为 4—120 位。"],
    [/SAFETY_REQUIRED/i, "请先在通关平台开始设备与电池安全培训。"]
  ];

  for (const [pattern, message] of messages) {
    if (pattern.test(details)) return message;
  }

  return error?.message ? `操作失败：${error.message}` : "操作失败，请稍后重试。";
}

function updateAuthUi() {
  const loggedIn = Boolean(currentSession?.user);
  ui.login.disabled = requestInProgress || loggedIn;
  ui.logout.disabled = requestInProgress || !loggedIn;
  ui.submit.disabled = requestInProgress || !loggedIn || !bookingContext.target_available || !bookingContext.open_hours?.length;
  ui.cancel.disabled = requestInProgress || !loggedIn || !bookingContext.target_date;
  ui.refresh.disabled = requestInProgress;
  ui.loginBadge.textContent = loggedIn ? (currentSession.user.isTest ? "测试身份" : "已登录") : "未登录";
  ui.loginBadge.className = `badge${loggedIn ? " active" : ""}`;
  ui.account.textContent = loggedIn ? currentSession.user.email || currentSession.user.name : "尚未进入";
  ui.login.textContent = currentAccess?.testAvailable ? "以测试学生进入" : "使用武大校邮登录";
}

function setRequestState(isBusy) {
  requestInProgress = isBusy;
  updateAuthUi();
}

const chinaHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", hourCycle: "h23" });

function serverHour() {
  const match = String(bookingContext.server_now).match(/T(\d{2}):/);
  return Number(match?.[1] ?? chinaHour.format(new Date()));
}

function serverDate() {
  return String(bookingContext.server_now).match(/^\d{4}-\d{2}-\d{2}/)?.[0] || localDate();
}

function isPastHour(hour) {
  return bookingContext.target_date === serverDate() && hour <= serverHour();
}

function isOpenHour(hour) {
  return bookingContext.target_available === true && bookingContext.open_hours?.includes(hour);
}

function renderOpenWindow() {
  const settings = bookingContext.settings || {};
  ui.targetDate.textContent = bookingContext.target_date || "--";

  if (!bookingContext.target_date) {
    ui.windowText.textContent = "尚未读取配置";
    return;
  }

  const relation = bookingContext.target_date === serverDate() ? "当前预约日期为今天" : "当前预约日期为明天";
  const interval = Number.isInteger(settings.open_hour) && Number.isInteger(settings.close_hour)
    ? "实验室开放 " + padHour(settings.open_hour) + ":00–" + padHour(settings.close_hour) + ":00（北京时间）" : "开放时段待配置";
  const availability = bookingContext.target_available ? relation : "该日期超出当前可预约范围";
  ui.windowText.textContent = availability + "。" + interval + "。每日 " + padHour(settings.switch_hour ?? 20) +
    ":00 切换预约日期。单次最多 " + (settings.max_hours_per_booking ?? 3) + " 小时。";
}

function renderSelectionSummary() {
  const limit = Number(bookingContext.settings?.max_hours_per_booking || 3);
  const selectedText = selectedSlots
    .slice()
    .sort((a, b) => a.robot_no - b.robot_no || a.hour - b.hour)
    .map(slot => `${slot.robot_name} ${padHour(slot.hour)}:00-${padHour(slot.hour + 1)}:00`);

  ui.summary.innerHTML = `<span class="pill">已选择 <strong>${selectedSlots.length}</strong> / ${limit} 小时</span>` +
    (selectedText.length ? `<span class="pill">${escapeHtml(selectedText.join("；"))}</span>` : "");
}

function renderBookingTable() {
  const occupied = new Set(
    occupiedSlots.map(slot => slotKey(Number(slot.robot_no), Number(slot.hour)))
  );
  const blocked = new Map(
    (bookingContext.blocked_slots || []).map(slot => [
      slotKey(Number(slot.robot_no), Number(slot.hour)),
      slot.reason || "暂停开放"
    ])
  );

  let html = '<thead><tr><th scope="col">机器人</th>';
  for (let hour = 0; hour < 24; hour += 1) {
    html += `<th>${padHour(hour)}:00</th>`;
  }
  html += "</tr></thead><tbody>";

  if (!(bookingContext.robots || []).length) html += '<tr><td class="muted" colspan="25">暂无开放预约的设备。设备配置完成后会在这里显示。</td></tr>';

  for (const robot of bookingContext.robots || []) {
    html += `
      <tr>
        <td class="robot-info-cell">
          <div class="robot-number-line">机器人编号：<strong>${robot.robot_no}</strong></div>
          <div class="robot-name-line">${escapeHtml(robot.robot_name)}</div>
        </td>`;

    for (let hour = 0; hour < 24; hour += 1) {
      const key = slotKey(robot.robot_no, hour);
      const selectedIndex = selectedSlots.findIndex(
        slot => slot.robot_no === robot.robot_no && slot.hour === hour
      );

      let className = "slot";
      let mainText = "可预约";
      let subText = `${padHour(hour)}:00-${padHour(hour + 1)}:00`;

      if (occupied.has(key)) {
        className += " booked";
        mainText = "已预约";
        subText = blocked.has(key) ? "管理员关闭 · " + blocked.get(key) : "不可选择";
      } else if (blocked.has(key)) {
        className += " blocked";
        mainText = "暂停开放";
        subText = blocked.get(key);
      } else if (!isOpenHour(hour)) {
        className += " closed";
        mainText = "未开放";
        subText = bookingContext.target_available ? "实验室开放时段外" : "超出预约日期范围";
      } else if (isPastHour(hour)) {
        className += " disabled";
        mainText = "已过期";
        subText = "不可预约";
      } else if (selectedIndex >= 0) {
        className += " selected";
        mainText = "已选择";
        subText = "再次点击取消";
      }

      const canToggle = isOpenHour(hour) && !isPastHour(hour) && !occupied.has(key) && !blocked.has(key);
      const interaction = canToggle
        ? ` tabindex="0" role="button" aria-pressed="${selectedIndex >= 0}" aria-label="${escapeHtml(robot.robot_name)} ${padHour(hour)}:00 ${mainText}"` : "";
      html += `<td class="${className}" data-robot="${robot.robot_no}" data-hour="${hour}"${interaction}><div class="slot-main">${escapeHtml(mainText)}</div><div class="slot-sub">${escapeHtml(subText)}</div></td>`;
    }

    html += "</tr>";
  }

  html += "</tbody>";
  ui.table.innerHTML = html;
}

async function refreshBookingData({ manual = false } = {}) {
  if (!db || requestInProgress) return;

  try {
    setRequestState(true);

    const { data: contextData, error: contextError } = await db.rpc("get_booking_context");
    if (contextError) throw contextError;

    const nextContext = contextData || bookingContext;
    const { data: publicSlots, error: slotError } = await db.rpc("get_public_booking_slots", {
      p_date: nextContext.target_date
    });
    if (slotError) throw slotError;

    const dateChanged = Boolean(bookingContext.target_date && bookingContext.target_date !== nextContext.target_date);
    const picked = selectedSlots.length;
    occupiedSlots = publicSlots || [];
    bookingContext = nextContext;
    const unavailable = new Set([...occupiedSlots, ...(bookingContext.blocked_slots || [])]
      .map(slot => slotKey(Number(slot.robot_no), Number(slot.hour))));
    const enabled = new Map((bookingContext.robots || []).map(robot => [robot.robot_no, robot.robot_name]));
    selectedSlots = dateChanged ? [] : selectedSlots.filter(({ robot_no, hour }) =>
      enabled.has(robot_no) && isOpenHour(hour) && !isPastHour(hour) && !unavailable.has(slotKey(robot_no, hour)))
      .slice(0, Number(bookingContext.settings?.max_hours_per_booking || 3))
      .map(slot => ({ ...slot, robot_name: enabled.get(slot.robot_no) }));
    renderOpenWindow();
    renderSelectionSummary();
    renderBookingTable();

    if (dateChanged) {
      setNotice(ui.message, "预约日期已切换，请重新选择时段。", "warning");
    } else if (picked !== selectedSlots.length) {
      setNotice(ui.message, "部分选择已失效，请检查剩余时段。", "warning");
    } else if (manual) {
      setNotice(ui.message, "已读取最新预约配置和时段状态。", "success");
    } else if (!initialDataLoaded) {
      setNotice(ui.message, "预约数据已加载。选择时段后即可提交预约。", "success");
    }
    initialDataLoaded = true;
  } catch (error) {
    setNotice(ui.message, explainError(error), "error");
  } finally {
    setRequestState(false);
  }
}

ui.table.addEventListener("click", event => {
  const cell = event.target.closest('td.slot[role="button"]');
  if (requestInProgress || !cell) return;

  const robotNo = Number(cell.dataset.robot);
  const hour = Number(cell.dataset.hour);
  if (!isOpenHour(hour) || isPastHour(hour)) return;
  const selectedIndex = selectedSlots.findIndex(slot => slot.robot_no === robotNo && slot.hour === hour);

  if (selectedIndex >= 0) {
    selectedSlots.splice(selectedIndex, 1);
  } else {
    const limit = Number(bookingContext.settings?.max_hours_per_booking || 3);
    if (selectedSlots.length >= limit) {
      setNotice(ui.message, `每次最多选择 ${limit} 个小时。`, "error");
      return;
    }

    const robot = bookingContext.robots.find(item => item.robot_no === robotNo);
    selectedSlots.push({
      robot_no: robotNo,
      robot_name: robot?.robot_name || `${robotNo}号机器人`,
      hour
    });
  }

  renderSelectionSummary();
  renderBookingTable();
});

ui.table.addEventListener("keydown", event => {
  const cell = event.target.closest('td[role="button"]');
  if (!cell || !["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  const { robot, hour } = cell.dataset;
  cell.click();
  ui.table.querySelector('td[data-robot="' + robot + '"][data-hour="' + hour + '"]')?.focus();
});

function syncPlatform(platform) {
  currentAccess = platform.access;
  const formerId = currentSession?.user.id;
  const user = platform.user;
  if (formerId && formerId !== user?.id) {
    for (const field of [ui.name, ui.student, ui.team, ui.secret, ui.competition]) field.value = "";
    selectedSlots = [];
  }
  currentSession = user ? { user } : null;
  const badge = user?.isTest && user.studentId ? " " + user.studentId.slice(-8) : "";
  ui.name.value ||= user ? user.name + badge : "";
  ui.student.value ||= user?.studentId || "";
  updateAuthUi();
}

ui.login.addEventListener("click", async () => {
  if (!currentAccess?.testAvailable) { openAccount(); return; }
  try {
    setRequestState(true);
    const { user } = await db.enterTest("student");
    syncPlatform({ access: currentAccess, user });
    setNotice(ui.authMessage, "已进入测试学生账号，可以提交或取消预约。", "success");
  } catch (error) {
    setNotice(ui.authMessage, explainError(error), "error");
  } finally {
    setRequestState(false);
  }
});

ui.logout.addEventListener("click", async () => {
  try {
    setRequestState(true);
    const { error } = await db.auth.signOut();
    if (error) throw error;

    currentSession = null;
    ui.name.value = "";
    ui.student.value = "";
    ui.team.value = "";
    ui.secret.value = "";
    ui.competition.value = "";
    selectedSlots = [];
    renderSelectionSummary();
    renderBookingTable();
    setNotice(ui.authMessage, "已退出登录。", "success");
  } catch (error) {
    setNotice(ui.authMessage, explainError(error), "error");
  } finally {
    setRequestState(false);
  }
});

ui.submit.addEventListener("click", async () => {
  const name = cleanText(ui.name.value);
  const studentId = cleanText(ui.student.value);
  const team = cleanText(ui.team.value);
  const competition = ui.competition.value.trim();
  const cancelSecret = ui.secret.value;

  if (!currentSession) return setNotice(ui.message, "请先登录。", "error");
  if (!name || !studentId || !team || !cancelSecret) {
    return setNotice(ui.message, "请填写姓名、学号、队伍名和取消密钥。", "error");
  }
  if (cancelSecret.length < 4) return setNotice(ui.message, "取消密钥至少 4 位。", "error");
  if (!selectedSlots.length) return setNotice(ui.message, "请至少选择 1 个时段。", "error");
  if (selectedSlots.some(slot => !isOpenHour(slot.hour))) return setNotice(ui.message, "开放时段已调整，请刷新后重新选择。", "error");

  try {
    setRequestState(true);
    setNotice(ui.message, "正在提交预约……");

    const { error } = await db.rpc("create_booking_v2", {
      p_date: bookingContext.target_date,
      p_name: name,
      p_student_id: studentId,
      p_team: team,
      p_command: competition,
      p_cancel_secret: cancelSecret,
      p_schedule_revision: bookingContext.settings.lab_schedule_revision,
      p_slots: selectedSlots.map(slot => ({ robot_no: slot.robot_no, hour: slot.hour }))
    });
    if (error) throw error;

    selectedSlots = [];
    ui.secret.value = "";
    setNotice(ui.message, "预约成功。请妥善保存取消密钥。", "success");
  } catch (error) {
    setNotice(ui.message, explainError(error), "error");
  } finally {
    setRequestState(false);
    await refreshBookingData();
  }
});

ui.cancel.addEventListener("click", async () => {
  if (!currentSession) return setNotice(ui.message, "请先登录原预约账号。", "error");

  const cancelSecret = ui.secret.value;
  if (!cancelSecret) return setNotice(ui.message, "请输入原预约设置的取消密钥。", "error");

  const confirmed = confirm(`确认取消 ${bookingContext.target_date} 的整条预约吗？该预约包含的全部时段都会释放。`);
  if (!confirmed) return;

  try {
    setRequestState(true);
    const { data, error } = await db.rpc("cancel_booking_v2", {
      p_date: bookingContext.target_date,
      p_cancel_secret: cancelSecret
    });
    if (error) throw error;

    if (Number(data) === 1) {
      selectedSlots = [];
      ui.secret.value = "";
      setNotice(ui.message, "预约已取消，原时段已释放。", "success");
    } else {
      setNotice(ui.message, "没有找到该账号当天的有效预约，或取消密钥不正确。", "error");
    }
  } catch (error) {
    setNotice(ui.message, explainError(error), "error");
  } finally {
    setRequestState(false);
    await refreshBookingData();
  }
});

ui.refresh.addEventListener("click", () => refreshBookingData({ manual: true }));

async function initializePage() {
  if (!db) {
    setNotice(ui.message, "前端配置未加载，无法连接预约服务。", "error");
    return;
  }

  try {
    syncPlatform(await db.getPlatform());
    const mode = currentAccess?.testAvailable ? "本机测试可免邮箱进入。" : "请使用武汉大学校邮接收验证码。";
    setNotice(ui.authMessage, currentSession ? "已登录通关平台，可以提交或取消预约。" : mode);
  } catch (error) {
    setNotice(ui.authMessage, explainError(error), "error");
  }
  await refreshBookingData();
  window.setInterval(() => refreshBookingData(), REFRESH_INTERVAL_MS);
  window.addEventListener("focus", async () => {
    if (requestInProgress) return;
    try { syncPlatform(await db.getPlatform()); } catch {}
    await refreshBookingData();
  });
}

initializePage();

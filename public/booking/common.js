(function attachRobotBooking(global) {
  "use strict";

  const HTML_ESCAPE_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  };
  const CHINA = "Asia/Shanghai";
  const chinaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: CHINA, year: "numeric", month: "2-digit", day: "2-digit"
  });
  const chinaClock = new Intl.DateTimeFormat("en-GB", { timeZone: CHINA, hourCycle: "h23", hour: "2-digit", minute: "2-digit" });
  const returnPaths = new Set(["/booking/", "/booking/manager.html", "/booking/super_manager.html"]);

  function byId(id) {
    return document.getElementById(id);
  }

  function padHour(value) {
    return String(value).padStart(2, "0");
  }

  function cleanText(value) {
    return String(value ?? "").trim().replace(/\s+/g, " ");
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => HTML_ESCAPE_MAP[char]);
  }

  function localDate(date = new Date()) {
    const parts = Object.fromEntries(chinaDate.formatToParts(date).map(part => [part.type, part.value]));
    return parts.year + "-" + parts.month + "-" + parts.day;
  }

  function formatTime(value) {
    if (!value || Number.isNaN(new Date(value).getTime())) return "—";
    return new Date(value).toLocaleString("zh-CN", { hour12: false, timeZone: CHINA });
  }

  function bookingSlotText(slot) {
    const name = slot.robot_name || slot.device_id || (slot.robot_no != null ? `${slot.robot_no}号机器人` : "设备");
    const start = new Date(slot.start || NaN);
    const end = new Date(slot.end || NaN);
    if (Number.isFinite(start.getTime()) && Number.isFinite(end.getTime())) {
      const dayChange = localDate(start) === localDate(end) ? "" : "次日 ";
      return `${name} ${chinaClock.format(start)}-${dayChange}${chinaClock.format(end)}`;
    }
    return `${name} ${padHour(Number(slot.hour))}:00-${padHour(Number(slot.hour) + 1)}:00`;
  }

  function setNotice(element, text, type = "") {
    element.textContent = text;
    element.className = "notice" + (type ? " " + type : "");
  }

  function openAccount(path = global.location.pathname) {
    const destination = returnPaths.has(path) ? path : "/booking/";
    try { global.sessionStorage.setItem("booking-return", destination); } catch {}
    global.location.assign("/#/account");
  }

  async function request(path, data) {
    const options = { credentials: "same-origin" };
    if (data !== undefined) {
      Object.assign(options, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
    }
    const response = await global.fetch(path, options);
    let payload;
    try { payload = await response.json(); } catch { payload = {}; }
    if (response.ok && !payload.error) return payload;
    const details = typeof payload.error === "object" && payload.error ? payload.error : payload;
    const message = typeof payload.error === "string" ? payload.error : details.message;
    throw Object.assign(new Error(message || "预约服务暂时无法完成请求"), {
      status: response.status,
      code: details.code,
      details: details.details,
      hint: details.hint
    });
  }

  function createDatabaseClient() {
    return {
      async rpc(name, args = {}) {
        try {
          const payload = await request("/api/booking/rpc", { name, args });
          return { data: payload.data, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
      async getPlatform() {
        const { user, access } = await request("/api/bootstrap");
        return { user, access };
      },
      enterTest: role => request("/api/auth/test", { role }),
      auth: {
        async signOut() {
          try {
            await request("/api/auth/logout", {});
            return { error: null };
          } catch (error) {
            return { error };
          }
        }
      }
    };
  }

  global.RobotBooking = Object.freeze({
    byId, padHour, cleanText, escapeHtml, localDate, formatTime, bookingSlotText, setNotice, openAccount, createDatabaseClient
  });
})(window);

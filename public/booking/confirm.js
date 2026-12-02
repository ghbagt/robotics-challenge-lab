"use strict";
const { byId, setNotice, createDatabaseClient, openAccount } = window.RobotBooking;
const message = byId("confirmMessage");
if (location.hash || location.search) history.replaceState(null, "", location.pathname);
byId("openAccountBtn").addEventListener("click", () => openAccount("/booking/"));
createDatabaseClient().getPlatform().then(({ user, access }) => {
  if (user && !user.isTest) setNotice(message, "校邮已核验，可返回预约页面。", "success");
  else if (user || access?.testAvailable) setNotice(message, "本机测试免邮箱验证，可直接返回预约页面。");
  else setNotice(message, "请在平台登录页输入武大校邮和验证码。");
}).catch(error => setNotice(message, error.message || "无法读取登录状态。", "error"));

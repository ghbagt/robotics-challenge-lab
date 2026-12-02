import { lessonProgress, requiredLessons } from './learning-progress.js';

const DAY = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const beijingClock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const beijingDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric'
});
const selectOption = (value, title, escape) => '<option value="' + escape(value) + '">' + escape(title) + '</option>';
let savedFilters;

function advance(day, distance) {
  return new Date(Date.parse(day + 'T00:00:00Z') + DAY * distance).toISOString().slice(0, 10);
}

function validDay(day) {
  return typeof day === 'string' && DAY_PATTERN.test(day) && Number.isFinite(Date.parse(day + 'T00:00:00Z')) &&
    advance(day, 0) === day;
}

function inRange(day, { firstDate, lastDate }) {
  return validDay(day) && day >= firstDate && day <= lastDate;
}

function devicesFor(ctx) {
  return (ctx.data.catalog?.devices || [])
    .filter(device => device.status === 'available' && device.id && device.model)
    .sort((a, b) => a.model.localeCompare(b.model, 'zh-CN') || a.id.localeCompare(b.id, 'zh-CN', { numeric: true }));
}

function canBook(ctx) {
  return Boolean(ctx.user && ctx.data.progress?.safety);
}


export function bookingScope(ctx) {
  const { params, data } = ctx;
  const catalog = data.catalog || {};
  const assetId = params?.get('device');
  const track = (catalog.tracks || []).find(item => item.id === params?.get('track'));
  const lessonId = params?.get('lesson');
  const lesson = track && (catalog.lessons || []).find(item => item.id === lessonId &&
    ((track.lessons || []).includes(item.id) || requiredLessons(track).includes(item.id)));
  if (!assetId && !lesson) return null;
  const asset = (catalog.devices || []).find(item => item.id === assetId);
  return { assetId, asset, lesson, track,
    returnHref: lesson ? '#/training?' + new URLSearchParams({ track: track.id, lesson: lesson.id, section: 'practice' }) : '' };
}

function reviewHandoffLink(ctx, track, lessonId, booking) {
  const status = lessonProgress(ctx.data, track, lessonId).status;
  const params = new URLSearchParams({ track: track.id, lesson: lessonId, section: 'review' });
  if (booking) {
    params.set('booking', booking.bookingId);
    params.set('package', booking.packageSha256);
  }
  const link = document.createElement('a');
  link.className = 'btn' + (booking ? ' btn-primary' : '');
  link.textContent = !booking ? '查看验收条件' : ['pending', 'passed'].includes(status) ? '查看本关验收记录' :
    status === 'rejected' ? '补交本次实训视频' : '提交本次实训视频';
  link.href = '#/training?' + params;
  return link;
}

function renderBookingOptions(ctx, target, options, missingModel, bookingId, assetId) {
  const matches = options.filter(item => item.bookingId === bookingId && item.assetId === assetId && /^[a-f0-9]{64}$/.test(item.packageSha256));
  const catalog = ctx.data.catalog;
  const list = document.createElement('ul');
  for (const item of matches) {
    const track = catalog.tracks.find(track => track.id === item.trackId);
    if (!track) continue;
    const entry = document.createElement('li');
    const lesson = document.createElement('strong');
    lesson.textContent = item.lessonTitle;
    const detail = document.createElement('small');
    const version = document.createElement('code');
    version.textContent = item.packageSha256.slice(0, 12);
    version.title = item.packageSha256;
    detail.append(item.trackTitle + ' · ' + (item.historical ? '签到时版本 ' : '课包版本 ') + item.packageVersion + ' · ', version);
    entry.append(lesson, detail, reviewHandoffLink(ctx, track, item.lessonId, item));
    list.append(entry);
  }
  if (list.childElementCount) target.replaceChildren(list);
  else target.textContent = missingModel ? '本次实训缺少签到时的机型记录。请联系管理员核对。' : '本次实训暂无可提交的真机关卡。系统按签到时的课包、设备和放行记录匹配。';
}

function bindBookingOptions(app, ctx) {
  for (const panel of app.querySelectorAll('[data-lab-booking-assessments]')) {
    const target = panel.querySelector('[data-lab-booking-options]');
    const { bookingId, bookingDevice } = panel.closest('[data-booking-id]').dataset;
    let loading = false;
    let loaded = false;
    async function load() {
      if (loading || loaded) return;
      loading = true;
      target.textContent = '正在核对本次实训与课包…';
      target.setAttribute('aria-busy', 'true');
      try {
        const { options, missingModel } = await ctx.api('/api/field/booking-options?' + new URLSearchParams({ bookingId }));
        if (!target.isConnected) return;
        renderBookingOptions(ctx, target, options, missingModel, bookingId, bookingDevice);
        loaded = true;
      } catch {
        if (!target.isConnected) return;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn';
        retry.textContent = '重新查询';
        retry.addEventListener('click', load);
        target.replaceChildren('暂时无法核对本次实训。', retry);
      } finally {
        loading = false;
        target.removeAttribute('aria-busy');
      }
    }
    panel.addEventListener('toggle', () => { if (panel.open) void load(); });
  }
}

export async function bindLabFieldHandoff(app, ctx) {
  const targets = [...app.querySelectorAll('[data-lab-field-handoff]')];
  const scope = bookingScope(ctx);
  if (!ctx.user) return;
  if (!scope?.lesson) bindBookingOptions(app, ctx);
  if (!scope?.lesson?.fieldRequired || !targets.length) return;
  const eligible = new Map();
  let lookupFailed = false;
  try {
    const response = await ctx.api('/api/field?' + new URLSearchParams({ lessonId: scope.lesson.id, trackId: scope.track.id }));
    for (const item of response.eligibleBookings || []) eligible.set(item.bookingId, item);
  } catch { lookupFailed = true; }
  for (const target of targets) {
    if (!target.isConnected) continue;
    const card = target.closest('[data-booking-id]');
    const { bookingId, bookingDevice } = card.dataset;
    const booking = eligible.get(bookingId);
    const accepted = booking?.assetId === bookingDevice && /^[a-f0-9]{64}$/.test(booking.packageSha256);
    if (!accepted && scope.assetId !== bookingDevice) continue;
    target.append(reviewHandoffLink(ctx, scope.track, scope.lesson.id, accepted ? booking : null));
    if (!accepted) {
      const detail = document.createElement('small');
      detail.className = 'muted';
      detail.textContent = lookupFailed ? '暂时无法核对本预约的验收条件。' : '此预约暂未匹配本关放行记录。';
      target.prepend(detail);
    }
    target.hidden = false;
  }
}

function renderScope(scope, escape) {
  if (!scope) return '';
  const { assetId, asset, lesson, returnHref } = scope;
  const label = asset ? asset.model + ' · ' + asset.id : '链接指定的设备';
  const state = asset?.status === 'maintenance' ? '设备维护中，暂不可预约。' :
    asset?.status === 'available' ? '' : '当前无法预约这台设备。';
  return `<div class="lab-booking-scope" data-lab-booking-scope>
    <div>${lesson ? `<strong>${escape(lesson.title)}</strong>` : ''}
      ${assetId ? `<p data-lab-booking-target><span>${escape(label)}</span>${state ? ` <span>${escape(state)}</span>` : ''}</p>` : ''}</div>
    <div class="lab-booking-scope-actions">
      ${returnHref ? `<a class="btn" href="${escape(returnHref)}">返回关卡实操</a>` : ''}
      ${assetId ? '<button type="button" class="btn" data-lab-booking-show-all>查看所有设备</button>' : ''}
    </div>
  </div>`;
}

function recordHref(ctx, target) {
  const query = new URLSearchParams(ctx.params);
  if (target) query.set('record', target);
  else query.delete('record');
  return '#/lab' + (query.size ? '?' + query : '');
}

function selectedRecord(ctx) {
  const ids = ctx.user && ctx.params?.getAll('record');
  if (!ids?.length) return undefined;
  if (ids.length !== 1) return null;
  return ids[0] === 'all' || ctx.data.lab?.bookings?.some(item => item.id === ids[0]) ? ids[0] : null;
}

function renderPracticeAccess(ctx) {
  if (!ctx.user) return '';
  const { escape: e, data } = ctx;
  const { bookings = [], loans = [] } = data.lab || {};
  const now = Date.now();
  const openLoans = loans.filter(item => !item.returnedAt && item.status !== 'returned');
  const active = bookings.filter(item => item.status === 'checked_in').sort((a, b) => a.end.localeCompare(b.end))[0];
  const loanBooking = bookings.find(booking => openLoans.some(loan => loan.bookingId === booking.id));
  const next = bookings.filter(item => item.status === 'booked' && Date.parse(item.end) > now)
    .sort(slotSort)[0];
  const current = active || loanBooking || next;
  const pendingCards = current ? openLoans.filter(loan => loan.bookingId === current.id).length : 0;
  const title = active ? (Date.parse(active.end) <= now ? '预约已结束，待签退' : '正在实训') :
    loanBooking ? `待归还 ${pendingCards} 张内存卡` : '下一次预约';
  const action = active ? '查看本次实训' : loanBooking ? '查看归还记录' : '查看下一次预约';
  const asset = current && data.catalog.devices?.find(item => item.id === current.deviceId);
  const date = current && Date.parse(current.start);
  const schedule = current && Number.isFinite(date) && Number.isFinite(Date.parse(current.end))
    ? beijingDate.format(date) + ' ' + timeRange(current) : '';
  const label = current && [current.checkinModel || asset?.model, current.deviceId, schedule].filter(Boolean).join(' · ');
  return `<nav class="lab-practice-access" aria-label="我的实训">
    ${current ? `<div><strong>${title}</strong><p>${e(label)}</p>
      ${active && pendingCards ? `<p>待归还 ${pendingCards} 张内存卡</p>` : ''}</div>` : ''}
    <div class="lab-practice-links">
      ${current ? `<a class="btn btn-primary" data-lab-practice-current href="${e(recordHref(ctx, current.id))}">${action}</a>` : ''}
      <a class="btn" data-lab-practice-all href="${e(recordHref(ctx, 'all'))}">我的实训记录</a>
    </div></nav>`;
}

export function renderLabBooking(ctx) {
  const record = selectedRecord(ctx);
  if (record !== undefined) {
    return `<section class="card lab-booking lab-practice-mode" id="lab-direct-booking" aria-label="实训记录导航">
      <a class="btn" href="${ctx.escape(recordHref(ctx))}">返回预约时段</a>
      ${record === null ? '<p role="status">当前账户没有这条实训记录。</p>' : ''}
    </section>`;
  }
  const devices = devicesFor(ctx);
  const models = [...new Set(devices.map(device => device.model))];
  const option = (key, name) => selectOption(key, name, ctx.escape);
  const query = ctx.params?.toString();
  const next = '#/lab' + (query ? '?' + query : '');
  const account = '#/account?' + new URLSearchParams({ next });
  const gate = !ctx.user
    ? `<p>登录后即可选择时段并预约。</p><a class="btn" href="${ctx.escape(account)}">${ctx.data.access?.testAvailable ? '进入测试账号' : '登录平台'}</a>`
    : !canBook(ctx)
      ? '<p>开始设备与电池安全培训后可预约。</p><a class="btn" href="#/training?track=foundations&amp;lesson=safety">开始安全培训</a>'
      : '';
  return `<section class="card lab-booking" id="lab-direct-booking" aria-labelledby="lab-booking-title">
    <header class="lab-booking-head">
      <h2 id="lab-booking-title" tabindex="-1">预约设备</h2>
    </header>
    ${renderScope(bookingScope(ctx), ctx.escape)}
    ${renderPracticeAccess(ctx)}
    ${gate ? `<div class="lab-booking-gate">${gate}</div>` : ''}
    <form data-lab-booking-form>
      <fieldset class="lab-booking-controls" data-lab-booking-controls>
        <legend class="lab-booking-visually-hidden">筛选预约设备与日期</legend>
        <label class="field">机型<select name="model">${option('', '全部机型')}${models.map(model => option(model, model)).join('')}</select></label>
        <label class="field">设备编号<select name="device">${option('', '全部设备')}${devices.map(device => option(device.id, device.id)).join('')}</select></label>
        <label class="field lab-booking-day">预约日期<input type="date" name="date" required disabled aria-describedby="lab-booking-date-help"></label>
      </fieldset>
      <div class="lab-booking-calendar">
        <p id="lab-booking-date-help" class="muted">北京时间 <span data-lab-booking-limit></span></p>
        <div>
          <button type="button" class="btn" data-lab-booking-step="-1" aria-label="查看前一天的时段" disabled>前一天</button>
          <button type="button" class="btn" data-lab-booking-step="1" aria-label="查看后一天的时段" disabled>后一天</button>
        </div>
      </div>
      <div class="lab-booking-results">
        <div class="lab-booking-results-head">
          <p class="muted" role="status" data-lab-booking-summary>正在查询时段…</p>
          <button class="btn" type="button" data-lab-booking-refresh>${ctx.user ? '刷新时段与预约' : '刷新时段'}</button>
        </div>
        <p class="lab-booking-error" role="alert" data-lab-booking-error hidden></p>
        <fieldset class="lab-booking-slot-controls" data-lab-booking-slot-controls>
          <legend class="lab-booking-visually-hidden">选择预约时段</legend>
          <div data-lab-booking-slots aria-busy="true"></div>
        </fieldset>
      </div>
      <div class="lab-booking-confirm">
        <p aria-live="polite" data-lab-booking-choice>${canBook(ctx) ? '选择一个可预约时段' : '浏览设备开放时段'}</p>
        <button class="btn btn-primary" type="submit" disabled>确认预约</button>
      </div>
    </form>
  </section>`;
}

function slotSort(left, right) {
  return left.start.localeCompare(right.start) || left.end.localeCompare(right.end);
}

function slotState(item, own, now) {
  if (own && (own.slotBlocked || item.reason === 'blocked')) return ['blocked', '我的预约 · 暂停开放'];
  if (own) return ['mine', '我的预约'];
  if (item.reason === 'past' || Date.parse(item.start) <= now) return ['past', '已过期'];
  if (item.available) return ['available', '可预约'];
  if (item.reason === 'blocked') return ['blocked', '已停用'];
  if (item.reason === 'occupied') return ['occupied', '已占用'];
  if (item.reason === 'own_conflict') return ['conflict', '与我的预约冲突'];
  return ['closed', '不可预约'];
}

function timeRange(item) {
  const end = beijingClock.format(Date.parse(item.end));
  return beijingClock.format(Date.parse(item.start)) + '–' + (end === '00:00' ? '24:00' : end);
}

export function bindLabBooking(app, ctx) {
  const panel = app.querySelector('#lab-direct-booking');
  if (!panel) return;
  const form = panel.querySelector('[data-lab-booking-form]');
  if (!form) {
    const record = selectedRecord(ctx);
    requestAnimationFrame(() => {
      if (!panel.isConnected) return;
      const records = app.querySelector('#lab-booking-records');
      if (!records) return;
      const match = record && record !== 'all' ? [...records.querySelectorAll('[data-booking-id]')]
        .find(card => card.dataset.bookingId === record) : null;
      if (!match) {
        records.setAttribute('role', 'region');
        records.setAttribute('aria-label', '我的实训记录');
      }
      const target = match || records;
      target.dataset.labFocusedRecord = '';
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    });
    return;
  }
  const controls = panel.querySelector('[data-lab-booking-controls]');
  const slotControls = panel.querySelector('[data-lab-booking-slot-controls]');
  const date = form.elements.namedItem('date');
  const model = form.elements.namedItem('model');
  const device = form.elements.namedItem('device');
  const slots = panel.querySelector('[data-lab-booking-slots]');
  const summary = panel.querySelector('[data-lab-booking-summary]');
  const error = panel.querySelector('[data-lab-booking-error]');
  const limit = panel.querySelector('[data-lab-booking-limit]');
  const choice = panel.querySelector('[data-lab-booking-choice]');
  const refresh = panel.querySelector('[data-lab-booking-refresh]');
  const stepButtons = [...panel.querySelectorAll('[data-lab-booking-step]')];
  const submit = form.querySelector('[type=submit]');
  const devices = devicesFor(ctx);
  const byId = new Map(devices.map(item => [item.id, item]));
  const scope = bookingScope(ctx);
  const scopeBox = panel.querySelector('[data-lab-booking-scope]');
  const showAll = panel.querySelector('[data-lab-booking-show-all]');
  let pinnedAsset = scope?.assetId;
  const authorized = canBook(ctx);
  const owner = ctx.user?.id || 'guest';
  const bookings = (ctx.data.lab?.bookings || []).filter(item => item.status !== 'cancelled');
  const e = ctx.escape;
  let request;
  let result;
  let revision;
  let range;
  let rangeNotice = '';
  let serverClockDelta;
  let selected;
  let searching = false;
  let sending = false;

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  function serverTime() {
    return performance.now() + serverClockDelta;
  }

  function selectDevices(preference) {
    const narrowed = devices.filter(item => !model.value || item.model === model.value);
    device.replaceChildren(new Option('全部设备', ''), ...narrowed.map(item => new Option(item.id, item.id)));
    device.value = narrowed.some(item => item.id === preference) ? preference : '';
    device.disabled = narrowed.length === 0;
  }

  function remember() {
    if (pinnedAsset) {
      const prior = savedFilters?.owner === owner ? savedFilters : { owner, model: '', device: '' };
      savedFilters = { ...prior, day: date.value };
    } else savedFilters = { owner, day: date.value, model: model.value, device: device.value };
  }

  function unpinAsset() {
    if (!pinnedAsset) return;
    pinnedAsset = '';
    const params = new URLSearchParams(ctx.params);
    params.delete('device');
    history.replaceState(history.state, '', '#/lab' + (params.size ? '?' + params : ''));
    if (!scope.lesson) scopeBox.hidden = true;
    else {
      scopeBox.querySelector('[data-lab-booking-target]').hidden = true;
      showAll.hidden = true;
    }
  }

  function syncControls() {
    const dayReady = range && inRange(date.value, range);
    date.disabled = sending || !range;
    for (const button of stepButtons) {
      const previous = button.dataset.labBookingStep === '-1';
      button.disabled = sending || !dayReady || date.value === (previous ? range.firstDate : range.lastDate);
    }
    refresh.disabled = sending || searching;
    if (showAll) showAll.disabled = sending;
    controls.disabled = sending;
    slotControls.disabled = sending;
    submit.disabled = sending || searching || !authorized || !selected || revision === undefined;
    submit.textContent = sending ? '正在提交…' : '确认预约';
    if (selected) {
      const asset = byId.get(selected.deviceId);
      choice.textContent = (asset?.model || '设备') + ' · ' + selected.deviceId + ' · ' + date.value + ' ' + timeRange(selected);
    } else {
      choice.textContent = authorized ? '选择一个可预约时段' : '浏览设备开放时段';
    }
  }

  function renderResults() {
    selected = undefined;
    slots.setAttribute('aria-busy', String(searching));
    if (searching || !result) {
      slots.replaceChildren();
      syncControls();
      return;
    }
    const filtered = result.filter(row => {
      const asset = byId.get(row.deviceId);
      return asset && (!pinnedAsset || row.deviceId === pinnedAsset) &&
        (!model.value || asset.model === model.value) && (!device.value || row.deviceId === device.value);
    });
    if (!filtered.length && pinnedAsset) {
      slots.replaceChildren();
      summary.textContent = rangeNotice + (byId.has(pinnedAsset) ? '这台设备暂无开放时段' : '这台设备当前不可预约');
      syncControls();
      return;
    }
    if (!filtered.length) {
      summary.textContent = rangeNotice + (devices.length ? '没有匹配的开放时段' : '当前没有可开放的设备');
      slots.innerHTML = devices.length
        ? '<p class="lab-booking-empty">可切换日期或设备，再查询开放时段。</p>'
        : '<p class="lab-booking-empty">可查看按小时预约页或稍后刷新。</p>';
      syncControls();
      return;
    }

    const byDevice = new Map();
    for (const row of filtered) {
      const rows = byDevice.get(row.deviceId) || [];
      rows.push(row);
      byDevice.set(row.deviceId, rows);
    }
    const now = serverTime();
    let available = 0;
    const HTML = devices.filter(item => byDevice.has(item.id)).map(asset => {
      const entries = byDevice.get(asset.id).sort(slotSort);
      const timetable = entries.map(row => {
        const own = bookings.find(record => record.deviceId === row.deviceId && record.start < row.end && record.end > row.start);
        const [state, label] = slotState(row, own, now);
        if (state === 'available') available++;
        return `<label class="training-slot lab-booking-slot" data-state="${state}">
          <input type="radio" name="lab_slot" value="${row.index}"${authorized && !sending && state === 'available' ? '' : ' disabled'}>
          <strong>${e(timeRange(row))}</strong><span>${label}</span>
        </label>`;
      }).join('');
      return `<fieldset class="training-device lab-booking-device"><legend>${e(asset.model)} <span>${e(asset.id)}</span></legend>
        <div class="training-slot-grid lab-booking-slot-grid">${timetable}</div></fieldset>`;
    }).join('');
    summary.textContent = rangeNotice + available + ' 个可预约时段 · 共 ' + filtered.length + ' 个';
    slots.innerHTML = HTML;
    syncControls();
  }

  async function loadAvailability({ preserveError = false } = {}) {
    request?.abort();
    const active = new AbortController();
    request = active;
    const day = date.value;
    selected = undefined;
    result = undefined;
    revision = undefined;
    rangeNotice = '';
    searching = true;
    if (!preserveError) showError('');
    summary.textContent = '正在查询时段…';
    renderResults();
    try {
      const endpoint = '/api/lab/availability';
      const options = { signal: active.signal };
      let payload;
      try {
        payload = await ctx.api(day ? endpoint + '?' + new URLSearchParams({ date: day }) : endpoint, options);
      } catch (failure) {
        if (!day || active.signal.aborted || !panel.isConnected ||
            failure.status !== 400 || failure.message !== '日期超出可预约范围') throw failure;
        payload = await ctx.api(endpoint, options);
      }
      if (request !== active || !panel.isConnected) return;
      const bookingWindow = payload.bookingWindow;
      const serverNow = Date.parse(payload.serverNow);
      if (!Array.isArray(payload.items) || !Number.isSafeInteger(payload.scheduleRevision) || payload.scheduleRevision < 0 ||
          !validDay(bookingWindow?.firstDate) || !validDay(bookingWindow?.lastDate) ||
          !inRange(payload.date, bookingWindow) || !Number.isFinite(serverNow)) {
        throw new Error('暂时无法同步当前排班，请刷新时段。');
      }
      range = bookingWindow;
      date.min = range.firstDate;
      date.max = range.lastDate;
      date.value = payload.date;
      limit.textContent = '· 可约至 ' + range.lastDate;
      serverClockDelta = serverNow - performance.now();
      if (day && day !== payload.date) rangeNotice = '预约日期范围已更新，已切换至 ' + payload.date + '。';
      remember();
      result = payload.items.map((row, index) => ({ ...row, index })).filter(row =>
        typeof row.start === 'string' && typeof row.end === 'string' &&
        Number.isFinite(Date.parse(row.start)) && Number.isFinite(Date.parse(row.end)));
      revision = payload.scheduleRevision;
    } catch (failure) {
      if (active.signal.aborted || request !== active || !panel.isConnected) return;
      summary.textContent = '时段读取失败';
      if (!preserveError || !error.textContent) showError(failure.message);
    } finally {
      if (request === active && panel.isConnected) {
        searching = false;
        renderResults();
      }
    }
  }

  const prior = savedFilters?.owner === owner ? savedFilters : null;
  if (validDay(prior?.day)) date.value = prior.day;
  if (pinnedAsset) {
    const asset = byId.get(pinnedAsset);
    const preferredModel = scope.asset?.model;
    if ([...model.options].some(item => item.value === preferredModel)) model.value = preferredModel;
    selectDevices(asset?.id);
    if (!asset) {
      const unavailable = new Option(scope.asset ? scope.asset.id + '（暂不可约）' : '指定设备（暂不可约）', pinnedAsset);
      unavailable.disabled = true;
      device.add(unavailable);
      device.value = pinnedAsset;
    }
  } else {
    if (prior && [...model.options].some(item => item.value === prior.model)) model.value = prior.model;
    selectDevices(prior?.device);
  }
  showAll?.addEventListener('click', () => {
    unpinAsset();
    model.value = '';
    selectDevices('');
    remember();
    showError('');
    renderResults();
    model.focus();
  });
  for (const button of app.querySelectorAll('[data-lab-find-alternatives]')) {
    button.addEventListener('click', () => {
      if (pinnedAsset && authorized) showAll?.click();
      else if (authorized && !model.disabled) model.focus();
      else panel.querySelector('h2').focus();
      if (!sending) void loadAvailability();
    });
  }
  form.addEventListener('change', event => {
    if (event.target === date) {
      void loadAvailability();
      return;
    }
    if (event.target === model || event.target === device) {
      const wasPinned = Boolean(pinnedAsset);
      const changedModel = event.target === model;
      unpinAsset();
      if (wasPinned || changedModel) selectDevices(device.value);
      remember();
      showError('');
      renderResults();
      return;
    }
    if (event.target.name !== 'lab_slot') return;
    const index = Number(event.target.value);
    selected = result?.find(item => item.index === index && item.available);
    showError('');
    syncControls();
  });
  for (const button of stepButtons) {
    button.addEventListener('click', () => {
      if (!range || !inRange(date.value, range)) return;
      const next = advance(date.value, Number(button.dataset.labBookingStep));
      if (!inRange(next, range)) return;
      date.value = next;
      void loadAvailability();
    });
  }
  refresh.addEventListener('click', async () => {
    if (!ctx.user) return loadAvailability();
    refresh.disabled = true;
    try {
      await ctx.reload();
      app.querySelector('[data-lab-booking-refresh]')?.focus({ preventScroll: true });
    } catch (failure) {
      if (panel.isConnected) showError(failure.message || '预约状态暂时无法刷新，请稍后重试。');
    } finally {
      if (panel.isConnected) syncControls();
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || searching || !authorized || !selected || revision === undefined) return;
    const { deviceId, start } = selected;
    if (Date.parse(start) <= serverTime()) {
      showError('该时段已开始，请重新选择。');
      await loadAvailability({ preserveError: true });
      return;
    }
    const body = { deviceId, start, scheduleRevision: revision };
    sending = true;
    showError('');
    syncControls();
    let created;
    try {
      created = await ctx.api('/api/lab/book', { method: 'POST', body });
    } catch (failure) {
      if (!panel.isConnected) return;
      sending = false;
      showError(failure.message);
      await loadAvailability({ preserveError: true });
      return;
    }
    ctx.notice('预约成功。');
    if (!panel.isConnected) return;
    try {
      await ctx.reload();
      const record = [...app.querySelectorAll('[data-booking-id]')].find(item => item.dataset.bookingId === created.id);
      if (record) {
        record.tabIndex = -1;
        record.focus({ preventScroll: true });
        record.scrollIntoView({ block: 'nearest' });
      }
    } catch {
      if (!panel.isConnected) return;
      sending = false;
      showError('预约已提交。刷新页面后可在实训记录查看。');
      await loadAvailability({ preserveError: true });
    }
  });
  void loadAvailability();
}

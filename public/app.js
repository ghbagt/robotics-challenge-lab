import { renderTraining, bindTraining, releaseLessonClock } from './training.js';
import { renderCommunity, bindCommunity } from './community.js';
import { renderField, bindField } from './field.js';
import { renderKitReleases, bindKitReleases } from './kit-releases.js';
import { recentLearning, resumeCheckpoint } from './learning-progress.js';
import { renderTeamPrep, bindTeamPrep } from './team-prep.js';
import { renderReviewInbox, bindReviewInbox } from './review-inbox.js';
import { noticeCorrectionDate, noticePublicationDate } from './notice-date.js';
import { renderExams, bindExams } from './exams.js';
import { renderCoinExchange, bindCoinExchange } from './learning-coins.js';

const app = document.querySelector('#app');
const nav = document.querySelector('#site-nav');
const navToggle = document.querySelector('.nav-toggle');
const notices = document.querySelector('#notifications');
const pages = {
  home: '首页', training: '学习通关', lab: '实训记录', resources: '资料库', exams: '考试',
  community: '竞赛社区', awards: '竞赛成果', account: '个人中心', wallet: '学习币', exchanges: '学习币兑换', admin: '管理后台', field: '真机复测', 'kits-admin': '源码发布', 'team-prep': '队伍备赛'
};
const bookingPath = '/booking/';
const bookingReturnPaths = new Set([bookingPath, '/booking/manager.html', '/booking/super_manager.html']);
let current;
let bootstrap;
let bootstrapRead;
let epoch = 0;
let toast;

const escapeTable = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escape(value) { return String(value ?? '').replace(/[&<>"']/g, (character) => escapeTable[character]); }
function href(view, params) {
  const query = params ? new URLSearchParams(params).toString() : '';
  return '#/' + view + (query ? '?' + query : '');
}
function navigate(view, params) {
  const target = href(view, params);
  if (location.hash === target) void render();
  else location.hash = target;
}
function getLocation() {
  const [route, query] = location.hash.slice(2).split('?');
  return { view: Object.hasOwn(pages, route) ? route : 'home', params: new URLSearchParams(query) };
}
async function api(path, options = {}) {
  const { body, ...rest } = options;
  const headers = new Headers(rest.headers);
  const request = { ...rest, headers, credentials: 'same-origin' };
  if (body !== undefined) {
    const literal = body instanceof Blob || body instanceof FormData || typeof body === 'string';
    request.body = literal ? body : JSON.stringify(body);
    if (!literal || typeof body === 'string') {
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    }
  }
  const response = await fetch(path, request);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || '暂时无法完成请求'), { status: response.status });
  return payload;
}
function notice(message, type = 'success') {
  clearTimeout(toast);
  notices.textContent = message;
  notices.dataset.kind = type;
  toast = setTimeout(() => { notices.textContent = ''; }, 4600);
}
function openAccount() {
  const { view, params } = getLocation();
  navigate('account', view === 'account' ? undefined : { next: href(view, params) });
}
function requireUser() {
  if (bootstrap?.user) return true;
  openAccount();
  return false;
}
function returnAfterSignIn(member) {
  const { view, params } = getLocation();
  if (view === 'admin' && ['admin', 'teacher'].includes(member.role)) return;
  if (view !== 'account') {
    navigate(['admin', 'teacher'].includes(member.role) ? 'admin' : 'account');
    return;
  }
  let bookingReturn;
  try {
    bookingReturn = sessionStorage.getItem('booking-return');
    sessionStorage.removeItem('booking-return');
  } catch {}
  if (bookingReturnPaths.has(bookingReturn)) {
    location.assign(bookingReturn);
    return;
  }
  const next = params.get('next');
  const [target, query] = next?.startsWith('#/') ? next.slice(2).split('?') : [];
  if (target !== 'account' && Object.hasOwn(pages, target) && (!['admin','field'].includes(target) || ['admin','teacher'].includes(member.role))) {
    navigate(target, query ? new URLSearchParams(query) : undefined);
  } else if (['admin', 'teacher'].includes(member.role)) navigate('admin');
  else navigate('account');
}
async function startTestSession(role) {
  const result = await api('/api/auth/test', { method: 'POST', body: { role } });
  if (!result.user) throw new Error('测试身份创建失败');
  await reload();
  returnAfterSignIn(result.user);
  notice(role === 'student' ? '已进入测试学生账号' : '已进入测试教学账号');
}
function updateNav(view) {
  const member = bootstrap?.user;
  const testMode = bootstrap?.access?.testAvailable;
  const navLink = (id, label = pages[id], className = '') =>
    `<a href="${href(id)}" class="${className}" ${view === id ? 'aria-current="page"' : ''}>${escape(label)}</a>`;
  nav.innerHTML = `<div class="nav-items">${navLink('home')}${navLink('training')}${navLink('exams')}<a href="${bookingPath}">设备预约</a>${navLink('resources')}${navLink('community')}${navLink('awards')}</div>
    <div class="nav-account">${['admin', 'teacher'].includes(member?.role) || testMode ? navLink('admin', member?.role === 'teacher' ? '验收' : '后台') : ''}
    ${member ? navLink('account', '个人中心', 'identity-link') : navLink('account', testMode ? '进入测试' : '校邮登录', 'btn btn-primary nav-login')}</div>`;
}

const homeTracks = [
  { id: 'rookie-to-race', name: '零基础入门', className: 'foundation', text: '从第一段程序到实机操作，完成设备安全与基础验收。' },
  { id: 'minipi', name: '机型进阶', className: 'robotics', text: '以小派人形机器人为起点，学习通信、控制与强化学习。' },
  { id: 'raicom', name: '赛道专项', className: 'contests', text: '跟着真题练习场景任务，整理现场记录并提交竞赛验收。' }
];
const labServices = [
  { url: bookingPath, icon: 'calendar', name: '设备预约', text: '查看机器人网格并选择整点时段' },
  { url: '#/lab', icon: 'check', name: '线下实训', text: '按机型和编号预约，登记签到、借还和报修' },
  { url: '#/resources', icon: 'archive', name: '资料下载', text: '查找机型手册、镜像和配套资料' },
  { url: '#/community', icon: 'community', name: '竞赛交流', text: '向前辈请教、组队和交流经验' }
];

function emblem(name) {
  return `<span aria-hidden="true" class="service-symbol symbol-${name}"><i></i></span>`;
}

function homeTrackCards(tracks) {
  return homeTracks.map((item) => {
    const track = tracks.find((entry) => entry.id === item.id);
    if (!track) return '';
    return `<a class="home-track home-track-${item.className}" href="${href('training', { track: track.id })}">
      <div class="home-track-top">${emblem(item.className)}<span class="pill">${track.lessons.length} 个关卡</span></div>
      <h3>${item.name}</h3><p>${item.text}</p><span class="home-track-link">${escape(track.title)} <span aria-hidden="true">→</span></span></a>`;
  }).join('');
}

function awardSources(entry) {
  const link = (url, label) => /^https:\/\//i.test(url || '')
    ? `<a class="award-source" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${label} <span aria-hidden="true">↗</span></a>` : '';
  const report = link(entry.sourceUrl, '查看赛事报道');
  const organizer = link(entry.organizerUrl, '查看组委会获奖公示');
  const note = entry.source ? `<small class="award-source">${escape(entry.source)}</small>` : '';
  const scope = organizer && entry.organizerScope ? `<small class="award-source">${escape(entry.organizerScope)}</small>` : '';
  return report || organizer || note ? `<div class="award-evidence">
      ${report || organizer ? `<div class="award-sources">${report}${organizer}</div>` : ''}${note}${scope}</div>` : '';
}

function awardPhoto(photo) {
  if (!photo || !/^\/assets\/[a-z0-9-]+\.(?:jpe?g|png|webp)$/i.test(photo.src || '')) return '';
  return `<figure class="award-figure"><img src="${escape(photo.src)}" alt="${escape(photo.alt)}" width="${escape(photo.width)}" height="${escape(photo.height)}" loading="lazy">
    <figcaption>供图 · ${escape(photo.credit)}</figcaption></figure>`;
}

function awardsMarkup(list, tracks, featured = false) {
  if (!list.length) return '<p class="empty">当前筛选条件下没有竞赛成果。</p>';
  const trackById = new Map(tracks.map(track => [track.id, track]));
  return `<div class="award-grid${featured ? ' award-grid-featured' : ''}">${list.map((entry, index) => {
    const track = trackById.get(entry.track);
    return `<article class="award-card${featured && index === 0 ? ' award-highlight' : ''}" data-award-id="${escape(entry.id)}">
      ${awardPhoto(entry.photo)}
      <div class="award-content">
      <div class="award-meta"><span class="award-year">${escape(entry.year || '')}</span><span class="pill">${escape(entry.level || '竞赛成果')}</span></div>
      <p class="award-competition">${escape(entry.competition || '')}</p>
      <h3>${escape(entry.title || entry.competition)}</h3>
      ${entry.team ? `<p class="award-team">${escape(Array.isArray(entry.team) ? entry.team.join('、') : entry.team)}</p>` : ''}
      <p class="award-work">${escape(entry.work || '')}</p>
      ${awardSources(entry)}
      ${track ? `<a class="award-route" href="${escape(href('training', { track: track.id }))}">查看关联课程 <span aria-hidden="true">→</span></a>` : ''}
      </div></article>`;
  }).join('')}</div>`;
}

function homeAwards(awards, tracks) {
  const spotlight = awards.find((item) => item.id === 'robocon-2021-university');
  const localCourse = awards.find(item => tracks.some(track => track.id === item.track));
  return [...new Set([spotlight, localCourse, ...awards])].filter(Boolean).slice(0, 3);
}

function learningLink(route, target) {
  return escape(href('training', { track: route.track.id, ...(target ? { lesson: target.lesson.id } : {}),
    ...(['pending', 'rejected'].includes(target?.status) ? { section: 'review' } : {}) }));
}

function latestLearning(routes) {
  return routes.find(route => resumeCheckpoint(route)) || routes[0];
}

function learningAction(target, whenStarted, whenComplete) {
  if (!target) return whenComplete;
  if (target.status === 'pending') return '查看待审核';
  if (target.status === 'rejected') return '查看补交要求';
  return whenStarted;
}

function accountRouteLinks(route) {
  const next = route.next && { lesson: route.next, status: route.nextStatus };
  const link = (target, label) => `<div><span>${label}</span><a href="${learningLink(route, target)}">${escape(target.lesson.title)}</a></div>`;
  return (route.last ? link(route.last, learningAction(route.last, '最近学习')) : '') +
    (next && next.lesson.id !== route.last?.lesson.id ? link(next, learningAction(next, '必过下一关')) : '') +
    (!next ? `<a href="${learningLink(route)}">${route.total > 0 && route.passed === route.total ? '必过已完成 · 查看路线' : '查看路线'}</a>` : '');
}

function home({ data, user }) {
  const { catalog } = data;
  const list = catalog.notices.slice(0, 4);
  const resume = user ? latestLearning(recentLearning(data)) : null;
  const target = resumeCheckpoint(resume);
  return `<div class="home">
    <section class="home-hero" aria-labelledby="home-title">
      <div class="container hero-layout">
        <div class="hero-content">
          <p class="hero-kicker">动力与机械学院实验中心</p>
          <h1 id="home-title">机器人通关实验室<span>与竞赛培训平台</span></h1>
          <p class="hero-intro">按赛道完成学习、实操与验收，在开放实验室练习真机，和队友一起备赛。</p>
          <div class="hero-actions"><a class="btn hero-cta" href="${resume ? learningLink(resume, target) : '#/training?track=rookie-to-race'}">${resume ? learningAction(target, '继续学习', '查看学习路线') : '开始零基础路线'} <span aria-hidden="true">→</span></a>
          <a class="btn hero-secondary" href="${bookingPath}">查看开放设备</a></div>
          ${resume ? `<p class="hero-resume">${escape(resume.track.title)}${target ? ' · ' + escape(target.lesson.title) : resume.total > 0 && resume.passed === resume.total ? ' · 必过已完成' : ''}</p>` : ''}
        </div>
        <figure class="hero-art"><img src="/assets/robot-hero.jpg" alt="实验室中的双足人形机器人" width="1080" height="1440" fetchpriority="high"><figcaption>实验中心 · 人形机器人实训</figcaption></figure>
      </div>
    </section>
    <div class="container home-content">
      <dl class="home-metrics" aria-label="平台概况">
        <div><dt>学习路线</dt><dd>${catalog.tracks.length}</dd></div>
        <div><dt>培训关卡</dt><dd>${catalog.lessons.length}</dd></div>
        <div><dt>源文件已编目</dt><dd>${Number(data.materialCount || 0).toLocaleString('zh-CN')}</dd></div>
        <div><dt>竞赛成果</dt><dd>${catalog.awards.length}</dd></div>
      </dl>
      <section class="home-section" aria-labelledby="path-heading">
        <div class="home-section-head"><div><h2 id="path-heading">选择学习路线</h2><p>从通用知识起步，或直接按机型和竞赛任务展开。</p></div><a href="#/training">全部路线 <span aria-hidden="true">→</span></a></div>
        <div class="home-track-grid">${homeTrackCards(catalog.tracks)}</div>
      </section>
      <section class="home-section" aria-labelledby="awards-heading">
        <div class="home-section-head"><div><h2 id="awards-heading">竞赛成果与代表作品</h2><p>查阅历届获奖队伍、赛道和参赛项目。</p></div><a href="#/awards">查看历届成果 <span aria-hidden="true">→</span></a></div>
        ${awardsMarkup(homeAwards(catalog.awards, catalog.tracks), catalog.tracks, true)}
      </section>
      <div class="home-section home-workspace">
        <section aria-labelledby="service-heading"><div class="home-section-head"><h2 id="service-heading">开放实验室</h2></div><div class="home-service-list">${labServices.map((item) =>
          `<a href="${item.url}">${emblem(item.icon)}<span><strong>${item.name}</strong><small>${item.text}</small></span><b aria-hidden="true">↗</b></a>`).join('')}</div></section>
        <section aria-labelledby="ann-heading"><div class="home-section-head"><h2 id="ann-heading">实验室通知</h2>
          <a href="${href('community', { tab: 'notices' })}">全部通知 <span aria-hidden="true">→</span></a></div>
          <div class="home-notice-list">${list.map(item => {
            const published = noticePublicationDate(item);
            const corrected = noticeCorrectionDate(item, true);
            const target = href('community', { tab: 'notices', notice: item.id, ...(item.revision ? { revision: item.revision } : {}) });
            return `<article><h3><a href="${escape(target)}">${escape(item.title)}</a></h3><p>${escape(item.body || item.content || item.description)}</p>
              ${published ? `<time datetime="${escape(published.value)}">${escape(published.label)}</time>` : ''}
              ${corrected ? `<time datetime="${escape(corrected.value)}">更正于 ${escape(corrected.label)}</time>` : ''}</article>`;
          }).join('') || '<article><p>暂无已发布通知。</p></article>'}</div>
        </section>
      </div>
    </div>
  </div>`;
}

function awards({ data, params }) {
  const { awards: all, tracks } = data.catalog;
  const years = [...new Set(all.map((item) => String(item.year)).filter((item) => /^\d{4}$/.test(item)))].sort((first, second) => Number(second) - Number(first));
  const year = params.get('year');
  const selected = years.includes(year) ? year : '';
  const availableTracks = new Set(all.map(item => item.track).filter(Boolean));
  const trackChoices = tracks.filter(track => availableTracks.has(track.id));
  const trackId = trackChoices.find(track => track.id === params.get('track'))?.id || '';
  const query = (params.get('q') || '').trim().slice(0, 120);
  const words = query.toLocaleLowerCase('zh-CN').split(/\s+/u).filter(Boolean);
  const list = all.filter(item => {
    if ((selected && String(item.year) !== selected) || (trackId && item.track !== trackId)) return false;
    const searchable = [item.title, item.competition, item.track, item.team, item.work, item.level, item.source, item.organizerScope]
      .flat().filter(Boolean).join(' ').toLocaleLowerCase('zh-CN');
    return words.every(word => searchable.includes(word));
  });
  const yearHref = year => href('awards', { ...(year ? { year } : {}), ...(trackId ? { track: trackId } : {}), ...(query ? { q: query } : {}) });
  return `<div class="container page-shell"><header class="page-intro"><h1>竞赛成果</h1><p>查阅武汉大学历届机器人竞赛的获奖队伍、代表作品和公开来源。</p></header>
    <form class="card award-filter-form" id="award-filter" role="search" aria-label="查找竞赛成果">
      <input type="hidden" name="year" value="${escape(selected)}">
      <label class="field">搜索成果<input type="search" name="q" value="${escape(query)}" maxlength="120" placeholder="队伍、赛事、作品或奖项"></label>
      ${trackChoices.length ? `<label class="field">关联赛道<select name="track"><option value="">全部赛道</option>${trackChoices.map(track =>
        `<option value="${escape(track.id)}"${track.id === trackId ? ' selected' : ''}>${escape(track.title)}</option>`).join('')}</select></label>` : ''}
      <div class="award-filter-actions"><button class="btn btn-primary" type="submit">筛选成果</button>${query || trackId || selected ? '<a class="btn" href="#/awards">清除筛选</a>' : ''}</div>
    </form>
    <nav class="award-filters" aria-label="按年份筛选竞赛成果">${['', ...years].map(item => `<a href="${escape(yearHref(item))}"${item === selected ? ' aria-current="page"' : ''}>${item || '全部年份'}</a>`).join('')}</nav>
    <p class="muted award-count" role="status">${list.length} 条竞赛成果</p>${awardsMarkup(list, tracks)}</div>`;
}

function bindAwardFilters() {
  document.querySelector('#award-filter')?.addEventListener('submit', event => {
    event.preventDefault();
    const fields = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, value.trim()]).filter(([, value]) => value));
    navigate('awards', fields);
  });
}
function account({ data, user }) {
  if (!user && data.access?.testAvailable) return `<div class="container page-shell"><div class="account-layout">
    <section class="account-intro">
      <h1>本机测试模式</h1>
      <p>选择学生、教师或管理员身份，体验对应的课程、验收与管理功能。当前可免邮箱进入。</p>
    </section>
    <section class="card account-card test-access" aria-labelledby="test-access-title">
      <h2 id="test-access-title">选择测试身份</h2>
      <button class="btn btn-primary" type="button" data-test-role="student">以测试学生进入</button>
      <button class="btn" type="button" data-test-role="teacher">以测试教师进入验收</button>
      <button class="btn" type="button" data-test-role="admin">以测试管理员进入后台</button>
      <p id="account-message" role="status"></p>
    </section>
  </div></div>`;
  if (!user) return `<div class="container page-shell"><div class="account-layout">
    <section class="account-intro"><h1>校邮登录</h1><p>验证武汉大学邮箱后，可学习完整课程、预约设备、下载内部资料和加入竞赛交流。</p></section>
    <section class="card account-card">
      <form id="login-form">
        <label class="field">武大邮箱<span><input type="email" name="email" maxlength="100" placeholder="学号@whu.edu.cn" autocomplete="email" aria-describedby="login-email-help" required></span></label>
        <p class="muted" id="login-email-help">使用以 @whu.edu.cn 结尾的邮箱。第一次以学生身份登录时，请填写下方学生档案。</p>
        <label class="field">邮箱验证码<span class="code-row"><input name="code" placeholder="6 位数字" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required><button class="btn" id="send-code" type="button">获取验证码</button></span></label>
        <details id="register"><summary>学生首次使用 · 填写学生档案</summary>
          <label class="field">姓名<input name="name" maxlength="40" autocomplete="name"></label>
          <label class="field">学号<input name="studentId" maxlength="32" autocomplete="off"></label>
          <label class="field">学院<input name="college" maxlength="80" autocomplete="organization"></label>
        </details>
        <p id="account-message" role="status"></p>
        <button class="btn btn-primary" type="submit">验证并登录 <span aria-hidden="true">→</span></button>
      </form>
    </section>
  </div></div>`;
  const results = Object.values(data.progress);
  const completed = results.filter((item) => item.status === 'passed').length;
  const pending = data.pendingAssessments ?? results.filter((item) => item.status === 'pending').length;
  const seconds = results.reduce((total, item) => total + Number(item.seconds || 0), 0);
  const minutes = Math.floor(seconds / 60);
  const routes = recentLearning(data);
  const resume = latestLearning(routes);
  const target = resumeCheckpoint(resume);
  return `<div class="container page-shell"><div class="section-head"><div><h1>个人中心</h1><p class="muted">查看学习、验收和线下实训记录。</p></div><button type="button" class="btn" id="logout">${user.isTest ? '退出测试身份' : '退出登录'}</button></div>
    <div class="account-records">
      <article class="card profile-summary">
        <header class="profile-heading"><span class="profile-avatar" aria-hidden="true">${escape(Array.from(user.name || '学')[0])}</span><div><h2>${escape(user.name)}</h2><p>${escape(user.college)}${user.isTest ? ' · 本机测试账号' : escape(' · ' + user.email)}</p></div></header>
        <dl class="profile-metrics"><div><dt>已通关</dt><dd>${completed}</dd></div><div><dt>待审核</dt><dd>${pending}</dd></div><div><dt>线上学习（分钟）</dt><dd>${minutes}</dd></div><div><dt>已完成实训</dt><dd>${data.lab.bookings.filter((item) => item.status === 'completed').length}</dd></div></dl>
        <nav class="account-actions" aria-label="我的实验室服务"><a class="btn btn-primary" href="${resume ? learningLink(resume, target) : '#/training'}">${learningAction(target, '继续通关', '查看学习路线')}</a><a class="btn" href="#/wallet">学习币</a><a class="btn" href="#/lab">实训记录</a>${['admin','teacher'].includes(user.role) || data.access?.testAvailable ? '<a class="btn" href="#/admin">验收与管理</a>' : ''}</nav>
        ${user.role === 'student' ? renderReviewInbox() : ''}
        ${routes.length ? `<section class="profile-routes" aria-labelledby="profile-routes-heading"><h3 id="profile-routes-heading">学习路线</h3><ul>${routes.map(route => `<li data-account-track="${escape(route.track.id)}">
          <div><strong>${escape(route.track.title)}</strong>${route.total ? `<span>必过关卡 ${route.passed} / ${route.total}</span>` : ''}</div>
          ${route.total ? `<progress max="${route.total}" value="${route.passed}" aria-label="${escape(route.track.title)}通关进度"></progress>` : ''}
          <div class="profile-route-links">${accountRouteLinks(route)}</div></li>`).join('')}</ul></section>` : ''}
      </article>
      <form class="card account-card" id="profile-form"><h2>${user.role === 'student' ? '学生档案' : '个人档案'}</h2>
        <label class="field">学号<input value="${escape(user.studentId)}" readonly></label>
        <label class="field">姓名<input name="name" value="${escape(user.name)}" maxlength="40" required></label>
        <label class="field">学院<input name="college" value="${escape(user.college)}" maxlength="80" required></label>
        <button class="btn" type="submit">保存档案</button>
      </form></div></div>`;
}
function bindAccount() {
  const testButtons = Array.from(app.querySelectorAll('[data-test-role]'));
  for (const button of testButtons) {
    button.addEventListener('click', async () => {
      const message = app.querySelector('#account-message');
      message.textContent = '';
      testButtons.forEach((item) => { item.disabled = true; });
      try {
        await startTestSession(button.dataset.testRole);
      } catch (error) {
        message.textContent = error.message;
      } finally {
        testButtons.forEach((item) => { item.disabled = false; });
      }
    });
  }
  const form = document.querySelector('#login-form');
  if (form) {
    const message = document.querySelector('#account-message');
    const details = document.querySelector('#register');
    const send = document.querySelector('#send-code');
    const email = form.elements.email;
    const code = form.elements.code;
    const waiting = new Map();
    let sending = false;
    let ticker;
    const normalizedEmail = () => email.value.trim().toLowerCase();
    function updateSend() {
      const remaining = Math.max(0, Math.ceil(((waiting.get(normalizedEmail()) || 0) - Date.now()) / 1000));
      send.disabled = sending || remaining > 0;
      send.textContent = sending ? '正在发送…' : remaining ? `${remaining} 秒后重发` : '获取验证码';
      if (!send.isConnected || (!remaining && !sending)) { clearInterval(ticker); ticker = undefined; }
    }
    email.addEventListener('input', () => {
      email.setCustomValidity('');
      code.value = '';
      message.textContent = '';
      updateSend();
      if (!ticker && send.disabled) ticker = setInterval(updateSend, 1000);
    });
    send.addEventListener('click', async () => {
      const target = normalizedEmail();
      if (target && !target.endsWith('@whu.edu.cn')) email.setCustomValidity('请使用以 @whu.edu.cn 结尾的武大邮箱');
      if (!email.reportValidity()) return;
      sending = true;
      updateSend();
      try {
        const result = await api('/api/auth/code', { method: 'POST', body: { email: target } });
        waiting.set(target, Date.now() + 60_000);
        if (normalizedEmail() === target) {
          const minutes = Math.max(1, Math.ceil((Number(result.expiresInSeconds) || 600) / 60));
          message.textContent = `验证码已发到你的武大邮箱，${minutes} 分钟内有效。`;
          code.focus();
        }
      } catch (error) {
        if (normalizedEmail() === target) message.textContent = error.message;
      } finally {
        sending = false;
        updateSend();
        if (!ticker && send.disabled) ticker = setInterval(updateSend, 1000);
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type=submit]');
      button.disabled = true;
      message.textContent = '';
      try {
        const result = await api('/api/auth/verify', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
        await reload();
        returnAfterSignIn(result.user);
        notice('邮箱核验成功');
      } catch (error) {
        if (/姓名|学号|学院/.test(error.message)) details.open = true;
        message.textContent = error.message;
      } finally { button.disabled = false; }
    });
  }
  document.querySelector('#logout')?.addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      await reload();
      navigate('home');
    } catch (error) { notice(error.message, 'error'); }
  });
  document.querySelector('#profile-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/api/auth/profile', { method: 'POST', body: Object.fromEntries(new FormData(event.currentTarget)) });
      await reload();
      notice('档案已更新');
    } catch (error) { notice(error.message, 'error'); }
  });
}

function applyAccountReviewProgress(root, user, next) {
  if (!next?.user || next.user.id !== user.id || next.user.role !== user.role || bootstrap?.user?.id !== user.id) return false;
  const template = document.createElement('template');
  template.innerHTML = account({ data: next, user: next.user });
  const updates = template.content;
  const metrics = root.querySelectorAll('.profile-metrics dd');
  updates.querySelectorAll('.profile-metrics dd').forEach((item, index) => { if (metrics[index]) metrics[index].textContent = item.textContent; });
  const primary = root.querySelector('.account-actions .btn-primary');
  const freshPrimary = updates.querySelector('.account-actions .btn-primary');
  if (primary && freshPrimary) {
    primary.href = freshPrimary.getAttribute('href');
    primary.textContent = freshPrimary.textContent;
  }
  const routes = root.querySelector('.profile-routes');
  const freshRoutes = updates.querySelector('.profile-routes');
  const focused = routes?.contains(document.activeElement) && document.activeElement;
  if (routes) {
    if (freshRoutes) routes.replaceWith(freshRoutes);
    else routes.remove();
  } else if (freshRoutes) root.querySelector('.profile-reviews')?.after(freshRoutes);
  if (focused) {
    const replacement = [...(freshRoutes?.querySelectorAll('a') || [])].find(link => link.getAttribute('href') === focused.getAttribute('href'));
    (replacement || primary)?.focus({ preventScroll: true });
  }
  const { progress, routeProgress, learningRoutes, pendingAssessments } = next;
  bootstrap = { ...bootstrap, progress, routeProgress, learningRoutes, pendingAssessments };
  return true;
}
async function reload() {
  const requested = bootstrapRead = api('/api/bootstrap');
  const next = await requested;
  if (requested !== bootstrapRead) return bootstrap;
  bootstrap = next;
  await render({ hasFreshBootstrap: true });
  return bootstrap;
}

function waitForLearningSave(saved) {
  let timeout;
  return Promise.race([saved, new Promise(resolve => { timeout = setTimeout(resolve, 1500); })])
    .finally(() => clearTimeout(timeout));
}

async function render({ hasFreshBootstrap = false } = {}) {
  const token = ++epoch;
  const { view, params } = getLocation();
  try {
    const learningSave = releaseLessonClock(view, params);
    const needsFreshState = ['home', 'account', 'awards', 'lab'].includes(view) ||
      (view === 'community' && params.get('tab') === 'notices') ||
      (view === 'training' && params.get('section') === 'review' && params.has('attempt'));
    if (!bootstrap || (needsFreshState && !hasFreshBootstrap)) {
      if (learningSave) await waitForLearningSave(learningSave);
      if (token !== epoch) return;
      const requested = bootstrapRead = api('/api/bootstrap');
      const next = await requested;
      if (token !== epoch || requested !== bootstrapRead) return;
      bootstrap = next;
    }
    if (token !== epoch) return;
    const ctx = { api, data: bootstrap, user: bootstrap.user, params, escape, notice, reload, navigate, requireUser, openAccount, startTestSession };
    if (!ctx.user) releaseLessonClock('', params);
    const communityView = ['community', 'wallet', 'admin'].includes(view);
    const trainingView = ['training', 'lab', 'resources'].includes(view);
    updateNav(view);
    document.title = `${pages[view]} · 机器人通关实验室`;
    const markup = view === 'exchanges' ? renderCoinExchange(ctx) : view === 'exams' ? renderExams(ctx) : view === 'team-prep' ? renderTeamPrep(ctx) : view === 'kits-admin' ? renderKitReleases(ctx) : view === 'field' ? renderField(ctx) : view === 'home' ? home(ctx) : view === 'account' ? account(ctx) : view === 'awards' ? awards(ctx)
      : trainingView ? renderTraining(view, ctx) : renderCommunity(view, ctx);
    app.innerHTML = markup;
    app.removeAttribute('aria-busy');
    bindTraining(trainingView ? view : '', ctx);
    if (view === 'exams') void bindExams(app, ctx);
    if (view === 'exchanges') void bindCoinExchange(app, ctx);
    if (view === 'kits-admin') void Promise.resolve(bindKitReleases(app, ctx)).catch(error => notice(error.message, 'error'));
    if (view === 'field') void Promise.resolve(bindField(app, ctx)).catch(error => notice(error.message, 'error'));
    if (view === 'team-prep') void Promise.resolve(bindTeamPrep(app, ctx)).catch(error => notice(error.message, 'error'));
    if (communityView) void Promise.resolve(bindCommunity(view, ctx)).catch((error) => notice(error.message, 'error'));
    if (view === 'awards') bindAwardFilters();
    if (view === 'account') {
      bindAccount();
      bindReviewInbox(app, ctx, next => token === epoch && applyAccountReviewProgress(app, ctx.user, next));
    }
    const route = href(view, params);
    if (current !== route) {
      current = route;
      if (!location.hash.includes('#app')) {
        app.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    }
  } catch (error) {
    app.removeAttribute('aria-busy');
    app.innerHTML = `<div class="container page-shell"><p class="empty">${escape(error.message)}</p><button class="btn" id="reload-page">重新加载</button></div>`;
    document.querySelector('#reload-page').onclick = () => void render();
  }
}
navToggle.addEventListener('click', () => {
  const expanded = navToggle.getAttribute('aria-expanded') !== 'true';
  navToggle.setAttribute('aria-expanded', String(expanded));
  nav.classList.toggle('open', expanded);
});
document.querySelector('.skip-link')?.addEventListener('click', event => {
  event.preventDefault();
  app.focus({ preventScroll: true });
  app.scrollIntoView({ block: 'start' });
});
window.addEventListener('hashchange', () => {
  if (location.hash === '#app') return;
  navToggle.setAttribute('aria-expanded', 'false');
  nav.classList.remove('open');
  void render();
});
void render();

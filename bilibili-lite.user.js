// ==UserScript==
// @name         Bilibili Lite（哔哩哔哩精简增强）
// @namespace    https://github.com/StreetCornelia/bilibili-lite
// @version      0.1.9
// @description  只保留三件事：记住倍速与扩展倍速档位、记住宽屏模式、播放器置顶（标题移到视频下方）
// @author       Dash
// @match        https://www.bilibili.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=bilibili.com
// @run-at       document-start
// @grant        none
// @license      MIT
// @homepageURL  https://github.com/StreetCornelia/bilibili-lite
// @supportURL   https://github.com/StreetCornelia/bilibili-lite/issues
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ==== 00. 配置 ====
  // 直接改这里即可，不需要脚本菜单。改完刷新页面生效。
  const CONFIG = {
    // 记住所有视频共用的倍速（在倍速菜单里选一次，之后每个视频都会还原）
    rememberRate: true,
    // 额外加入播放器倍速菜单的档位，范围 0.0625 ~ 16
    extraRates: [1.75, 2.5, 3.0],
    // 记住上次用的是「宽屏」还是「网页全屏」，下次进入视频页自动还原
    rememberPlayerMode: true,
    // 按 F 切换网页全屏；留空字符串可关闭
    webFullscreenKey: 'f',
    // 播放器置顶：把播放器放到页面最上方，标题和 UP 信息移到播放器下方
    playerOnTop: true,
    // 置顶后播放器与页面顶部的留白（px）
    playerTopMargin: 20
  };

  const STORAGE_PREFIX = 'bilibili-lite.';
  const RATE_KEY = 'rate';
  const PLAYER_MODE_KEY = 'playerMode';
  const LEGACY_WIDESCREEN_KEY = 'widescreen';
  const MIN_RATE = 0.0625;
  const MAX_RATE = 16;
  const SYNC_INTERVAL = 400;
  const MODE_RETRY_TIMEOUT = 15000;
  const MODE_RETRY_INTERVAL = 1500;

  const SELECTORS = {
    player: '#bilibili-player',
    screenContainer: '.bpx-player-container',
    playerWrap: '#playerWrap',
    upPanel: '.up-panel-container',
    danmakuBox: '#danmukuBox',
    wideButton: '.bpx-player-ctrl-wide, .bilibili-player-video-btn-widescreen, .squirtle-controller-btn-wide',
    webFullscreenButton: '.bpx-player-ctrl-web, .bilibili-player-video-web-fullscreen, .squirtle-controller-btn-web',
    speedContainer: '.bpx-player-ctrl-playbackrate, .bilibili-player-video-btn-speed, .squirtle-speed-wrap',
    speedMenu: '.bpx-player-ctrl-playbackrate-menu, .bilibili-player-video-btn-speed-menu, .squirtle-speed-select-list',
    speedItem: '.bpx-player-ctrl-playbackrate-menu-item, .bilibili-player-video-btn-speed-menu-list, .squirtle-select-item',
    speedName: '.bpx-player-ctrl-playbackrate-result, .bilibili-player-video-btn-speed-name, .squirtle-speed-select-result'
  };

  const ACTIVE_CLASSES = ['bpx-state-active', 'bilibili-player-active', 'active'];
  const SHOW_CLASSES = ['bpx-state-show', 'bilibili-player-speed-show'];
  const MODE_BUTTON_SELECTOR = SELECTORS.wideButton + ', ' + SELECTORS.webFullscreenButton;

  // ==== 01. 通用工具 ====

  function readStored(key, fallback) {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function writeStored(key, value) {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    } catch (error) {
      /* 隐私模式等场景下 localStorage 不可用，忽略即可 */
    }
  }

  function normalizeRate(value) {
    const rate = Number(value);
    if (!Number.isFinite(rate) || rate < MIN_RATE || rate > MAX_RATE) return null;
    return rate;
  }

  function sameRate(a, b) {
    return a != null && b != null && Math.abs(a - b) < 0.001;
  }

  function formatRate(rate) {
    return Math.trunc(rate) === rate ? rate + '.0x' : rate + 'x';
  }

  function parseRate(text) {
    const match = /([0-9]*\.?[0-9]+)x/.exec(text || '');
    if (!match) return null;
    return normalizeRate(match[1]);
  }

  function getPlayerRoot() {
    return document.querySelector(SELECTORS.player) || document.querySelector(SELECTORS.screenContainer);
  }

  function getVideo() {
    const root = getPlayerRoot();
    return root ? root.querySelector('video') : null;
  }

  function insertStyle() {
    const style = document.createElement('style');
    const rules = [
      '/* 倍速菜单统一改成从大到小（大的在上），忽略播放器自己的顺序和 order */',
      '.bpx-player-ctrl-playbackrate-menu {',
      '  display: flex !important;',
      '  flex-direction: column !important;',
      '  visibility: hidden;',
      '}',
      '.bpx-player-ctrl-playbackrate.bpx-state-show:not(.bpx-player-ctrl-playbackrate-unlogin-state) .bpx-player-ctrl-playbackrate-menu,',
      '.bpx-player-ctrl-playbackrate-menu[style*="block"] {',
      '  visibility: visible;',
      '}',
      '.bpx-player-ctrl-playbackrate-menu > li {',
      '  order: 0 !important;',
      '}',
      '/* 网页全屏时页面被播放器盖住，把整个右侧栏浮到播放器上面，UP 主、弹幕列表、相关推荐一起可见 */',
      'body:has(.bpx-player-container[data-screen="web"]) .right-container {',
      '  position: fixed !important;',
      '  top: 76px !important;',
      '  right: 24px !important;',
      '  left: auto !important;',
      '  width: 360px !important;',
      '  max-width: calc(100vw - 48px) !important;',
      '  max-height: calc(100vh - 100px) !important;',
      '  overflow-y: auto !important;',
      '  overflow-x: hidden !important;',
      '  z-index: 2147483000 !important;',
      '  background: var(--bg1, #fff) !important;',
      '  border-radius: 8px !important;',
      '  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.3) !important;',
      '  padding: 10px 12px !important;',
      '  box-sizing: border-box !important;',
      '}'
    ];

    if (CONFIG.playerOnTop) {
      // 纯 CSS 重排，首屏就是「播放器在上、标题和 UP 信息在下」，不需要等 JS 再挪
      const margin = Math.max(0, Number(CONFIG.playerTopMargin) || 0);
      rules.unshift(
        '.left-container:has(> #playerWrap) {',
        '  display: flex;',
        '  flex-direction: column;',
        '}',
        '.left-container:has(> #playerWrap) > * {',
        '  order: 2;',
        '}',
        '.left-container:has(> #playerWrap) > #playerWrap {',
        '  order: 0;',
        '  margin-top: ' + margin + 'px;',
        '}',
        '.left-container:has(> #playerWrap) > .video-info-container {',
        '  order: 1;',
        '  height: auto !important;',
        '  padding-top: 22px !important;',
        '}',
        // 某些布局变体里 UP 主面板是左栏直接子元素，保持在标题旁边而不是被排到评论后面
        '.left-container:has(> #playerWrap) > .up-panel-container,',
        '.left-container:has(> #playerWrap) > .up-info-container,',
        '.left-container:has(> #playerWrap) > #oldfanfollowEntry {',
        '  order: 1;',
        '}'
      );
    }

    style.textContent = rules.join('\n');

    const attach = () => {
      if (!document.head) return false;
      document.head.appendChild(style);
      return true;
    };
    if (attach()) return;

    // document-start 注入时 <head> 可能还没建好，出现的那一刻立刻挂上，赶在首屏绘制前
    const observer = new MutationObserver(() => {
      if (attach()) observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        attach();
        observer.disconnect();
      },
      { once: true }
    );
  }

  // ==== 02. 倍速：记忆 + 扩展档位 ====

  let desiredRate = normalizeRate(readStored(RATE_KEY, null));
  const boundVideos = new WeakSet();

  function updateSpeedUI(rate) {
    const current = normalizeRate(rate);
    if (current == null) return;

    const nameButton = document.querySelector(SELECTORS.speedName);
    if (nameButton) {
      const text = current === 1 ? '倍速' : formatRate(current);
      if ((nameButton.textContent || '').trim() !== text) nameButton.textContent = text;
    }

    const menu = document.querySelector(SELECTORS.speedMenu);
    if (!menu) return;

    let activeClass = 'bpx-state-active';
    if (menu.classList.contains('bilibili-player-video-btn-speed-menu')) {
      activeClass = 'bilibili-player-active';
    } else if (menu.classList.contains('squirtle-speed-select-list')) {
      activeClass = 'active';
    }

    let target = null;
    for (const item of Array.from(menu.children)) {
      const value =
        item.dataset && item.dataset.bliteRate != null
          ? Number(item.dataset.bliteRate)
          : parseRate(item.textContent);
      for (const className of ACTIVE_CLASSES) item.classList.remove(className);
      if (sameRate(value, current)) target = item;
    }
    if (target) target.classList.add(activeClass);
  }

  function closeSpeedMenu() {
    const container = document.querySelector(SELECTORS.speedContainer);
    if (!container) return;
    for (const className of SHOW_CLASSES) container.classList.remove(className);
    const menu = container.querySelector(SELECTORS.speedMenu);
    if (menu) for (const className of SHOW_CLASSES) menu.classList.remove(className);
  }

  function applyRateToVideo(video) {
    if (!CONFIG.rememberRate || desiredRate == null || !video) return;
    if (!sameRate(video.playbackRate, desiredRate)) {
      try {
        video.playbackRate = desiredRate;
      } catch (error) {
        return;
      }
    }
    updateSpeedUI(desiredRate);
  }

  function bindVideo(video) {
    if (!video || boundVideos.has(video)) return;
    boundVideos.add(video);
    const reassert = () => applyRateToVideo(video);
    video.addEventListener('loadedmetadata', reassert);
    video.addEventListener('canplay', reassert);
    video.addEventListener('play', reassert);
    video.addEventListener('seeking', reassert);
    applyRateToVideo(video);
  }

  function chooseRate(rate) {
    const video = getVideo();
    if (!video) return;
    video.playbackRate = rate;
    desiredRate = rate;
    if (CONFIG.rememberRate) writeStored(RATE_KEY, rate);
    updateSpeedUI(rate);
    closeSpeedMenu();
  }

  function baseSpeedItemClass(menu) {
    if (menu.classList.contains('bilibili-player-video-btn-speed-menu')) {
      return 'bilibili-player-video-btn-speed-menu-list';
    }
    if (menu.classList.contains('squirtle-speed-select-list')) return 'squirtle-select-item';
    return 'bpx-player-ctrl-playbackrate-menu-item';
  }

  function getItemRate(item) {
    if (item.dataset && item.dataset.bliteRate != null) return normalizeRate(item.dataset.bliteRate);
    return parseRate(item.textContent);
  }

  // 统一按从大到小排列（大的在上），扩展档位按数值插入到对应位置
  function reorderSpeedMenu(menu) {
    const current = Array.from(menu.children);
    const rateItems = current.filter(item => getItemRate(item) != null);
    rateItems.sort((a, b) => getItemRate(b) - getItemRate(a));
    const desired = rateItems.concat(current.filter(item => getItemRate(item) == null));
    if (!desired.every((item, index) => current[index] === item)) {
      for (const item of desired) menu.appendChild(item);
    }
    for (const item of menu.children) {
      if (item.style && item.style.order) item.style.removeProperty('order');
    }
  }

  function syncSpeedMenu() {
    const menu = document.querySelector(SELECTORS.speedMenu);
    if (!menu) return;

    const rates = Array.from(new Set(CONFIG.extraRates.map(Number)))
      .filter(rate => normalizeRate(rate) != null)
      .sort((a, b) => a - b);

    const nativeRates = new Set();
    const injectedItems = new Map();
    for (const item of Array.from(menu.children)) {
      const isInjected = item.dataset && item.dataset.bliteRate != null;
      const value = isInjected ? Number(item.dataset.bliteRate) : parseRate(item.textContent);
      if (value == null) continue;
      if (isInjected) injectedItems.set(value, item);
      else nativeRates.add(value);
    }

    // 清掉已经不该存在的注入项（改配置后刷新才有意义，这里同时兜底重复项）
    for (const [value, item] of injectedItems) {
      if (!rates.includes(value) || nativeRates.has(value)) item.remove();
    }

    for (const rate of rates) {
      if (nativeRates.has(rate)) continue;
      const existing = injectedItems.get(rate);
      if (existing && existing.isConnected) continue;

      const item = document.createElement('li');
      item.className = baseSpeedItemClass(menu);
      item.dataset.value = String(rate);
      item.dataset.bliteRate = String(rate);
      item.textContent = formatRate(rate);
      item.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        chooseRate(rate);
      });
      menu.appendChild(item);
    }

    reorderSpeedMenu(menu);

    // 番剧 / 视频播放器都可能在注入后再重排菜单，这里顺手同步一次激活态
    const video = getVideo();
    if (video) updateSpeedUI(video.playbackRate);
  }

  // 只有「点击倍速菜单」才算用户选择倍速；长按临时加速不会进记忆
  document.addEventListener(
    'click',
    event => {
      const target = event.target instanceof Element ? event.target.closest(SELECTORS.speedItem) : null;
      if (!target) return;
      setTimeout(() => {
        const video = getVideo();
        if (!video) return;
        const rate = normalizeRate(video.playbackRate);
        if (rate == null) return;
        desiredRate = rate;
        if (CONFIG.rememberRate) writeStored(RATE_KEY, rate);
        updateSpeedUI(rate);
      }, 200);
    },
    true
  );

  // ==== 03. 播放器模式记忆：宽屏 / 网页全屏 ====

  let modeRestoreDeadline = 0;
  let modeNextAttemptAt = 0;
  let lastModeToggleAt = 0;

  function readPlayerMode() {
    const mode = readStored(PLAYER_MODE_KEY, null);
    if (mode === 'normal' || mode === 'wide' || mode === 'web') return mode;
    // 旧版本只存了「是否宽屏」的布尔值，这里做一次兼容迁移
    const legacy = readStored(LEGACY_WIDESCREEN_KEY, null);
    if (legacy === true) return 'wide';
    if (legacy === false) return 'normal';
    return null;
  }

  function getScreenMode() {
    const container = document.querySelector(SELECTORS.screenContainer);
    const screen = container && container.getAttribute('data-screen');
    if (screen) return screen;

    if (document.body) {
      if (document.body.classList.contains('player-mode-wide')) return 'wide';
      if (document.body.classList.contains('player-mode-web')) return 'web';
      if (document.body.classList.contains('player-mode-full')) return 'full';
    }
    return 'normal';
  }

  function syncPlayerMode() {
    const screen = getScreenMode();

    if (!CONFIG.rememberPlayerMode) return;
    const remembered = readPlayerMode();
    if (remembered !== 'wide' && remembered !== 'web') return;

    const player = document.querySelector(SELECTORS.screenContainer) || document.querySelector(SELECTORS.player);
    if (!player || !getVideo()) return;

    if (!modeRestoreDeadline) modeRestoreDeadline = Date.now() + MODE_RETRY_TIMEOUT;
    if (Date.now() > modeRestoreDeadline) return;
    if (screen !== 'normal') return;

    // 用户刚点过模式按钮（或本脚本刚点过）就先别插手，避免和播放器自身的状态切换打架
    if (Date.now() - lastModeToggleAt < MODE_RETRY_INTERVAL) return;
    if (Date.now() < modeNextAttemptAt) return;

    const button = document.querySelector(
      remembered === 'web' ? SELECTORS.webFullscreenButton : SELECTORS.wideButton
    );
    if (!button) return;

    // 播放器初始化可能把模式重置回普通模式，这段时间内允许补点
    modeNextAttemptAt = Date.now() + MODE_RETRY_INTERVAL;
    button.click();
  }

  // 宽屏和网页全屏互斥，以点击后实际落到哪个模式为准记录
  document.addEventListener(
    'click',
    event => {
      const target = event.target instanceof Element ? event.target.closest(MODE_BUTTON_SELECTOR) : null;
      if (!target) return;
      lastModeToggleAt = Date.now();
      const record = attempt => {
        const mode = getScreenMode();
        if (mode === 'normal' || mode === 'wide' || mode === 'web') {
          writeStored(PLAYER_MODE_KEY, mode);
          return;
        }
        if (attempt > 0) setTimeout(() => record(attempt - 1), 400);
      };
      setTimeout(() => record(1), 350);
    },
    true
  );

  // F：切换网页全屏（覆盖站点同一按键的默认行为）
  window.addEventListener(
    'keydown',
    event => {
      const key = CONFIG.webFullscreenKey;
      if (!key || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if ((event.key || '').toLowerCase() !== key.toLowerCase()) return;

      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
      ) {
        return;
      }

      const screen = getScreenMode();
      if (screen === 'full' || screen === 'mini') return;

      const button = document.querySelector(SELECTORS.webFullscreenButton);
      if (!button) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      button.click();
    },
    true
  );

  // ==== 04. 宽屏下的 UP 主面板 ====

  // 宽屏布局会把右侧栏压到播放器下方，但 UP 主面板仍停在栏顶、被播放器盖住。
  // 用相对定位把面板视觉上移到播放器下方的空档，不动文档流，避免把弹幕列表一起推走。
  function syncWideUpPanel() {
    const panel = document.querySelector(SELECTORS.upPanel);
    if (!panel) return;

    // #playerWrap 只是左栏容器，宽屏时播放器本体（.bpx-player-container）会盖到右栏上方
    const playerArea =
      document.querySelector(SELECTORS.screenContainer) || document.querySelector(SELECTORS.playerWrap);
    if (!playerArea || getScreenMode() !== 'wide') {
      panel.style.position = '';
      panel.style.top = '';
      return;
    }

    // 已经位移过时，从当前坐标里减掉自己设的 top，还原初始位置
    const applied = parseFloat(panel.style.top) || 0;
    const panelRect = panel.getBoundingClientRect();
    const baseTop = panelRect.top - applied;
    const playerRect = playerArea.getBoundingClientRect();

    // 播放器没有横向盖住右栏（宽屏侧边布局）时不需要动
    const overlapsX =
      playerRect.right > panelRect.left + 1 && playerRect.left < panelRect.right - 1;
    if (!overlapsX || playerRect.bottom <= baseTop + 1) {
      panel.style.position = '';
      panel.style.top = '';
      return;
    }

    let targetTop = playerRect.bottom;
    const danmaku = document.querySelector(SELECTORS.danmakuBox);
    if (danmaku) {
      const danmakuRect = danmaku.getBoundingClientRect();
      // 贴着弹幕列表上沿，但不压到播放器
      targetTop = Math.max(playerRect.bottom, danmakuRect.top - panelRect.height - 10);
    }

    panel.style.position = 'relative';
    panel.style.top = Math.max(0, Math.round(targetTop - baseTop)) + 'px';
  }

  // ==== 05. 同步循环 ====

  let lastHref = location.href;

  function tick() {
    if (location.href !== lastHref) {
      lastHref = location.href;
      modeRestoreDeadline = 0;
      modeNextAttemptAt = 0;
      lastModeToggleAt = 0;
    }

    const video = getVideo();
    if (video) bindVideo(video);

    syncSpeedMenu();
    syncPlayerMode();
    syncWideUpPanel();
  }

  insertStyle();
  tick();
  setInterval(tick, SYNC_INTERVAL);
})();

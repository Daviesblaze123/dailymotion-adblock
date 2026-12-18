// ==UserScript==
// @name         Dailymotion Ad Cleaner
// @version      1.7
// @description  Hides ad slots on Dailymotion, collapses empty space, and fast-forwards video ads. Shows a small status badge.
// @match        *://*.dailymotion.com/*
// @match        *://dailymotion.com/*
// @match        *://*.dmcdn.net/*
// @match        *://imasdk.googleapis.com/*
// @match        *://*.doubleclick.net/*
// @match        *://*.googlesyndication.com/*
// @run-at       document-start
// @inject-into  auto
// ==/UserScript==

(function () {
  'use strict';

  // ---------- 0) Block ad loaders and ad requests (runs before the player loads) ----------
  const AD_HOSTS = /imasdk\.googleapis\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google|amazon-adsystem\.com|adnxs\.com|smartadserver\.com|teads\.tv|pubmatic\.com|rubiconproject\.com|criteo\.(com|net)|casalemedia\.com|openx\.net|3lift\.com|outbrain\.com|taboola\.com/i;
  let blockedCount = 0;

  try {
    // Script tags: pretend the ad script failed to load
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
    Object.defineProperty(HTMLScriptElement.prototype, 'src', {
      configurable: true,
      get() { return srcDesc.get.call(this); },
      set(v) {
        if (AD_HOSTS.test(String(v))) {
          blockedCount++;
          setTimeout(() => this.dispatchEvent(new Event('error')), 0);
          return;
        }
        srcDesc.set.call(this, v);
      }
    });
    const origSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (this instanceof HTMLScriptElement && String(name).toLowerCase() === 'src' && AD_HOSTS.test(String(value))) {
        blockedCount++;
        setTimeout(() => this.dispatchEvent(new Event('error')), 0);
        return;
      }
      return origSetAttr.call(this, name, value);
    };

    // fetch: reject ad requests
    if (window.fetch) {
      const origFetch = window.fetch;
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (AD_HOSTS.test(url)) { blockedCount++; return Promise.reject(new TypeError('Blocked')); }
        return origFetch.apply(this, arguments);
      };
    }

    // XMLHttpRequest: make ad requests fail
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__dmBlocked = AD_HOSTS.test(String(url));
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      if (this.__dmBlocked) {
        blockedCount++;
        setTimeout(() => this.dispatchEvent(new Event('error')), 0);
        return;
      }
      return origSend.apply(this, arguments);
    };
  } catch (e) { /* if the page forbids this, the fallback below still runs */ }

  // Set to false once everything works to hide the status badge
  const DEBUG = false;

  const host = location.hostname;
  const isTop = window.top === window;
  const isMainSite = /(^|\.)dailymotion\.com$/.test(host);
  const isPureAdFrame = /imasdk\.googleapis\.com|doubleclick\.net|googlesyndication\.com/.test(host);

  // ---------- Helpers: search through shadow DOM too ----------
  function deepQueryAll(selector, root = document) {
    const out = [];
    const walk = (node) => {
      if (!node) return;
      if (node.querySelectorAll) out.push(...node.querySelectorAll(selector));
      const all = node.querySelectorAll ? node.querySelectorAll('*') : [];
      for (const el of all) if (el.shadowRoot) walk(el.shadowRoot);
    };
    walk(root);
    return out;
  }

  function deepText(root = document.body) {
    let text = '';
    const walk = (node) => {
      if (!node) return;
      text += ' ' + (node.innerText || node.textContent || '');
      const all = node.querySelectorAll ? node.querySelectorAll('*') : [];
      for (const el of all) if (el.shadowRoot) walk(el.shadowRoot);
    };
    walk(root);
    return text;
  }

  // ---------- 1) Hide banner ad containers ----------
  const AD_SELECTORS = [
    '[id^="google_ads"]', '[id*="div-gpt-ad"]', 'iframe[src*="doubleclick"]',
    'iframe[src*="googlesyndication"]', 'iframe[id^="google_ads_iframe"]',
    '[class*="AdBanner"]', '[class*="adBanner"]', '[class*="ad-banner"]',
    '[class*="AdSlot"]', '[class*="ad-slot"]', '[class*="AdContainer"]',
    '[data-testid*="ad-"]', '[data-testid*="Ad_"]', '[aria-label="Advertisement"]',
    '[class*="Sponsored"]', '[class*="sponsored"]', '[class*="Outbrain"]',
    '[class*="taboola"]', '[id*="taboola"]', '.OUTBRAIN'
  ];

  if (isMainSite && isTop) {
    const style = document.createElement('style');
    style.textContent = AD_SELECTORS.join(',') +
      '{display:none!important;visibility:hidden!important;height:0!important;min-height:0!important;}' +
      '.dm-adclean-hidden{display:none!important;}';
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------- 2) Collapse empty boxes left behind ----------
  function isEmptyBox(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.querySelector('video, img:not([src*="doubleclick"]):not([src*="googlesyndication"]), a[href*="/video/"]')) return false;
    return (el.innerText || '').trim() === '';
  }

  function collapseEmpty() {
    document.querySelectorAll(AD_SELECTORS.join(',')).forEach((ad) => {
      let node = ad;
      for (let i = 0; i < 5; i++) {
        const parent = node.parentElement;
        if (!isEmptyBox(parent)) break;
        node = parent;
      }
      if (node !== ad) node.classList.add('dm-adclean-hidden');
    });
  }

  // ---------- 3) Detect and fast-forward video ads ----------
  const AD_LABEL = /\b(Ad|Anzeige|Werbung)\s*\d+\s*(of|von)\s*\d+\b/i;
  const SKIP_SELECTORS = [
    'button[class*="skip" i]', '[class*="skip" i] button',
    'button[aria-label*="Skip" i]', 'button[aria-label*="Überspringen" i]',
    '.ima-skip-button', '.videoAdUiSkipButton'
  ].join(',');

  let lastStatus = { ad: false, videos: 0, ffwd: 0 };

  function adIsShowing() {
    if (isPureAdFrame) return true;
    return AD_LABEL.test(deepText(document.body));
  }

  // Ads are short; real videos are longer. Never touch anything longer than this.
  const MAX_AD_SECONDS = 180;

  function fastForward(video) {
    try {
      const d = video.duration;
      if (!isFinite(d) || d <= 0 || d > MAX_AD_SECONDS) return false;
      // No seeking: ad players snap back when seeked, which causes a loop.
      // Just play it very fast and muted so it finishes on its own.
      if (!video.muted) video.muted = true;
      if (video.playbackRate !== 8) video.playbackRate = 8;
      if (video.paused && !video.ended) video.play().catch(() => {});
      return true;
    } catch (e) {
      return false;
    }
  }

  function handleAds() {
    const videos = deepQueryAll('video');
    const ad = adIsShowing();
    if (ad) deepQueryAll(SKIP_SELECTORS).forEach((b) => { try { b.click(); } catch (e) {} });
    let ffwd = 0;
    if (ad) {
      // While the ad label is shown, the real video isn't playing, so treat all videos as ads
      videos.forEach((v) => { if (fastForward(v)) ffwd++; });
    }
    lastStatus = { ad, videos: videos.length, ffwd };
  }

  // ---------- 4) Debug badge ----------
  let badge;
  function updateBadge() {
    if (!DEBUG || !document.body) return;
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText =
        'position:fixed;z-index:2147483647;left:4px;top:' + (isTop ? '110px' : '4px') +
        ';background:rgba(0,0,0,.8);color:#7CFC00;font:11px/1.3 monospace;' +
        'padding:3px 6px;border-radius:4px;pointer-events:none;';
      document.body.appendChild(badge);
    }
    badge.textContent =
      'v1.7 ' + (isTop ? 'top' : 'frame') + ' ' + host.replace('www.', '') +
      ' | ad:' + (lastStatus.ad ? 'YES' : 'no') +
      ' | videos:' + lastStatus.videos +
      ' | ffwd:' + lastStatus.ffwd + ' | blocked:' + blockedCount;
  }

  // ---------- Run ----------
  function tick() {
    try {
      if (isMainSite && isTop) collapseEmpty();
      handleAds();
      updateBadge();
    } catch (e) {
      if (badge) badge.textContent = 'v1.7 error: ' + e.message;
    }
  }

  const start = () => {
    setInterval(tick, 400);
    tick();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

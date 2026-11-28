/*
 * 小栗子 · 原生适配桥
 * 返回键、剪贴板、SAF 文件保存、异常拦截、PWA 注册。
 * 依赖 www/vendor/capacitor-plugins.js（由 npm run build:plugins 生成）。
 */
(function () {
  'use strict';

  const Cap = window.Capacitor;
  const isNative = !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());

  async function getPlugins() {
    if (window.XLCapacitor) return window.XLCapacitor;
    if (typeof window.XLInitCapacitorPlugins === 'function') {
      try {
        const p = await window.XLInitCapacitorPlugins();
        if (p) return p;
      } catch (e) { /* fallthrough */ }
    }
    return window.XLCapacitor || (Cap && Cap.Plugins) || {};
  }

  function toBase64(text) {
    const bytes = new TextEncoder().encode(String(text == null ? '' : text));
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  async function copyText(text) {
    const value = String(text == null ? '' : text);
    try {
      const plugins = await getPlugins();
      if (plugins.Clipboard && typeof plugins.Clipboard.write === 'function') {
        await plugins.Clipboard.write({ string: value });
        return true;
      }
    } catch (e) { /* fallthrough */ }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (e) { /* fallthrough */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return true;
    } catch (e) {
      return false;
    }
  }

  async function saveTextFile(options) {
    const plugins = await getPlugins();
    const plugin = plugins.DocumentSaver;
    if (!plugin || typeof plugin.saveTextFile !== 'function') return null;
    const opts = options || {};
    const result = await plugin.saveTextFile({
      fileName: opts.fileName || 'xiaolizi.txt',
      mimeType: opts.mimeType || 'text/plain',
      text: toBase64(opts.text)
    });
    if(result && result.cancelled) return false;
    return result || null;
  }

  window.XLPlatform = {
    isNative,
    copyText,
    saveTextFile,
    get pluginsReady() { return !!window.XLCapacitor; }
  };

  /* ---------- 异常拦截：避免白屏 ---------- */
  let lastErrorToast = 0;
  function reportAppError(err) {
    try { console.error('[app] uncaught', err); } catch (e) {}
    const now = Date.now();
    if (now - lastErrorToast > 3000 && typeof window.toast === 'function') {
      lastErrorToast = now;
      window.toast('操作异常，请重试');
    }
  }
  window.addEventListener('error', e => reportAppError(e.error || e.message));
  window.addEventListener('unhandledrejection', e => reportAppError(e.reason));

  /* ---------- 返回键 / 退出 ---------- */
  function anySheetOpen() {
    const ids = ['detailSheet', 'editSheet', 'importSheet', 'moveSheet',
      'levelSheet', 'tagSheet', 'encSheet', 'settingsSheet', 'lockScreen'];
    return ids.some(id => {
      const el = document.getElementById(id);
      return !!(el && el.classList.contains('open') && el.style.display !== 'none');
    });
  }

  function handleBack() {
    if (anySheetOpen()) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      return true;
    }
    const app = document.querySelector('.app');
    if (app && app.classList.contains('multi-mode')) {
      const exitBtn = document.getElementById('mbExit');
      if (exitBtn) { exitBtn.click(); return true; }
    }
    const activeTab = document.querySelector('.tab.active');
    if (activeTab && activeTab.dataset.tab !== 'accounts') {
      const accountsTab = document.querySelector('.tab[data-tab="accounts"]');
      if (accountsTab) { accountsTab.click(); return true; }
    }
    if (window.scrollY > 8) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return true;
    }
    return false;
  }

  let lastBack = 0;
  async function initBackButton(attempt) {
    if (!isNative) return;
    const plugins = await getPlugins();
    if (!plugins.App) {
      if ((attempt || 0) < 10) setTimeout(() => initBackButton((attempt || 0) + 1), 500);
      return;
    }
    try {
      plugins.App.addListener('backButton', () => {
        if (handleBack()) return;
        const now = Date.now();
        if (now - lastBack < 2000) {
          plugins.App.exitApp();
        } else {
          lastBack = now;
          if (typeof window.toast === 'function') window.toast('再按一次退出');
        }
      });
    } catch (e) {
      console.warn('[app] backButton listener failed', e);
    }
  }
  initBackButton(0);

  /* ---------- 设置/锁屏预留按钮 ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    const settingsClose = document.getElementById('settingsClose');
    if (settingsClose && window.XLSecurity && window.XLSecurity.settings) {
      settingsClose.addEventListener('click', () => window.XLSecurity.settings.close());
    }
    if (window.XLSecurity && window.XLSecurity.lock) {
      try { window.XLSecurity.lock.initLock(); } catch (e) {}
    }
  });

  /* ---------- PWA：仅在浏览器环境注册 ---------- */
  if (!isNative && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();

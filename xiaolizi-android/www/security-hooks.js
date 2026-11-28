/*
 * 小栗子 · 安全扩展钩子（本期不启用，仅预留接口与容器）
 * 后续迭代：主密码锁屏、加密文件存储、指纹/面容解锁、闲置锁屏、剪贴板自动清空。
 */
(function () {
  'use strict';

  const ENABLE_LOCK = false; // 后续版本改为配置开关

  const LockManager = {
    locked: false,
    enabled: ENABLE_LOCK,
    initLock() {
      // 后续：读取安全配置；若启用主密码且尚未解锁，则显示 #lockScreen
      if (!this.enabled) return;
      this.doLock();
    },
    async doUnlock(password) {
      // 后续：校验主密码 → 派生密钥 → 加载加密数据 → 隐藏锁屏
      if (!this.enabled) return true;
      return false;
    },
    doLock() {
      // 后续：清空内存密钥与敏感状态，显示锁屏
      this.locked = true;
      const el = document.getElementById('lockScreen');
      if (el) {
        el.style.display = 'flex';
        el.classList.add('open');
      }
    },
    isLocked() {
      return !!this.locked;
    }
  };

  const BiometricUnlock = {
    async isAvailable() {
      try {
        const plugins = (window.Capacitor && window.Capacitor.Plugins) || {};
        const bio = plugins.Biometric || plugins.NativeBiometric;
        return !!(bio && typeof bio.isAvailable === 'function');
      } catch (e) {
        return false;
      }
    },
    async unlock() {
      // 后续：调用生物识别插件，通过后放行主密码派生密钥
      return false;
    }
  };

  const ClipboardService = {
    clearAfterMs: 0, // 后续版本配置为 10000-30000
    async copy(text) {
      if (window.XLPlatform && typeof window.XLPlatform.copyText === 'function') {
        return !!(await window.XLPlatform.copyText(text));
      }
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch (e) {}
      return false;
    },
    scheduleClear() {
      // 后续：到期清空剪贴板（Android 后台读取受限，采用到期无条件清空）
      if (!this.clearAfterMs || this.clearAfterMs <= 0) return;
      setTimeout(() => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText('');
          }
        } catch (e) {}
      }, this.clearAfterMs);
    }
  };

  const Settings = {
    open() {
      const el = document.getElementById('settingsSheet');
      if (!el) return;
      el.style.display = 'flex';
      el.classList.add('open');
    },
    close() {
      const el = document.getElementById('settingsSheet');
      if (!el) return;
      el.classList.remove('open');
      el.style.display = 'none';
    }
  };

  window.XLSecurity = {
    lock: LockManager,
    biometric: BiometricUnlock,
    clipboard: ClipboardService,
    settings: Settings
  };
})();

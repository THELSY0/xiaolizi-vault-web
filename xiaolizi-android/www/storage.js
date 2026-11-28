/*
 * 小栗子 · 存储抽象层
 * 业务代码只允许通过 appLoad() / appSave() 读写数据。
 * MVP 底层为 localStorage；未来可 setStorageDriver(FilesystemDriver) 无缝切换。
 */
(function () {
  'use strict';

  const VAULT_KEY = 'xiaolizi.vault.v1';

  /** 存储驱动接口：read(key) → string|null；write(key, value)；remove(key) */
  const LocalStorageDriver = {
    name: 'localstorage',
    async read(key) {
      return window.localStorage.getItem(key);
    },
    async write(key, value) {
      window.localStorage.setItem(key, value);
    },
    async remove(key) {
      window.localStorage.removeItem(key);
    }
  };

  let activeDriver = LocalStorageDriver;
  let writeChain = Promise.resolve();
  let lastError = null;
  let onStorageError = null;

  function reportError(err, action) {
    lastError = err || new Error('unknown storage error');
    try { console.error('[storage] ' + action + ' failed', err); } catch (e) {}
    if (typeof onStorageError === 'function') {
      try { onStorageError(lastError, action); } catch (e) {}
    } else if (typeof window.toast === 'function') {
      window.toast(action === 'load' ? '读取本地数据失败' : '保存失败：存储空间不足');
    }
  }

  function setStorageDriver(driver) {
    if (!driver || typeof driver.read !== 'function' ||
        typeof driver.write !== 'function' || typeof driver.remove !== 'function') {
      throw new Error('invalid storage driver');
    }
    activeDriver = driver;
  }

  function getDriverName() {
    return activeDriver.name || 'unknown';
  }

  /**
   * 读取数据。返回 { accounts, meta } 或 null。
   * 当切换到文件驱动时，首次读取会自动把 localStorage 旧数据迁移过去。
   */
  async function appLoad() {
    try {
      let raw = await activeDriver.read(VAULT_KEY);
      if (!raw && activeDriver !== LocalStorageDriver) {
        const legacy = window.localStorage.getItem(VAULT_KEY);
        if (legacy) {
          raw = legacy;
          await activeDriver.write(VAULT_KEY, legacy);
        }
      }
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
      return data;
    } catch (e) {
      reportError(e, 'load');
      return null;
    }
  }

  /**
   * 保存数据（串行队列，避免快速连续操作互相覆盖）。
   * 入参固定为 { accounts, meta }。
   */
  function appSave(state) {
    let raw;
    try {
      raw = JSON.stringify(state);
    } catch (e) {
      reportError(e, 'save');
      return Promise.reject(e);
    }
    writeChain = writeChain
      .then(() => activeDriver.write(VAULT_KEY, raw))
      .catch(e => reportError(e, 'save'));
    return writeChain;
  }

  async function appClear() {
    try {
      await activeDriver.remove(VAULT_KEY);
    } catch (e) {
      reportError(e, 'save');
    }
  }

  function setStorageErrorHandler(fn) {
    onStorageError = fn;
  }

  window.XLStorage = {
    key: VAULT_KEY,
    setDriver: setStorageDriver,
    getDriverName,
    appLoad,
    appSave,
    appClear,
    setErrorHandler: setStorageErrorHandler,
    get lastError() { return lastError; }
  };

  // 供业务脚本（经典脚本作用域）直接调用
  window.appLoad = appLoad;
  window.appSave = appSave;
  window.appClear = appClear;
  window.setStorageDriver = setStorageDriver;
})();

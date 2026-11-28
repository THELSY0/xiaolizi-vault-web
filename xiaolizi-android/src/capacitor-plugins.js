/*
 * Capacitor 插件代理：延迟到原生 bridge 注入完成后再注册，
 * 避免 Android 10 等旧 WebView 上出现“注册过早 → 插件变成 Web 空实现”。
 */
window.XLInitCapacitorPlugins = async function () {
  if (window.XLCapacitor) return window.XLCapacitor;

  const cap = window.Capacitor;
  const headers = cap && cap.PluginHeaders;
  if (!cap || !Array.isArray(headers) || headers.length === 0) return null;

  const appMod = await import('@capacitor/app');
  const clipMod = await import('@capacitor/clipboard');
  const coreMod = await import('@capacitor/core');

  const DocumentSaver = coreMod.registerPlugin('DocumentSaver');
  window.XLCapacitor = {
    App: appMod.App,
    Clipboard: clipMod.Clipboard,
    DocumentSaver
  };
  return window.XLCapacitor;
};

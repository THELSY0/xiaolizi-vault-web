# 小栗子密码管理器 Android 版 · 技术规格说明书

- 文档版本：v1.0（Spec）
- 日期：2026-11-27
- 基线源码：`小栗子密码箱1.12.html`（单文件 Web 版，约 3644 行）
- 目标产物：可编译的 Capacitor Android 工程，输出 APK（调试）与 AAB（上架）
- 包名（默认）：`com.xiaolizi.vault`
- 应用名：小栗子密码

---

## 1. 项目背景与目标

把现有网页版「小栗子密码箱」用 Capacitor 封装为 Android App，完整保留 Web 版全部功能，并在不改动页面 UI 与业务渲染逻辑的前提下，增加存储抽象、系统文件选择器、剪贴板、返回键、PWA 等原生适配能力。

目标：

1. Android 10（API 29）～ Android 16（API 36）全版本可运行。
2. 现有 Web 功能 100% 保留：账号增删改查、分类/标签/父账号（多父）、密码强度、重复密码、批量导入导出、xlbak 加密备份、深色主题、多选批量、关系图总览。
3. 存储读写全部经过 `appSave()` / `appLoad()`，业务代码不再直接访问 `localStorage`。
4. 为后续「主密码锁屏、加密文件存储、指纹/面容解锁、闲置锁屏、剪贴板自动清空」预留稳定扩展点，不在本期实现。
5. 输出可直接编译的工程与构建说明，能生成 APK/AAB。

---

## 2. 基线现状

### 2.1 Web 版结构

- 单个 HTML 文件，内联 CSS 与 JS。
- 数据键：`localStorage['xiaolizi.vault.v1']`，值为 `{ accounts: [], meta: {} }`。
- 主要状态：`accounts`、`meta`、`selectedIds`、`multiMode`、`editingId`、`currentDetailId`。
- 页面：账号列表 / 分类 / 平台 / 标签、密码详情、编辑、批量导入、移动父账号、批量改类型、批量改标签、加密备份、发现页、关系图。

### 2.2 与原生环境相关的现有实现

| 能力 | 现有实现 | Android WebView 下的问题 |
|---|---|---|
| 持久化 | `save()` / `load()` 直接读写 localStorage | 业务与存储强耦合，无法替换为文件存储 |
| 文件导入 | `<input type="file">` + `FileReader.readAsText` | 会调用系统文件选择器，但仍需在 API 29-36 实测 MIME/URI 读取 |
| 文件导出 | `download()`：Blob + `<a download>` + `click()` | WebView 通常不会触发下载，导出的 TXT/MD/CSV/xlbak 会失败 |
| 剪贴板 | `navigator.clipboard` → `execCommand('copy')` 兜底 | 部分 WebView/机型上 clipboard 权限或 secure context 行为不一致 |
| 确认弹窗 | `confirm()` | Capacitor WebView 默认由原生 `WebChromeClient` 处理，需验证不阻塞、不异常 |
| 返回键 | 无 | 需要映射到关闭浮层 / 退出多选 / 退出 App |
| 加密备份 | WebCrypto AES-GCM-256 + PBKDF2 | Capacitor 以 `https://localhost` 提供页面，属安全上下文，API 29+ WebView 原生支持，无需降级 |

### 2.3 基线改造原则

只允许「接线级」改动，不重写页面与业务：

- 允许改：`save()` / `load()` 内部实现、`copyText()` 内部实现、`download()` 内部实现、`init()` 异步启动、`<head>` 中 PWA 标签、页面末尾新增 bridge 脚本、隐藏的预留容器。
- 禁止改：CSS、页面结构、视图渲染函数、事件绑定逻辑、多选、导入解析、导出内容格式、加密算法、关系图布局等。

---

## 3. 范围

### 3.1 本期 MVP 范围

1. 全部原有 Web 功能可用。
2. Android 10-16 Scoped Storage 适配，使用系统 DocumentsUI（SAF）完成备份导入与文件导出，不申请 `READ/WRITE_EXTERNAL_STORAGE`。
3. 返回键页面回退、二次返回退出、JS 弹窗异常拦截。
4. 剪贴板在 Android 10-16 可用。
5. `appSave` / `appLoad` 存储抽象（MVP 底层为 localStorage）。
6. PWA：manifest、service worker、离线缓存、图标。
7. 锁屏、设置、文件存储、生物识别、剪贴板定时清空的扩展点（隐藏，不启用）。

### 3.2 非目标（本期不做）

- 不实现主密码锁屏、指纹/面容解锁、闲置自动锁屏。
- 不实现本地加密文件存储（保留驱动接口）。
- 不实现剪贴板 N 秒自动清空（保留服务钩子）。
- 不改 UI 视觉、不新增业务页面、不重构渲染代码。
- 不做应用商店上架素材、隐私政策、签名证书托管（提供构建与签名说明）。

---

## 4. 总体架构

```
┌─────────────────────────────────────────────────────┐
│  Web UI / 业务逻辑（index.html，保持原样）            │
│  渲染 / 多选 / 导入解析 / 导出内容 / 加密备份 / 关系图  │
└──────────────────────┬──────────────────────────────┘
                       │ 仅通过固定入口调用
┌──────────────────────▼──────────────────────────────┐
│  适配层 Compatibility Layer                          │
│  storage.js      appSave / appLoad / Driver 切换      │
│  native-bridge.js 返回键 / 剪贴板 / 保存文件 / 错误拦截 │
│  security-hooks.js 锁屏 / 设置 / 生物识别 / 自动清空占位 │
└──────────────────────┬──────────────────────────────┘
                       │ Capacitor JS API
┌──────────────────────▼──────────────────────────────┐
│  Capacitor Runtime + 原生插件                        │
│  @capacitor/app  @capacitor/clipboard                │
│  DocumentSaver（自研 SAF 保存插件）                   │
└──────────────────────┬──────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────┐
│  Android 10–16 / WebView / SAF / WebCrypto           │
└─────────────────────────────────────────────────────┘
```

依赖方向单向：业务层 → 适配层 → Capacitor → Android。适配层不得反向依赖具体 UI。

---

## 5. 目录结构

```
xiaolizi-android/
├─ package.json
├─ capacitor.config.json
├─ www/                          # Capacitor webDir
│  ├─ index.html                 # 由 1.12 迁移，仅做最小改造
│  ├─ native-bridge.js
│  ├─ storage.js
│  ├─ security-hooks.js
│  ├─ manifest.json
│  ├─ sw.js
│  └─ icons/
│     ├─ icon-192.png
│     ├─ icon-512.png
│     └─ icon-maskable-512.png
├─ android/                      # npx cap add android 生成
│  ├─ variables.gradle           # min 29 / compile 36 / target 36
│  └─ app/src/main/
│     ├─ AndroidManifest.xml
│     └─ java/com/xiaolizi/vault/
│        ├─ MainActivity.java
│        └─ DocumentSaverPlugin.java
└─ docs/
   ├─ spec.md
   ├─ tasks.md
   ├─ checklist.md
   ├─ BUILD.md                   # 实现阶段产出
   └─ STORAGE.md                 # 实现阶段产出
```

---

## 6. Web 资源改造清单（最小侵入）

### 6.1 允许的具体改动

| 位置 | 改动 | 原因 |
|---|---|---|
| `<head>` | 增加 `manifest`、`theme-color`、`apple-mobile-web-app-*`、图标 | PWA |
| `<meta viewport>` | `viewport-fit=cover` + 安全区 CSS | Android 15/16 edge-to-edge 下避免 UI 被系统栏遮挡 |
| `</body>` 前 | 引入 `storage.js`、`security-hooks.js`、`native-bridge.js` | 适配层 |
| `save()` / `load()` | 改为 `appSave({accounts, meta})` / `await appLoad()` | 存储抽象 |
| `init()` 及末尾调用 | 改为 `async function init(){ await load(); ... }`，`init()` 保留调用 | 支持未来异步存储 |
| `copyText()` | 优先 `XLPlatform.copyText()`，保留原 clipboard/execCommand 兜底 | Android 剪贴板 |
| `download()` | 优先 `XLPlatform.saveTextFile()`，保留 Blob 兜底 | WebView 导出 |
| `<body>` 内新增隐藏容器 | `#lockScreen`、`#settingsSheet`、`#settingsEntry` | 预留扩展点 |
| 页面末尾 | service worker 注册（仅 Web/PWA 场景） | 离线 |

### 6.2 不允许的改动

- 不改任何 CSS 规则与布局。
- 不改 `renderAccounts`、`cardHTML`、`renderDetail`、`openEdit` 等渲染逻辑。
- 不改导入解析、导出字段、加密备份格式。
- 不改事件绑定、多选、批量操作、关系图算法。
- 不引入前端框架或构建期转译。

---

## 7. 存储抽象设计

### 7.1 接口定义

```js
// storage.js
const VAULT_KEY = 'xiaolizi.vault.v1';

// 驱动接口（未来可替换为 Filesystem / 加密文件）
const StorageDriver = {
  name: 'localStorage',
  async read(key) {},      // → string | null
  async write(key, val) {},// val: string
  async remove(key) {}
};

function setStorageDriver(driver) {}   // 预留切换入口
async function appLoad() {}            // → { accounts, meta } | null
function appSave(state) {}             // 入参 { accounts, meta }，串行异步落盘
async function appClear() {}
```

### 7.2 默认实现（MVP）

- `LocalStorageDriver`：内部使用 `localStorage.getItem/setItem/removeItem`。
- `appLoad()`：读取 → `JSON.parse` → 失败返回 `null`（由业务层 fallback 到示例数据）。
- `appSave(state)`：JSON 序列化后进入写队列，串行写入，避免快速操作导致覆盖。
- 所有 `localStorage` 访问只出现在 `storage.js` 的驱动内。

### 7.3 业务层接线

```js
function save(){
  appSave({ accounts, meta });
}
async function load(){
  const d = await appLoad();
  if(d){
    accounts = Array.isArray(d.accounts) ? d.accounts : [];
    meta = Object.assign(meta, d.meta || {});
  }else{
    accounts = seed();
    await appSave({ accounts, meta });
  }
  // 原有字段兼容与 normalizeAccounts() 保持不变
}
```

- `init()` 变为 `async`，并在末尾 `await load()` 后再渲染。
- 除上述两个函数与启动顺序外，业务代码零改动。

### 7.4 未来切换为加密文件存储（预留）

新增 `FilesystemDriver`：

```js
const FilesystemDriver = {
  name: 'filesystem+aes-gcm',
  async read(key) {
    // Filesystem.readFile({ directory: Directory.Data, path: `vault/${key}.json` })
    // → 解密（WebCrypto AES-GCM，密钥由主密码派生，仅驻留内存）
  },
  async write(key, val) {
    // 加密 → Filesystem.writeFile(...)
  }
};
```

切换只需在启动时调用 `setStorageDriver(FilesystemDriver)`，上层 `appSave/appLoad` 与业务代码不变。

### 7.5 错误处理

- 读取失败：记录日志，返回 `null`，不阻塞启动。
- 写入失败：通过 `onStorageError` 回调提示「保存失败」，保留内存数据。
- 存储不可用（隐私模式/配额不足）：App 内提示，禁止静默丢数据。

---

## 8. Android 版本兼容设计

### 8.1 构建版本

| 项 | 值 |
|---|---|
| minSdkVersion | 29（Android 10） |
| compileSdkVersion | 36 |
| targetSdkVersion | 36（Android 16） |
| JDK | 21（Capacitor 8 的 Java 源版本为 21） |
| Gradle / AGP | Gradle 8.14.3 / AGP 8.13.0 |
| Capacitor | 8.6.3（支持 API 36） |

### 8.2 WebCrypto

- Capacitor 使用 `https://localhost` 加载本地资源，属于安全上下文。
- Android 10+ 系统 WebView 原生支持 `crypto.subtle`（AES-GCM / PBKDF2）。
- 因此 `encryptBackup()` / `decryptBackup()` 原样复用，不做 polyfill、不降级。
- 保留 `HAS_SUBTLE` 检查作为环境兜底，但正常设备均为 true。

### 8.3 Scoped Storage（API 29–36）

| Android | 存储行为 | 本方案 |
|---|---|---|
| 10 (29) | 默认分区存储，可请求旧权限 | 不申请任何存储权限，走 SAF |
| 11–12L (30–32) | 分区存储强制 | SAF |
| 13 (33) | 细分媒体权限 | SAF，不涉及媒体权限 |
| 14 (34) | 部分照片访问 | SAF |
| 15–16 (35–36) | 分区存储 + 强制 edge-to-edge | SAF + insets 适配 |

要求：

- `AndroidManifest.xml` 不声明 `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` / `MANAGE_EXTERNAL_STORAGE`。
- 导入使用系统文件选择器（DocumentsUI）。
- 导出自研 `DocumentSaver` 插件调用 `ACTION_CREATE_DOCUMENT`，由用户选择保存位置，系统授予 URI 权限。
- 不访问绝对路径，不申请目录遍历权限。

### 8.4 Edge-to-edge（Android 15/16）

- targetSdk 35+ 强制 edge-to-edge。
- 使用 Capacitor `SystemBars` 的 `insetsHandling: "css"` 与 `viewport-fit=cover`，配合 `env(safe-area-inset-*)` 处理顶栏、浮层头部与底部操作栏的安全区。
- 主 Activity 调用 `EdgeToEdge.enable(this)`，保证 API 29–36 行为一致。
- 验收：顶栏、底部导航、悬浮按钮、底部多选条、导入浮层操作栏不被状态栏/手势条遮挡。

### 8.5 返回键（含 Android 13+ 预测性返回）

- 通过 `@capacitor/app` 的 `backButton` 监听。
- 启用 `android:enableOnBackInvokedCallback="true"`，在 API 33+ 与手势返回一致。

---

## 9. 文件导入 / 导出设计

### 9.1 导入（xlbak / txt / md / csv）

- 沿用页面内 `<input type="file">`：在 Android WebView 中由 Capacitor `WebChromeClient` 调起系统 DocumentsUI，符合 SAF 要求。
- `FileReader.readAsText(utf-8)` 读取 `content://` URI，WebView 已具备临时读权限。
- 不申请存储权限。
- 兼容旧网页导出的 `.xlbak`、TXT、Markdown、CSV。
- 若实测某版本 DocumentsUI 对 `.xlbak` 的 MIME 处理异常，增加 `accept="*/*"` 兜底（不改变解析逻辑）。
- 大文件限制：备份通常 <10 MB，导入前检查文件大小，超限提示。

### 9.2 导出（TXT / MD / CSV / xlbak）

现有 `download()` 在 WebView 中不可靠，改为：

1. 若原生桥可用：`XLPlatform.saveTextFile({ filename, mimeType, text })`。
2. 原生侧打开 `ACTION_CREATE_DOCUMENT`（`EXTRA_TITLE` 建议文件名），用户选择位置。
3. 原生写入 UTF-8 字节后返回 `{ uri, name }`。
4. 失败或非原生环境：回退现有 Blob 下载。

MIME 映射：

| 格式 | MIME | 扩展名 |
|---|---|---|
| TXT | `text/plain` | `.txt` |
| Markdown | `text/markdown` | `.md` |
| CSV | `text/csv` | `.csv` |
| 加密备份 | `application/json` | `.xlbak` |

### 9.3 DocumentSaver 插件契约

```ts
interface DocumentSaverPlugin {
  saveTextFile(options: {
    fileName: string;
    mimeType: string;
    text: string;        // JS 侧转 Base64 后传递，避免编码问题
  }): Promise<{ uri: string; name: string }>;

  pickTextFile(options?: {
    mimeTypes?: string[];
  }): Promise<{ name: string; mimeType: string; text: string } | null>;
}
```

实现要点：

- `registerPlugin(DocumentSaver.class)` 注册到 MainActivity。
- `startActivityForResult` + `onActivityResult`，使用 `ActivityResultLauncher` 更佳。
- 通过 `ContentResolver.openOutputStream(uri)` 写入；`openInputStream` 读取。
- Base64 编解码使用 `android.util.Base64`，UTF-8 明确指定。
- 用户取消返回 `null`，不视为异常。
- 不缓存 URI，不长期持有权限。

> 导入首选 Web 文件选择器；`pickTextFile` 作为预留/兜底能力，不强制替换现有导入流程。

### 9.4 内存与安全

- 文件内容仅在内存中处理，不写入临时明文文件。
- 导出加密备份时，明文仅在 WebView 内存与用户选择的输出流中出现。
- 不记录文件名、密码、内容到日志。

---

## 10. 剪贴板适配

- 在原生环境优先调用 `@capacitor/clipboard` 的 `write`。
- 回退顺序：Capacitor Clipboard → `navigator.clipboard.writeText` → `textarea + execCommand`。
- `copyText()` 函数签名与 UI 反馈保持不变（仍提示「已复制到剪贴板」）。
- Android 13+ 系统会显示剪贴板预览，属于系统行为。
- 预留 `ClipboardService.copy(text, { sensitive, clearAfterMs })` 参数；本期 `clearAfterMs = 0`。

---

## 11. 返回键、退出与弹窗异常

### 11.1 返回键优先级

1. 任一浮层打开 → 关闭最上层浮层（通过派发 `Escape` 复用现有 ESC 逻辑）。
2. 多选模式 → 退出多选。
3. 非「账号」页 → 切回账号页。
4. 已滚动 → 回到顶部。
5. 根页面 → 2 秒内再次返回退出 App；首次提示「再按一次退出」。

### 11.2 退出

- 使用 `App.exitApp()`。
- 退出前不强制保存（写入队列已即时落盘）；预留 `beforeExit` 钩子。

### 11.3 弹窗与异常拦截

- `alert/confirm` 交由 Capacitor 默认 `WebChromeClient` 原生实现，保证删除确认正常。
- 增加 `window.onerror` 与 `unhandledrejection`：捕获未处理异常，输出控制台并 toast 提示，避免白屏。
- 原生插件缺失或调用失败时不抛出未捕获异常，回退到 Web 实现。

---

## 12. PWA

- `manifest.json`：`name`、`short_name`、`start_url: "./index.html"`、`display: "standalone"`、`theme_color`、`background_color`、192/512/maskable 图标。
- `sw.js`：
  - 缓存 App Shell（index.html、manifest、图标、适配层脚本）。
  - 同源 GET 请求 cache-first，失败回退网络。
  - `install` 预缓存、`activate` 清理旧版本缓存、`skipWaiting` + `clients.claim`。
- 页面注册：仅在非 Capacitor 原生环境注册，避免 App 更新后 service worker 缓存旧 `index.html`；注册失败静默忽略。
- 离线验证：断网后通过 HTTP 打开页面，仍可加载并读取本地数据。

---

## 13. 预留扩展接口

### 13.1 锁屏（本期隐藏）

页面新增隐藏容器：

```html
<div id="lockScreen" class="sheet" hidden>…</div>
```

状态钩子：

```js
const LockManager = {
  locked: false,
  initLock() {},                 // 启动时根据配置决定是否锁定
  async doUnlock(password) {},   // 未来：校验主密码 / 派生密钥 / 加载数据
  doLock() {},                   // 未来：清空内存密钥与敏感状态
  isLocked() {}
};
```

### 13.2 设置页入口（本期隐藏）

- `#settingsEntry`：顶栏隐藏按钮。
- `#settingsSheet`：隐藏的设置浮层容器。
- 后续安全设置项直接挂载，不影响现有页面。

### 13.3 生物识别入口

```js
const BiometricUnlock = {
  async isAvailable() { return false; },
  async unlock() { return false; }
};
```

- 后续接入 `@capacitor-community/biometric` 或等效插件。
- 与 `LockManager.doUnlock` 组合：主密码派生密钥 → 生物识别放行密钥使用。

### 13.4 文件存储入口

- `setStorageDriver(FilesystemDriver)`。
- `FilesystemDriver` 骨架保留 `Directory.Data` 路径与加解密调用位。
- 迁移逻辑：首次切换到文件存储时，从当前驱动读一次并写入新驱动，成功后保留旧数据一个版本周期。

### 13.5 剪贴板自动清空

- `ClipboardService` 保留 `clearAfterMs`。
- 后续实现：复制后计时，前台状态下到期清空；Android 10+ 后台读取剪贴板受限，采用「到期无条件清空」策略并提示用户。

---

## 14. 数据兼容与迁移

1. 键名保持 `xiaolizi.vault.v1`，字段结构保持 `{ accounts, meta }`，新增 `parentIds` 已存在。
2. App 首次启动：`appLoad()` 读取本地数据；无数据则生成示例账号并保存。
3. 网页旧数据迁移：
   - 同源场景（同一 WebView 域）可直接读取旧键。
   - 跨源（网页 `file://` → App `https://localhost`）无法直接读取 localStorage，使用网页导出的 `.xlbak` 通过「批量导入 / 恢复备份」迁移。
4. 导入兼容：旧版 `parentId` 自动归一化为 `parentIds`；加密备份保持原格式，不升级版本号。
5. 降级兼容：App 写出的数据仍保留 `parentId` 首值，便于旧代码读取。

---

## 15. 安全设计

- MVP 数据仍为 localStorage 明文，页面内已有风险提示，保留。
- 不申请存储权限，不暴露文件系统路径。
- 导出文件由用户显式选择位置；导出后提示妥善保管。
- 日志不输出账号、密码、备份内容。
- 后续加密存储使用 WebCrypto AES-GCM-256；主密码不落盘，密钥仅驻留内存。
- 生物识别解锁必须与主密码派生密钥绑定，不能单独作为唯一密钥来源。

---

## 16. 交付物

| 编号 | 交付物 | 说明 |
|---|---|---|
| 1 | `docs/spec.md` | 本文件 |
| 2 | `docs/tasks.md` | 开发任务清单 |
| 3 | `docs/checklist.md` | 验收测试清单 |
| 4 | Capacitor 工程 | `www/`、`android/`、配置、原生插件 |
| 5 | `docs/BUILD.md` | APK/AAB 构建与签名说明、后续迭代开关 |
| 6 | `docs/STORAGE.md` | Scoped Storage 与 SAF 处理说明 |

---

## 17. 验收标准映射

| 验收项 | 设计对应 |
|---|---|
| Android 10/13/14/16 全功能 | 第 8 章 + checklist 全量回归 |
| xlbak 加解密正常 | 第 8.2 章，原函数复用 |
| 文件选择/保存全版本正常 | 第 9 章，SAF |
| 剪贴板全版本可用 | 第 10 章 |
| 业务无直接 localStorage | 第 7 章，grep 验收 |
| 旧 xlbak 可导入 | 第 14 章 |
| 可编译 APK/AAB | 第 8.1 章 + BUILD.md |

---

## 18. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| Android 16 强制 edge-to-edge 遮挡 UI | 顶栏/底栏错位 | Capacitor 边距配置 + 真机/模拟器 API 36 验证 |
| WebView 文件 input 对 `.xlbak` MIME 过滤 | 无法选择备份 | `accept` 放宽 + 预留原生 `pickTextFile` |
| WebView 不触发 Blob 下载 | 导出失败 | 自研 DocumentSaver + SAF |
| service worker 缓存旧页面 | 更新不生效 | 原生环境不注册 SW；Web 端版本化缓存 |
| 大备份文件内存占用 | OOM | 限制 10 MB，超限提示 |
| 原生插件 Activity 结果丢失 | 保存失败 | 使用 ActivityResultLauncher，回调兜底提示 |
| 旧网页数据跨源不可读 | 用户以为数据丢失 | 引导使用 xlbak 导入；文档说明 |

---

## 19. 决策记录（ADR 摘要）

1. **不改 UI 源码**：仅接线级修改，降低回归风险。
2. **存储抽象采用「内存状态 + 串行异步落盘」**：保持现有同步 `save()` 调用不变，未来可无缝换成异步文件存储。
3. **导入使用 Web 文件选择器**：Capacitor WebView 已通过 SAF 调起系统 DocumentsUI，改动最小；原生 picker 仅作兜底预留。
4. **导出自研 SAF 插件**：`ACTION_CREATE_DOCUMENT` 是 API 29-36 唯一稳定且无需权限的「另存为」方案。
5. **加密备份零改动**：依赖 Android 10+ WebView 原生 WebCrypto。
6. **PWA 在原生环境不注册 SW**：避免 App 更新缓存问题；Web 部署仍可离线。
7. **多父账号沿用 `parentIds` + `parentId` 兼容**：与 1.12 数据一致，导入导出格式不变。

---

## 20. 附录：适配层对外接口

```js
// 全局命名空间
window.XLPlatform = {
  isNative: boolean,
  copyText(text: string): Promise<boolean>,
  saveTextFile(opts: {
    fileName: string;
    mimeType: string;
    text: string;
  }): Promise<{ uri: string; name: string } | null>,
  onBack(handler: () => boolean): void
};

window.XLStorage = {
  setDriver(driver): void,
  getDriverName(): string,
  appLoad(): Promise<object|null>,
  appSave(state): Promise<void>,
  appClear(): Promise<void>
};

window.XLSecurity = {
  lock: { initLock, doUnlock, doLock, isLocked },
  biometric: { isAvailable, unlock },
  clipboard: { copy, clearAfterMs },
  settings: { open, close }
};
```

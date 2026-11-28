# 小栗子密码 Android · 存储适配说明（STORAGE）

本文档说明 Android 10–16 的分区存储（Scoped Storage）适配、系统文档选择器（SAF）的导入导出流程，以及 `appSave/appLoad` 存储抽象。

## 1. 结论先行

- 不申请 `READ_EXTERNAL_STORAGE`、`WRITE_EXTERNAL_STORAGE`、`MANAGE_EXTERNAL_STORAGE`。
- 导入：WebView `<input type="file">` → 系统 DocumentsUI → `content://` URI → `FileReader.readAsText`。
- 导出：`XLPlatform.saveTextFile()` → 原生 `ACTION_CREATE_DOCUMENT` → `ContentResolver.openOutputStream`。
- 数据持久化：业务只调用 `appSave/appLoad`；MVP 底层为 localStorage，键名 `xiaolizi.vault.v1`。
- 加密备份：沿用 WebCrypto AES-GCM-256，依赖 Capacitor `https://localhost` 安全上下文。

## 2. Android 版本行为

| Android | API | 存储行为 | 本方案 |
|---|---|---|---|
| 10 | 29 | 默认分区存储，可申请旧权限 | 不申请，SAF |
| 11 | 30 | 分区存储强制 | SAF |
| 12 / 12L | 31 / 32 | 分区存储强制 | SAF |
| 13 | 33 | 媒体权限细分 | 不涉及媒体权限 |
| 14 | 34 | 部分照片访问 | SAF |
| 15 | 35 | 强制 edge-to-edge | SAF + 边距适配 |
| 16 | 36 | 强制 edge-to-edge | SAF + 边距适配 |

`AndroidManifest.xml` 仅保留 `INTERNET`（Capacitor WebView 运行需要），没有任何文件系统权限。

## 3. 导入流程（xlbak / TXT / MD / CSV）

```
用户点击「选择文件」
  → WebView <input type="file">
  → Capacitor WebChromeClient.onShowFileChooser
  → 系统 DocumentsUI（SAF）
  → 用户选择文件，返回 content:// URI（临时读权限）
  → JS FileReader.readAsText(file, 'utf-8')
  → 原有 parseImport() 解析（逻辑未改动）
```

要点：

- `content://` URI 由 WebView 自动处理，JS 不接触真实路径。
- 不需要任何存储权限。
- `accept` 已包含 `.txt,.md,.csv,.markdown,.xlbak,.json`。
- 文件大小上限 10 MB，超限提示并清空 input，避免 OOM。
- 用户取消选择不会触发读取，也不会报错。
- 原生 `DocumentSaver.pickTextFile()` 已实现，作为极端机型的兜底能力预留，当前流程未启用。

## 4. 导出流程（TXT / MD / CSV / xlbak）

```
用户点击导出
  → 原 download(filename, text, mime)
  → 检测 window.XLPlatform.saveTextFile
  → native-bridge 将 UTF-8 文本编码为 Base64
  → DocumentSaver.saveTextFile({fileName, mimeType, text})
  → Intent.ACTION_CREATE_DOCUMENT（EXTRA_TITLE=文件名）
  → 系统 DocumentsUI「另存为」
  → 用户选择目录
  → ContentResolver.openOutputStream(uri) 写入字节
  → resolve({uri, name})
  → JS 提示「已导出」
```

取消与失败：

- 用户在另存为界面点取消：插件 resolve `{cancelled:true}`，JS 显示「已取消导出」，不触发 Blob 降级。
- 写入异常：`call.reject("保存失败：...")`，JS 捕获后 toast 提示，并回退 Blob（桌面浏览器场景）。
- 非原生环境（普通浏览器）：直接使用原 Blob + `<a download>`，行为不变。

### MIME 映射

| 文件 | MIME |
|---|---|
| `.txt` | `text/plain` |
| `.md` | `text/markdown` |
| `.csv` | `text/csv` |
| `.xlbak` | `application/json` |

### 为什么不直接用下载

Android WebView 对 Blob URL + `<a download>` 支持不稳定，且分区存储下无法直接写入公共目录。`ACTION_CREATE_DOCUMENT` 是 API 29–36 唯一稳定、无需权限、由用户明确选择位置的「另存为」方案。

## 5. DocumentSaver 插件

文件：`android/app/src/main/java/com/xiaolizi/vault/DocumentSaverPlugin.java`
注册：`MainActivity.onCreate()` 中 `registerPlugin(DocumentSaverPlugin.class)`。

### 5.1 接口

```ts
saveTextFile(options: {
  fileName: string;
  mimeType: string;
  text: string; // Base64（UTF-8 字节）
}): Promise<{ uri: string; name: string } | { cancelled: true }>

pickTextFile(options?: {
  mimeTypes?: string[];
}): Promise<{
  name: string;
  mimeType: string;
  text: string; // Base64
} | { cancelled: true }>
```

### 5.2 实现要点

- 使用 Capacitor `startActivityForResult` + `@ActivityCallback`，避免手动管理 requestCode。
- `ACTION_CREATE_DOCUMENT` / `ACTION_OPEN_DOCUMENT` + `CATEGORY_OPENABLE`。
- 写入：`getContext().getContentResolver().openOutputStream(uri)`。
- 读取：`openInputStream(uri)` → `ByteArrayOutputStream` → Base64。
- Base64：`android.util.Base64`（DEFAULT / NO_WRAP）。
- 文件名：`OpenableColumns.DISPLAY_NAME` 查询。
- 不缓存 URI，不长期持有读写权限（不调用 `takePersistableUriPermission`）。
- 读取上限 10 MB。

## 6. 数据持久化抽象

### 6.1 现状（MVP）

`www/storage.js`：

```js
appLoad()  // async → 读取 xiaolizi.vault.v1，JSON.parse，异常返回 null
appSave()  // 串行写队列 → localStorage.setItem
appClear() // 清空
setStorageDriver(driver) // 切换驱动（预留）
```

`www/index.html` 只保留两个接线函数：

```js
function save(){ appSave({ accounts, meta }); }
async function load(){ const d = await appLoad(); ... }
```

业务代码（渲染、增删改、导入解析、导出内容）不直接访问 localStorage。

### 6.2 数据迁移

- 键名与结构保持不变：`{ accounts, meta }`，`parentId` 与 `parentIds` 兼容。
- 首次启动无数据时生成示例账号并落盘。
- 从 Web 版迁移：
  - 同源可直接读取旧 localStorage；
  - 跨源（`file://` → `https://localhost`）无法直接读，使用网页导出的 `.xlbak` 通过「批量导入 / 恢复备份」迁移。
- 未来切换到 FilesystemDriver 时，`appLoad()` 会自动把 localStorage 旧数据写入新驱动一次。

### 6.3 切换到加密文件存储

```js
const FilesystemDriver = {
  name: 'filesystem+aes-gcm',
  async read(key) {
    // 1) @capacitor/filesystem 读取 Directory.Data 下的密文
    // 2) WebCrypto AES-GCM 解密（密钥由主密码 PBKDF2 派生，仅驻留内存）
  },
  async write(key, val) {
    // 1) 加密
    // 2) Filesystem.writeFile({ directory: Directory.Data, path: `vault/${key}.json` })
  },
  async remove(key) { /* Filesystem.deleteFile */ }
};
window.XLStorage.setDriver(FilesystemDriver);
```

要求：

- 密钥不落盘。
- salt / iv / 迭代次数随密文一起存储。
- 主密码校验与密钥派生由锁屏模块负责。
- 加密失败时禁止覆盖旧文件，保留上一版本。

## 7. 加密备份（xlbak）

- 加解密函数未改动：`encryptBackup()` / `decryptBackup()`。
- 算法：PBKDF2-SHA256（120000 次）→ AES-GCM-256。
- Capacitor `https://localhost` 为安全上下文，Android 10+ WebView 原生支持 `crypto.subtle`。
- 导出文件仍是 JSON 外壳 + Base64 密文，格式与 Web 版完全一致。
- 兼容旧网页导出的 `.xlbak`。

## 8. 权限与安全

- 无存储权限，无目录路径暴露。
- 文件内容只在内存与用户选择的输出流中出现，不写临时明文文件。
- 日志不输出备份内容、密码、账号。
- Android 13+ 剪贴板预览由系统控制，不额外读取剪贴板。
- MVP 数据仍为 localStorage 明文，页面内已有风险提示；后续加密文件存储解决。

## 9. 验收对照

| 验收项 | 实现位置 |
|---|---|
| 无废弃存储权限 | `AndroidManifest.xml` |
| 导入走系统选择器 | `<input type="file">` + WebChromeClient |
| 导出走 SAF | `DocumentSaverPlugin` |
| API 29–36 | minSdk 29 / targetSdk 36 + SAF |
| 业务无 localStorage | `www/index.html` 仅 `appSave/appLoad` |
| 旧 xlbak 可导入 | 导入解析与解密逻辑未改 |

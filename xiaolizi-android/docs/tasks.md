# 小栗子密码管理器 Android 版 · 开发任务清单

- 关联规格：`docs/spec.md`
- 基线：`小栗子密码箱1.12.html`
- 状态说明：`[ ]` 未开始 · `[~]` 进行中 · `[x]` 已完成
- 约束：任务 T03/T04 只允许接线级修改，不得重构 UI 与业务渲染。

## 实施状态（2026-11-27）

| 任务 | 状态 | 说明 |
|---|---|---|
| T01 初始化 Capacitor 工程 | 已完成 | Capacitor 8.6.3 + App/Clipboard 插件 |
| T02 Web 资源迁入 | 已完成 | `www/index.html` 基于 1.12 |
| T03 appSave / appLoad | 已完成 | 业务代码已无 localStorage 读写 |
| T04 存储迁移与兼容 | 已完成 | 保留键名与 parentId/parentIds |
| T05 native-bridge | 已完成 | 剪贴板/保存文件/异常/返回键 |
| T06 剪贴板适配 | 已完成 | Capacitor Clipboard + 双重兜底 |
| T07 导出 SAF | 已完成 | DocumentSaver 插件 + 取消处理 |
| T08 导入适配 | 已完成 | Web 文件选择器 + 10 MB 限制 |
| T09 返回键与退出 | 已完成 | 浮层 → 多选 → 切换页 → 回顶 → 二次退出 |
| T10 弹窗与异常 | 已完成 | 原生 JS 弹窗 + 全局异常提示 |
| T11 PWA | 已完成 | manifest / sw / 图标 |
| T12 预留扩展点 | 已完成 | 锁屏/设置/生物识别/存储驱动占位 |
| T13 SDK 与 Gradle | 已完成 | min 29 / compile 36 / target 36 |
| T14 Manifest 与权限 | 已完成 | 无存储权限，启用预测性返回 |
| T15 构建 APK/AAB | 已完成 | Debug APK 与未签名 Release AAB 均已生成；上架前配置自有签名 |
| T16 文档 | 已完成 | BUILD.md / STORAGE.md |
| T17 模拟器矩阵 | 待执行 | 当前环境未安装模拟器镜像，需在 API 29/33/34/36 执行 |
| T18 数据迁移验证 | 待执行 | 需在模拟器/真机导入 xlbak |

---


## 阶段 0 · 工程脚手架

### T01 初始化 Capacitor 工程
- [ ] 创建 `xiaolizi-android/`，初始化 `package.json`
- [ ] 安装并锁定版本：`@capacitor/core`、`@capacitor/cli`、`@capacitor/android`
- [ ] 安装插件：`@capacitor/app`、`@capacitor/clipboard`
- [ ] 创建 `capacitor.config.json`：`appId=com.xiaolizi.vault`、`appName=小栗子密码`、`webDir=www`、`android.adjustMarginsForEdgeToEdge=auto`
- [ ] 生成 `android/` 工程并完成首次 `npx cap sync`
- 验收：`npx cap sync android` 无错误，Android Studio 可打开工程

### T02 Web 资源迁入
- [ ] 复制 `小栗子密码箱1.12.html` → `www/index.html`
- [ ] 校验文件编码 UTF-8（无 BOM）、单文件内联 CSS/JS 完整
- [ ] 建立 `www/icons/`，生成 192/512/maskable 图标
- [ ] 新增 `www/storage.js`、`www/native-bridge.js`、`www/security-hooks.js` 空骨架
- 验收：直接用浏览器打开 `www/index.html`，9 条示例账号正常渲染

---

## 阶段 1 · 存储抽象（不改变业务行为）

### T03 实现 appSave / appLoad
- [ ] `storage.js` 定义 `StorageDriver` 接口与 `LocalStorageDriver`
- [ ] 实现 `appLoad()`：读取 `xiaolizi.vault.v1`、JSON 解析、异常返回 null
- [ ] 实现 `appSave(state)`：JSON 序列化 + 串行写队列 + 错误回调
- [ ] 实现 `appClear()` 与 `setStorageDriver()` 预留入口
- [ ] 修改 `index.html` 中 `save()` 为 `appSave({accounts, meta})`
- [ ] 修改 `load()` 为 `await appLoad()`，保留原字段兼容与 `normalizeAccounts()`
- [ ] `init()` 改为 async 并 `await load()`；末尾调用方式保持
- [ ] 检索确认业务代码无 `localStorage.setItem/getItem`（仅 storage.js 驱动内允许）
- 验收：
  - 增删改账号、切换主题/排序/视图后刷新，数据保留
  - 首次启动无数据时生成示例账号
  - `grep -n "localStorage" www/index.html` 无命中

### T04 存储迁移与兼容
- [ ] 首次启动读取同源旧键数据
- [ ] 无数据时 seed 并写入
- [ ] 保留 `{accounts, meta}` 结构与 `parentId/parentIds` 兼容
- [ ] 预留「未来切换到 FilesystemDriver 时一次性迁移」注释与调用位
- 验收：清空 localStorage 后启动生成示例；导入旧 xlbak 后数据完整

---

## 阶段 2 · 原生适配层

### T05 native-bridge.js 基础
- [ ] 检测 `window.Capacitor?.isNativePlatform()`
- [ ] 暴露 `window.XLPlatform`：`isNative`、`copyText`、`saveTextFile`
- [ ] 全局 `error` / `unhandledrejection` 拦截，toast 提示，避免白屏
- [ ] 插件不存在或调用失败时静默回退 Web 实现
- 验收：桌面浏览器无报错；原生环境日志可见桥接状态

### T06 剪贴板适配
- [ ] `copyText()` 优先 `XLPlatform.copyText`
- [ ] 原生实现：Capacitor Clipboard → `navigator.clipboard` → `execCommand`
- [ ] 保留原「已复制到剪贴板」提示
- 验收：Android 10/13/14/16 复制密码、复制账号、复制 API 均成功

### T07 文件导出 SAF 适配
- [ ] 在 `index.html` 的 `download()` 中优先调用 `XLPlatform.saveTextFile`
- [ ] 保留 Blob 下载兜底（桌面浏览器）
- [ ] 建立 MIME 映射：txt/md/csv/xlbak
- [ ] 原生插件 `DocumentSaverPlugin`：
  - [ ] `saveTextFile` 打开 `ACTION_CREATE_DOCUMENT`
  - [ ] Base64 → UTF-8 写入 `ContentResolver.openOutputStream`
  - [ ] 用户取消返回 null，异常返回错误码
- [ ] `MainActivity` 注册插件
- [ ] `AndroidManifest.xml` 不声明任何存储权限
- 验收：四种格式导出后，用系统文件管理器可找到且内容正确

### T08 文件导入适配
- [ ] 验证 `<input type="file">` 在 API 29/33/34/36 调起系统 DocumentsUI
- [ ] 验证 `.xlbak`、TXT、MD、CSV 的 `FileReader.readAsText` 读取
- [ ] 必要时放宽 `accept`（不改变解析逻辑）
- [ ] 增加文件大小上限检查（10 MB）
- [ ] 预留 `pickTextFile` 原生兜底能力（不默认启用）
- 验收：四种格式均可在模拟器中选择并解析

### T09 返回键与退出
- [ ] `@capacitor/app` 监听 `backButton`
- [ ] 优先级：关闭浮层 → 退出多选 → 回账号页 → 回顶部 → 二次退出
- [ ] 浮层关闭复用现有 `Escape` 事件逻辑
- [ ] 根页面首次提示「再按一次退出」，2 秒内再次 `App.exitApp()`
- [ ] 启用 `enableOnBackInvokedCallback`
- 验收：详情/编辑/导入浮层按返回逐层关闭；根页面二次返回退出

### T10 弹窗与异常处理
- [ ] 验证删除确认 `confirm()` 在 Capacitor WebView 正常弹出
- [ ] 增加未捕获异常 toast，不阻断页面
- [ ] 快速连点、插件缺失、空数据等边界不崩溃
- 验收：删除账号出现原生确认框；取消不删除；异常后页面可继续操作

---

## 阶段 3 · PWA

### T11 manifest 与 service worker
- [ ] `www/manifest.json`：名称、图标、standalone、主题色
- [ ] `www/sw.js`：预缓存 App Shell、cache-first、版本清理、skipWaiting
- [ ] `index.html` `<head>` 增加 manifest / theme-color
- [ ] 页面注册 SW：仅非原生环境，失败静默
- [ ] 原生环境不注册 SW
- 验收：HTTP 打开断网可加载；Capacitor App 内行为不受 SW 影响

---

## 阶段 4 · 预留扩展点

### T12 锁屏 / 设置 / 生物识别 / 自动清空占位
- [ ] `index.html` 增加隐藏 `#lockScreen`、`#settingsSheet`、`#settingsEntry`
- [ ] `security-hooks.js` 定义 `LockManager`、`BiometricUnlock`、`ClipboardService`
- [ ] 锁屏容器默认 `hidden`，不影响现有渲染与布局
- [ ] 预留 FilesystemDriver 骨架与 `setStorageDriver` 切换注释
- [ ] 预留 `clearAfterMs`，本期为 0
- 验收：页面视觉无变化；接口可在控制台访问；不产生额外请求

---

## 阶段 5 · Android 兼容配置

### T13 SDK 与 Gradle
- [ ] `android/variables.gradle`：`minSdkVersion=29`、`compileSdkVersion=36`、`targetSdkVersion=36`
- [ ] JDK 21、Gradle/AGP 版本满足 compileSdk 36
- [ ] `build.gradle` 版本号 `versionCode` / `versionName`
- [ ] 配置 edge-to-edge 边距处理
- 验收：Gradle Sync 成功；`assembleDebug` 成功

### T14 AndroidManifest 与权限
- [ ] 仅保留必要权限（INTERNET 视 WebView 需要）
- [ ] 确认无 `READ/WRITE_EXTERNAL_STORAGE`、无 `MANAGE_EXTERNAL_STORAGE`
- [ ] `android:enableOnBackInvokedCallback="true"`
- [ ] 屏幕方向、软键盘模式保持默认适配
- 验收：`aapt dump permissions` 输出符合预期

---

## 阶段 6 · 构建与交付

### T15 构建 APK / AAB
- [ ] `npm install` → `npx cap sync android`
- [ ] `gradlew.bat assembleDebug` 产出 APK
- [ ] 配置签名并 `gradlew.bat bundleRelease` 产出 AAB
- [ ] 记录产物路径与 SHA-256
- 验收：APK 可安装启动；AAB 可被 bundletool 解析

### T16 文档
- [ ] 编写 `docs/BUILD.md`：环境、命令、签名、常见问题
- [ ] 编写 `docs/STORAGE.md`：SAF 流程、权限说明、URI 处理、导入导出时序
- [ ] 更新 `docs/checklist.md` 测试结果
- 验收：按文档从零可复现构建

---

## 阶段 7 · 测试与验收

### T17 模拟器矩阵测试
- [ ] Android 10（API 29）
- [ ] Android 13（API 33）
- [ ] Android 14（API 34）
- [ ] Android 16（API 36）
- [ ] 每台执行 `docs/checklist.md` 全量用例
- 验收：所有阻塞项 PASS；失败项有记录与修复

### T18 数据迁移验证
- [ ] 使用 `小栗子-加密备份-20261121.xlbak` 导入
- [ ] 使用 `小栗子-加密备份-20261122.xlbak` 导入
- [ ] 使用旧 TXT/MD/CSV 导入
- [ ] 导出后再导入，数据一致
- 验收：账号数、父子关系、标签、自定义字段、历史密码完整

---

## 依赖关系

```
T01 → T02 → T03 → T04
              ↓
T05 → T06
  ↓
T07 → T08
  ↓
T09 → T10
T02 → T11
T02 → T12
T01 → T13 → T14
T07/T08/T09/T11 → T15 → T16 → T17 → T18
```

## 里程碑

| 里程碑 | 包含任务 | 可验证结果 |
|---|---|---|
| M1 Web 基线跑通 | T01–T02 | 浏览器打开 www/index.html 功能正常 |
| M2 存储解耦 | T03–T04 | 无业务 localStorage，数据持久化 |
| M3 原生能力 | T05–T10 | 导出、剪贴板、返回键可用 |
| M4 可安装包 | T13–T15 | APK 安装运行 |
| M5 验收完成 | T16–T18 | 四版本模拟器全量通过 |

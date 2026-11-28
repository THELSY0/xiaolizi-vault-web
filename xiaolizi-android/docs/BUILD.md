# 小栗子密码 Android · 构建说明（BUILD）

本文档说明如何从源码生成可安装的 APK 与可上架的 AAB，以及后续功能迭代的开启方式。

## 1. 环境要求

| 组件 | 版本（本工程已验证） | 说明 |
|---|---|---|
| Node.js | 25.9.0（>= 20 均可） | 运行 Capacitor CLI |
| npm | 11.12.1 | 安装依赖 |
| JDK | 21（已验证；Capacitor 8 的 Java 源版本为 21，JDK 17 会编译失败） | AGP 8.13 要求 JDK 17+ |
| Android Gradle Plugin | 8.13.0 | `android/build.gradle` |
| Gradle | 8.14.3 | `gradlew` 自动下载 |
| Android SDK Platform | 36 | Android 16 |
| Android Build Tools | 36.0.0 | |
| Android SDK Platform Tools | 37.0.3 | adb |
| Capacitor | 8.6.3 | 已锁定在 `package.json` |

> targetSdk = 36，minSdk = 29，compileSdk = 36。工程不使用任何存储权限。

## 2. 一次性准备

### 2.1 安装依赖

```powershell
cd xiaolizi-android
npm install
```

### 2.2 安装 Android SDK（如已安装 Android Studio 可跳过）

```powershell
# 任选一个目录存放 SDK，例如 D:\android-sdk
# 下载 commandline-tools 后解压为：
#   <SDK>\cmdline-tools\latest\bin\sdkmanager.bat
$env:JAVA_HOME = "C:\path\to\jdk21"
$sdk = "D:\android-sdk"
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" --sdk_root=$sdk --licenses
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" --sdk_root=$sdk `
  "platform-tools" "platforms;android-36" "build-tools;36.0.0"
```

### 2.3 配置 SDK 路径

在 `android/local.properties` 写入（注意 Windows 路径转义）：

```properties
sdk.dir=D\:\\android-sdk
```

也可以使用环境变量 `ANDROID_HOME` / `ANDROID_SDK_ROOT`。

## 3. 日常构建流程

```powershell
# 1) 同步 Web 资源并生成插件代理
npm run sync

# 2) 编译调试 APK
cd android
$env:JAVA_HOME = "C:\path\to\jdk21"
.\gradlew.bat assembleDebug
```

产物：

```
android/app/build/outputs/apk/debug/app-debug.apk
```

安装到已连接的设备/模拟器：

```powershell
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
```

## 4. 生成上架 AAB

### 4.1 创建签名证书（首次）

```powershell
keytool -genkeypair -v -keystore xiaolizi-release.jks `
  -alias xiaolizi -keyalg RSA -keysize 2048 -validity 10000
```

### 4.2 配置签名

在 `android/keystore.properties` 写入（该文件已被 `.gitignore` 忽略）：

```properties
storeFile=../xiaolizi-release.jks
storePassword=你的密码
keyAlias=xiaolizi
keyPassword=你的密码
```

`android/app/build.gradle` 已内置逻辑：存在 `keystore.properties` 时自动启用 release 签名，不存在时构建未签名包。

### 4.3 构建 AAB

```powershell
cd android
.\gradlew.bat bundleRelease
```

产物：

```
android/app/build/outputs/bundle/release/app-release.aab
```

### 4.4 验证 AAB

```powershell
bundletool build-apks --bundle=app-release.aab --output=xiaolizi.apks `
  --ks=xiaolizi-release.jks --ks-key-alias=xiaolizi
bundletool install-apks --apks=xiaolizi.apks
```

## 5. 版本号

`android/app/build.gradle`：

```groovy
versionCode 11200      // 整数，每次上架 +1
versionName "1.12.0"   // 展示版本
```

同步更新 `package.json` 的 `version` 与 `www/sw.js` 的 `CACHE_NAME`。

## 6. 构建产物校验

```powershell
# 权限检查：应无 READ/WRITE_EXTERNAL_STORAGE、MANAGE_EXTERNAL_STORAGE
& "$sdk\build-tools\36.0.0\aapt.exe" dump permissions `
  android\app\build\outputs\apk\debug\app-debug.apk

# 查看 SDK 版本
& "$sdk\build-tools\36.0.0\aapt.exe" dump badging `
  android\app\build\outputs\apk\debug\app-debug.apk | Select-String "sdkVersion|targetSdkVersion"
```

## 7. 后续迭代开关

### 7.1 主密码锁屏

1. `www/security-hooks.js` 将 `ENABLE_LOCK` 改为 `true`。
2. 实现 `LockManager.doUnlock()`：校验密码 → 派生密钥 → 加载加密数据。
3. 取消 `#lockScreen` 的 `display:none`，实现解锁 UI。

### 7.2 加密文件存储

1. 在 `www/storage.js` 增加 `FilesystemDriver`（`@capacitor/filesystem`）。
2. 读：`Filesystem.readFile({directory: Directory.Data, path: 'vault/...'})` → 解密。
3. 写：加密 → `Filesystem.writeFile(...)`。
4. 启动时 `window.XLStorage.setDriver(FilesystemDriver)`，业务代码无需改动。

### 7.3 指纹 / 面容解锁

1. 安装 `@capacitor-community/biometric`（或等效插件）。
2. 在 `security-hooks.js` 的 `BiometricUnlock.unlock()` 接入插件。
3. 生物识别只放行主密码派生密钥，不单独作为密钥来源。

### 7.4 剪贴板自动清空

1. `ClipboardService.clearAfterMs` 设为 10000–30000。
2. 复制后调用 `scheduleClear()`。
3. 注意 Android 10+ 后台读取剪贴板受限，采用到期无条件清空策略。

## 8. 常见问题

| 问题 | 处理 |
|---|---|
| `SDK location not found` | 检查 `android/local.properties` 或 `ANDROID_HOME` |
| `Unsupported class file major version` / `无效的源发行版：21` | 使用 JDK 21，确认 `JAVA_HOME` 指向 JDK 21 |
| Gradle 下载缓慢 | 配置代理，或使用镜像；wrapper 版本勿随意修改 |
| Google Maven 依赖下载慢 | 可在 `android/build.gradle` 的两个 `repositories` 中临时加入 `maven { url 'https://maven.aliyun.com/repository/google' }` 与 `maven { url 'https://maven.aliyun.com/repository/public' }` |
| `compileSdk 36 not found` | 用 sdkmanager 安装 `platforms;android-36` |
| 导出无反应 | 检查是否在原生环境、`DocumentSaver` 插件是否注册 |
| 页面更新未生效 | 原生环境不注册 service worker；执行 `npm run sync` 后重装 |
| 顶栏被状态栏遮挡 | 确认 Capacitor edge-to-edge 边距配置，测试 API 34/36 |

## 9. 当前构建状态

### 9.1 已生成产物

| 产物 | 路径 | 大小 | SHA-256 |
|---|---|---|---|
| Debug APK | `android/app/build/outputs/apk/debug/app-debug.apk` | 9,874,852 B | `962C68035D0B7823687181F55BD3212A38326B87FE516CC9A0A0FAF707BE8CA0` |
| Release AAB | `android/app/build/outputs/bundle/release/app-release.aab` | 2,985,799 B | `60C8CC48BA3B52BE061713CDFD4E5B4ECB5AFF57CAD97ABECD9C7A569C55E7F6` |

> 本版修复：① 导入浮层新增底部「取消 / 导入」操作栏；② 修正 Activity 主题，移除覆盖在 WebView 顶部的原生 ActionBar（此前它遮住了各浮层顶部的「取消 / 保存 / 导入」按钮）；③ 安全区改用 Capacitor `--safe-area-inset-*` 变量并回退 `env()`。

### 9.2 APK 校验结果

- `package: com.xiaolizi.vault`
- `minSdkVersion: 29`，`targetSdkVersion: 36`，`compileSdkVersion: 36`
- 权限：仅 `android.permission.INTERNET` 与 Capacitor 动态接收器内部权限
- 无 `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` / `MANAGE_EXTERNAL_STORAGE`
- 应用名：小栗子密码
- APK 内已包含 `assets/public/index.html`、`storage.js`、`native-bridge.js`、`sw.js`、`manifest.json`、图标等

### 9.3 AAB 签名状态

- 当前 `app-release.aab` 为**未签名**包（`jarsigner -verify` 提示 jar 未签名）。
- 按第 4 节创建 `android/keystore.properties` 后重新执行 `bundleRelease`，即生成已签名 AAB。
- 未提交任何密钥文件或密码。

### 9.4 自动化验证

- Web 层（Chrome Headless）：账号渲染、存储驱动、编辑持久化、搜索、主题、SW、隐藏扩展点全部通过，0 个 4xx/5xx，0 个 console error。
- Android 模拟器矩阵：本机未安装模拟器镜像，需按 `docs/checklist.md` 在 API 29/33/34/36 上执行。


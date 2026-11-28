package com.xiaolizi.vault;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * 基于 Android Storage Access Framework 的文件保存/读取插件。
 * 使用 ACTION_CREATE_DOCUMENT / ACTION_OPEN_DOCUMENT，兼容 API 29-36 分区存储，
 * 不申请任何存储权限，也不需要访问绝对路径。
 */
@CapacitorPlugin(name = "DocumentSaver")
public class DocumentSaverPlugin extends Plugin {

    @PluginMethod
    public void saveTextFile(PluginCall call) {
        String fileName = call.getString("fileName", "xiaolizi.txt");
        String mimeType = call.getString("mimeType", "text/plain");
        String base64 = call.getString("text");
        if (base64 == null) {
            call.reject("缺少文件内容");
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        startActivityForResult(call, intent, "saveFileResult");
    }

    @ActivityCallback
    private void saveFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("未获取到保存位置");
            return;
        }

        String base64 = call.getString("text", "");
        String fileName = call.getString("fileName", "");
        ContentResolver resolver = getContext().getContentResolver();
        try (OutputStream os = resolver.openOutputStream(uri)) {
            if (os == null) throw new IllegalStateException("无法打开输出文件");
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            os.write(bytes);
            os.flush();
            JSObject ret = new JSObject();
            ret.put("uri", uri.toString());
            ret.put("name", fileName);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("保存失败：" + e.getMessage());
        }
    }

    @PluginMethod
    public void pickTextFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        JSArray mimeTypes = call.getArray("mimeTypes");
        if (mimeTypes != null) {
            try {
                String[] types = new String[mimeTypes.length()];
                for (int i = 0; i < mimeTypes.length(); i++) {
                    types[i] = mimeTypes.getString(i);
                }
                intent.putExtra(Intent.EXTRA_MIME_TYPES, types);
            } catch (Exception ignored) {
            }
        }
        startActivityForResult(call, intent, "pickFileResult");
    }

    @ActivityCallback
    private void pickFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("未获取到文件");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        try (InputStream is = resolver.openInputStream(uri);
             ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            if (is == null) throw new IllegalStateException("无法打开文件");
            byte[] chunk = new byte[8192];
            int len;
            while ((len = is.read(chunk)) > 0) {
                buffer.write(chunk, 0, len);
            }
            byte[] bytes = buffer.toByteArray();
            if (bytes.length > 10 * 1024 * 1024) {
                call.reject("文件超过 10 MB 限制");
                return;
            }

            JSObject ret = new JSObject();
            ret.put("name", queryDisplayName(resolver, uri));
            ret.put("mimeType", resolver.getType(uri));
            ret.put("text", Base64.encodeToString(bytes, Base64.NO_WRAP));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("读取失败：" + e.getMessage());
        }
    }

    private String queryDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null) return name;
                }
            }
        } catch (Exception ignored) {
        }
        return "backup.txt";
    }
}

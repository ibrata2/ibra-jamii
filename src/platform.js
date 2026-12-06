// طبقة المنصة: ويندوز (Electron) / أندرويد وآيفون (Capacitor) / المتصفح
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';
import { Clipboard } from '@capacitor/clipboard';
import { InAppBrowser, DefaultWebViewOptions, ToolbarPosition, iOSViewStyle } from '@capacitor/inappbrowser';

export const isElectron = !!window.ibraNative;
export const isNative = Capacitor.isNativePlatform();
export const platformName = isElectron ? 'windows' : isNative ? Capacitor.getPlatform() : 'web';

function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

// يرجع true عند الحفظ، false عند الإلغاء
export async function saveFile(blob, filename) {
  filename = filename.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (isElectron) {
    const buf = await blob.arrayBuffer();
    return window.ibraNative.saveFile(filename, new Uint8Array(buf));
  }
  if (isNative) {
    const data = await blobToBase64(blob);
    let savedDocs = false;
    if (Capacitor.getPlatform() === 'android') {
      try {
        await Filesystem.writeFile({ path: 'IBRA Jamii/' + filename, data, directory: Directory.Documents, recursive: true });
        savedDocs = true;
      } catch {}
    }
    const r = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache, recursive: true });
    try {
      await Share.share({ title: filename, files: [r.uri], dialogTitle: 'حفظ أو مشاركة الملف' });
    } catch (e) {
      if (!savedDocs) throw e;
    }
    return savedDocs ? 'docs' : true;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export function openExternal(url) {
  if (isElectron) return window.ibraNative.openExternal(url);
  window.open(url, '_blank', 'noopener');
}

// تحويل HTML إلى PDF بجودة كاملة في نسخة ويندوز
export async function nativePdf(html, title) {
  if (!isElectron) return null;
  const bytes = await window.ibraNative.printPdf(html, title);
  return bytes ? new Blob([bytes], { type: 'application/pdf' }) : null;
}

// فتح موقع داخل التطبيق (نافذة داخلية بويندوز، متصفح داخلي بالموبايل)
export async function openInApp(url) {
  if (isElectron && window.ibraNative.openWindow) return window.ibraNative.openWindow(url);
  if (isNative) { try { await Browser.open({ url, presentationStyle: 'fullscreen', toolbarColor: '#0a0a0c' }); return; } catch {} }
  window.open(url, '_blank', 'noopener');
}

export async function copyText(text) {
  if (isNative) { try { await Clipboard.write({ string: text }); return true; } catch {} }
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const t = document.createElement('textarea');
    t.value = text; t.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}

// يرجع النص، أو null إذا القراءة غير مسموحة
export async function readClipboard() {
  if (isElectron && window.ibraNative.readClipboard) return window.ibraNative.readClipboard();
  if (isNative) { try { const r = await Clipboard.read(); return r.value || ''; } catch {} }
  try { return await navigator.clipboard.readText(); } catch { return null; }
}

// فتح المساعد بنافذة داخل التطبيق بالموبايل (بدون إظهار الرابط)
export async function openAssistantWindow(url) {
  try {
    await InAppBrowser.openInWebView({
      url,
      options: {
        ...DefaultWebViewOptions,
        showURL: false,
        showToolbar: true,
        showNavigationButtons: false,
        closeButtonText: 'رجوع',
        toolbarPosition: ToolbarPosition.TOP,
        android: { ...DefaultWebViewOptions.android, hardwareBack: true, allowZoom: false },
        iOS: { ...DefaultWebViewOptions.iOS, viewStyle: iOSViewStyle.FULL_SCREEN },
      },
    });
  } catch (e) {
    await openInApp(url);
  }
}

// طبقة المنصة: ويندوز (Electron) / أندرويد وآيفون (Capacitor) / المتصفح
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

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

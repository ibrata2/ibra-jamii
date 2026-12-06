// قراءة واستخراج النص من جميع أنواع الملفات
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import mammoth from 'mammoth/mammoth.browser.js';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { Buffer } from 'buffer';
import MDBReader from 'mdb-reader';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', document.baseURI).href;
if (!window.Buffer) window.Buffer = Buffer;

const MAX_CHARS = 900000;
const ext = (name) => (name.split('.').pop() || '').toLowerCase();

export function fileKind(name, type = '') {
  const e = ext(name);
  if (e === 'pdf') return ['PDF', '#c0392b'];
  if (['doc', 'docx', 'odt', 'rtf', 'dotx'].includes(e)) return ['WORD', '#2b579a'];
  if (['xls', 'xlsx', 'xlsm', 'csv', 'ods', 'tsv'].includes(e)) return ['EXCEL', '#217346'];
  if (['mdb', 'accdb'].includes(e)) return ['ACCESS', '#a4373a'];
  if (['ppt', 'pptx', 'odp', 'potx'].includes(e)) return ['PPT', '#d24726'];
  if (type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'heif', 'tif', 'tiff'].includes(e)) return ['صورة', '#7d3cbd'];
  return ['TXT', '#0f1b3d'];
}

function toBase64(buf) {
  let s = '';
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function imageMime(name, type) {
  if (type && type.startsWith('image/')) return type;
  const e = ext(name);
  return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp' }[e] || 'image/jpeg';
}

async function imageToJpeg(file) {
  // تصغير الصور الكبيرة لتسريع الإرسال
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    return { mimeType: 'image/jpeg', data: toBase64(await blob.arrayBuffer()), w: bmp.width, h: bmp.height };
  } catch {
    return { mimeType: imageMime(file.name, file.type), data: toBase64(await file.arrayBuffer()) };
  }
}

async function readPdf(buf) {
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;
  const parts = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let line = '', lastY = null, out = [];
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      const y = Math.round(it.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 3) { out.push(line); line = ''; }
      line += it.str + (it.hasEOL ? '\n' : '');
      lastY = y;
    }
    out.push(line);
    parts.push(`--- صفحة ${i} ---\n` + out.join('\n').replace(/\n{3,}/g, '\n\n').trim());
  }
  return { text: parts.join('\n\n'), pages: pdf.numPages };
}

async function readPptx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
  const out = [];
  for (const [idx, f] of slides.entries()) {
    const xml = await zip.file(f).async('string');
    const paras = xml.split(/<\/a:p>/).map((p) => (p.match(/<a:t>([\s\S]*?)<\/a:t>/g) || []).map((t) => decodeXml(t.replace(/<\/?a:t>/g, ''))).join('')).filter((s) => s.trim());
    let notes = '';
    const nf = zip.file(f.replace('slides/slide', 'notesSlides/notesSlide'));
    if (nf) {
      const nx = await nf.async('string');
      notes = (nx.match(/<a:t>([\s\S]*?)<\/a:t>/g) || []).map((t) => decodeXml(t.replace(/<\/?a:t>/g, ''))).join(' ').trim();
    }
    out.push(`--- شريحة ${idx + 1} ---\n${paras.join('\n')}${notes ? `\n(ملاحظات المتحدث: ${notes})` : ''}`);
  }
  return { text: out.join('\n\n'), pages: slides.length, pagesLabel: 'شريحة' };
}

async function readOdf(buf) {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('content.xml')?.async('string');
  if (!xml) return { text: '' };
  const text = xml.replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>/g, '\n')
    .replace(/<\/text:(p|h)>/g, '\n').replace(/<[^>]+>/g, '');
  return { text: decodeXml(text).replace(/\n{3,}/g, '\n\n').trim() };
}

function decodeXml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
}

function readSheet(buf) {
  const wb = XLSX.read(buf, { type: 'array' });
  const out = [];
  for (const name of wb.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name], { blankrows: false });
    out.push(`--- ورقة: ${name} ---\n${csv}`);
  }
  return { text: out.join('\n\n'), pages: wb.SheetNames.length, pagesLabel: 'ورقة' };
}

function readAccess(buf) {
  const reader = new MDBReader(Buffer.from(buf));
  const names = reader.getTableNames();
  const out = [];
  for (const n of names) {
    const t = reader.getTable(n);
    const cols = t.getColumnNames();
    const rows = t.getData({ rowLimit: 1500 });
    const lines = [cols.join(' | ')];
    for (const r of rows) lines.push(cols.map((c) => fmtCell(r[c])).join(' | '));
    out.push(`--- جدول: ${n} (${t.rowCount} سجل) ---\n${lines.join('\n')}${t.rowCount > 1500 ? '\n... (تم عرض أول 1500 سجل)' : ''}`);
  }
  return { text: out.join('\n\n'), pages: names.length, pagesLabel: 'جدول' };
}
function fmtCell(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') return '[بيانات]';
  return String(v).replace(/\s+/g, ' ');
}

function readRtf(str) {
  return str.replace(/\\par[d]?/g, '\n').replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(n < 0 ? +n + 65536 : +n))
    .replace(/\{\\\*[^{}]*\}/g, '').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

// استخراج تقريبي للنص من ملفات أوفيس القديمة (doc / ppt)
function legacyText(buf) {
  const u16 = new TextDecoder('utf-16le').decode(buf);
  const runs = u16.match(/[؀-ۿ -~ -ɏ\r\n\t،؛؟]{6,}/g) || [];
  const good = runs.filter((r) => (r.match(/[؀-ۿa-zA-Z]/g) || []).length > r.length * 0.5);
  return good.join('\n').replace(/\r/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function looksBinary(s) {
  const sample = s.slice(0, 4000);
  const bad = (sample.match(/[\u0000-\u0008\u000E-\u001F�]/g) || []).length;
  return bad > sample.length * 0.05;
}

/**
 * يرجع: { name, kind, color, size, text, pages, pagesLabel, inline? }
 * inline = ملف يُرسل كما هو للمحرك (صورة أو PDF ممسوح)
 */
export async function extractFile(file) {
  const e = ext(file.name);
  const [kind, color] = fileKind(file.name, file.type);
  const base = { name: file.name, kind, color, size: file.size, text: '', pages: 0, pagesLabel: 'صفحة' };

  if (kind === 'صورة') {
    const img = await imageToJpeg(file);
    return { ...base, inline: { mimeType: img.mimeType, data: img.data }, note: 'صورة — سيقرأها المحرك ويحلل محتواها مباشرة' };
  }
  const buf = await file.arrayBuffer();
  let r = { text: '' };
  try {
    if (e === 'pdf') {
      r = await readPdf(buf);
      const letters = (r.text.match(/[\p{L}]/gu) || []).length;
      if (letters < r.pages * 40 && file.size < 19 * 1024 * 1024) {
        // PDF ممسوح ضوئياً: نرسله كاملاً للمحرك ليقرأه
        r.inline = { mimeType: 'application/pdf', data: toBase64(buf) };
        r.note = 'PDF ممسوح ضوئياً — سيقرأه المحرك بالتعرف الضوئي';
      }
    } else if (['docx', 'dotx', 'docm'].includes(e)) {
      r = { text: (await mammoth.extractRawText({ arrayBuffer: buf })).value };
    } else if (['xlsx', 'xls', 'xlsm', 'ods', 'csv', 'tsv', 'xlsb'].includes(e)) {
      r = readSheet(buf);
    } else if (['pptx', 'potx', 'ppsx', 'pptm'].includes(e)) {
      r = await readPptx(buf);
    } else if (['mdb', 'accdb'].includes(e)) {
      r = readAccess(buf);
    } else if (['odt', 'odp'].includes(e)) {
      r = await readOdf(buf);
    } else if (e === 'rtf') {
      r = { text: readRtf(new TextDecoder().decode(buf)) };
    } else if (['doc', 'ppt'].includes(e)) {
      r = { text: legacyText(buf), note: 'صيغة أوفيس قديمة — تم استخراج النص بشكل تقريبي، يفضل حفظ الملف بصيغة ' + (e === 'doc' ? 'docx' : 'pptx') };
    } else {
      let s = new TextDecoder('utf-8').decode(buf);
      if (looksBinary(s)) {
        s = legacyText(buf);
        if (!s) throw new Error('صيغة غير مدعومة');
      }
      if (['html', 'htm', 'xml'].includes(e)) s = new DOMParser().parseFromString(s, 'text/html').body?.innerText || s;
      r = { text: s };
    }
  } catch (err) {
    console.error(err);
    throw new Error('تعذر قراءة الملف: ' + (err.message || err));
  }
  const text = (r.text || '').replace(/\u0000/g, '').trim();
  if (!text && !r.inline) throw new Error('الملف لا يحتوي نصاً قابلاً للقراءة');
  return { ...base, ...r, text: text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) + '\n...[تم اقتطاع الباقي لطوله]' : text };
}

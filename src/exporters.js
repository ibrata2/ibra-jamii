// العرض والتصدير: HTML / Word / PDF / TXT / Markdown
import { marked } from 'marked';
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, BorderStyle, PageBreak, ExternalHyperlink, LevelFormat, Footer, PageNumber, ShadingType,
} from 'docx';
import html2pdf from 'html2pdf.js';
import { saveFile, nativePdf, isElectron } from './platform.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
marked.use({ gfm: true, breaks: false, renderer: { html: (t) => esc(t.text ?? t.raw ?? '') } });

export const isRtl = (s) => {
  const ar = (s.match(/[֐-ࣿיִ-ﻼ]/g) || []).length;
  const lat = (s.match(/[A-Za-zÀ-ɏЀ-ӿ]/g) || []).length;
  return ar >= lat && ar > 0;
};

export function mdToHtml(md) {
  const t = document.createElement('template');
  t.innerHTML = marked.parse(md || '');
  // اتجاه كل فقرة حسب لغتها الغالبة (عربي يمين، إنكليزي يسار)
  t.content.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,td,th,blockquote,ul,ol,table').forEach((el) => {
    el.setAttribute('dir', isRtl(el.textContent) ? 'rtl' : 'ltr');
  });
  t.content.querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
  return t.innerHTML;
}

function academicYear() {
  const d = new Date();
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? `${y} - ${y + 1}` : `${y - 1} - ${y}`;
}

const L = {
  ar: { report: 'تقرير بعنوان', research: 'بحث بعنوان', student: 'إعداد الطالب/ة', supervisor: 'إشراف', stage: 'المرحلة', subject: 'المادة', year: 'العام الدراسي', grad: 'بحث تخرج مقدم إلى', paper: 'ورقة علمية بعنوان', review: 'مراجعة أدبيات بعنوان' },
  en: { report: 'A Report on', research: 'A Research Paper on', student: 'Prepared by', supervisor: 'Supervised by', stage: 'Stage', subject: 'Subject', year: 'Academic Year', grad: 'A Graduation Project Submitted to', paper: 'A Scientific Paper on', review: 'A Literature Review on' },
};

export function coverData(item) {
  const m = item.meta || {};
  if (!['report', 'research'].includes(item.type)) return null;
  const lang = m.lang === 'en' ? 'en' : 'ar';
  const t = L[lang];
  const top = [m.university, m.college, m.department].filter(Boolean);
  let kind = item.type === 'report' ? t.report : t.research;
  if (item.type === 'research' && m.kind === 'paper') kind = t.paper;
  if (item.type === 'research' && m.kind === 'review') kind = t.review;
  if (item.type === 'research' && m.kind === 'grad') kind = (lang === 'ar' ? 'بحث تخرج بعنوان' : 'A Graduation Project on');
  return {
    lang, top, kind, title: m.topic || item.title,
    subject: m.subject ? `${t.subject}: ${m.subject}` : '',
    student: m.student ? [t.student, m.student + (m.stage ? ` — ${m.stage}` : '')] : null,
    supervisor: m.supervisor ? [t.supervisor, m.supervisor] : null,
    year: `${t.year} ${academicYear()}`,
  };
}

export function coverHtml(item) {
  const c = coverData(item);
  if (!c) return '';
  return `<div class="cover" dir="${c.lang === 'en' ? 'ltr' : 'rtl'}">
    <div class="c-top">${c.top.map(esc).join('<br>')}</div>
    <div class="c-mid"><div class="c-kind">${esc(c.kind)}</div><div class="c-orn"></div><div class="c-title">${esc(c.title)}</div>${c.subject ? `<div class="c-subj">${esc(c.subject)}</div>` : ''}</div>
    <div><div class="c-bottom">
      ${c.student ? `<div><b>${esc(c.student[0])}</b>${esc(c.student[1])}</div>` : '<div></div>'}
      ${c.supervisor ? `<div><b>${esc(c.supervisor[0])}</b>${esc(c.supervisor[1])}</div>` : '<div></div>'}
    </div><div class="c-year">${esc(c.year)}</div></div>
  </div><div class="page-break"></div>`;
}

export function sourcesHtml(item) {
  const s = item.sources || [];
  if (!s.length) return '';
  return `<div class="sources-box"><h3 dir="auto">روابط المصادر التي اعتمد عليها البحث على الإنترنت</h3><ol>${s.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a></li>`).join('')}</ol></div>`;
}

export function docBodyHtml(item) {
  return coverHtml(item) + `<div class="doc-content">${mdToHtml(item.md)}</div>` + sourcesHtml(item);
}

// ---------------- Word (.docx) ----------------
const FONT = { ascii: 'Times New Roman', hAnsi: 'Times New Roman', cs: 'Simplified Arabic', eastAsia: 'Times New Roman' };

function inlineRuns(tokens, rtl, style = {}) {
  const runs = [];
  for (const t of tokens || []) {
    switch (t.type) {
      case 'strong': runs.push(...inlineRuns(t.tokens, rtl, { ...style, bold: true })); break;
      case 'em': runs.push(...inlineRuns(t.tokens, rtl, { ...style, italics: true })); break;
      case 'del': runs.push(...inlineRuns(t.tokens, rtl, { ...style, strike: true })); break;
      case 'codespan': runs.push(new TextRun({ text: decode(t.text), font: 'Consolas', rightToLeft: false, ...style })); break;
      case 'br': runs.push(new TextRun({ text: '', break: 1 })); break;
      case 'link':
        runs.push(new ExternalHyperlink({ link: t.href, children: [new TextRun({ text: decode(t.text), style: 'Hyperlink', rightToLeft: rtl, font: FONT, ...style })] }));
        break;
      case 'text':
        if (t.tokens && t.tokens.length) runs.push(...inlineRuns(t.tokens, rtl, style));
        else runs.push(new TextRun({ text: decode(t.text), rightToLeft: rtl, font: FONT, boldComplexScript: style.bold, italicsComplexScript: style.italics, ...style }));
        break;
      default:
        if (t.text) runs.push(new TextRun({ text: decode(t.text), rightToLeft: rtl, font: FONT, ...style }));
    }
  }
  return runs;
}
function decode(s) {
  return String(s ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
const plain = (tokens) => (tokens || []).map((t) => (t.tokens ? plain(t.tokens) : decode(t.text || ''))).join('');

function para(tokens, opts = {}) {
  const txt = plain(tokens);
  const rtl = opts.rtl ?? isRtl(txt);
  return new Paragraph({
    bidirectional: rtl,
    alignment: opts.alignment ?? (opts.heading ? (rtl ? AlignmentType.RIGHT : AlignmentType.LEFT) : AlignmentType.JUSTIFIED),
    heading: opts.heading,
    spacing: opts.spacing ?? { after: 120, line: 360 },
    bullet: opts.bullet,
    numbering: opts.numbering,
    children: inlineRuns(tokens, rtl, opts.style),
  });
}

let numberingCounter = 0;
function tokensToDocx(tokens, out, numberingRefs, level = 0) {
  for (const t of tokens) {
    switch (t.type) {
      case 'heading': {
        const h = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6][t.depth - 1];
        out.push(para(t.tokens, { heading: h, alignment: t.depth === 1 ? AlignmentType.CENTER : undefined, spacing: { before: 240, after: 120 } }));
        break;
      }
      case 'paragraph': out.push(para(t.tokens)); break;
      case 'text': out.push(para(t.tokens || [{ type: 'text', text: t.text }])); break;
      case 'list': {
        let ref;
        if (t.ordered) { ref = 'num' + (++numberingCounter); numberingRefs.push(ref); }
        for (const it of t.items) {
          const first = it.tokens.find((x) => x.type === 'text' || x.type === 'paragraph');
          const inl = first ? (first.tokens || [{ type: 'text', text: first.text }]) : [{ type: 'text', text: it.text }];
          if (it.task) inl.unshift({ type: 'text', text: it.checked ? '☑ ' : '☐ ' });
          out.push(para(inl, t.ordered ? { numbering: { reference: ref, level: Math.min(level, 2) }, alignment: undefined } : { bullet: { level: Math.min(level, 2) } }));
          const rest = it.tokens.filter((x) => x !== first);
          if (rest.length) tokensToDocx(rest, out, numberingRefs, level + 1);
        }
        break;
      }
      case 'blockquote': {
        const inner = [];
        tokensToDocx(t.tokens, inner, numberingRefs, level);
        inner.forEach((p) => out.push(p));
        break;
      }
      case 'table': {
        const allText = plain(t.header.flatMap((h) => h.tokens)) + t.rows.map((r) => plain(r.flatMap((c) => c.tokens))).join(' ');
        const rtl = isRtl(allText);
        const cell = (c, head) => new TableCell({
          children: [para(c.tokens, { rtl: isRtl(plain(c.tokens)) || (rtl && !plain(c.tokens).match(/[A-Za-z]/)), alignment: AlignmentType.CENTER, spacing: { after: 40, line: 300 }, style: head ? { bold: true } : {} })],
          shading: head ? { type: ShadingType.CLEAR, fill: 'FBE3E5', color: 'auto' } : undefined,
          margins: { top: 60, bottom: 60, left: 100, right: 100 },
        });
        out.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: rtl,
          rows: [new TableRow({ tableHeader: true, children: t.header.map((h) => cell(h, true)) }), ...t.rows.map((r) => new TableRow({ children: r.map((c) => cell(c, false)) }))],
        }));
        out.push(new Paragraph({ children: [] }));
        break;
      }
      case 'code':
        for (const line of t.text.split('\n')) out.push(new Paragraph({ children: [new TextRun({ text: line, font: 'Consolas', size: 20 })] }));
        break;
      case 'hr':
        out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E60012', space: 1 } }, children: [] }));
        break;
      default: break;
    }
  }
}

function docxCover(item) {
  const c = coverData(item);
  if (!c) return [];
  const rtl = c.lang !== 'en';
  const P = (text, size, opts = {}) => new Paragraph({
    alignment: AlignmentType.CENTER, bidirectional: rtl, spacing: { after: opts.after ?? 80, before: opts.before ?? 0 },
    children: [new TextRun({ text, size, sizeComplexScript: size, bold: opts.bold, boldComplexScript: opts.bold, color: opts.color, rightToLeft: rtl, font: FONT })],
  });
  const out = [];
  c.top.forEach((t) => out.push(P(t, 30, { bold: true })));
  out.push(P('', 24, { before: 1600 }));
  out.push(P(c.kind, 30, { color: 'B0000E', bold: true }));
  out.push(P(c.title, 48, { bold: true, color: '141416', before: 200, after: 200 }));
  if (c.subject) out.push(P(c.subject, 28));
  out.push(P('', 24, { before: 1800 }));
  if (c.student) { out.push(P(c.student[0], 26, { color: 'B0000E', bold: true })); out.push(P(c.student[1], 28, { after: 240 })); }
  if (c.supervisor) { out.push(P(c.supervisor[0], 26, { color: 'B0000E', bold: true })); out.push(P(c.supervisor[1], 28, { after: 240 })); }
  out.push(P(c.year, 26, { before: 400 }));
  out.push(new Paragraph({ children: [new PageBreak()] }));
  return out;
}

export async function buildDocx(item) {
  numberingCounter = 0;
  const body = [];
  const refs = [];
  tokensToDocx(marked.lexer(item.md || ''), body, refs);
  if (item.sources?.length) {
    body.push(para([{ type: 'text', text: 'روابط المصادر التي اعتمد عليها البحث على الإنترنت' }], { heading: HeadingLevel.HEADING_3 }));
    item.sources.forEach((s, i) => body.push(new Paragraph({ children: [new TextRun({ text: `${i + 1}. ` }), new ExternalHyperlink({ link: s.url, children: [new TextRun({ text: s.title, style: 'Hyperlink' })] })] })));
  }
  const rtlDoc = isRtl((item.md || '').slice(0, 3000));
  const doc = new Document({
    creator: 'ابرا جامعي — IBRA Jamii',
    title: item.title,
    styles: {
      default: { document: { run: { font: FONT, size: 28, sizeComplexScript: 28 }, paragraph: { spacing: { line: 360 } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 40, sizeComplexScript: 40, bold: true, boldComplexScript: true, color: '141416', font: FONT }, paragraph: { spacing: { before: 360, after: 200 } } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 34, sizeComplexScript: 34, bold: true, boldComplexScript: true, color: '141416', font: FONT }, paragraph: { spacing: { before: 300, after: 140 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: 'E60012', space: 2 } } } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 30, sizeComplexScript: 30, bold: true, boldComplexScript: true, color: '3A3A40', font: FONT } },
        { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 28, sizeComplexScript: 28, bold: true, boldComplexScript: true, font: FONT } },
      ],
    },
    numbering: {
      config: refs.map((r) => ({
        reference: r,
        levels: [0, 1, 2].map((lv) => ({ level: lv, format: lv === 1 ? LevelFormat.LOWER_LETTER : LevelFormat.DECIMAL, text: lv === 1 ? `%${lv + 1})` : `%${lv + 1}.`, alignment: AlignmentType.START, style: { paragraph: { indent: { start: 500 + lv * 400, hanging: 360 } } } })),
      })),
    },
    sections: [{
      properties: { page: { margin: { top: 1300, bottom: 1300, left: 1300, right: 1300 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: rtlDoc, children: [new TextRun({ children: [PageNumber.CURRENT], size: 22 })] })] }) },
      children: [...docxCover(item), ...body],
    }],
  });
  return Packer.toBlob(doc);
}

// ---------------- PDF ----------------
function printableHtml(item) {
  return `<div class="doc">${docBodyHtml(item)}</div>`;
}

export async function buildPdf(item) {
  const html = printableHtml(item);
  if (isElectron) {
    const b = await nativePdf(html, item.title);
    if (b) return b;
  }
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:688px;background:#fff;color:#111;';
  holder.innerHTML = `<div class="pdf-sheet" style="padding:0 8px;font-size:16px">${html}</div>`;
  holder.querySelectorAll('.page-break').forEach((c) => c.remove());
  holder.querySelectorAll('.cover').forEach((c) => { c.style.minHeight = '0'; c.style.height = '950px'; c.style.margin = '0 0 60px'; });
  // ترقيم القوائم يدوياً (لأن محرك الرسم لا يضع الأرقام بالجهة الصحيحة)
  holder.querySelectorAll('ol, ul').forEach((list) => {
    list.style.listStyle = 'none';
    let n = parseInt(list.getAttribute('start') || '1', 10);
    [...list.children].forEach((li) => {
      if (li.tagName !== 'LI') return;
      const m = document.createElement('span');
      m.textContent = list.tagName === 'OL' ? (n++) + '. ' : '• ';
      m.style.fontWeight = '700';
      li.prepend(m);
    });
  });
  document.body.appendChild(holder);
  try {
    await document.fonts.ready;
    return await html2pdf().set({
      margin: [14, 14, 16, 14],
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', letterRendering: false },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'avoid-all'], avoid: ['tr', 'li', 'h2', 'h3', 'h4', 'p'] },
    }).from(holder.firstElementChild).outputPdf('blob');
  } finally {
    holder.remove();
  }
}

// ---------------- نص / Markdown / HTML ----------------
function mdToPlain(md) {
  return md.replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
}

export function coverText(item) {
  const c = coverData(item);
  if (!c) return '';
  return [...c.top, '', c.kind, c.title, c.subject, '', c.student?.join(': '), c.supervisor?.join(': '), c.year].filter((x) => x !== undefined && x !== null).join('\n') + '\n\n' + '─'.repeat(30) + '\n\n';
}

export async function exportItem(item, fmt) {
  const base = (item.title || 'ابرا جامعي').slice(0, 80);
  let blob, name;
  if (fmt === 'docx') { blob = await buildDocx(item); name = base + '.docx'; }
  else if (fmt === 'pdf') { blob = await buildPdf(item); name = base + '.pdf'; }
  else if (fmt === 'txt') {
    const src = (item.sources || []).map((s, i) => `${i + 1}. ${s.title} — ${s.url}`).join('\n');
    blob = new Blob(['﻿' + coverText(item) + mdToPlain(item.md) + (src ? '\n\nروابط المصادر:\n' + src : '')], { type: 'text/plain;charset=utf-8' });
    name = base + '.txt';
  } else if (fmt === 'md') {
    blob = new Blob([item.md], { type: 'text/markdown;charset=utf-8' }); name = base + '.md';
  } else if (fmt === 'html') {
    let css = '';
    try { css = await (await fetch('css/doc.css')).text(); css = css.replace(/@font-face\{[^}]+\}/g, ''); } catch {}
    const page = `<!doctype html><html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(item.title)}</title><style>body{max-width:820px;margin:30px auto;padding:0 20px;font-size:17px;background:#fff;color:#111}${css}</style></head><body><div class="doc" dir="auto">${docBodyHtml(item)}</div></body></html>`;
    blob = new Blob([page], { type: 'text/html;charset=utf-8' }); name = base + '.html';
  }
  return saveFile(blob, name);
}

export const EXPORT_FORMATS = [
  ['docx', 'Word', '.docx', 'word'],
  ['pdf', 'PDF', '.pdf', 'pdf'],
  ['txt', 'نص عادي', '.txt', 'file'],
  ['md', 'Markdown', '.md', 'file'],
  ['html', 'صفحة ويب', '.html', 'globe'],
];

import { paintIcons, iconSvg } from './icons.js';
import { LANGUAGES, langName } from './languages.js';
import { getSettings, saveSettings, putItem, allItems, deleteItem, getItem, importItems, uid } from './store.js';
import { extractFile } from './extract.js';
import { generate, listModels, PROVIDERS, aiConfig } from './ai.js';
import { SYSTEM, ANALYZE_ACTIONS, analyzePrompt, reportPrompt, researchPrompt, translatePrompt } from './prompts.js';
import { docBodyHtml, exportItem, EXPORT_FORMATS, mdToHtml } from './exporters.js';
import { saveFile, openExternal, openInApp, openAssistantWindow, copyText, readClipboard, isElectron, isNative } from './platform.js';
import { SITES, sitePrompt } from './sites.js';
import { cleanMarkdown, joinCont } from './textfix.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const APP_VERSION = '1.3.2';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ============ تنبيهات ============
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 3200);
}

// ============ المظهر ============
function applyTheme() {
  const s = getSettings();
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--result-font', (s.font || 17) + 'px');
  const label = { system: 'المظهر: تلقائي', light: 'المظهر: فاتح', dark: 'المظهر: داكن' }[s.theme] || 'المظهر';
  $('#themeLabel').textContent = label; $('#themeLabel2').textContent = label;
  $$('#themeToggle i, #themeToggle2 i').forEach((i) => { i.dataset.icon = s.theme === 'system' ? 'refresh' : dark ? 'moon' : 'sun'; });
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = dark ? '#0a0a0c' : '#f6f6f8';
  paintIcons();
}
function toggleTheme() {
  const order = ['system', 'light', 'dark'];
  const next = order[(order.indexOf(getSettings().theme) + 1) % 3];
  saveSettings({ theme: next });
  $('#setTheme').value = next;
  applyTheme();
  toast({ system: 'المظهر تلقائي حسب الجهاز', light: 'المظهر الفاتح', dark: 'المظهر الداكن' }[next]);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ============ التنقل ============
function go(page) {
  if (page === 'assistant') { openAssistantNative(); $('#moreSheet').classList.add('hidden'); return; }
  if (page === 'more') { $('#moreSheet').classList.remove('hidden'); return; }
  $('#moreSheet').classList.add('hidden');
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === 'page-' + page));
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $$('#bottomNav button').forEach((b) => b.classList.toggle('active', b.dataset.page === page || (b.dataset.page === 'more' && ['settings', 'about'].includes(page))));
  $('.main').scrollTop = 0;
  if (page === 'library') renderLibrary();
  if (page === 'assistant' && !$('#assistantBody iframe')) loadAssistantFrame();
}
$$('[data-page]').forEach((b) => b.addEventListener('click', () => go(b.dataset.page)));
$('#moreSheet').addEventListener('click', (e) => { if (e.target.id === 'moreSheet') e.target.classList.add('hidden'); });
$('#themeToggle').addEventListener('click', toggleTheme);
$('#themeToggle2').addEventListener('click', () => { toggleTheme(); $('#moreSheet').classList.add('hidden'); });

// روابط خارجية
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[target=_blank]');
  if (a && (isElectron || isNative)) { e.preventDefault(); openExternal(a.href); }
});

// ============ أزرار الاختيار ============
function segValue(seg) { return seg.querySelector('button.on')?.dataset.v; }
$$('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
}));
$$('.range').forEach((r) => {
  const out = r.closest('.opt').querySelector('.range-val');
  r.addEventListener('input', () => (out.textContent = r.value));
});

// ============ بطاقة النتيجة ============
function resultCard(host, { title, replace = true }) {
  if (replace) host.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'result';
  el.innerHTML = `
    <div class="result-bar">
      <div class="result-title"><span class="dot live"></span><span class="rt-text"></span></div>
      <div class="result-tools">
        <button class="btn ghost sm r-stop"><i data-icon="stop"></i>إيقاف</button>
        <button class="btn ghost sm r-copy hidden"><i data-icon="copy"></i>نسخ</button>
        <div class="dl-menu hidden">
          <button class="btn primary sm r-dl"><i data-icon="download"></i>تحميل</button>
          <div class="dl-list">${EXPORT_FORMATS.map(([f, n, x, ic]) => `<button data-f="${f}"><i data-icon="${ic}"></i>${n}<span class="ext">${x}</span></button>`).join('')}</div>
        </div>
      </div>
    </div>
    <div class="result-body"><div class="doc"><div class="loader"><div class="spinner"></div><span class="ld-text">جاري التحضير...</span></div></div></div>
    <div class="result-foot hidden">
      <button class="btn primary r-copy2"><i data-icon="copy"></i>نسخ النص</button>
      <button class="btn ghost r-word"><i data-icon="word"></i>تحميل Word</button>
      <button class="btn ghost r-pdf"><i data-icon="pdf"></i>تحميل PDF</button>
      <button class="btn ghost r-cont" title="إذا توقف النص قبل النهاية"><i data-icon="refresh"></i>إكمال النص</button>
    </div>`;
  el.querySelector('.rt-text').textContent = title;
  host.prepend(el);
  paintIcons(el);
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const docEl = el.querySelector('.doc');
  const ctrl = new AbortController();
  let md = '', item = null, raf = 0;
  el.querySelector('.r-stop').onclick = () => ctrl.abort();
  const dl = el.querySelector('.dl-menu');
  el.querySelector('.r-dl').onclick = (e) => { e.stopPropagation(); dl.classList.toggle('open'); };
  document.addEventListener('click', () => dl.classList.remove('open'));
  dl.querySelectorAll('.dl-list button').forEach((b) => b.onclick = async () => {
    dl.classList.remove('open');
    if (!item) return;
    const t = b.dataset.f === 'pdf' ? '⏳ جاري تجهيز PDF...' : '⏳ جاري التجهيز...';
    toast(t);
    try {
      const r = await exportItem(item, b.dataset.f);
      if (r === 'docs') toast('تم الحفظ في مجلد Documents/IBRA Jamii', 'ok');
      else if (r) toast('تم التحميل ✔', 'ok');
    } catch (err) { console.error(err); toast('تعذر التصدير: ' + err.message, 'err'); }
  });
  const doCopy = async () => {
    const ok = await copyText(docEl.innerText.replace(/\n{3,}/g, '\n\n').trim());
    toast(ok ? 'تم نسخ النص ✔' : 'تعذر النسخ', ok ? 'ok' : 'err');
  };
  el.querySelector('.r-copy').onclick = doCopy;
  el.querySelector('.r-copy2').onclick = doCopy;
  const quickDl = async (f) => {
    if (!item) return;
    toast(f === 'pdf' ? '⏳ جاري تجهيز PDF...' : '⏳ جاري التجهيز...');
    try { const r = await exportItem(item, f); if (r === 'docs') toast('تم الحفظ في مجلد Documents/IBRA Jamii', 'ok'); else if (r) toast('تم التحميل ✔', 'ok'); }
    catch (err) { toast('تعذر التصدير: ' + err.message, 'err'); }
  };
  el.querySelector('.r-word').onclick = () => quickDl('docx');
  el.querySelector('.r-pdf').onclick = () => quickDl('pdf');
  // إكمال نص توقف قبل نهايته
  el.querySelector('.r-cont').onclick = async (ev) => {
    if (!item) return;
    const btn = ev.currentTarget; btn.disabled = true;
    const st = (t) => { let s2 = el.querySelector('.live-st'); if (!s2) { s2 = document.createElement('div'); s2.className = 'live-st'; el.querySelector('.result-body').appendChild(s2); } s2.textContent = t; s2.hidden = !t; };
    st('⏳ جاري إكمال النص...');
    let add = '';
    try {
      const tail = item.md.slice(-6000);
      const req = item.meta?.req ? `الطلب الأصلي:\n${item.meta.req.slice(0, 120000)}\n\n===\n\n` : '';
      const r = await generate({
        system: item.meta?.system || SYSTEM,
        parts: [req + 'هذا آخر ما كُتب من الإجابة، وقد توقف قبل أن يكتمل:\n\n---\n' + tail + '\n---\n\nأكمل الإجابة من الكلمة التي توقفت عندها بالضبط، بنفس اللغة والأسلوب والتنسيق (Markdown). لا تعِد كتابة آخر عنوان ولا آخر فقرة ولا أي شيء مكتوب أعلاه، ولا تكتب أي مقدمة. إذا كانت الإجابة مكتملة فعلاً اكتب فقط: [مكتمل]'],
        maxTokens: 16000,
        onDelta: (d) => { add += d; docEl.innerHTML = docBodyHtml({ ...item, md: cleanMarkdown(joinCont(item.md, add)) }); },
        onWait: (n) => st(`⏳ المحرك المجاني: يكمل بعد ${n} ثانية...`),
      });
      const extra = r.text.trim();
      if (!extra || extra.includes('[مكتمل]')) { toast('النص مكتمل ✔', 'ok'); docEl.innerHTML = docBodyHtml(item); }
      else {
        item.md = cleanMarkdown(joinCont(item.md, extra));
        item.title = item.title.replace(' (غير مكتمل)', '');
        await putItem(item);
        md = item.md;
        docEl.innerHTML = docBodyHtml(item);
        toast('تم إكمال النص ✔', 'ok');
      }
    } catch (err) { toast(err.message, 'err'); docEl.innerHTML = docBodyHtml(item); }
    st(''); btn.disabled = false;
  };

  return {
    signal: ctrl.signal,
    status(t) {
      const l = el.querySelector('.ld-text');
      if (l && !md) { l.textContent = t; return; }
      let st = el.querySelector('.live-st');
      if (!st) { st = document.createElement('div'); st.className = 'live-st'; el.querySelector('.result-body').appendChild(st); }
      st.textContent = t; st.hidden = !t;
    },
    delta(d) {
      md += d;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; docEl.innerHTML = mdToHtml(cleanMarkdown(md)); });
    },
    finish(it) {
      cancelAnimationFrame(raf);
      it.md = cleanMarkdown(it.md);
      item = it; md = it.md;
      docEl.innerHTML = docBodyHtml(it);
      el.querySelector('.dot').classList.remove('live');
      el.querySelector('.r-stop').classList.add('hidden');
      el.querySelector('.r-copy').classList.remove('hidden');
      el.querySelector('.result-foot').classList.remove('hidden');
      dl.classList.remove('hidden');
    },
    fail(err, requestText) {
      cancelAnimationFrame(raf);
      el.querySelector('.dot').classList.remove('live');
      el.querySelector('.dot').style.background = 'var(--danger)';
      el.querySelector('.r-stop').classList.add('hidden');
      if (err.aborted && md) { this.partial = true; return; }
      if (err.needsKey) {
        docEl.innerHTML = `<div class="nokey">
          <p><b>${esc(err.message)}</b></p>
          <div class="nokey-btns">
            <button class="btn primary nk-key"><i data-icon="sparkle"></i>تفعيل مجاني بخطوتين</button>
            <button class="btn ghost nk-assist"><i data-icon="sparkle"></i>المساعد الذكي</button>
          </div>
          ${requestText ? `<p class="muted small">أو انسخ طلبك جاهزاً وافتحه بموقع مجاني:</p><div class="nokey-sites">${SITES[0].items.slice(0, 4).map((x, i) => `<button class="btn ghost sm nk-site" data-i="${i}">${esc(x.name)}</button>`).join('')}</div>` : ''}
        </div>`;
        paintIcons(docEl);
        docEl.querySelector('.nk-key').onclick = () => showWelcome(true);
        docEl.querySelector('.nk-assist').onclick = async () => { if (requestText) { await copyText(requestText); toast('تم نسخ طلبك — الصقه بالمساعد', 'ok'); } openAssistant(); };
        docEl.querySelectorAll('.nk-site').forEach((b) => b.onclick = async () => {
          await copyText(requestText); toast('تم نسخ طلبك — الصقه بالموقع', 'ok');
          openInApp(SITES[0].items[+b.dataset.i].url);
        });
        return;
      }
      docEl.innerHTML = `<p style="color:var(--danger);font-weight:700">⚠️ ${esc(err.message)}</p>`;
    },
    get md() { return md; },
  };
}

async function runJob(host, { title, type, meta, system = SYSTEM, parts, maxTokens, grounding, statusText }) {
  const card = resultCard(host, { title });
  card.status(statusText || 'جاري الكتابة...');
  try {
    const r = await generate({ system, parts, maxTokens, grounding, signal: card.signal, onDelta: (d) => { card.status(''); card.delta(d); }, onWait: (n) => card.status(card.md ? `⏳ النص طويل — يكمل الكتابة تلقائياً بعد ${n} ثانية...` : `المحرك المجاني: يبدأ بعد ${n} ثانية...`), onContinue: () => card.delta('\n\n') });
    const md = cleanMarkdown(r.text);
    if (!md) throw new Error('لم يرجع المحرك أي نص — أعد المحاولة');
    const req = parts.filter((x) => typeof x === 'string').join('\n\n').slice(0, 300000);
    const item = await putItem({ id: uid(), type, title, md, sources: r.sources || [], meta: { ...meta, req, system } });
    card.finish(item);
    return item;
  } catch (err) {
    console.error(err);
    if (err.aborted && card.md.trim()) {
      const item = await putItem({ id: uid(), type, title: title + ' (غير مكتمل)', md: card.md, sources: [], meta });
      card.finish(item);
      toast('تم الإيقاف وحُفظ الجزء المكتوب', '');
      return item;
    }
    const reqText = parts.filter((x) => typeof x === 'string').join('\n\n');
    card.fail(err, reqText);
    if (!err.aborted && !err.needsKey) toast(err.message, 'err');
  }
}

// ============ تحليل الملفات ============
let current = null; // الملف المستخرج
const fileInput = $('#fileInput');
const dz = $('#dropzone');
dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag'); });
dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('drag'); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); });
fileInput.addEventListener('change', () => { if (fileInput.files[0]) loadFile(fileInput.files[0]); fileInput.value = ''; });

const fmtSize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' ميغابايت' : Math.max(1, Math.round(n / 1024)) + ' كيلوبايت';

async function loadFile(file) {
  $('#fileInfo').classList.remove('hidden');
  $('#extractPreview').classList.add('hidden');
  $('#fiName').textContent = file.name;
  $('#fiMeta').textContent = 'جاري قراءة الملف...';
  $('#fiIcon').textContent = '...';
  current = null;
  try {
    const r = await extractFile(file);
    current = r;
    $('#fiIcon').textContent = r.kind;
    $('#fiIcon').style.background = r.color;
    const bits = [fmtSize(r.size)];
    if (r.pages) bits.push(`${r.pages} ${r.pagesLabel}`);
    if (r.text) bits.push(`${r.text.length.toLocaleString('ar')} حرف`);
    if (r.note) bits.push(r.note);
    $('#fiMeta').textContent = bits.join(' · ');
    $('#fiPreviewBtn').classList.toggle('hidden', !r.text);
    $('#extractPreview').textContent = r.text.slice(0, 20000) + (r.text.length > 20000 ? '\n...' : '');
    toast('تمت قراءة الملف ✔ اختر ما تريد', 'ok');
  } catch (err) {
    $('#fiIcon').textContent = '!';
    $('#fiIcon').style.background = 'var(--danger)';
    $('#fiMeta').textContent = err.message;
    toast(err.message, 'err');
  }
}
$('#fiPreviewBtn').onclick = () => $('#extractPreview').classList.toggle('hidden');
$('#fiClear').onclick = () => { current = null; $('#fileInfo').classList.add('hidden'); $('#extractPreview').classList.add('hidden'); };

function sourceParts(src) {
  const parts = [];
  if (src.text) parts.push(`[الملف: ${src.name}]\n\n${src.text}`);
  if (src.inline) parts.push(src.inline);
  return parts;
}

$('#analyzeActions').addEventListener('click', async (e) => {
  const b = e.target.closest('.action'); if (!b) return;
  const action = b.dataset.action;
  const pasted = $('#pasteText').value.trim();
  const src = current || (pasted ? { name: 'نص ملصوق', text: pasted } : null);
  if (!src) { toast('ارفع ملفاً أو الصق نصاً أولاً', 'err'); dz.scrollIntoView({ behavior: 'smooth' }); return; }
  const lang = segValue($('#analyzeLang'));
  const a = ANALYZE_ACTIONS[action];
  b.classList.add('busy');
  const big = (src.text || '').length;
  const maxTokens = ['translate', 'rephrase'].includes(action) ? 60000 : action === 'detailed' ? 32000 : 16000;
  await runJob($('#analyzeResult'), {
    title: `${a.title} — ${src.name}`,
    type: 'analyze',
    meta: { action, lang, file: src.name },
    parts: [analyzePrompt(action, lang, $('#analyzeNote').value.trim()), ...sourceParts(src)],
    maxTokens,
    statusText: big > 60000 ? 'الملف كبير — قد يستغرق دقيقة أو أكثر...' : 'جاري التحليل...',
  });
  b.classList.remove('busy');
});

// ============ التقارير والبحوث ============
$$('.mini-file input').forEach((inp) => inp.addEventListener('change', async () => {
  const info = inp.closest('.mini-file').querySelector('.mini-file-info');
  inp._data = null;
  if (!inp.files[0]) { info.textContent = 'لم يتم اختيار ملف'; return; }
  info.textContent = 'جاري القراءة...';
  try {
    inp._data = await extractFile(inp.files[0]);
    info.textContent = '✔ ' + inp.files[0].name + (inp._data.text ? ` (${inp._data.text.length.toLocaleString('ar')} حرف)` : '');
  } catch (err) { info.textContent = '⚠️ ' + err.message; }
}));

function formData(form) {
  const f = {};
  $$('input[name], select[name], textarea[name]', form).forEach((el) => {
    if (el.type === 'file') return;
    f[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value.trim();
  });
  $$('.seg[data-name]', form).forEach((s) => (f[s.dataset.name] = segValue(s)));
  f.sources = f.sources === 'yes';
  const ref = form.querySelector('input[type=file]')?._data;
  f.hasRef = !!ref;
  return { f, ref };
}

async function submitDoc(form, type) {
  const { f, ref } = formData(form);
  if (!f.topic) { toast('اكتب العنوان أولاً', 'err'); return; }
  const btn = form.querySelector('[type=submit]');
  btn.disabled = true;
  const grounded = f.sources && aiConfig().provider === 'gemini';
  const prompt = type === 'report' ? reportPrompt(f, grounded) : researchPrompt(f, grounded);
  const mult = f.lang === 'both' ? 2 : 1;
  const maxTokens = Math.min(65000, Math.round(f.pages * 900 * mult) + 4000);
  await runJob($(type === 'report' ? '#reportResult' : '#researchResult'), {
    title: f.topic,
    type,
    meta: { ...f },
    parts: [prompt, ...(ref ? sourceParts(ref) : [])],
    maxTokens,
    grounding: grounded,
    statusText: grounded ? 'جاري البحث في المصادر والكتابة... (قد يستغرق دقيقة أو أكثر)' : 'جاري الكتابة... (قد يستغرق دقيقة أو أكثر)',
  });
  btn.disabled = false;
}
$('#reportForm').addEventListener('submit', (e) => { e.preventDefault(); submitDoc(e.target, 'report'); });
$('#researchForm').addEventListener('submit', (e) => { e.preventDefault(); submitDoc(e.target, 'research'); });

// ============ الترجمة ============
const trFrom = $('#trFrom'), trTo = $('#trTo');
trFrom.innerHTML = '<option value="auto">اكتشاف تلقائي</option>' + LANGUAGES.map(([c, ar, en]) => `<option value="${c}">${ar} — ${en}</option>`).join('');
trTo.innerHTML = LANGUAGES.map(([c, ar, en]) => `<option value="${c}">${ar} — ${en}</option>`).join('');
trFrom.value = 'auto'; trTo.value = 'ar';
$('#trSwap').onclick = () => {
  if (trFrom.value === 'auto') { trFrom.value = trTo.value === 'ar' ? 'en' : trTo.value; trTo.value = 'ar'; return; }
  [trFrom.value, trTo.value] = [trTo.value, trFrom.value];
};
const trSource = $('#trSource');
trSource.addEventListener('input', () => ($('#trCount').textContent = trSource.value.length.toLocaleString('ar') + ' حرف'));
let trFileData = null, lastTr = null;
$('#trFile').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  toast('جاري قراءة الملف...');
  try {
    trFileData = await extractFile(file);
    trSource.value = trFileData.text || `[${file.name}] — سيُقرأ المحتوى مباشرة من الملف`;
    trSource.dispatchEvent(new Event('input'));
    toast('تمت قراءة الملف ✔', 'ok');
  } catch (err) { toast(err.message, 'err'); }
});
trSource.addEventListener('input', () => { if (trFileData && !trSource.value.startsWith('[')) { /* تعديل يدوي */ } });

function chunkText(s, size = 14000) {
  const out = [];
  const paras = s.split(/\n{2,}/);
  let cur = '';
  for (const p of paras) {
    if ((cur + '\n\n' + p).length > size && cur) { out.push(cur); cur = p; }
    else cur = cur ? cur + '\n\n' + p : p;
    while (cur.length > size * 1.4) { out.push(cur.slice(0, size)); cur = cur.slice(size); }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

$('#trGo').onclick = async () => {
  const text = trSource.value.trim();
  const useInline = trFileData?.inline && text.startsWith('[');
  if (!text) { toast('اكتب نصاً أو ارفع ملفاً', 'err'); return; }
  const from = trFrom.value === 'auto' ? '' : `${langName(trFrom.value)[1]} (${langName(trFrom.value)[2]})`;
  const to = `${langName(trTo.value)[1]} (${langName(trTo.value)[2]})`;
  const out = $('#trOutput');
  const btn = $('#trGo');
  btn.disabled = true;
  out.innerHTML = '<div class="loader"><div class="spinner"></div><span>جاري الترجمة...</span></div>';
  let md = '', raf = 0;
  const render = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; out.innerHTML = mdToHtml(md); }); };
  try {
    const chunks = useInline ? [null] : chunkText(text);
    for (let i = 0; i < chunks.length; i++) {
      if (chunks.length > 1) toast(`ترجمة الجزء ${i + 1} من ${chunks.length}`);
      const parts = [translatePrompt(from, to)];
      if (chunks[i]) parts.push(chunks[i]); else parts.push(trFileData.inline);
      const r = await generate({ system: SYSTEM, parts, maxTokens: 30000, onDelta: (d) => { md += d; render(); }, onWait: (n) => { if (!md) out.innerHTML = `<div class="loader"><div class="spinner"></div><span>المحرك المجاني: يبدأ بعد ${n} ثانية...</span></div>`; else toast(`الجزء التالي بعد ${n} ثانية`); } });
      md = md.trimEnd() + '\n\n';
    }
    cancelAnimationFrame(raf);
    out.innerHTML = mdToHtml(md);
    const name = trFileData?.name || text.slice(0, 40).replace(/\s+/g, ' ');
    lastTr = await putItem({ id: uid(), type: 'translate', title: `ترجمة إلى ${langName(trTo.value)[1]} — ${name}`, md: md.trim(), sources: [], meta: { from: trFrom.value, to: trTo.value } });
    toast('تمت الترجمة ✔ وحُفظت في المستودع', 'ok');
  } catch (err) {
    out.innerHTML = `<p style="color:var(--danger);font-weight:700">⚠️ ${esc(err.message)}</p>`;
    toast(err.message, 'err');
  }
  btn.disabled = false;
};
$('#trCopy').onclick = async () => {
  const ok = await copyText($('#trOutput').innerText.trim());
  toast(ok ? 'تم النسخ ✔' : 'تعذر النسخ', ok ? 'ok' : 'err');
};
$('#trSave').onclick = () => { if (!lastTr) { toast('لا توجد ترجمة بعد', 'err'); return; } openViewer(lastTr); };

// ============ المستودع ============
const TYPE_NAME = { report: 'تقرير', research: 'بحث', translate: 'ترجمة', analyze: 'تحليل' };
let libFilter = 'all';
$('#libFilter').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c) return;
  libFilter = c.dataset.v;
  $$('#libFilter .chip').forEach((x) => x.classList.toggle('on', x === c));
  renderLibrary();
});
$('#libSearch').addEventListener('input', () => renderLibrary());

async function renderLibrary() {
  const q = $('#libSearch').value.trim().toLowerCase();
  const items = (await allItems()).filter((it) => (libFilter === 'all' || it.type === libFilter) && (!q || (it.title + ' ' + it.md).toLowerCase().includes(q)));
  const grid = $('#libGrid');
  if (!items.length) {
    grid.innerHTML = `<div class="empty"><i data-icon="archive"></i><p>${q ? 'لا توجد نتائج' : 'المستودع فارغ — كل ما تنشئه يُحفظ هنا تلقائياً'}</p></div>`;
    paintIcons(grid); return;
  }
  grid.innerHTML = items.map((it) => `
    <div class="lib-card" data-id="${it.id}">
      <div class="lib-meta"><span class="badge">${TYPE_NAME[it.type] || ''}</span><span>${new Date(it.createdAt).toLocaleDateString('ar-IQ')}</span></div>
      <h4>${esc(it.title)}</h4>
      <p>${esc(it.md.replace(/[#*>|`_-]/g, ' ').slice(0, 220))}</p>
      <div class="lib-meta"><span>${it.md.length.toLocaleString('ar')} حرف</span>
        <button class="btn ghost sm icon-only lib-del" title="حذف"><i data-icon="trash"></i></button></div>
    </div>`).join('');
  paintIcons(grid);
}
$('#libGrid').addEventListener('click', async (e) => {
  const card = e.target.closest('.lib-card'); if (!card) return;
  const id = card.dataset.id;
  if (e.target.closest('.lib-del')) {
    e.stopPropagation();
    if (confirm('حذف هذا العنصر من المستودع نهائياً؟')) { await deleteItem(id); renderLibrary(); toast('تم الحذف'); }
    return;
  }
  openViewer(await getItem(id));
});

function openViewer(item) {
  $('#viewerTitle').textContent = item.title;
  const body = $('#viewerBody');
  body.innerHTML = '';
  const c = resultCard(body, { title: TYPE_NAME[item.type] || 'مستند' });
  c.finish(item);
  $('#viewer').classList.remove('hidden');
}
$('#viewerClose').onclick = () => $('#viewer').classList.add('hidden');
$('#viewer').addEventListener('click', (e) => { if (e.target.id === 'viewer') e.target.classList.add('hidden'); });

$('#libBackup').onclick = async () => {
  const items = await allItems();
  const blob = new Blob([JSON.stringify({ app: 'ibra-jamii', version: APP_VERSION, items }, null, 1)], { type: 'application/json' });
  await saveFile(blob, `IBRA Jamii backup ${new Date().toISOString().slice(0, 10)}.json`);
};
$('#libRestore').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    await importItems(j.items || []);
    toast(`تم استرجاع ${(j.items || []).length} عنصر ✔`, 'ok');
    renderLibrary();
  } catch { toast('ملف النسخة الاحتياطية غير صالح', 'err'); }
});

// ============ الإعدادات ============
function loadSettingsForm() {
  const s = getSettings();
  $('#setProvider').value = s.provider;
  $('#setKey').value = (s.keys && s.keys[s.provider]) || s.key || '';
  $('#setModel').value = s.model || PROVIDERS[s.provider].model;
  $('#setBaseUrl').value = s.baseUrl || '';
  $('#setTheme').value = s.theme;
  $('#setFont').value = s.font;
  updateProviderUi();
}
function updateProviderUi() {
  const p = $('#setProvider').value;
  $$('.needs-key').forEach((el) => el.classList.toggle('hidden', p === 'free'));
  $('#baseUrlWrap').classList.toggle('hidden', p !== 'custom');
  $('#keyHint').textContent = PROVIDERS[p].hint;
  $('#setModel').placeholder = PROVIDERS[p].model || 'اسم النموذج';
}
$('#setProvider').addEventListener('change', () => {
  const s = getSettings();
  const p = $('#setProvider').value;
  $('#setKey').value = (s.keys && s.keys[p]) || '';
  $('#setModel').value = PROVIDERS[p].model;
  $('#modelList').innerHTML = '';
  updateProviderUi();
});
function persistForm() {
  const p = $('#setProvider').value;
  const key = $('#setKey').value.trim();
  const s = getSettings();
  return saveSettings({ provider: p, key, model: $('#setModel').value.trim() || PROVIDERS[p].model, baseUrl: $('#setBaseUrl').value.trim(), keys: { ...(s.keys || {}), [p]: key } });
}
$('#saveSettings').onclick = () => { persistForm(); setStatus('تم الحفظ ✔', 'ok'); };
$('#toggleKey').onclick = () => { const k = $('#setKey'); k.type = k.type === 'password' ? 'text' : 'password'; };
function setStatus(t, k) { const s = $('#setStatus'); s.textContent = t; s.className = 'status-text ' + (k || ''); }
$('#loadModels').onclick = async () => {
  persistForm();
  setStatus('جاري جلب النماذج...');
  try {
    const list = await listModels();
    $('#modelList').innerHTML = list.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('');
    setStatus(`تم جلب ${list.length} نموذج — اضغط على خانة النموذج للاختيار`, 'ok');
    $('#setModel').value = ''; $('#setModel').focus();
  } catch (err) { setStatus(err.message, 'err'); }
};
$('#testSettings').onclick = async () => {
  persistForm();
  setStatus('جاري الاختبار...');
  try {
    const r = await generate({ parts: ['اكتب جملة واحدة قصيرة ترحب فيها بطالب جامعي.'], maxTokens: 300, onWait: (n) => setStatus(`انتظار ${n} ثانية...`) });
    setStatus('✔ يعمل: ' + r.text.trim().slice(0, 80), 'ok');
  } catch (err) { setStatus(err.message, 'err'); }
};
$('#setTheme').addEventListener('change', () => { saveSettings({ theme: $('#setTheme').value }); applyTheme(); });
$('#setFont').addEventListener('change', () => { saveSettings({ font: $('#setFont').value }); applyTheme(); });

// ============ بدء التشغيل ============
$('#appVersion').textContent = APP_VERSION;
if (!isElectron && !isNative) document.documentElement.classList.add('is-web');
paintIcons();
loadSettingsForm();
applyTheme();

window.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#viewer').classList.add('hidden'); });

// ============ المساعد الذكي (مدمج) ============
const ASSISTANT_URL = 'https://perchance.org/ibra-jamii';
async function openAssistantNative() {
  if (isElectron) return window.ibraNative.openWindow(ASSISTANT_URL, 'المساعد الذكي — ابرا جامعي');
  if (isNative) return openAssistantWindow(ASSISTANT_URL);
  const w = window.open(ASSISTANT_URL, 'ibra-assistant', 'width=520,height=820');
  if (!w) toast('اسمح بالنوافذ المنبثقة لهذا الموقع حتى يفتح المساعد', 'err');
}
function loadAssistantFrame() {
  const body = $('#assistantBody');
  if (!isElectron) {
    // الموبايل والويب: الموقع يمنع عرضه داخل إطار، فيفتح بنافذة داخل التطبيق
    body.innerHTML = `<div class="assist-launch">
      <img src="img/logo.png" alt="">
      <h3>المساعد الذكي</h3>
      <p>اسأله أي شي، اطلب منه بحث أو تقرير أو شرح أو تلخيص.</p>
      <button class="btn primary lg" id="assistOpenBtn"><i data-icon="sparkle"></i>فتح المساعد</button>
    </div>`;
    paintIcons(body);
    $('#assistOpenBtn').onclick = openAssistantNative;
    if (isNative && !loadAssistantFrame.opened) { loadAssistantFrame.opened = true; openAssistantNative(); }
    return;
  }
  body.innerHTML = '<div class="loader center"><div class="spinner"></div><span>جاري تشغيل المساعد...</span></div>';
  const f = document.createElement('iframe');
  f.src = ASSISTANT_URL;
  f.allow = 'clipboard-read; clipboard-write; microphone; fullscreen';
  // منع الإعلانات المنبثقة وزر التعديل من فتح صفحات خارج التطبيق
  f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads');
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.onload = () => body.querySelector('.loader')?.remove();
  body.appendChild(f);
}
function openAssistant() {
  $('#viewer').classList.add('hidden');
  openAssistantNative();
}
$('#assistantReload').onclick = loadAssistantFrame;
$$('[data-open-assistant]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); openAssistant(); }));

// ============ تفعيل المفتاح بسهولة ============
const KEY_URL = 'https://aistudio.google.com/apikey';
function updateKeyStatus() {
  const c = aiConfig();
  const el = $('#qkStatus');
  el.className = 'qk-status on';
  el.textContent = c.free ? '✔ المحرك المجاني شغّال' : c.provider === 'gemini' ? '✔ Gemini مفعّل' : c.provider === 'deepseek' ? '✔ DeepSeek مفعّل' : '✔ محرك خاص مفعّل';
  $('#removeKey').classList.toggle('hidden', !!c.free);
}
async function activateKey(raw, statusEl) {
  const key = (raw || '').trim().replace(/\s+/g, '');
  const show = (t, k) => { if (statusEl) { statusEl.textContent = t; statusEl.className = 'status-text ' + (k || ''); } };
  if (!key) { show('الحافظة فارغة — انسخ المفتاح من صفحة Google أولاً', 'err'); return false; }
  if (!/^AIza[0-9A-Za-z_\-]{20,}$/.test(key)) { show('هذا ليس مفتاح Gemini — المفتاح يبدأ بـ AIza', 'err'); return false; }
  const s = getSettings();
  saveSettings({ provider: 'gemini', key, model: s.provider === 'gemini' && s.model ? s.model : PROVIDERS.gemini.model, keys: { ...(s.keys || {}), gemini: key } });
  show('جاري التحقق...');
  try {
    await generate({ parts: ['اكتب كلمة: تم'], maxTokens: 50 });
    show('✔ تم التفعيل بنجاح — كل الخدمات جاهزة', 'ok');
    toast('تم تفعيل الذكاء الاصطناعي ✔', 'ok');
    loadSettingsForm(); updateKeyStatus();
    return true;
  } catch (err) {
    if (err.status === 429) { show('✔ تم حفظ المفتاح (الخادم مشغول الآن، جرّب بعد دقيقة)', 'ok'); loadSettingsForm(); updateKeyStatus(); return true; }
    show(err.message, 'err');
    return false;
  }
}
$$('[data-open-key]').forEach((b) => b.addEventListener('click', () => {
  openExternal(KEY_URL);
  toast('بعد ما تنسخ المفتاح، ارجع واضغط «لصق المفتاح وتفعيله»');
}));
$$('[data-paste-key]').forEach((b) => b.addEventListener('click', async () => {
  const st = b.closest('#welcome') ? $('#welcomeStatus') : $('#setStatus');
  const txt = await readClipboard();
  if (txt === null) {
    toast('الصق المفتاح يدوياً بالخانة', 'err');
    (b.closest('#welcome') ? $('#welcomeKey') : $('#setKey')).focus();
    if (!b.closest('#welcome')) $('.adv').open = true;
    return;
  }
  const ok = await activateKey(txt, st);
  if (ok && b.closest('#welcome')) setTimeout(() => $('#welcome').classList.add('hidden'), 1200);
}));
$('#welcomeSave').onclick = async () => {
  if (await activateKey($('#welcomeKey').value, $('#welcomeStatus'))) setTimeout(() => $('#welcome').classList.add('hidden'), 1200);
};
$('#welcomeSkip').onclick = () => { saveSettings({ welcomeSeen: true }); $('#welcome').classList.add('hidden'); };
function showWelcome() {
  $('#welcomeStatus').textContent = '';
  $('#welcome').classList.remove('hidden');
}
updateKeyStatus();
$('#saveSettings').addEventListener('click', updateKeyStatus);

// ============ مواقع ذكاء مجانية ============
let sitesTask = '';
$('#sitesTask').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c) return;
  sitesTask = c.dataset.v;
  $$('#sitesTask .chip').forEach((x) => x.classList.toggle('on', x === c));
  $('#sitesTopic').style.display = ['research', 'report'].includes(sitesTask) ? '' : 'none';
});
$('#sitesTopic').style.display = 'none';
function renderSites() {
  $('#sitesGrid').innerHTML = SITES.map((cat, ci) => `
    <h3 class="sites-cat">${esc(cat.title)}</h3>
    <div class="sites-grid">${cat.items.map((x, i) => `
      <button class="site-card" data-c="${ci}" data-i="${i}">
        <span class="site-badge" style="background:${x.color}">${esc(x.name.slice(0, 1))}</span>
        <span class="site-body"><b>${esc(x.name)}</b><small>${esc(x.desc)}</small></span>
        <i data-icon="send"></i>
      </button>`).join('')}</div>`).join('');
  paintIcons($('#sitesGrid'));
}
renderSites();
$('#sitesGrid').addEventListener('click', async (e) => {
  const b = e.target.closest('.site-card'); if (!b) return;
  const site = SITES[+b.dataset.c].items[+b.dataset.i];
  if (sitesTask) {
    const pasted = $('#pasteText').value.trim();
    const src = current?.text || pasted;
    const topic = $('#sitesTopic').value.trim();
    if (['research', 'report'].includes(sitesTask) && !topic) { toast('اكتب العنوان أولاً', 'err'); $('#sitesTopic').focus(); return; }
    if (!['research', 'report'].includes(sitesTask) && !src) { toast('ارفع ملفاً أو الصق نصاً بصفحة «تحليل الملفات» أولاً', 'err'); return; }
    const ok = await copyText(sitePrompt(sitesTask, { topic, text: src }));
    toast(ok ? 'تم نسخ الطلب ✔ — الصقه بالموقع' : 'تعذر النسخ', ok ? 'ok' : 'err');
  }
  openInApp(site.url);
});

// ============ تثبيت نسخة الويب على الشاشة الرئيسية ============
if (!isElectron && !isNative) {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone) document.documentElement.classList.add('is-standalone');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  let deferred = null;
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const tab = isIOS ? 'iphone' : isAndroid ? 'android' : 'pc';
  const showTab = (v) => {
    $$('#installTabs .chip').forEach((c) => c.classList.toggle('on', c.dataset.v === v));
    $$('.install-guide').forEach((g) => g.classList.toggle('on', g.dataset.g === v));
  };
  showTab(tab);
  $('#installTabs').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) showTab(c.dataset.v); });
  const setState = (t, h) => { $('#installState').textContent = t; $('#installHint').textContent = h; };
  if (isIOS) setState('التثبيت من Safari', 'بالآيفون اضغط زر المشاركة ⬆︎ ثم «إضافة إلى الشاشة الرئيسية» — الشرح بالتفصيل بالأسفل');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); deferred = e;
    setState('جاهز للتثبيت ✔', 'اضغط «تثبيت الآن» وبعدها «تثبيت» بالنافذة اللي تطلع');
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    setState('تم التثبيت ✔', 'تلكه أيقونة «ابرا جامعي» على الشاشة الرئيسية');
    toast('تم تثبيت ابرا جامعي ✔', 'ok');
  });
  $('#installBtn').onclick = async () => {
    if (deferred) {
      deferred.prompt();
      const r = await deferred.userChoice.catch(() => null);
      if (r?.outcome === 'accepted') toast('جاري التثبيت...', 'ok');
      deferred = null;
      return;
    }
    toast(isIOS ? 'اتبع الخطوات بالأسفل من زر المشاركة ⬆︎ بـ Safari' : 'اتبع الخطوات بالأسفل حسب متصفحك');
    document.querySelector('.install-guide.on')?.scrollIntoView({ behavior: 'smooth' });
  };
}

$('#removeKey').onclick = () => {
  saveSettings({ provider: 'free', key: '' });
  loadSettingsForm(); updateKeyStatus();
  toast('رجعنا للمحرك المجاني ✔', 'ok');
};

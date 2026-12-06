import { joinCont } from './textfix.js';
// الاتصال بمحرك الذكاء الاصطناعي (Gemini أو أي مزوّد متوافق مع OpenAI) مع البث المباشر
import { getSettings } from './store.js';

export const PROVIDERS = {
  free: { base: 'https://text.pollinations.ai', model: 'openai', hint: 'مجاني بالكامل بدون مفتاح — طلب واحد كل 30 ثانية تقريباً' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', hint: 'مفتاح مجاني من aistudio.google.com/apikey' },
  deepseek: { base: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-chat-v3.1:free', hint: 'DeepSeek مجاناً: سوّ حساب مجاني بـ openrouter.ai وخذ مفتاح من openrouter.ai/keys والصقه هنا' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-chat-v3.1:free', hint: 'مفتاح من openrouter.ai/keys — اختر نموذجاً ينتهي بـ :free ليكون مجانياً' },
  groq: { base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', hint: 'مفتاح مجاني من console.groq.com/keys' },
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', hint: 'مفتاح من platform.openai.com/api-keys' },
  custom: { base: '', model: '', hint: 'أي خادم يدعم واجهة OpenAI (مثل DeepSeek أو LM Studio)' },
};

export function aiConfig() {
  const s = getSettings();
  let provider = PROVIDERS[s.provider] ? s.provider : 'free';
  // بدون مفتاح: يشتغل المحرك المجاني تلقائياً
  if (provider !== 'custom' && provider !== 'free' && !(s.key || '').trim()) provider = 'free';
  const p = PROVIDERS[provider];
  if (provider === 'free') return { provider, key: '', model: p.model, base: p.base, free: true };
  return {
    provider,
    key: (s.key || '').trim(),
    model: (s.model || p.model).trim(),
    base: (s.provider === 'custom' ? s.baseUrl : p.base || s.baseUrl || '').replace(/\/+$/, ''),
  };
}

function arabicError(status, msg = '') {
  const m = msg.toLowerCase();
  if (status === 400 && (m.includes('api key') || m.includes('api_key'))) return 'مفتاح API غير صحيح — تأكد منه من صفحة الإعدادات';
  if (status === 401 || status === 403) {
    if (m.includes('location')) return 'المحرك غير متاح في موقعك الحالي — جرب مزوداً آخر (OpenRouter أو Groq) من الإعدادات';
    return 'المفتاح مرفوض أو لا يملك صلاحية — تأكد منه من الإعدادات';
  }
  if (status === 404) return 'النموذج غير موجود — اضغط "جلب النماذج" في الإعدادات واختر نموذجاً متاحاً';
  if (status === 429) return 'تم تجاوز الحد المجاني المؤقت — انتظر دقيقة ثم أعد المحاولة، أو غيّر النموذج';
  if (status >= 500) return 'خادم المحرك مشغول حالياً — أعد المحاولة بعد قليل';
  return msg || ('خطأ غير متوقع (' + status + ')');
}

async function* sseLines(res, signal) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  while (true) {
    if (signal?.aborted) { reader.cancel(); return; }
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buf.trim().startsWith('data:')) yield buf.trim().slice(5).trim();
}

async function failFrom(res) {
  let msg = '';
  try { const j = await res.json(); msg = j.error?.message || j.message || JSON.stringify(j); } catch { try { msg = await res.text(); } catch {} }
  const e = new Error(arabicError(res.status, msg));
  e.status = res.status; e.raw = msg;
  return e;
}

// ---------------- Gemini ----------------
async function geminiOnce(cfg, { system, contents, maxTokens, grounding, onDelta, signal }) {
  const body = {
    contents,
    generationConfig: { maxOutputTokens: maxTokens, temperature: 0.7 },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (grounding) body.tools = [{ google_search: {} }];
  const url = `${cfg.base}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse`;
  const res = await fetch(url, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await failFrom(res);
  let text = '', finish = '', sources = [];
  for await (const data of sseLines(res, signal)) {
    let j; try { j = JSON.parse(data); } catch { continue; }
    const c = j.candidates?.[0];
    if (!c) { if (j.promptFeedback?.blockReason) throw new Error('رفض المحرك المحتوى: ' + j.promptFeedback.blockReason); continue; }
    for (const p of c.content?.parts || []) {
      if (p.text && !p.thought) { text += p.text; onDelta?.(p.text); }
    }
    if (c.finishReason) finish = c.finishReason;
    for (const g of c.groundingMetadata?.groundingChunks || []) {
      if (g.web?.uri) sources.push({ url: g.web.uri, title: g.web.title || g.web.uri });
    }
  }
  return { text, finish: finish === 'MAX_TOKENS' ? 'length' : finish, sources };
}

async function geminiGenerate(cfg, opts) {
  const parts = [];
  for (const p of opts.parts) parts.push(typeof p === 'string' ? { text: p } : { inlineData: { mimeType: p.mimeType, data: p.data } });
  const contents = [{ role: 'user', parts }];
  let all = '', sources = [];
  for (let round = 0; round < 5; round++) {
    let r;
    try {
      r = await geminiOnce(cfg, { ...opts, contents });
    } catch (e) {
      if (e.status === 400 && /max_?output_?tokens|maxoutputtokens/i.test(e.raw || '') && opts.maxTokens > 8192) {
        opts = { ...opts, maxTokens: 8192 }; round--; continue;
      }
      if (e.status === 400 && opts.grounding && /search|tool/i.test(e.raw || '')) {
        opts = { ...opts, grounding: false }; round--; continue;
      }
      throw e;
    }
    all = joinCont(all, r.text); sources = sources.concat(r.sources);
    // يكمل تلقائياً إذا وصل الحد أو انقطع البث قبل النهاية
    const cut = r.finish === 'length' || (!r.finish && r.text.length > 200);
    if (!cut || opts.signal?.aborted) break;
    opts.onContinue?.();
    contents.push({ role: 'model', parts: [{ text: r.text }] });
    contents.push({ role: 'user', parts: [{ text: 'توقفت قبل النهاية. أكمل الكتابة من الكلمة التي توقفت عندها بالضبط. لا تعِد كتابة آخر عنوان ولا آخر فقرة ولا أي شيء سبق كتابته، ولا تكتب أي مقدمة.' }] });
  }
  return { text: all, sources: dedupe(sources) };
}

// ---------------- OpenAI متوافق ----------------
async function openaiGenerate(cfg, opts) {
  if (!cfg.base) throw new Error('أدخل عنوان الخادم (Base URL) في الإعدادات');
  const content = [];
  for (const p of opts.parts) {
    if (typeof p === 'string') content.push({ type: 'text', text: p });
    else if (p.mimeType.startsWith('image/')) content.push({ type: 'image_url', image_url: { url: `data:${p.mimeType};base64,${p.data}` } });
    else throw new Error('هذا الملف (PDF ممسوح ضوئياً) يحتاج محرك Gemini لقراءته — غيّر المحرك من الإعدادات');
  }
  const messages = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  messages.push({ role: 'user', content: content.every((c) => c.type === 'text') ? content.map((c) => c.text).join('\n\n') : content });
  let all = '';
  let maxTokens = Math.min(opts.maxTokens, 16000);
  for (let round = 0; round < 3; round++) {
    const res = await fetch(cfg.base + '/chat/completions', {
      method: 'POST', signal: opts.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key, 'HTTP-Referer': 'https://ibraprogram.netlify.app', 'X-Title': 'IBRA Jamii' },
      body: JSON.stringify({ model: cfg.model, messages, stream: true, max_tokens: maxTokens, temperature: 0.7 }),
    });
    if (!res.ok) {
      const e = await failFrom(res);
      if (res.status === 400 && /max_tokens|maximum/i.test(e.raw || '') && maxTokens > 4096) { maxTokens = 4096; round--; continue; }
      throw e;
    }
    let text = '', finish = '';
    for await (const data of sseLines(res, opts.signal)) {
      if (data === '[DONE]') break;
      let j; try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw new Error(j.error.message || 'خطأ من المحرك');
      const ch = j.choices?.[0];
      const d = ch?.delta?.content;
      if (d) { text += d; opts.onDelta?.(d); }
      if (ch?.finish_reason) finish = ch.finish_reason;
    }
    all = joinCont(all, text);
    const cut = finish === 'length' || (!finish && text.length > 200);
    if (!cut || opts.signal?.aborted) break;
    opts.onContinue?.();
    messages.push({ role: 'assistant', content: text });
    messages.push({ role: 'user', content: 'توقفت قبل النهاية. أكمل الكتابة من الكلمة التي توقفت عندها بالضبط. لا تعِد كتابة آخر عنوان ولا آخر فقرة ولا أي شيء سبق كتابته، ولا تكتب أي مقدمة.' });
  }
  return { text: all, sources: [] };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
}

/**
 * opts: { system, parts:[string | {mimeType,data}], maxTokens, grounding, onDelta, signal }
 */
export async function generate(opts) {
  const cfg = aiConfig();
  opts = { maxTokens: 16000, ...opts };
  if (cfg.free) {
    try { return await freeGenerate(cfg, opts); }
    catch (e) {
      if (e.name === 'AbortError') { const x = new Error('تم الإيقاف'); x.aborted = true; throw x; }
      if (e instanceof TypeError) throw new Error('تعذر الاتصال بالمحرك المجاني — تأكد من الإنترنت، أو فعّل Gemini من الإعدادات');
      throw e;
    }
  }
  try {
    return cfg.provider === 'gemini'
      ? await geminiGenerate(cfg, opts)
      : await openaiGenerate(cfg, { ...opts, grounding: false });
  } catch (e) {
    if (e.name === 'AbortError') { const x = new Error('تم الإيقاف'); x.aborted = true; throw x; }
    if (e instanceof TypeError) throw new Error('تعذر الاتصال بالإنترنت أو بخادم المحرك — تأكد من الاتصال');
    throw e;
  }
}

// ---------------- المحرك المجاني (بدون مفتاح) ----------------
let lastFree = 0;
const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
});
async function freeGenerate(cfg, opts) {
  if (opts.parts.some((p) => typeof p !== 'string')) {
    const e = new Error('قراءة الصور وملفات PDF الممسوحة تحتاج محرك Gemini (مجاني) — فعّله من الإعدادات بخطوتين');
    e.needsKey = true; throw e;
  }
  const messages = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  messages.push({ role: 'user', content: opts.parts.join('\n\n') });
  let all = '';
  for (let round = 0, tries = 0; round < 8 && tries < 14; tries++) {
    // الحد المجاني: طلب واحد كل 30 ثانية تقريباً
    const wait = lastFree + 31000 - Date.now();
    if (wait > 0) { opts.onWait?.(Math.ceil(wait / 1000)); await sleep(wait, opts.signal); }
    lastFree = Date.now();
    const res = await fetch(cfg.base + '/openai', {
      method: 'POST', signal: opts.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: cfg.model, messages, stream: true, private: true, referrer: 'ibra-jamii' }),
    });
    if (res.status === 402 || res.status === 429) {
      const ra = parseInt(res.headers.get('Retry-After') || '30', 10);
      lastFree = Date.now() + (Math.max(5, ra) - 31) * 1000;
      continue;
    }
    if (!res.ok) throw await failFrom(res);
    let text = '', finish = '';
    for await (const data of sseLines(res, opts.signal)) {
      if (data === '[DONE]') break;
      let j; try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw new Error(typeof j.error === 'string' ? j.error : (j.error.message || 'خطأ من المحرك المجاني'));
      const ch = j.choices?.[0];
      const d = ch?.delta?.content;
      if (d) { text += d; opts.onDelta?.(d); }
      if (ch?.finish_reason) finish = ch.finish_reason;
    }
    lastFree = Date.now();
    all = joinCont(all, text); round++;
    // المحرك المجاني أحياناً يقطع النص الطويل — نكمل تلقائياً
    if (finish === 'stop' || opts.signal?.aborted || !text) break;
    opts.onContinue?.();
    messages.push({ role: 'assistant', content: text });
    messages.push({ role: 'user', content: 'توقفت قبل النهاية. أكمل الكتابة من الكلمة التي توقفت عندها بالضبط. لا تعِد كتابة آخر عنوان ولا آخر فقرة ولا أي شيء سبق كتابته، ولا تكتب أي مقدمة.' });
  }
  if (!all.trim()) throw new Error('المحرك المجاني مشغول حالياً — أعد المحاولة بعد دقيقة، أو فعّل Gemini من الإعدادات');
  return { text: all, sources: [] };
}

export async function listModels() {
  const cfg = aiConfig();
  if (cfg.free) return [{ id: 'openai', label: 'المحرك المجاني' }];
  if (!cfg.key) throw new Error('أدخل المفتاح أولاً');
  if (cfg.provider === 'gemini') {
    const res = await fetch(`${cfg.base}/models?pageSize=200`, { headers: { 'x-goog-api-key': cfg.key } });
    if (!res.ok) throw await failFrom(res);
    const j = await res.json();
    return (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/i.test(m.name) && !/embedding|tts|image|audio|live/i.test(m.name))
      .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }));
  }
  const res = await fetch(cfg.base + '/models', { headers: { Authorization: 'Bearer ' + cfg.key } });
  if (!res.ok) throw await failFrom(res);
  const j = await res.json();
  return (j.data || []).map((m) => ({ id: m.id, label: m.name || m.id }));
}

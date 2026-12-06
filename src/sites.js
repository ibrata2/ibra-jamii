// مواقع ذكاء اصطناعي مجانية تعمل بدون مفتاح
export const SITES = [
  {
    title: 'مساعدات ذكاء عامة (للبحوث والتقارير والشرح)',
    items: [
      { name: 'DeepSeek', desc: 'مجاني بالكامل وقوي بالبحوث والعربي', url: 'https://chat.deepseek.com', color: '#4d6bfe' },
      { name: 'ChatGPT', desc: 'الأشهر — يقبل رفع الملفات', url: 'https://chatgpt.com', color: '#10a37f' },
      { name: 'Gemini', desc: 'من Google — يقرأ PDF والصور', url: 'https://gemini.google.com', color: '#1a73e8' },
      { name: 'Qwen', desc: 'مجاني ويقبل ملفات طويلة', url: 'https://chat.qwen.ai', color: '#615ced' },
      { name: 'Copilot', desc: 'من مايكروسوفت', url: 'https://copilot.microsoft.com', color: '#0b6cbf' },
      { name: 'Kimi', desc: 'ممتاز للملفات والكتب الطويلة', url: 'https://www.kimi.com', color: '#111111' },
      { name: 'Grok', desc: 'سريع ومحدّث بالأخبار', url: 'https://grok.com', color: '#333333' },
      { name: 'Claude', desc: 'قوي بالكتابة الأكاديمية', url: 'https://claude.ai', color: '#d97757' },
      { name: 'Le Chat', desc: 'من Mistral الفرنسية', url: 'https://chat.mistral.ai', color: '#fa520f' },
    ],
  },
  {
    title: 'للبحوث والمصادر العلمية الحقيقية',
    items: [
      { name: 'Perplexity', desc: 'يجاوب مع روابط المصادر', url: 'https://www.perplexity.ai', color: '#20808d' },
      { name: 'Google Scholar', desc: 'الباحث العلمي — كتب ومقالات محكّمة', url: 'https://scholar.google.com', color: '#4285f4' },
      { name: 'Consensus', desc: 'إجابات من أبحاث علمية منشورة', url: 'https://consensus.app', color: '#2b6cb0' },
      { name: 'Semantic Scholar', desc: 'محرك بحث للأوراق العلمية', url: 'https://www.semanticscholar.org', color: '#1857b6' },
      { name: 'SciSpace', desc: 'شرح الأوراق العلمية والمصادر', url: 'https://scispace.com', color: '#5b3cc4' },
      { name: 'NotebookLM', desc: 'ارفع ملفاتك واسأل عنها', url: 'https://notebooklm.google.com', color: '#0f9d58' },
    ],
  },
  {
    title: 'إعادة الصياغة وإزالة آثار الذكاء الاصطناعي',
    items: [
      { name: 'QuillBot Paraphraser', desc: 'إعادة صياغة بعدة أساليب', url: 'https://quillbot.com/paraphrasing-tool', color: '#499557' },
      { name: 'QuillBot Humanizer', desc: 'تحويل النص لأسلوب بشري', url: 'https://quillbot.com/ai-humanizer', color: '#3d7f4a' },
      { name: 'Undetectable AI', desc: 'إزالة بصمة الذكاء من النص', url: 'https://undetectable.ai', color: '#6c47ff' },
      { name: 'Humanize AI', desc: 'أنسنة النص مجاناً', url: 'https://www.humanizeai.pro', color: '#e0457b' },
    ],
  },
  {
    title: 'كشف نصوص الذكاء الاصطناعي (افحص قبل التسليم)',
    items: [
      { name: 'GPTZero', desc: 'أشهر كاشف للنصوص المولّدة', url: 'https://gptzero.me', color: '#f2b705' },
      { name: 'ZeroGPT', desc: 'كاشف مجاني يدعم العربي', url: 'https://www.zerogpt.com', color: '#22a06b' },
      { name: 'Scribbr Detector', desc: 'كاشف أكاديمي', url: 'https://www.scribbr.com/ai-detector/', color: '#0b3c5d' },
    ],
  },
  {
    title: 'الترجمة',
    items: [
      { name: 'Google Translate', desc: 'نصوص وملفات ومواقع', url: 'https://translate.google.com', color: '#4285f4' },
      { name: 'DeepL', desc: 'ترجمة طبيعية ودقيقة', url: 'https://www.deepl.com/translator', color: '#0f2b46' },
    ],
  },
];

export function sitePrompt(task, { topic, text }) {
  const clip = (t) => (t || '').slice(0, 60000);
  switch (task) {
    case 'research':
      return `اكتب بحثاً جامعياً أكاديمياً كاملاً بعنوان: "${topic}".
البنية: الملخص والكلمات المفتاحية، المقدمة (مشكلة البحث، أهميته، أهدافه، منهجه)، ثلاثة مباحث بعناوين فرعية، النتائج، التوصيات، الخاتمة، ثم قائمة المصادر والمراجع بنمط APA (مصادر حقيقية فقط).
اكتب بالعربية الفصحى بأسلوب بشري طبيعي غير آلي، بفقرات مترابطة ومتنوعة الطول.`;
    case 'report':
      return `اكتب تقريراً جامعياً كاملاً بعنوان: "${topic}".
البنية: مقدمة، عدة عناوين رئيسية وفرعية تغطي الموضوع، خاتمة، ثم المصادر والمراجع (حقيقية فقط).
اكتب بالعربية الفصحى بأسلوب بشري طبيعي غير آلي.`;
    case 'summarize':
      return `لخّص المحتوى التالي تلخيصاً أكاديمياً منظماً: الفكرة العامة، النقاط الرئيسية، المصطلحات المهمة، والخلاصة.\n\nالمحتوى:\n${clip(text)}`;
    case 'humanize':
      return `أعد كتابة النص التالي بأسلوب إنسان طبيعي، كأن طالباً جامعياً كتبه بنفسه:
- نوّع طول الجمل، واستخدم روابط وتعابير طبيعية، وتجنّب العبارات المكررة والقوالب الآلية والقوائم المبالغ فيها.
- حافظ على كل المعلومات والمعنى والترتيب، ولا تضف معلومات غير موجودة.
- أخرج النص المعاد كتابته فقط.

النص:
${clip(text)}`;
    case 'rephrase':
      return `أعد صياغة النص التالي بالكامل بأسلوب أكاديمي جديد ومختلف في التراكيب والمفردات مع الحفاظ على المعنى، وأخرج النص فقط.\n\nالنص:\n${clip(text)}`;
    default:
      return '';
  }
}

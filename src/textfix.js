// تنظيف النص بعد الإكمال: حذف التكرار وترتيب الأقسام
const isHeading = (b) => /^\s*#{1,6}\s/.test(b);
const norm = (b) => b.replace(/^\s*(#{1,6}|[-*+]|\d+[.)])\s+/gm, '').replace(/[*_`>#|]/g, '').replace(/[\s‌‏‎]+/g, ' ').replace(/[.،,:؛;!؟?"'«»()\[\]-]/g, '').trim().toLowerCase();

// ربط جزء الإكمال بما قبله بدون لصق عنوان بنص
export function joinCont(base, add) {
  if (!base) return add;
  let t = add.replace(/^\s+/, '');
  base = base.replace(/\s+$/, '');
  // الإكمال أعاد كتابة آخر سطر ناقص: نستبدله بالنسخة الكاملة
  const cut = base.lastIndexOf('\n');
  const lastLine = base.slice(cut + 1);
  const nl = norm(lastLine);
  if (nl.length >= 4 && !isHeading(lastLine) && norm(t.split('\n')[0]).startsWith(nl)) {
    return base.slice(0, cut + 1) + t;
  }
  // تداخل حرفي: بداية الإكمال موجودة بآخر النص
  for (let k = Math.min(400, t.length, base.length); k >= 12; k--) {
    if (base.endsWith(t.slice(0, k))) { t = t.slice(k); break; }
  }
  // تداخل بالكلمات (كلمتين أو أكثر مكررة بين النهاية والبداية)
  const bw = base.split(/\s+/).slice(-12), tw = t.split(/\s+/);
  for (let n = Math.min(12, bw.length, tw.length); n >= 2; n--) {
    if (bw.slice(-n).join(' ') === tw.slice(0, n).join(' ')) {
      const m = t.match(new RegExp('^(\\s*\\S+){' + n + '}'));
      t = m ? t.slice(m[0].length) : t;
      break;
    }
  }
  if (/^\s*\n/.test(t)) return base + '\n' + t.replace(/^[ \t]*\n/, '');
  t = t.replace(/^[ \t]+/, '');
  if (!t) return base;
  if (/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|\||>)/.test(t)) return base + '\n\n' + t;
  // إكمال جملة مقطوعة: مسافة إذا لزم
  return base + (/^[.،,:؛;!؟?)]/.test(t) ? '' : ' ') + t;
}

export function cleanMarkdown(md) {
  const blocks = (md || '').split(/\n{2,}/);
  const out = [];
  for (const b of blocks) {
    const nb = norm(b);
    if (!nb) continue;
    // عنوان مكرر قريب: نحذف القسم القديم الناقص ونبدأ من الجديد
    if (isHeading(b)) {
      let j = -1;
      for (let k = out.length - 1; k >= Math.max(0, out.length - 8); k--) {
        if (isHeading(out[k]) && norm(out[k]) === nb) { j = k; break; }
      }
      if (j >= 0) {
        const sectionLen = out.slice(j + 1).join('\n\n').length;
        if (sectionLen < 1500) { out.splice(j); out.push(b); continue; }
      }
    }
    const prev = out[out.length - 1];
    if (prev !== undefined) {
      const np = norm(prev);
      if (nb === np) continue;
      if (!isHeading(prev) && !isHeading(b) && np.length > 8 && nb.startsWith(np)) { out[out.length - 1] = b; continue; }
      if (!isHeading(b) && nb.length > 8 && np.startsWith(nb)) continue;
    }
    // فقرة مكررة حرفياً ضمن آخر الأقسام
    if (!isHeading(b) && nb.length > 40 && out.slice(-6).some((o) => norm(o) === nb)) continue;
    out.push(b);
  }
  return out.join('\n\n').trim();
}

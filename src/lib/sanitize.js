'use strict';
/**
 * O'qituvchi kiritgan HTML dars matnini xavfsiz qilish (allowlist asosida).
 * Ruxsat: matn formatlash, sarlavhalar, ro'yxatlar, jadval, kod, rasm, havola.
 * Taqiqlanadi: script/style/iframe/form, on* hodisalari, javascript: havolalar.
 */
const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'b', 'strong', 'i', 'em', 'u', 's', 'mark', 'small', 'sub', 'sup', 'span', 'div',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'kbd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'a', 'img', 'figure', 'figcaption',
  'dl', 'dt', 'dd', 'details', 'summary',
]);
const ALLOWED_ATTRS = {
  '*': ['class', 'title', 'id'],
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height', 'loading'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan', 'scope'],
  ol: ['start', 'type'],
};
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|form|textarea|select|button|noscript|template|svg|math)\b[\s\S]*?<\/\1\s*>/gi;

function safeUrl(url, isImg) {
  const u = String(url || '').trim().replace(/[\u0000-\u001f\s]+/g, '');
  if (/^(https?:|mailto:|\/|#)/i.test(u)) return u;
  if (isImg && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(u)) return u;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) return u; // nisbiy havola
  return null;
}

function escAttr(v) {
  return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function sanitizeHtml(html) {
  if (!html) return '';
  let s = String(html).replace(/<!--[\s\S]*?-->/g, '').replace(DROP_WITH_CONTENT, '');
  s = s.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (full, tagName, attrStr) => {
    const tag = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (full.startsWith('</')) return `</${tag}>`;
    const allowed = new Set([...(ALLOWED_ATTRS['*'] || []), ...(ALLOWED_ATTRS[tag] || [])]);
    const attrs = [];
    const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let m;
    while ((m = re.exec(attrStr))) {
      const name = m[1].toLowerCase();
      let val = m[2] ?? m[3] ?? m[4] ?? '';
      if (!allowed.has(name)) continue;
      if (name === 'href' || name === 'src') {
        val = safeUrl(val.replace(/&amp;/g, '&'), name === 'src');
        if (val === null) continue;
      }
      attrs.push(`${name}="${escAttr(val)}"`);
    }
    if (tag === 'a') {
      attrs.push('rel="noopener noreferrer"');
      if (!attrs.some((a) => a.startsWith('target='))) attrs.push('target="_blank"');
    }
    if (tag === 'img' && !attrs.some((a) => a.startsWith('loading='))) attrs.push('loading="lazy"');
    const selfClose = /\/\s*$/.test(attrStr) || tag === 'br' || tag === 'hr' || tag === 'img';
    return `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}${selfClose && tag !== 'br' && tag !== 'hr' && tag !== 'img' ? ' /' : ''}>`;
  });
  // Teglardan tashqaridagi yolg'iz "<" belgilarini zararsizlantirish
  s = s.replace(/<(?![a-zA-Z/])/g, '&lt;');
  return s;
}

/** HTML'dan oddiy matn (qidiruv/tavsif uchun) */
function stripHtml(html, max = 0) {
  const t = String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return max && t.length > max ? t.slice(0, max - 1) + '…' : t;
}

module.exports = { sanitizeHtml, stripHtml };

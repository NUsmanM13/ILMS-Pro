// Mavzu: standart — yorug' (davlat platformalari uslubi). Faqat foydalanuvchi tanlasa qorong'i.
// Maxsus imkoniyatlar (shrift o'lchami, yuqori kontrast, oq-qora) — sahifa chizilishidan oldin qo'llanadi.
(function () {
  try {
    var h = document.documentElement;
    if (localStorage.getItem('ilms-theme') === 'dark') h.classList.add('dark');
    var a = JSON.parse(localStorage.getItem('ilms-a11y') || '{}');
    if (a.size) h.setAttribute('data-fs', String(a.size));
    if (a.contrast) h.classList.add('a11y-contrast');
    if (a.gray) h.classList.add('a11y-gray');
    if (a.motion) h.classList.add('a11y-motion');
  } catch (e) { /* noop */ }
})();

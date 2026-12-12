/* ILMS — mijoz tomoni (vanilla JS, bog'liqliksiz) */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var csrf = ($('meta[name="csrf-token"]') || {}).content || '';
  var I18N = {};
  try { I18N = JSON.parse((document.getElementById('i18n-data') || {}).textContent || '{}'); } catch (e) { I18N = {}; }
  var T = function (s) { return I18N[s] || s; };
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } },
  };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function api(url, opts) {
    opts = opts || {};
    var headers = { 'X-CSRF-Token': csrf, 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };
    if (opts.body && typeof opts.body !== 'string') {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    return fetch(url, { method: opts.method || 'GET', headers: headers, body: opts.body, credentials: 'same-origin' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || T('Xatolik'));
        return d;
      });
    });
  }

  /* ---------- Toastlar ---------- */
  function wireToast(t) {
    var bar = $('.toast-bar', t);
    var life = 5200;
    if (bar) {
      bar.style.transition = 'transform ' + life + 'ms linear';
      requestAnimationFrame(function () { requestAnimationFrame(function () { bar.style.transform = 'scaleX(0)'; }); });
    }
    var close = function () {
      t.style.transition = 'opacity .3s, transform .3s';
      t.style.opacity = '0';
      t.style.transform = 'translateX(40px)';
      setTimeout(function () { t.remove(); }, 300);
    };
    var timer = setTimeout(close, life);
    t.addEventListener('mouseenter', function () { clearTimeout(timer); if (bar) bar.style.transition = 'none'; });
    t.addEventListener('mouseleave', function () { timer = setTimeout(close, 2000); });
    var btn = $('.toast-close', t);
    if (btn) btn.addEventListener('click', close);
  }
  function toast(message, type) {
    var wrap = $('#toasts');
    if (!wrap) return;
    var colors = { success: 'bg-emerald-500', error: 'bg-rose-500', warning: 'bg-amber-500', info: 'bg-brand-500' };
    var el = document.createElement('div');
    el.className = 'toast pointer-events-auto relative overflow-hidden rounded-2xl glass shadow-lift animate-slide-in-right';
    el.innerHTML = '<div class="flex items-start gap-3 p-4 pr-10"><span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ' + (colors[type] || colors.info) + '"></span><p class="text-sm font-medium text-slate-700 dark:text-slate-200">' + esc(message) + '</p></div>' +
      '<button type="button" class="toast-close absolute top-3 right-3 rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="' + T('Yopish') + '">✕</button>' +
      '<span class="toast-bar absolute bottom-0 left-0 h-0.5 w-full origin-left ' + (colors[type] || colors.info) + '"></span>';
    wrap.appendChild(el);
    wireToast(el);
  }
  window.ILMS = { toast: toast, api: api };
  $$('#toasts .toast').forEach(wireToast);

  /* ---------- Mavzu (yorug'/qorong'i) ---------- */
  $$('[data-theme-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      var dark = document.documentElement.classList.toggle('dark');
      store.set('ilms-theme', dark ? 'dark' : 'light');
    });
  });

  /* ---------- Maxsus imkoniyatlar (shrift, kontrast, oq-qora, animatsiya) ---------- */
  (function () {
    var panel = $('[data-a11y]');
    if (!panel) return;
    var h = document.documentElement;
    var st = {};
    try { st = JSON.parse(store.get('ilms-a11y') || '{}') || {}; } catch (e) { st = {}; }
    function apply() {
      if (st.size) h.setAttribute('data-fs', String(st.size)); else h.removeAttribute('data-fs');
      h.classList.toggle('a11y-contrast', !!st.contrast);
      h.classList.toggle('a11y-gray', !!st.gray);
      h.classList.toggle('a11y-motion', !!st.motion);
      $$('[data-a11y-size]', panel).forEach(function (b) {
        var on = String(st.size || 0) === b.getAttribute('data-a11y-size');
        b.classList.toggle('ring-2', on); b.classList.toggle('ring-brand-500', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      $$('[data-a11y-toggle]', panel).forEach(function (c) { c.checked = !!st[c.getAttribute('data-a11y-toggle')]; });
      store.set('ilms-a11y', JSON.stringify(st));
    }
    panel.addEventListener('click', function (e) { e.stopPropagation(); });
    $$('[data-a11y-size]', panel).forEach(function (b) { b.addEventListener('click', function () { st.size = +b.getAttribute('data-a11y-size') || 0; apply(); }); });
    $$('[data-a11y-toggle]', panel).forEach(function (c) { c.addEventListener('change', function () { st[c.getAttribute('data-a11y-toggle')] = c.checked; apply(); }); });
    var reset = $('[data-a11y-reset]', panel);
    if (reset) reset.addEventListener('click', function () { st = {}; apply(); });
    apply();
  })();

  /* ---------- Bosh sahifa: 3D fon — sichqoncha va aylantirish parallaksi ---------- */
  (function () {
    var bg = $('[data-bg3d]');
    if (!bg) return;
    var html = document.documentElement;
    var header = $('[data-home-header]');
    var rm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    var tx = 0; var ty = 0; var cx = 0; var cy = 0; var queued = false;
    function frame() {
      queued = false;
      var still = rm.matches || html.classList.contains('a11y-motion');
      cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
      bg.style.setProperty('--mx', still ? '0' : cx.toFixed(3));
      bg.style.setProperty('--my', still ? '0' : cy.toFixed(3));
      bg.style.setProperty('--sy', still ? '0' : String(Math.round(window.scrollY)));
      if (header) header.classList.toggle('is-solid', window.scrollY > 24);
      if (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) req();
    }
    function req() { if (!queued) { queued = true; window.requestAnimationFrame(frame); } }
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      tx = (e.clientX / window.innerWidth) * 2 - 1; ty = (e.clientY / window.innerHeight) * 2 - 1; req();
    }, { passive: true });
    window.addEventListener('scroll', req, { passive: true });
    if (window.DeviceOrientationEvent && window.matchMedia('(pointer: coarse)').matches) {
      window.addEventListener('deviceorientation', function (e) {
        if (e.gamma == null) return;
        tx = Math.max(-1, Math.min(1, e.gamma / 30)); ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30)); req();
      }, { passive: true });
    }
    frame();
  })();

  /* ---------- Fon vazifasi holatini kuzatish (masalan, neyron tarmoqni o'qitish) ---------- */
  $$('[data-job-poll]').forEach(function (el) {
    var url = el.getAttribute('data-job-poll');
    var tick = function () {
      fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.status === 'done' || j.status === 'failed') window.location.reload();
        else setTimeout(tick, 2500);
      }).catch(function () { setTimeout(tick, 5000); });
    };
    setTimeout(tick, 2000);
  });

  /* ---------- Yon panel (mobil) ---------- */
  var sidebar = $('#sidebar');
  var backdrop = $('#sidebar-backdrop');
  function sidebarOpen(open) {
    if (!sidebar) return;
    sidebar.classList.toggle('-translate-x-full', !open);
    if (backdrop) backdrop.classList.toggle('hidden', !open);
    document.body.classList.toggle('overflow-hidden', open);
  }
  $$('[data-sidebar-open]').forEach(function (b) { b.addEventListener('click', function () { sidebarOpen(true); }); });
  $$('[data-sidebar-close]').forEach(function (b) { b.addEventListener('click', function () { sidebarOpen(false); }); });

  /* ---------- Dropdownlar ---------- */
  $$('[data-dropdown]').forEach(function (dd) {
    var btn = $('[data-dropdown-toggle]', dd);
    var menu = $('[data-dropdown-menu]', dd);
    if (!btn || !menu) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var willOpen = menu.classList.contains('hidden');
      $$('[data-dropdown-menu]').forEach(function (m) { m.classList.add('hidden'); });
      menu.classList.toggle('hidden', !willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) dd.dispatchEvent(new CustomEvent('dropdown:open'));
    });
    menu.addEventListener('click', function (e) { e.stopPropagation(); });
  });
  document.addEventListener('click', function () { $$('[data-dropdown-menu]').forEach(function (m) { m.classList.add('hidden'); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      $$('[data-dropdown-menu]').forEach(function (m) { m.classList.add('hidden'); });
      sidebarOpen(false);
      closeConfirm();
    }
    var tag = (e.target.tagName || '').toLowerCase();
    if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && !e.target.isContentEditable) {
      var s = $('[data-search-input]');
      if (s) { e.preventDefault(); s.focus(); }
    }
  });

  /* ---------- Bildirishnomalar ---------- */
  var notifDd = $('[data-notif-toggle]');
  if (notifDd) {
    var dd = notifDd.closest('[data-dropdown]');
    var list = $('[data-notif-list]', dd);
    var badge = $('[data-notif-badge]');
    var setBadge = function (n) {
      if (!badge) return;
      badge.textContent = n > 9 ? '9+' : n;
      badge.classList.toggle('hidden', !n);
    };
    var render = function (d) {
      setBadge(d.unread);
      if (!d.items.length) {
        list.innerHTML = '<div class="p-8 text-center text-sm text-slate-400">' + T("Bildirishnomalar yo'q 🎉") + '</div>';
        return;
      }
      list.innerHTML = d.items.map(function (n) {
        return '<a href="/notifications/' + n.id + '/open" class="flex gap-3 border-b border-slate-50 px-4 py-3 transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60">' +
          '<span class="mt-1.5 h-2 w-2 shrink-0 rounded-full ' + (n.is_read ? 'bg-slate-200 dark:bg-slate-700' : 'bg-brand-500 ring-4 ring-brand-100 dark:ring-brand-500/20') + '"></span>' +
          '<span class="min-w-0 flex-1"><span class="block text-sm font-semibold text-slate-800 dark:text-slate-100">' + esc(n.title) + '</span>' +
          (n.body ? '<span class="mt-0.5 block truncate text-xs text-slate-500">' + esc(n.body) + '</span>' : '') +
          '<span class="mt-1 block text-[11px] text-slate-400">' + esc(n.when) + '</span></span></a>';
      }).join('');
    };
    dd.addEventListener('dropdown:open', function () {
      api('/notifications/feed').then(render).catch(function () {
        list.innerHTML = '<div class="p-6 text-center text-sm text-rose-500">' + T("Yuklab bo'lmadi") + '</div>';
      });
    });
    var ra = $('[data-notif-readall]', dd);
    if (ra) ra.addEventListener('click', function () {
      api('/notifications/read-all', { method: 'POST', body: {} }).then(function () {
        setBadge(0);
        $$('.bg-brand-500.ring-4', list).forEach(function (d) { d.className = 'mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-200 dark:bg-slate-700'; });
      });
    });
  }

  /* ---------- Tasdiqlash oynasi ---------- */
  var modal = $('#confirm-modal');
  var pending = null;
  function closeConfirm() {
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    pending = null;
  }
  if (modal) {
    $$('[data-close]', modal).forEach(function (b) { b.addEventListener('click', closeConfirm); });
    $('#confirm-ok').addEventListener('click', function () {
      var f = pending;
      closeConfirm();
      if (f) { f.dataset.confirmed = '1'; f.requestSubmit ? f.requestSubmit() : f.submit(); }
    });
  }
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.dataset.confirm && f.dataset.confirmed !== '1' && modal) {
      e.preventDefault();
      pending = f;
      $('#confirm-text').textContent = f.dataset.confirm;
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      setTimeout(function () { $('#confirm-ok').focus(); }, 50);
      return;
    }
    // Ikki marta yuborishning oldini olish
    if (!e.defaultPrevented && !f.hasAttribute('data-no-lock')) {
      var btns = $$('button[type="submit"]', f);
      setTimeout(function () {
        btns.forEach(function (b) {
          b.disabled = true;
          if (b.dataset.loading) b.innerHTML = '<span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"></span> ' + esc(b.dataset.loading);
        });
      }, 0);
    }
  }, true);

  // Orqaga qaytilganda (bfcache) tugmalarni qayta faollashtirish
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) $$('button[type="submit"][disabled]').forEach(function (b) { b.disabled = false; });
  });

  /* ---------- Scroll'da paydo bo'lish, hisoblagichlar, halqalar ---------- */
  function animateCount(el) {
    var target = parseFloat(el.dataset.count) || 0;
    var dec = (el.dataset.count.split('.')[1] || '').length;
    var dur = 1100, t0 = null;
    function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * eased).toFixed(dec);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function fillRing(c) {
    var len = parseFloat(c.getAttribute('stroke-dasharray'));
    var v = parseFloat(c.dataset.ring) || 0;
    c.style.strokeDashoffset = String(len - (len * v) / 100);
  }
  function fillBar(b) { b.style.width = b.dataset.width + '%'; }
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target;
      if (el.classList.contains('reveal')) el.classList.add('in');
      if (el.dataset.count !== undefined) animateCount(el);
      if (el.dataset.ring !== undefined) fillRing(el);
      if (el.dataset.width !== undefined) fillBar(el);
      if (el.dataset.bar !== undefined) el.style.height = el.dataset.bar + '%';
      io.unobserve(el);
    });
  }, { threshold: 0.12 }) : null;
  $$('.reveal, [data-count], [data-ring], [data-width], [data-bar]').forEach(function (el, i) {
    if (el.classList.contains('reveal') && !el.style.transitionDelay) el.style.transitionDelay = Math.min(i % 8, 6) * 60 + 'ms';
    if (io) io.observe(el);
    else {
      el.classList.add('in');
      if (el.dataset.count !== undefined) el.textContent = el.dataset.count;
      if (el.dataset.ring !== undefined) fillRing(el);
      if (el.dataset.width !== undefined) fillBar(el);
      if (el.dataset.bar !== undefined) el.style.height = el.dataset.bar + '%';
    }
  });

  /* ---------- Fayl tanlash / drag & drop ---------- */
  $$('[data-dropzone]').forEach(function (zone) {
    var input = $('input[type="file"]', zone);
    var label = $('[data-file-label]', zone);
    if (!input) return;
    var show = function () {
      if (input.files && input.files[0]) {
        var f = input.files[0];
        label.innerHTML = '<b class="text-brand-700 dark:text-brand-300">' + esc(f.name) + '</b> <span class="text-slate-400">(' + (f.size / 1024 / 1024).toFixed(2) + ' MB)</span>';
        zone.classList.add('border-brand-400');
      }
    };
    input.addEventListener('change', show);
    ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add('drag'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove('drag'); }); });
    zone.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files.length) { input.files = e.dataTransfer.files; show(); }
    });
  });

  /* ---------- Avtomatik yuboriladigan filtrlar ---------- */
  $$('[data-autosubmit]').forEach(function (el) {
    el.addEventListener('change', function () { el.form.submit(); });
  });

  /* ---------- Nusxa olish ---------- */
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var text = b.dataset.copy;
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () {
        toast(T('Nusxa olindi'), 'success');
      }).catch(function () { window.prompt(T('Nusxa oling:'), text); });
    });
  });
  $$('[data-set-grade]').forEach(function (b) {
    b.addEventListener('click', function () {
      var inp = b.closest('form').querySelector('input[name="grade"]');
      if (inp) { inp.value = b.dataset.setGrade; inp.focus(); }
    });
  });
  $$('[data-back]').forEach(function (b) {
    b.addEventListener('click', function (e) { if (history.length > 1) { e.preventDefault(); history.back(); } });
  });
  $$('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
  $$('[data-nav-select]').forEach(function (sel) { sel.addEventListener('change', function () { if (sel.value) location.href = sel.value; }); });

  /* ---------- Tablar ---------- */
  $$('[data-tabs]').forEach(function (wrap) {
    var tabs = $$('[data-tab]', wrap);
    var panels = $$('[data-panel]', wrap);
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        tabs.forEach(function (x) { x.classList.toggle('active', x === t); });
        panels.forEach(function (p) { p.classList.toggle('hidden', p.dataset.panel !== t.dataset.tab); });
      });
    });
  });

  /* ---------- Imtihon taymeri ---------- */
  var timer = $('[data-exam-timer]');
  if (timer) {
    var left = parseInt(timer.dataset.examTimer, 10);
    var out = $('[data-timer-text]', timer);
    var bar = $('[data-timer-bar]', timer);
    var total = parseInt(timer.dataset.total, 10) || left;
    var finishForm = $('#exam-finish');
    var tick = function () {
      if (left <= 0) {
        out.textContent = '00:00';
        if (finishForm) { finishForm.dataset.confirmed = '1'; finishForm.submit(); }
        return;
      }
      var m = Math.floor(left / 60), s = left % 60;
      out.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
      if (bar) bar.style.width = (left / total) * 100 + '%';
      if (left <= 60) timer.classList.add('text-rose-600', 'animate-pulse');
      left--;
      setTimeout(tick, 1000);
    };
    tick();
  }

  /* Test variantlarini klaviatura bilan tanlash (1-4, A-D) */
  var examForm = $('[data-exam-form]');
  if (examForm) {
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' && e.target.type === 'text') return;
      var map = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 };
      var k = String(e.key).toLowerCase();
      if (map[k] !== undefined) {
        var radios = $$('input[type="radio"]', examForm);
        if (radios[map[k]]) { radios[map[k]].checked = true; radios[map[k]].dispatchEvent(new Event('change', { bubbles: true })); }
      }
      if (e.key === 'Enter' && $('input[type="radio"]:checked', examForm)) examForm.requestSubmit();
    });
    var submitBtn = $('[data-exam-submit]', examForm);
    examForm.addEventListener('change', function () { if (submitBtn) submitBtn.disabled = false; });
  }

  /* ---------- Shaxsiy qaydlar (avtomatik saqlash) ---------- */
  var note = $('[data-note]');
  if (note) {
    var status = $('[data-note-status]');
    var t = null;
    var save = function () {
      status.textContent = T('Saqlanmoqda…');
      api('/learn/notes/' + note.dataset.note, { method: 'POST', body: { body: note.value } })
        .then(function () { status.textContent = T('Saqlandi ✓'); })
        .catch(function () { status.textContent = T("Saqlab bo'lmadi"); });
    };
    note.addEventListener('input', function () {
      status.textContent = T('Yozilmoqda…');
      clearTimeout(t);
      t = setTimeout(save, 800);
    });
  }

  /* ---------- Admin: belgilash va ommaviy o'chirish ---------- */
  var all = $('[data-check-all]');
  if (all) {
    var boxes = $$('[data-check-row]');
    var bulk = $('[data-bulk]');
    var count = $('[data-bulk-count]');
    var sync = function () {
      var n = boxes.filter(function (b) { return b.checked; }).length;
      if (bulk) bulk.classList.toggle('hidden', !n);
      if (count) count.textContent = n;
    };
    all.addEventListener('change', function () { boxes.forEach(function (b) { b.checked = all.checked; }); sync(); });
    boxes.forEach(function (b) { b.addEventListener('change', sync); });
  }

  /* HTML maydoni uchun jonli ko'rinish */
  $$('[data-html-preview]').forEach(function (btn) {
    var ta = document.getElementById(btn.dataset.htmlPreview);
    var box = document.getElementById(btn.dataset.htmlPreview + '-preview');
    btn.addEventListener('click', function () {
      var showing = !box.classList.contains('hidden');
      if (showing) { box.classList.add('hidden'); ta.classList.remove('hidden'); btn.textContent = T("Ko'rish"); return; }
      // Xavfsiz ko'rinish: skriptlar ishlamaydigan sandbox iframe
      box.innerHTML = '';
      var fr = document.createElement('iframe');
      fr.setAttribute('sandbox', '');
      fr.className = 'h-96 w-full rounded-xl bg-white';
      fr.srcdoc = '<style>body{font-family:system-ui;padding:16px;line-height:1.6;color:#334155}pre{background:#0f172a;color:#e2e8f0;padding:12px;border-radius:10px;overflow:auto}code{background:#eef2ff;padding:1px 5px;border-radius:5px}table{border-collapse:collapse}td,th{border:1px solid #e2e8f0;padding:6px 10px}</style>' + ta.value;
      box.appendChild(fr);
      box.classList.remove('hidden');
      ta.classList.add('hidden');
      btn.textContent = T('Tahrirlash');
    });
  });

  /* ---------- Davomat: tezkor belgilash va hisoblagichlar ---------- */
  var attList = $('[data-att-list]');
  if (attList) {
    var recount = function () {
      var c = { present: 0, late: 0, absent: 0, excused: 0 };
      $$('input[data-att]:checked', attList).forEach(function (r) { c[r.value]++; });
      Object.keys(c).forEach(function (k) { var el = $('[data-cnt="' + k + '"]'); if (el) el.textContent = c[k]; });
    };
    attList.addEventListener('change', recount);
    $$('[data-att-all]').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('input[data-att][value="' + b.dataset.attAll + '"]', attList).forEach(function (r) { r.checked = true; });
        recount();
      });
    });
  }

  /* ---------- Qaydnoma: jami va bahoni jonli hisoblash ---------- */
  $$('[data-gb-row]').forEach(function (row) {
    var inputs = $$('input[data-gb]', row);
    var totalEl = $('[data-gb-total]', row);
    var calc = function () {
      var sum = 0, any = false, bad = false;
      inputs.forEach(function (i) {
        var v = i.value.trim().replace(',', '.');
        i.classList.remove('input-error');
        if (v === '') return;
        var n = Number(v);
        if (!isFinite(n) || n < 0 || n > Number(i.dataset.max)) { i.classList.add('input-error'); bad = true; return; }
        sum += n; any = true;
      });
      totalEl.textContent = any ? (Math.round(sum * 10) / 10) : '—';
      totalEl.classList.toggle('text-rose-600', bad);
    };
    inputs.forEach(function (i) { i.addEventListener('input', calc); });
  });

  /* ---------- 3D: kartochkalar egilishi va sahna parallaksi ---------- */
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!reduceMotion && finePointer) {
    $$('[data-tilt]').forEach(function (el) {
      var max = el.offsetWidth > 360 ? 7 : 10;
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width;
        var y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--ty', ((x - 0.5) * 2 * max).toFixed(2) + 'deg');
        el.style.setProperty('--tx', ((0.5 - y) * 2 * max).toFixed(2) + 'deg');
        el.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
      });
      el.addEventListener('pointerleave', function () {
        el.style.setProperty('--tx', '0deg');
        el.style.setProperty('--ty', '0deg');
      });
    });
    $$('[data-scene3d]').forEach(function (scene) {
      var world = $('[data-world]', scene);
      if (!world) return;
      var raf = 0;
      scene.addEventListener('pointermove', function (e) {
        if (raf) return;
        raf = requestAnimationFrame(function () {
          raf = 0;
          var r = scene.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width - 0.5;
          var y = (e.clientY - r.top) / r.height - 0.5;
          world.style.setProperty('--ry', (-14 + x * 22).toFixed(2) + 'deg');
          world.style.setProperty('--rx', (8 - y * 14).toFixed(2) + 'deg');
        });
      });
      scene.addEventListener('pointerleave', function () {
        world.style.setProperty('--ry', '-14deg');
        world.style.setProperty('--rx', '8deg');
      });
    });
  }

  /* ---------- Imtihon proktoringi: kamera suratlari, nusxalash/qo'yish nazorati ---------- */
  var proctorEl = $('[data-proctor]');
  if (proctorEl) {
    var sid = proctorEl.dataset.examSession;
    var snapSec = Math.max(15, Number(proctorEl.dataset.snap) || 60);
    var send = function (url, body) {
      return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(body) }).catch(function () {});
    };
    var logEvent = function (kind, details) {
      var pr = send('/quiz/session/' + sid + '/event', { kind: kind, details: details || '' });
      if (pr && pr.then) pr.then(function (r) { return r && r.json ? r.json() : null; }).then(function (j) {
        if (j && j.terminated) { toast(T("Qoidabuzarliklar chegarasi oshdi — imtihon yakunlandi."), 'error'); setTimeout(function () { window.location.href = j.redirect; }, 1500); }
      }).catch(function () {});
    };
    ['copy', 'paste', 'contextmenu'].forEach(function (ev) {
      document.addEventListener(ev, function (e) { e.preventDefault(); logEvent(ev); toast(T("Imtihon paytida bu amal taqiqlangan va qayd etildi."), 'warning'); });
    });
    var camBox = $('[data-proctor-cam]');
    var video = camBox && $('video', camBox);
    if (video && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false }).then(function (stream) {
        video.srcObject = stream;
        camBox.classList.remove('hidden');
        var key = 'ilms-snap-' + sid;
        var shoot = function () {
          if (!video.videoWidth) return;
          var c = document.createElement('canvas');
          c.width = 320; c.height = 240;
          c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
          send('/quiz/session/' + sid + '/snapshot', { image: c.toDataURL('image/jpeg', 0.6) });
          try { sessionStorage.setItem(key, String(Date.now())); } catch (e) { /* noop */ }
        };
        var last = 0;
        try { last = Number(sessionStorage.getItem(key)) || 0; } catch (e) { /* noop */ }
        var wait = Math.max(1500, snapSec * 1000 - (Date.now() - last));
        setTimeout(function () { shoot(); setInterval(shoot, snapSec * 1000); }, last ? wait : 2500);
      }).catch(function () {
        logEvent('camera_denied');
        var note = $('[data-proctor-note]');
        if (note) { note.className = note.className.replace('bg-sky-50', 'bg-rose-50').replace('text-sky-800', 'text-rose-700'); note.lastElementChild.textContent = T("Kameraga ruxsat berilmadi — bu o'qituvchiga qayd etildi. Brauzer sozlamalarida kamerani yoqing."); }
      });
    } else logEvent('camera_denied', 'unsupported');
  }

  /* ---------- Imtihon: boshqa oynaga o'tishni qayd etish ---------- */
  var examEl = $('[data-exam-session]');
  if (examEl) {
    var warned = false;
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'hidden') return;
      var url = '/quiz/session/' + examEl.dataset.examSession + '/blur?_csrf=' + encodeURIComponent(csrf);
      if (navigator.sendBeacon) navigator.sendBeacon(url, new Blob([''], { type: 'text/plain' }));
      else fetch(url, { method: 'POST', credentials: 'same-origin', keepalive: true });
      if (!warned) { warned = true; setTimeout(function () { toast("Imtihon paytida boshqa oynaga o'tish qayd etildi va o'qituvchiga ko'rinadi.", 'warning'); }, 300); }
    });
  }

  /* ---------- Chatbot ---------- */
  var chat = $('#chatbot');
  if (chat) {
    var panel = $('[data-chat-panel]', chat);
    var msgs = $('[data-chat-messages]', chat);
    var form = $('[data-chat-form]', chat);
    var input = $('[data-chat-input]', chat);
    var sugg = $('[data-chat-suggest]', chat);
    var KEY = 'ilms-chat';
    var history = [];
    try { history = JSON.parse(store.get(KEY) || '[]'); } catch (e) { history = []; }
    var bubble = function (m, animate) {
      var me = m.from === 'me';
      var row = document.createElement('div');
      row.className = 'flex ' + (me ? 'justify-end' : 'justify-start') + (animate ? ' animate-fade-up' : '');
      row.innerHTML = '<div class="max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed ' + // lint-ok: matn pastda esc() bilan
        (me ? 'rounded-br-md bg-brand-600 text-white shadow-lift' : 'rounded-bl-md bg-white text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700') +
        '">' + esc(m.text) + '</div>';
      msgs.appendChild(row);
      msgs.scrollTop = msgs.scrollHeight;
    };
    var renderSugg = function (list) {
      sugg.innerHTML = '';
      (list || []).slice(0, 4).forEach(function (s) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-100 transition hover:bg-brand-100 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/20';
        b.textContent = s;
        b.addEventListener('click', function () { send(s); });
        sugg.appendChild(b);
      });
      sugg.classList.toggle('hidden', !sugg.children.length);
    };
    var init = function () {
      msgs.innerHTML = '';
      if (!history.length) bubble({ from: 'bot', text: "Assalomu alaykum! 👋 Men ILMS yordamchisiman. Platforma, baholash yoki atamalar haqida so'rang." });
      history.forEach(function (m) { bubble(m); });
      api('/api/chatbot/suggestions').then(function (d) { renderSugg(d.suggestions); }).catch(function () {});
    };
    var typing = function () {
      var row = document.createElement('div');
      row.className = 'flex justify-start';
      row.innerHTML = '<div class="flex gap-1 rounded-2xl rounded-bl-md bg-white px-4 py-3 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">' + // lint-ok: doimiy matn
        '<span class="h-2 w-2 animate-bounce rounded-full bg-slate-400"></span><span class="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:.15s]"></span><span class="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:.3s]"></span></div>';
      msgs.appendChild(row);
      msgs.scrollTop = msgs.scrollHeight;
      return row;
    };
    var push = function (m) {
      history.push(m);
      history = history.slice(-40);
      store.set(KEY, JSON.stringify(history));
      bubble(m, true);
    };
    var send = function (text) {
      text = String(text || '').trim();
      if (!text) return;
      push({ from: 'me', text: text });
      input.value = '';
      var t = typing();
      var started = Date.now();
      api('/api/chatbot', { method: 'POST', body: { message: text } }).then(function (d) {
        setTimeout(function () {
          t.remove();
          push({ from: 'bot', text: d.reply });
          renderSugg(d.suggestions);
        }, Math.max(0, 450 - (Date.now() - started)));
      }).catch(function (err) {
        t.remove();
        push({ from: 'bot', text: err.message || T("Aloqa xatosi. Qayta urinib ko'ring.") });
      });
    };
    var opened = false;
    $$('[data-chat-toggle]', chat).forEach(function (b) {
      b.addEventListener('click', function () {
        var open = panel.classList.contains('hidden');
        panel.classList.toggle('hidden', !open);
        if (open && !opened) { opened = true; init(); }
        if (open) setTimeout(function () { input.focus(); }, 50);
      });
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
    $('[data-chat-clear]', chat).addEventListener('click', function () {
      history = [];
      store.del(KEY);
      init();
    });
  }
})();

/* ---------- Talaba testlari: tartiblash (drag-drop + tugmalar) va moslashtirish (drag-drop) ---------- */
(function () {
  'use strict';
  function sync(list) {
    var inp = list.parentNode.querySelector('input[type="hidden"][name="' + list.getAttribute('data-target') + '"]');
    if (inp) inp.value = Array.prototype.map.call(list.children, function (li) { return li.getAttribute('data-i'); }).join(',');
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-sortable="order"]'), function (list) {
    var dragging = null;
    list.addEventListener('dragstart', function (e) {
      dragging = e.target.closest('li');
      if (dragging) { dragging.classList.add('opacity-50'); try { e.dataTransfer.setData('text/plain', 'o'); } catch (_) {} }
    });
    list.addEventListener('dragend', function () { if (dragging) dragging.classList.remove('opacity-50'); dragging = null; sync(list); });
    list.addEventListener('dragover', function (e) {
      if (!dragging) return;
      e.preventDefault();
      var after = null; var off = -Infinity;
      Array.prototype.forEach.call(list.children, function (c) {
        if (c === dragging) return;
        var b = c.getBoundingClientRect(); var d = e.clientY - b.top - b.height / 2;
        if (d < 0 && d > off) { off = d; after = c; }
      });
      if (after) list.insertBefore(dragging, after); else list.appendChild(dragging);
    });
    list.addEventListener('click', function (e) {
      var b = e.target.closest('[data-move]');
      if (!b) return;
      var li = b.closest('li');
      if (b.getAttribute('data-move') === '-1' && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
      if (b.getAttribute('data-move') === '1' && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
      sync(list);
    });
    // Sensorli ekranlar: barmoq bilan sudrash
    var touchLi = null;
    list.addEventListener('touchstart', function (e) { var li = e.target.closest('li'); if (li && !e.target.closest('button')) { touchLi = li; li.classList.add('ring-2', 'ring-brand-400'); } }, { passive: true });
    list.addEventListener('touchmove', function (e) {
      if (!touchLi) return;
      var t = e.touches[0]; var over = document.elementFromPoint(t.clientX, t.clientY);
      var li = over && over.closest && over.closest('li');
      if (li && li !== touchLi && li.parentNode === list) {
        var b = li.getBoundingClientRect();
        if (t.clientY < b.top + b.height / 2) list.insertBefore(touchLi, li); else list.insertBefore(touchLi, li.nextSibling);
      }
      e.preventDefault();
    }, { passive: false });
    list.addEventListener('touchend', function () { if (touchLi) touchLi.classList.remove('ring-2', 'ring-brand-400'); touchLi = null; sync(list); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-match]'), function (box) {
    var val = null;
    box.addEventListener('dragstart', function (e) { var c = e.target.closest('[data-drag-value]'); if (c) { val = c.getAttribute('data-drag-value'); try { e.dataTransfer.setData('text/plain', val); } catch (_) {} } });
    Array.prototype.forEach.call(box.querySelectorAll('[data-drop]'), function (zone) {
      zone.addEventListener('dragover', function (e) { if (val !== null) { e.preventDefault(); zone.classList.add('ring-2', 'ring-brand-400'); } });
      zone.addEventListener('dragleave', function () { zone.classList.remove('ring-2', 'ring-brand-400'); });
      zone.addEventListener('drop', function (e) {
        e.preventDefault(); zone.classList.remove('ring-2', 'ring-brand-400');
        var sel = zone.querySelector('select'); if (sel && val !== null) sel.value = val;
        val = null;
      });
    });
  });
})();

/* ---------- QR-davomat: o'qituvchi ekrani (kod va ro'yxatni jonli yangilash) ---------- */
(function () {
  'use strict';
  var box = document.querySelector('[data-qr-live]');
  if (!box) return;
  var url = box.getAttribute('data-qr-live');
  var qrBox = box.querySelector('[data-qr-box]');
  var cd = box.querySelector('[data-qr-countdown]');
  var list = box.querySelector('[data-qr-list]');
  var count = box.querySelector('[data-qr-count]');
  var total = box.querySelector('[data-qr-total]');
  var left = 0; var lastSvg = '';
  function tick() {
    fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (d) {
      if (qrBox && d.svg && d.svg !== lastSvg) { qrBox.innerHTML = d.svg; lastSvg = d.svg; var s = qrBox.querySelector('svg'); if (s) { s.setAttribute('width', '100%'); s.setAttribute('height', '100%'); } }
      if (qrBox && !d.open) qrBox.innerHTML = '<p class="p-8 text-sm text-slate-500">QR-davomat yopildi.</p>';
      left = d.expires_in || 0;
      if (count) count.textContent = d.checked.length;
      if (total) total.textContent = d.total;
      if (list) {
        list.innerHTML = '';
        d.checked.forEach(function (c, i) { var li = document.createElement('li'); li.className = 'flex justify-between gap-2 rounded-lg bg-emerald-50 px-2 py-1 dark:bg-emerald-500/10'; li.textContent = (d.checked.length - i) + '. ' + c.name; list.appendChild(li); });
      }
    }).catch(function () {});
  }
  tick();
  setInterval(tick, 3000);
  setInterval(function () { if (cd) cd.textContent = left > 0 ? left : '…'; left = Math.max(0, left - 1); if (left === 0) tick(); }, 1000);
})();

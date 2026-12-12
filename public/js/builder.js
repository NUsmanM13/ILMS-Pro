/* ILMS — interaktiv kontent konstruktori (Fan → Dars → Reja → O'quv element).
 * Daraxt: sudrab tashlash (HTML5 DnD) bilan tartiblash, nomini o'zgartirish, qo'shish, o'chirish.
 * Muharrir: bloklar (16 tur) — palitradan bosish yoki sudrab qo'shish, tartiblash, nusxalash; test savollari (6 tur).
 * Saqlash: tugma, Ctrl+S yoki avtomatik (3 s). CSP: faqat shu fayl, inline skriptlarsiz. */
(function () {
  'use strict';
  var root = document.getElementById('builder');
  if (!root) return;
  var CFG = JSON.parse(root.getAttribute('data-builder'));
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
  var ICONS = {};
  var tplI = document.getElementById('tpl-icons');
  if (tplI) Array.prototype.forEach.call(tplI.content.querySelectorAll('[data-i]'), function (n) { ICONS[n.getAttribute('data-i')] = n.innerHTML; });
  var treeEl = root.querySelector('[data-tree]');
  var editorEl = root.querySelector('[data-editor]');
  var emptyEl = editorEl.querySelector('[data-empty]');

  var BLOCKS = {
    heading: ['Sarlavha', 'heading'], paragraph: ['Matn', 'paragraph'], list: ["Ro'yxat", 'listb'], note: ['Eslatma / ta’rif', 'note'],
    quote: ['Iqtibos', 'quote'], image: ['Rasm', 'image'], video: ['Video', 'video'], audio: ['Audio', 'audio'], file: ['Fayl', 'fileb'],
    table: ['Jadval', 'table'], code: ['Kod', 'code'], formula: ['Formula', 'formula'], accordion: ['Akkordeon', 'accordion'],
    task: ['Topshiriq', 'task'], link: ['Havola', 'link'], divider: ['Ajratgich', 'divider'],
  };
  var NOTE_V = { info: "Ma'lumot", tip: 'Maslahat', warning: 'Diqqat', definition: "Ta'rif" };
  var LEVELS = { 0: '—', 1: 'Oddiy', 2: "O'rtacha", 3: 'Murakkab' };

  /* ------------------------- yordamchilar ------------------------- */
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function icon(n) { return h('span', { class: 'inline-flex', html: ICONS[n] || '' }); }
  function api(path, body, method) {
    var opt = { method: method || (body ? 'POST' : 'GET'), credentials: 'same-origin', headers: { 'X-CSRF-Token': csrf, Accept: 'application/json' } };
    if (body instanceof FormData) opt.body = body;
    else if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch(CFG.base + '/api' + path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('Xato ' + r.status)); return j; });
    });
  }
  var toastBox;
  function toast(msg, kind) {
    if (!toastBox) { toastBox = h('div', { class: 'fixed bottom-4 right-4 z-[80] space-y-2', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
    var t = h('div', { class: 'rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lift ' + (kind === 'error' ? 'bg-rose-600' : kind === 'warn' ? 'bg-amber-600' : 'bg-emerald-600'), text: msg });
    toastBox.appendChild(t);
    setTimeout(function () { t.remove(); }, kind === 'error' ? 6000 : 2500);
  }
  function ask(title, value) {
    return new Promise(function (resolve) {
      var inp = h('input', { class: 'input', value: value || '', maxlength: '300' });
      var dlg = h('div', { class: 'fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 p-4', role: 'dialog', 'aria-modal': 'true' }, [
        h('form', { class: 'card w-full max-w-md space-y-4 p-6' }, [
          h('p', { class: 'font-bold text-slate-900 dark:text-white', text: title }), inp,
          h('div', { class: 'flex justify-end gap-2' }, [
            h('button', { type: 'button', class: 'btn btn-secondary', text: 'Bekor qilish', onclick: function () { dlg.remove(); resolve(null); } }),
            h('button', { type: 'submit', class: 'btn btn-primary', text: 'Saqlash' }),
          ]),
        ]),
      ]);
      dlg.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); var v = inp.value.trim(); dlg.remove(); resolve(v || null); });
      dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') { dlg.remove(); resolve(null); } });
      document.body.appendChild(dlg); inp.focus(); inp.select();
    });
  }
  function confirmBox(msg) {
    return new Promise(function (resolve) {
      var dlg = h('div', { class: 'fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 p-4', role: 'dialog', 'aria-modal': 'true' }, [
        h('div', { class: 'card w-full max-w-md space-y-4 p-6' }, [
          h('p', { class: 'text-sm text-slate-700 dark:text-slate-200', text: msg }),
          h('div', { class: 'flex justify-end gap-2' }, [
            h('button', { type: 'button', class: 'btn btn-secondary', text: 'Yo‘q', onclick: function () { dlg.remove(); resolve(false); } }),
            h('button', { type: 'button', class: 'btn btn-danger', text: 'Ha, o‘chirish', onclick: function () { dlg.remove(); resolve(true); } }),
          ]),
        ]),
      ]);
      document.body.appendChild(dlg); dlg.querySelector('.btn-danger').focus();
    });
  }

  /* ------------------------- DAraxt ------------------------- */
  var state = { tree: null, current: null, data: null, dirty: false, saving: false };

  function loadTree() {
    return api('/tree').then(function (t) { state.tree = t; renderTree(); });
  }
  function actBtn(name, title, fn, cls) {
    return h('button', { type: 'button', class: 'btn-icon btn-ghost !h-7 !w-7 opacity-60 hover:opacity-100 ' + (cls || ''), title: title, 'aria-label': title, html: ICONS[name], onclick: function (e) { e.stopPropagation(); fn(); } });
  }
  function rowEl(kind, item, label, extra) {
    var cur = kind === 'element' && state.current === item.id;
    var row = h('div', {
      class: 'group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-sm ' + (cur ? 'bg-brand-50 font-semibold text-brand-700 ring-1 ring-brand-100 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800'),
      draggable: 'true', 'data-kind': kind, 'data-id': item.id,
    }, [h('span', { class: 'cursor-grab text-slate-400', title: 'Sudrash', html: ICONS.grip }), label].concat(extra || []));
    row.addEventListener('dblclick', function () { rename(kind, item); });
    return row;
  }
  function renderTree() {
    treeEl.innerHTML = '';
    var mods = state.tree.modules;
    if (!mods.length) {
      treeEl.appendChild(h('p', { class: 'p-4 text-sm text-slate-500', text: "Hali darslar yo'q. «+ Dars» tugmasini bosing." }));
      return;
    }
    var mList = h('div', { class: 'space-y-2', 'data-list': 'module' });
    mods.forEach(function (m, mi) {
      var box = h('div', { class: 'rounded-xl ring-1 ring-slate-100 dark:ring-slate-800', 'data-module-box': m.id });
      var head = rowEl('module', m, h('span', { class: 'min-w-0 flex-1 truncate font-bold text-slate-800 dark:text-slate-100', title: m.title, text: (mi + 1) + '. ' + m.title }), [
        CFG.mode !== 'adaptive' ? actBtn('plus', 'Reja qo‘shish', function () { addPlan(m); }) : actBtn('plus', 'Element qo‘shish', function () { addElement(m, null); }),
        actBtn('edit', 'Nomini o‘zgartirish', function () { rename('module', m); }),
        actBtn('trash', 'O‘chirish', function () { del('module', m, 'Dars va uning barcha rejalari/elementlari o‘chiriladi. Davom etasizmi?'); }, 'text-rose-600'),
      ]);
      box.appendChild(head);
      var inner = h('div', { class: 'space-y-1 px-2 pb-2' });
      var loose = h('div', { class: 'min-h-[4px] space-y-0.5', 'data-list': 'element', 'data-module': m.id, 'data-plan': '' });
      m.loose.forEach(function (e) { loose.appendChild(elementRow(e)); });
      inner.appendChild(loose);
      var pList = h('div', { class: 'space-y-1', 'data-list': 'plan', 'data-module': m.id });
      m.plans.forEach(function (p, pi) {
        var pb = h('div', { class: 'rounded-lg bg-slate-50/70 dark:bg-slate-800/40', 'data-plan-box': p.id });
        pb.appendChild(rowEl('plan', p, h('span', { class: 'min-w-0 flex-1 truncate text-xs font-semibold text-slate-600 dark:text-slate-300', title: p.title, text: 'Reja ' + (pi + 1) + '. ' + p.title }), [
          actBtn('plus', 'Element qo‘shish', function () { addElement(m, p); }),
          actBtn('edit', 'Nomini o‘zgartirish', function () { rename('plan', p); }),
          actBtn('trash', 'O‘chirish', function () { del('plan', p, 'Reja va undagi elementlar o‘chiriladi. Davom etasizmi?'); }, 'text-rose-600'),
        ]));
        var el = h('div', { class: 'min-h-[6px] space-y-0.5 pb-1 pl-3', 'data-list': 'element', 'data-module': m.id, 'data-plan': p.id });
        p.elements.forEach(function (e) { el.appendChild(elementRow(e)); });
        pb.appendChild(el);
        pList.appendChild(pb);
      });
      inner.appendChild(pList);
      if (CFG.mode !== 'adaptive') inner.appendChild(h('button', { type: 'button', class: 'mt-1 w-full rounded-lg border border-dashed border-slate-200 py-1 text-xs text-slate-500 hover:border-brand-300 hover:text-brand-600 dark:border-slate-700', text: '+ Element (rejasiz)', onclick: function () { addElement(m, null); } }));
      box.appendChild(inner);
      mList.appendChild(box);
    });
    treeEl.appendChild(mList);
    wireDnD();
  }
  function elementRow(e) {
    var meta = [];
    if (CFG.mode === 'neural') meta.push(h('span', { class: 'font-mono text-[11px] ' + (e.is_essential ? 'text-violet-600' : 'text-slate-400'), title: e.is_essential ? 'Majburiy' : 'Qo‘shimcha', text: e.is_essential ? '1' : '0' }));
    if (CFG.mode === 'adaptive' && e.level) meta.push(h('span', { class: 'badge ' + (e.level === 1 ? 'badge-green' : e.level === 2 ? 'badge-amber' : 'badge-red') + ' !px-1.5 !py-0 text-[10px]', text: LEVELS[e.level] }));
    meta.push(h('span', { class: 'text-[10px] ' + (e.n_questions === 5 || CFG.mode !== 'elementar' ? 'text-slate-400' : 'text-amber-600'), title: 'Test savollari soni', text: e.n_questions + ' test' }));
    var row = rowEl('element', e, h('button', { type: 'button', class: 'min-w-0 flex-1 truncate text-left', title: e.title, text: e.title, onclick: function () { openElement(e.id); } }), meta.concat([
      actBtn('copy', 'Nusxalash', function () { api('/duplicate', { id: e.id }).then(function (r) { toast('Nusxa yaratildi'); loadTree().then(function () { openElement(r.id); }); }).catch(function (x) { toast(x.message, 'error'); }); }),
      actBtn('trash', 'O‘chirish', function () { del('element', e, 'O‘quv element va uning savollari o‘chiriladi. Davom etasizmi?'); }, 'text-rose-600'),
    ]));
    return row;
  }
  function rename(kind, item) {
    ask('Yangi nom', item.title).then(function (t) {
      if (!t) return;
      api('/rename', { kind: kind, id: item.id, title: t }).then(function () {
        if (kind === 'element' && state.current === item.id && state.data) { state.data.element.title = t; var ti = editorEl.querySelector('[data-f="title"]'); if (ti) ti.value = t; }
        loadTree();
      }).catch(function (x) { toast(x.message, 'error'); });
    });
  }
  function del(kind, item, msg) {
    confirmBox(msg).then(function (ok) {
      if (!ok) return;
      api('/delete', { kind: kind, id: item.id }).then(function () {
        if (kind === 'element' && state.current === item.id) closeEditor();
        toast("O'chirildi"); loadTree();
      }).catch(function (x) { toast(x.message, 'error'); });
    });
  }
  function addModule() {
    ask('Dars (mavzu) nomi', '').then(function (t) {
      if (!t) return;
      api('/module', { title: t }).then(function () { toast('Dars qo‘shildi' + (CFG.mode === 'adaptive' ? ' (3 daraja bilan)' : '')); loadTree(); }).catch(function (x) { toast(x.message, 'error'); });
    });
  }
  function addPlan(m) {
    ask('Reja bandi nomi', '').then(function (t) {
      if (!t) return;
      api('/plan', { module_id: m.id, title: t }).then(function () { toast('Reja qo‘shildi'); loadTree(); }).catch(function (x) { toast(x.message, 'error'); });
    });
  }
  function addElement(m, p) {
    ask("O'quv element nomi", '').then(function (t) {
      if (!t) return;
      api('/element', { module_id: m.id, plan_id: p ? p.id : null, title: t }).then(function (r) { toast('Element qo‘shildi'); loadTree().then(function () { openElement(r.id); }); }).catch(function (x) { toast(x.message, 'error'); });
    });
  }
  root.querySelector('[data-act="add-module"]').addEventListener('click', addModule);

  /* --- sudrab tashlash (daraxt) --- */
  var drag = null;
  function wireDnD() {
    treeEl.querySelectorAll('[draggable="true"][data-kind]').forEach(function (row) {
      row.addEventListener('dragstart', function (e) {
        var kind = row.getAttribute('data-kind');
        var node = kind === 'module' ? row.closest('[data-module-box]') : kind === 'plan' ? row.closest('[data-plan-box]') : row;
        drag = { kind: kind, node: node };
        node.classList.add('opacity-50');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', kind); } catch (_) { /* IE */ }
        e.stopPropagation();
      });
      row.addEventListener('dragend', function () { if (drag) drag.node.classList.remove('opacity-50'); drag = null; });
    });
    treeEl.querySelectorAll('[data-list]').forEach(function (list) {
      list.addEventListener('dragover', function (e) {
        if (!drag || list.getAttribute('data-list') !== drag.kind) return;
        e.preventDefault(); e.stopPropagation();
        var after = closestAfter(list, e.clientY);
        if (after) list.insertBefore(drag.node, after); else list.appendChild(drag.node);
      });
      list.addEventListener('drop', function (e) {
        if (!drag || list.getAttribute('data-list') !== drag.kind) return;
        e.preventDefault(); e.stopPropagation();
        saveOrder(drag.kind);
      });
    });
  }
  function closestAfter(list, y) {
    var kids = Array.prototype.filter.call(list.children, function (c) { return !c.classList.contains('opacity-50'); });
    var best = null; var off = -Infinity;
    kids.forEach(function (c) { var b = c.getBoundingClientRect(); var d = y - b.top - b.height / 2; if (d < 0 && d > off) { off = d; best = c; } });
    return best;
  }
  function saveOrder(kind) {
    var items = [];
    if (kind === 'module') treeEl.querySelectorAll('[data-module-box]').forEach(function (b) { items.push({ id: +b.getAttribute('data-module-box') }); });
    if (kind === 'plan') treeEl.querySelectorAll('[data-list="plan"]').forEach(function (l) { l.querySelectorAll(':scope > [data-plan-box]').forEach(function (b) { items.push({ id: +b.getAttribute('data-plan-box'), module_id: +l.getAttribute('data-module') }); }); });
    if (kind === 'element') treeEl.querySelectorAll('[data-list="element"]').forEach(function (l) { l.querySelectorAll(':scope > [data-kind="element"]').forEach(function (r) { items.push({ id: +r.getAttribute('data-id'), module_id: +l.getAttribute('data-module'), plan_id: l.getAttribute('data-plan') ? +l.getAttribute('data-plan') : null }); }); });
    api('/reorder', { kind: kind, items: items }).then(function () { toast('Tartib saqlandi'); loadTree(); }).catch(function (x) { toast(x.message, 'error'); loadTree(); });
  }

  /* ------------------------- Element muharriri ------------------------- */
  function closeEditor() {
    state.current = null; state.data = null;
    editorEl.innerHTML = ''; editorEl.appendChild(emptyEl);
  }
  function openElement(id) {
    var go = function () {
      api('/element/' + id).then(function (d) {
        state.current = id; state.data = d; state.dirty = false;
        renderTree(); renderEditor();
        if (window.innerWidth < 1280) editorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }).catch(function (x) { toast(x.message, 'error'); });
    };
    if (state.dirty) save().then(go, go); else go();
  }
  function markDirty() {
    state.dirty = true;
    var st = editorEl.querySelector('[data-status]');
    if (st) { st.textContent = 'Saqlanmagan o‘zgarishlar'; st.className = 'text-xs font-semibold text-amber-600'; }
    clearTimeout(state.timer);
    state.timer = setTimeout(function () { if (state.dirty) save(); }, 3000);
  }
  function save() {
    if (!state.data || state.saving) return Promise.resolve();
    var d = state.data;
    state.saving = true;
    var st = editorEl.querySelector('[data-status]');
    if (st) { st.textContent = 'Saqlanmoqda…'; st.className = 'text-xs font-semibold text-slate-500'; }
    return api('/element/' + d.element.id, {
      title: d.element.title, is_essential: d.element.is_essential, level: d.element.level, duration_min: d.element.duration_min,
      blocks: d.blocks, questions: d.questions,
    }).then(function (r) {
      state.dirty = false; state.saving = false;
      if (st) { st.textContent = 'Saqlandi ' + new Date().toLocaleTimeString().slice(0, 5) + ' · ' + r.blocks + ' blok, ' + r.questions + ' savol'; st.className = 'text-xs font-semibold text-emerald-600'; }
      loadTree();
    }).catch(function (x) {
      state.saving = false;
      if (st) { st.textContent = 'Saqlanmadi: ' + x.message; st.className = 'text-xs font-semibold text-rose-600'; }
      toast(x.message, 'error');
      throw x;
    });
  }
  document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && state.data) { e.preventDefault(); save(); } });
  window.addEventListener('beforeunload', function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });

  function field(label, input, help) {
    return h('label', { class: 'block' }, [h('span', { class: 'label', text: label }), input, help ? h('span', { class: 'help', text: help }) : null]);
  }
  function bindInput(el, get, set) {
    el.value = get() == null ? '' : get();
    el.addEventListener('input', function () { set(el.value); markDirty(); });
    return el;
  }
  function renderEditor() {
    var d = state.data;
    editorEl.innerHTML = '';
    var e = d.element;
    // Sarlavha paneli
    var titleIn = bindInput(h('input', { class: 'input !text-lg !font-bold', 'data-f': 'title', maxlength: '300', 'aria-label': 'Element nomi' }), function () { return e.title; }, function (v) { e.title = v; });
    var metaRow = h('div', { class: 'flex flex-wrap items-end gap-3' }, [
      field('Davomiyligi (daqiqa)', bindInput(h('input', { type: 'number', min: '1', max: '600', class: 'input !w-28' }), function () { return e.duration_min; }, function (v) { e.duration_min = +v || 10; })),
    ]);
    if (CFG.mode === 'neural') {
      var cb = h('input', { type: 'checkbox', class: 'checkbox' });
      cb.checked = !!e.is_essential;
      cb.addEventListener('change', function () { e.is_essential = cb.checked ? 1 : 0; markDirty(); });
      metaRow.appendChild(h('label', { class: 'flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2.5 text-sm font-semibold text-violet-800 dark:bg-violet-500/10 dark:text-violet-200' }, [cb, 'Majburiy element (1) — o‘zlashtirilmaguncha bog‘liq elementlar yopiq']));
    }
    if (CFG.mode === 'adaptive') {
      var sel = h('select', { class: 'input !w-40' }, [1, 2, 3].map(function (l) { return h('option', { value: l, text: l + ' — ' + LEVELS[l] }); }));
      sel.value = e.level || 1;
      sel.addEventListener('change', function () { e.level = +sel.value; markDirty(); });
      metaRow.appendChild(field('Qiyinlik darajasi', sel));
    }
    var status = h('span', { 'data-status': '', class: 'text-xs text-slate-500', text: 'O‘zgarishlar avtomatik saqlanadi (Ctrl+S)' });
    editorEl.appendChild(h('div', { class: 'card mb-4 space-y-4 p-5' }, [
      h('div', { class: 'flex flex-wrap items-center gap-2' }, [
        h('div', { class: 'min-w-0 flex-1' }, [titleIn]),
        h('a', { href: d.preview, target: '_blank', rel: 'noopener', class: 'btn btn-secondary', html: ICONS.eye + ' Ko‘rish' }),
        h('button', { type: 'button', class: 'btn btn-primary', html: ICONS.save + ' Saqlash', onclick: function () { save(); } }),
      ]),
      metaRow, status,
    ]));
    // Bloklar
    var blocksCard = h('div', { class: 'card mb-4 p-5' });
    blocksCard.appendChild(h('div', { class: 'mb-3 flex items-center justify-between' }, [h('h2', { class: 'font-bold text-slate-900 dark:text-white', text: 'Kontent bloklari' }), h('span', { class: 'text-xs text-slate-500', text: d.blocks.length + ' ta blok' })]));
    var palette = h('div', { class: 'mb-4 flex flex-wrap gap-1.5', 'data-palette': '' });
    Object.keys(BLOCKS).forEach(function (t) {
      var b = h('button', { type: 'button', draggable: 'true', class: 'inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-brand-50 hover:text-brand-700 dark:bg-slate-800 dark:text-slate-200', html: ICONS[BLOCKS[t][1]] + ' ' + BLOCKS[t][0], title: 'Bosing yoki ro‘yxatga sudrang' });
      b.addEventListener('click', function () { d.blocks.push(newBlock(t)); markDirty(); renderBlocks(list); list.lastChild && list.lastChild.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
      b.addEventListener('dragstart', function (ev) { bdrag = { palette: t }; try { ev.dataTransfer.setData('text/plain', t); } catch (_) {} });
      palette.appendChild(b);
    });
    blocksCard.appendChild(palette);
    var list = h('div', { class: 'space-y-3', 'data-blocks-list': '' });
    blocksCard.appendChild(list);
    editorEl.appendChild(blocksCard);
    renderBlocks(list);
    wireBlockDrop(list);
    // Savollar
    var qCard = h('div', { class: 'card p-5' });
    editorEl.appendChild(qCard);
    renderQuestions(qCard);
  }

  function newBlock(t) {
    switch (t) {
      case 'heading': return { type: t, text: '', level: 3 };
      case 'list': return { type: t, items: [''], ordered: false };
      case 'note': return { type: t, variant: 'info', title: '', text: '' };
      case 'quote': return { type: t, text: '', author: '' };
      case 'image': case 'video': case 'audio': return { type: t, file_id: null, url: '', caption: '' };
      case 'file': return { type: t, file_id: null, name: '' };
      case 'table': return { type: t, header: true, rows: [['Ustun 1', 'Ustun 2'], ['', '']] };
      case 'code': return { type: t, lang: 'python', code: '' };
      case 'accordion': return { type: t, items: [{ title: '', text: '' }] };
      case 'task': return { type: t, title: 'Topshiriq', items: [''] };
      case 'link': return { type: t, url: 'https://', text: '' };
      case 'divider': return { type: t };
      default: return { type: t, text: '' };
    }
  }

  var bdrag = null;
  function wireBlockDrop(list) {
    list.addEventListener('dragover', function (e) {
      if (!bdrag) return;
      e.preventDefault();
      if (bdrag.node) { var after = closestAfter(list, e.clientY); if (after) list.insertBefore(bdrag.node, after); else list.appendChild(bdrag.node); }
    });
    list.addEventListener('drop', function (e) {
      if (!bdrag) return;
      e.preventDefault();
      var d = state.data;
      if (bdrag.palette) {
        var after = closestAfter(list, e.clientY);
        var idx = after ? +after.getAttribute('data-bi') : d.blocks.length;
        d.blocks.splice(idx, 0, newBlock(bdrag.palette));
      } else {
        var order = Array.prototype.map.call(list.children, function (c) { return +c.getAttribute('data-bi'); });
        d.blocks = order.map(function (i) { return d.blocks[i]; });
      }
      bdrag = null; markDirty(); renderBlocks(list);
    });
  }

  function textarea(get, set, rows, ph) {
    return bindInput(h('textarea', { class: 'input font-[inherit]', rows: String(rows || 3), placeholder: ph || '' }), get, set);
  }
  function mdToolbar(ta) {
    var wrap = function (pre, post, ph) {
      var s = ta.selectionStart; var e = ta.selectionEnd; var v = ta.value; var sel = v.slice(s, e) || ph;
      ta.value = v.slice(0, s) + pre + sel + post + v.slice(e);
      ta.focus(); ta.setSelectionRange(s + pre.length, s + pre.length + sel.length);
      ta.dispatchEvent(new Event('input'));
    };
    return h('div', { class: 'mb-1 flex gap-1' }, [
      h('button', { type: 'button', class: 'rounded-md px-2 py-0.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800', text: 'B', title: 'Qalin', onclick: function () { wrap('**', '**', 'matn'); } }),
      h('button', { type: 'button', class: 'rounded-md px-2 py-0.5 text-xs italic hover:bg-slate-100 dark:hover:bg-slate-800', text: 'I', title: 'Kursiv', onclick: function () { wrap('*', '*', 'matn'); } }),
      h('button', { type: 'button', class: 'rounded-md px-2 py-0.5 font-mono text-xs hover:bg-slate-100 dark:hover:bg-slate-800', text: '</>', title: 'Kod', onclick: function () { wrap('`', '`', 'kod'); } }),
      h('button', { type: 'button', class: 'rounded-md px-2 py-0.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800', html: ICONS.link, title: 'Havola', onclick: function () { wrap('[', '](https://)', 'havola matni'); } }),
    ]);
  }
  function linesEditor(get, set, ph) {
    return textarea(function () { return (get() || []).join('\n'); }, function (v) { set(v.split('\n')); }, 4, ph);
  }
  function uploadRow(b, accept) {
    var inp = h('input', { type: 'file', accept: accept || '', class: 'block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:font-semibold file:text-brand-700' });
    var info = h('span', { class: 'text-xs text-slate-500', text: b.file_id ? 'Yuklangan fayl #' + b.file_id : '' });
    inp.addEventListener('change', function () {
      if (!inp.files[0]) return;
      var fd = new FormData(); fd.append('file', inp.files[0]);
      info.textContent = 'Yuklanmoqda…';
      api('/upload', fd).then(function (r) {
        b.file_id = r.id; if (b.type === 'file' && !b.name) b.name = r.name;
        info.textContent = 'Yuklandi: ' + r.name; markDirty(); renderBlocks(editorEl.querySelector('[data-blocks-list]'));
      }).catch(function (x) { info.textContent = ''; toast(x.message, 'error'); });
    });
    return h('div', { class: 'space-y-1' }, [inp, info]);
  }
  function blockBody(b) {
    var body = h('div', { class: 'space-y-2' });
    switch (b.type) {
      case 'heading': {
        var lv = h('select', { class: 'input !w-32' }, [h('option', { value: 2, text: 'Katta (H2)' }), h('option', { value: 3, text: "O'rta (H3)" })]);
        lv.value = b.level || 3; lv.addEventListener('change', function () { b.level = +lv.value; markDirty(); });
        body.appendChild(h('div', { class: 'flex gap-2' }, [bindInput(h('input', { class: 'input flex-1 font-bold', placeholder: 'Sarlavha matni' }), function () { return b.text; }, function (v) { b.text = v; }), lv]));
        break;
      }
      case 'paragraph': { var ta = textarea(function () { return b.text; }, function (v) { b.text = v; }, 4, 'Matn… (**qalin**, *kursiv*, `kod`, [havola](https://…))'); body.appendChild(mdToolbar(ta)); body.appendChild(ta); break; }
      case 'list': {
        var ord = h('input', { type: 'checkbox', class: 'checkbox' }); ord.checked = !!b.ordered;
        ord.addEventListener('change', function () { b.ordered = ord.checked; markDirty(); });
        body.appendChild(linesEditor(function () { return b.items; }, function (v) { b.items = v; }, 'Har bir band — yangi qatorda'));
        body.appendChild(h('label', { class: 'flex items-center gap-2 text-xs' }, [ord, 'Raqamlangan ro‘yxat']));
        break;
      }
      case 'note': {
        var v = h('select', { class: 'input !w-40' }, Object.keys(NOTE_V).map(function (k) { return h('option', { value: k, text: NOTE_V[k] }); }));
        v.value = b.variant || 'info'; v.addEventListener('change', function () { b.variant = v.value; markDirty(); });
        body.appendChild(h('div', { class: 'flex gap-2' }, [v, bindInput(h('input', { class: 'input flex-1', placeholder: 'Sarlavha (masalan, atama)' }), function () { return b.title; }, function (x) { b.title = x; })]));
        body.appendChild(textarea(function () { return b.text; }, function (x) { b.text = x; }, 3, 'Matn'));
        break;
      }
      case 'quote': body.appendChild(textarea(function () { return b.text; }, function (x) { b.text = x; }, 3, 'Iqtibos')); body.appendChild(bindInput(h('input', { class: 'input', placeholder: 'Muallif' }), function () { return b.author; }, function (x) { b.author = x; })); break;
      case 'image': case 'video': case 'audio': {
        var acc = b.type === 'image' ? 'image/*' : b.type === 'video' ? 'video/mp4,video/webm' : 'audio/mpeg';
        body.appendChild(uploadRow(b, acc));
        body.appendChild(bindInput(h('input', { class: 'input', placeholder: b.type === 'video' ? 'yoki YouTube / Vimeo havolasi (https://…)' : 'yoki internet manzili (https://…)' }), function () { return b.url; }, function (x) { b.url = x; }));
        body.appendChild(bindInput(h('input', { class: 'input', placeholder: 'Izoh (ixtiyoriy)' }), function () { return b.caption; }, function (x) { b.caption = x; }));
        if (b.type === 'image' && (b.file_id || b.url)) body.appendChild(h('img', { src: b.file_id ? '/files/' + b.file_id + '?inline=1' : b.url, alt: '', class: 'max-h-40 rounded-xl ring-1 ring-slate-200' }));
        break;
      }
      case 'file': body.appendChild(uploadRow(b)); body.appendChild(bindInput(h('input', { class: 'input', placeholder: 'Ko‘rsatiladigan nom' }), function () { return b.name; }, function (x) { b.name = x; })); break;
      case 'table': {
        var hd = h('input', { type: 'checkbox', class: 'checkbox' }); hd.checked = b.header !== false;
        hd.addEventListener('change', function () { b.header = hd.checked; markDirty(); });
        body.appendChild(textarea(function () { return (b.rows || []).map(function (r) { return r.join(' | '); }).join('\n'); }, function (x) { b.rows = x.split('\n').map(function (l) { return l.split('|').map(function (c) { return c.trim(); }); }); }, 5, 'Har bir qator — yangi satrda, kataklar | bilan ajratiladi'));
        body.appendChild(h('label', { class: 'flex items-center gap-2 text-xs' }, [hd, 'Birinchi qator — sarlavha']));
        break;
      }
      case 'code': body.appendChild(bindInput(h('input', { class: 'input !w-40 font-mono', placeholder: 'til: python, js…' }), function () { return b.lang; }, function (x) { b.lang = x; })); body.appendChild(textarea(function () { return b.code; }, function (x) { b.code = x; }, 6, 'Kod')); body.lastChild.classList.add('font-mono', 'text-sm'); break;
      case 'formula': body.appendChild(bindInput(h('input', { class: 'input font-mono', placeholder: 'Masalan: μ = n / N' }), function () { return b.text; }, function (x) { b.text = x; })); break;
      case 'accordion': {
        (b.items || []).forEach(function (it, i) {
          body.appendChild(h('div', { class: 'space-y-1 rounded-xl bg-slate-50 p-2 dark:bg-slate-800/50' }, [
            h('div', { class: 'flex gap-2' }, [bindInput(h('input', { class: 'input flex-1 font-semibold', placeholder: 'Sarlavha' }), function () { return it.title; }, function (x) { it.title = x; }),
              actBtn('trash', 'O‘chirish', function () { b.items.splice(i, 1); markDirty(); renderBlocks(editorEl.querySelector('[data-blocks-list]')); }, 'text-rose-600')]),
            textarea(function () { return it.text; }, function (x) { it.text = x; }, 2, 'Matn'),
          ]));
        });
        body.appendChild(h('button', { type: 'button', class: 'text-xs font-semibold text-brand-600', text: '+ Bo‘lim qo‘shish', onclick: function () { b.items.push({ title: '', text: '' }); markDirty(); renderBlocks(editorEl.querySelector('[data-blocks-list]')); } }));
        break;
      }
      case 'task': body.appendChild(bindInput(h('input', { class: 'input font-semibold', placeholder: 'Sarlavha' }), function () { return b.title; }, function (x) { b.title = x; })); body.appendChild(linesEditor(function () { return b.items; }, function (x) { b.items = x; }, 'Har bir topshiriq — yangi qatorda')); break;
      case 'link': body.appendChild(bindInput(h('input', { class: 'input', placeholder: 'https://…' }), function () { return b.url; }, function (x) { b.url = x; })); body.appendChild(bindInput(h('input', { class: 'input', placeholder: 'Havola matni' }), function () { return b.text; }, function (x) { b.text = x; })); break;
      case 'divider': body.appendChild(h('hr', { class: 'border-slate-200 dark:border-slate-700' })); break;
    }
    return body;
  }
  function renderBlocks(list) {
    var d = state.data;
    list.innerHTML = '';
    if (!d.blocks.length) list.appendChild(h('p', { class: 'rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-slate-700', text: 'Yuqoridagi palitradan blok tanlang yoki shu yerga sudrab tashlang.' }));
    d.blocks.forEach(function (b, i) {
      var card = h('div', { class: 'rounded-2xl bg-white p-3 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700', 'data-bi': i });
      var handle = h('span', { class: 'cursor-grab text-slate-400', draggable: 'true', title: 'Sudrash', html: ICONS.grip });
      handle.addEventListener('dragstart', function (e) { bdrag = { node: card }; card.classList.add('opacity-50'); try { e.dataTransfer.setData('text/plain', 'b'); } catch (_) {} });
      handle.addEventListener('dragend', function () {
        card.classList.remove('opacity-50');
        // Ro'yxatdan tashqariga tashlansa — avvalgi tartib tiklanadi
        if (bdrag && bdrag.node === card) { bdrag = null; renderBlocks(list); }
      });
      card.appendChild(h('div', { class: 'mb-2 flex items-center gap-2' }, [
        handle, h('span', { class: 'inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-500 uppercase', html: ICONS[BLOCKS[b.type][1]] + ' ' + BLOCKS[b.type][0] }),
        h('span', { class: 'flex-1' }),
        actBtn('up', 'Yuqoriga', function () { if (i > 0) { var t = d.blocks[i - 1]; d.blocks[i - 1] = b; d.blocks[i] = t; markDirty(); renderBlocks(list); } }),
        actBtn('down', 'Pastga', function () { if (i < d.blocks.length - 1) { var t = d.blocks[i + 1]; d.blocks[i + 1] = b; d.blocks[i] = t; markDirty(); renderBlocks(list); } }),
        actBtn('copy', 'Nusxalash', function () { d.blocks.splice(i + 1, 0, JSON.parse(JSON.stringify(b))); markDirty(); renderBlocks(list); }),
        actBtn('trash', 'O‘chirish', function () { d.blocks.splice(i, 1); markDirty(); renderBlocks(list); }, 'text-rose-600'),
      ]));
      card.appendChild(blockBody(b));
      list.appendChild(card);
    });
  }

  /* --- savollar --- */
  function newQuestion(t) {
    switch (t) {
      case 'single': return { qtype: t, text: '', data: { options: ['', '', '', ''], correct: 0 }, explanation: '' };
      case 'multi': return { qtype: t, text: '', data: { options: ['', '', '', ''], correct: [0] }, explanation: '' };
      case 'truefalse': return { qtype: t, text: '', data: { correct: true }, explanation: '' };
      case 'fill': return { qtype: t, text: '', data: { answers: [''] }, explanation: '' };
      case 'order': return { qtype: t, text: '', data: { items: ['', '', ''] }, explanation: '' };
      case 'match': return { qtype: t, text: '', data: { pairs: [['', ''], ['', ''], ['', '']] }, explanation: '' };
    }
  }
  function convertQ(q, t) {
    var n = newQuestion(t); n.text = q.text; n.explanation = q.explanation;
    if ((t === 'single' || t === 'multi') && q.data.options) n.data.options = q.data.options.slice();
    return n;
  }
  function renderQuestions(card) {
    var d = state.data;
    card.innerHTML = '';
    var need = CFG.mode === 'elementar' ? 5 : 0;
    card.appendChild(h('div', { class: 'mb-3 flex flex-wrap items-center gap-2' }, [
      h('h2', { class: 'flex-1 font-bold text-slate-900 dark:text-white', html: ICONS.quiz + ' Test savollari (' + d.questions.length + ')' }),
      need && d.questions.length !== need ? h('span', { class: 'badge badge-amber', text: 'Elementar (fuzzy) rejimda 5 ta savol: har biri 0.2 ball' }) : null,
    ]));
    var list = h('div', { class: 'space-y-3' });
    d.questions.forEach(function (q, i) { list.appendChild(questionCard(q, i, card)); });
    card.appendChild(list);
    var add = h('div', { class: 'mt-4 flex flex-wrap gap-1.5' }, [h('span', { class: 'self-center text-xs font-semibold text-slate-500', text: 'Savol qo‘shish:' })]);
    Object.keys(CFG.qTypes).forEach(function (t) {
      add.appendChild(h('button', { type: 'button', class: 'rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-brand-50 hover:text-brand-700 dark:bg-slate-800 dark:text-slate-200', text: '+ ' + CFG.qTypes[t], onclick: function () { d.questions.push(newQuestion(t)); markDirty(); renderQuestions(card); } }));
    });
    card.appendChild(add);
  }
  function optionRows(q, multi, card) {
    var box = h('div', { class: 'space-y-1.5' });
    q.data.options.forEach(function (o, oi) {
      var mark = h('input', { type: multi ? 'checkbox' : 'radio', name: 'c_' + Math.random(), class: multi ? 'checkbox' : 'radio', title: 'To‘g‘ri javob' });
      mark.checked = multi ? q.data.correct.indexOf(oi) >= 0 : q.data.correct === oi;
      mark.addEventListener('change', function () {
        if (multi) { var s = q.data.correct.filter(function (x) { return x !== oi; }); if (mark.checked) s.push(oi); q.data.correct = s.sort(); }
        else q.data.correct = oi;
        markDirty();
      });
      box.appendChild(h('div', { class: 'flex items-center gap-2' }, [mark, bindInput(h('input', { class: 'input flex-1 !py-1.5 text-sm', placeholder: String.fromCharCode(65 + oi) + ' variant' }), function () { return o; }, function (v) { q.data.options[oi] = v; }),
        actBtn('trash', 'Variantni o‘chirish', function () {
          if (q.data.options.length <= 2) return;
          q.data.options.splice(oi, 1);
          if (multi) q.data.correct = q.data.correct.filter(function (x) { return x !== oi; }).map(function (x) { return x > oi ? x - 1 : x; });
          else if (q.data.correct >= q.data.options.length) q.data.correct = 0;
          markDirty(); renderQuestions(card);
        })]));
    });
    if (q.data.options.length < 10) box.appendChild(h('button', { type: 'button', class: 'text-xs font-semibold text-brand-600', text: '+ Variant', onclick: function () { q.data.options.push(''); markDirty(); renderQuestions(card); } }));
    return box;
  }
  function questionCard(q, i, card) {
    var d = state.data;
    var typeSel = h('select', { class: 'input !w-52 !py-1.5 text-sm' }, Object.keys(CFG.qTypes).map(function (t) { return h('option', { value: t, text: CFG.qTypes[t] }); }));
    typeSel.value = q.qtype;
    typeSel.addEventListener('change', function () { d.questions[i] = convertQ(q, typeSel.value); markDirty(); renderQuestions(card); });
    var c = h('div', { class: 'space-y-3 rounded-2xl bg-slate-50/70 p-4 ring-1 ring-slate-100 dark:bg-slate-800/30 dark:ring-slate-800' }, [
      h('div', { class: 'flex flex-wrap items-center gap-2' }, [
        h('span', { class: 'flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-white dark:text-slate-900', text: String(i + 1) }),
        typeSel, h('span', { class: 'flex-1' }),
        actBtn('up', 'Yuqoriga', function () { if (i > 0) { d.questions.splice(i - 1, 0, d.questions.splice(i, 1)[0]); markDirty(); renderQuestions(card); } }),
        actBtn('down', 'Pastga', function () { if (i < d.questions.length - 1) { d.questions.splice(i + 1, 0, d.questions.splice(i, 1)[0]); markDirty(); renderQuestions(card); } }),
        actBtn('copy', 'Nusxalash', function () { d.questions.splice(i + 1, 0, JSON.parse(JSON.stringify(q))); markDirty(); renderQuestions(card); }),
        actBtn('trash', 'O‘chirish', function () { d.questions.splice(i, 1); markDirty(); renderQuestions(card); }, 'text-rose-600'),
      ]),
      textarea(function () { return q.text; }, function (v) { q.text = v; }, 2, 'Savol matni'),
    ]);
    var body;
    switch (q.qtype) {
      case 'single': body = optionRows(q, false, card); break;
      case 'multi': body = optionRows(q, true, card); break;
      case 'truefalse': {
        var t = h('input', { type: 'radio', name: 'tf' + i + Math.random(), class: 'radio' }); var f = h('input', { type: 'radio', name: t.name, class: 'radio' });
        t.checked = q.data.correct === true; f.checked = q.data.correct === false;
        t.addEventListener('change', function () { q.data.correct = true; markDirty(); }); f.addEventListener('change', function () { q.data.correct = false; markDirty(); });
        body = h('div', { class: 'flex gap-4 text-sm' }, [h('label', { class: 'flex items-center gap-2' }, [t, "To'g'ri"]), h('label', { class: 'flex items-center gap-2' }, [f, "Noto'g'ri"])]);
        break;
      }
      case 'fill': body = field("To'g'ri javob(lar)", linesEditor(function () { return q.data.answers; }, function (v) { q.data.answers = v; }, 'Har bir qabul qilinadigan javob — yangi qatorda'), 'Katta-kichik harf va apostrof farqi hisobga olinmaydi'); break;
      case 'order': body = field("Bandlar (to'g'ri tartibda)", linesEditor(function () { return q.data.items; }, function (v) { q.data.items = v; }, 'Har bir band — yangi qatorda'), 'Talabaga aralashtirib ko‘rsatiladi, u sudrab tartiblaydi'); break;
      case 'match': {
        body = h('div', { class: 'space-y-1.5' });
        q.data.pairs.forEach(function (p, pi) {
          body.appendChild(h('div', { class: 'grid grid-cols-[1fr_1fr_auto] gap-2' }, [
            bindInput(h('input', { class: 'input !py-1.5 text-sm', placeholder: 'Chap (atama)' }), function () { return p[0]; }, function (v) { p[0] = v; }),
            bindInput(h('input', { class: 'input !py-1.5 text-sm', placeholder: "O'ng (ta'rif)" }), function () { return p[1]; }, function (v) { p[1] = v; }),
            actBtn('trash', 'Juftlikni o‘chirish', function () { if (q.data.pairs.length > 2) { q.data.pairs.splice(pi, 1); markDirty(); renderQuestions(card); } }),
          ]));
        });
        body.appendChild(h('button', { type: 'button', class: 'text-xs font-semibold text-brand-600', text: '+ Juftlik', onclick: function () { q.data.pairs.push(['', '']); markDirty(); renderQuestions(card); } }));
        break;
      }
    }
    c.appendChild(body);
    c.appendChild(bindInput(h('input', { class: 'input !py-1.5 text-sm', placeholder: 'Izoh (ixtiyoriy): to‘g‘ri javob nima uchun to‘g‘ri' }), function () { return q.explanation; }, function (v) { q.explanation = v; }));
    return c;
  }

  loadTree().then(function () {
    var m = location.hash.match(/^#el-(\d+)$/);
    if (m) openElement(+m[1]);
  }).catch(function (x) { treeEl.innerHTML = ''; treeEl.appendChild(h('p', { class: 'p-4 text-sm text-rose-600', text: x.message })); });
})();

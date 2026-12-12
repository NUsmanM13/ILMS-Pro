'use strict';
/**
 * Umumiy CRUD dvigateli (admin va o'qituvchi panellari).
 * ctx = { panel: 'admin' | 'teacher', user } — o'qituvchi faqat o'z yozuvlari bilan ishlaydi.
 */
const db = require('../db');
const { REFS } = require('./resources');
const { str, toInt, likeEscape, paginate } = require('../lib/util');
const { localInputToUtc } = require('../lib/format');
const { registerUpload, removeUpload, cleanupOrphans } = require('../lib/upload');

const isTeacherCtx = (ctx) => ctx && ctx.panel === 'teacher';

/** Panelda ko'rinadigan maydonlar */
function fieldsFor(res, ctx) {
  return isTeacherCtx(ctx) ? res.fields.filter((f) => !f.adminOnly) : res.fields;
}

/** Resurs uchun ko'rinish cheklovi (SQL + parametrlar) */
function scopeOf(res, ctx) {
  // Cheklangan xodim (registrator, kadrlar …) — resurs belgilagan doiradan tashqari yozuvlarni ko'rmaydi va o'zgartirmaydi
  if (!isTeacherCtx(ctx)) {
    const role = ctx && ctx.user && ctx.user.role === 'admin' ? ctx.user.staff_role || '' : '';
    if (role && res.staffScope) return { sql: res.staffScope[role] || '1=0', params: [] };
    return { sql: '1=1', params: [] };
  }
  const sql = res.teacher.scope;
  return { sql, params: new Array((sql.match(/\?/g) || []).length).fill(ctx.user.id) };
}

function inScope(res, ctx, id) {
  const sc = scopeOf(res, ctx);
  return !!db.get(`SELECT 1 FROM ${res.table} t WHERE t.id = ? AND ${sc.sql}`, id, ...sc.params);
}

function refScope(refKey, ctx) {
  const ref = REFS[refKey];
  const parts = [];
  const params = [];
  if (ref.where) parts.push(ref.where);
  if (isTeacherCtx(ctx) && ref.teacherScope) {
    parts.push(ref.teacherScope);
    for (let i = 0; i < (ref.teacherScope.match(/\?/g) || []).length; i++) params.push(ctx.user.id);
  }
  return { sql: parts.length ? parts.join(' AND ') : '1=1', params };
}

function refOptions(refKey, ctx) {
  const ref = REFS[refKey];
  const sc = refScope(refKey, ctx);
  return db.all(`SELECT id, ${ref.option} AS label FROM ${ref.table} WHERE ${sc.sql} ORDER BY label LIMIT 5000`, ...sc.params);
}

function refLabels(refKey, ids) {
  const ref = REFS[refKey];
  const uniq = [...new Set(ids.filter((x) => x !== null && x !== undefined))];
  if (!uniq.length) return {};
  const rows = db.all(`SELECT id, ${ref.label} AS label FROM ${ref.table} WHERE id IN (${db.placeholders(uniq.length)})`, ...uniq);
  return Object.fromEntries(rows.map((r) => [r.id, r.label]));
}

function listColumns(res, ctx) {
  return [...fieldsFor(res, ctx).filter((f) => f.list), ...(res.extraColumns || [])];
}

/** Ro'yxat: qidiruv, filtrlar, saralash, sahifalash, ko'rinish cheklovi */
function list(res, query, ctx, { all = false } = {}) {
  const sc = scopeOf(res, ctx);
  const where = [sc.sql];
  const params = [...sc.params];
  const activeFilters = {};
  for (const f of fieldsFor(res, ctx).filter((x) => x.filter || x.type === 'fk')) {
    const v = query[f.name];
    if (v === undefined || v === '') continue;
    activeFilters[f.name] = v;
    where.push(`t.${f.name} = ?`);
    params.push(f.type === 'fk' || f.type === 'bool' || f.numeric ? toInt(v) : String(v));
  }
  const q = str(query.q, 100);
  if (q && res.search && res.search.length) {
    where.push(`(${res.search.map((c) => `t.${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`);
    for (let i = 0; i < res.search.length; i++) params.push(likeEscape(q));
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = db.value(`SELECT COUNT(*) FROM ${res.table} t ${whereSql}`, ...params);

  const sortable = new Set(['id', ...fieldsFor(res, ctx).filter((f) => f.list && !f.virtual).map((f) => f.name), ...(res.extraColumns || []).map((c) => c.name)]);
  let order = res.order || 't.id DESC';
  if (query.sort && sortable.has(String(query.sort).replace(/^-/, ''))) {
    const col = String(query.sort).replace(/^-/, '');
    const isExtra = (res.extraColumns || []).some((c) => c.name === col);
    order = `${isExtra ? col : 't.' + col} ${String(query.sort).startsWith('-') ? 'DESC' : 'ASC'}, t.id DESC`;
  }
  const pg = paginate(total, query.page, all ? 100000 : 25);
  const rows = db.all(
    `SELECT t.*${res.extraSelect ? ', ' + res.extraSelect : ''} FROM ${res.table} t ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...params, pg.perPage, pg.offset,
  );
  const labels = {};
  for (const f of fieldsFor(res, ctx).filter((x) => x.type === 'fk' && x.list)) {
    labels[f.name] = refLabels(f.ref, rows.map((r) => r[f.name]));
  }
  const filterLabels = {};
  for (const [k, v] of Object.entries(activeFilters)) {
    const f = res.fields.find((x) => x.name === k);
    if (f.type === 'fk') filterLabels[k] = refLabels(f.ref, [toInt(v)])[toInt(v)] || `#${v}`;
  }
  return { rows, pg, labels, q, activeFilters, filterLabels, columns: listColumns(res, ctx) };
}

function displayValue(f, row, labels) {
  const v = row[f.name];
  if (v === null || v === undefined || v === '') return '';
  if (f.type === 'fk') return (labels[f.name] && labels[f.name][v]) || `#${v}`;
  if (f.type === 'select') return f.options[v] ?? v;
  if (f.type === 'bool') return v ? 'Ha' : "Yo'q";
  return String(v);
}

/** Forma qiymatlarini o'qish va tekshirish */
function parseForm(res, body, ctx) {
  const data = {};
  const errors = {};
  for (const f of fieldsFor(res, ctx)) {
    if (f.readonly || f.type === 'file') continue;
    let v = body[f.name];
    if (Array.isArray(v)) v = v[v.length - 1];
    switch (f.type) {
      case 'bool':
        data[f.name] = v === '1' || v === 'on' || v === 'true' ? 1 : 0;
        break;
      case 'number':
      case 'float': {
        const s = str(v, 20).replace(',', '.');
        if (s === '') data[f.name] = null;
        else {
          const n = Number(s);
          if (!Number.isFinite(n) || (f.type === 'number' && !Number.isInteger(n))) errors[f.name] = f.type === 'number' ? 'Butun son kiriting.' : 'Son kiriting.';
          else if (f.min !== undefined && n < f.min) errors[f.name] = `Kamida ${f.min}.`;
          else if (f.max !== undefined && n > f.max) errors[f.name] = `Ko'pi bilan ${f.max}.`;
          data[f.name] = n;
        }
        break;
      }
      case 'select': {
        const s = str(v, 50);
        if (s === '') data[f.name] = null;
        else if (!Object.prototype.hasOwnProperty.call(f.options, s)) errors[f.name] = "Noto'g'ri qiymat.";
        else data[f.name] = f.numeric ? Number(s) : s;
        break;
      }
      case 'fk': {
        const id = toInt(v);
        if (id === null) data[f.name] = null;
        else {
          const sc = refScope(f.ref, ctx);
          if (!db.get(`SELECT id FROM ${REFS[f.ref].table} WHERE id = ? AND ${sc.sql}`, id, ...sc.params)) errors[f.name] = 'Tanlangan yozuv topilmadi yoki ruxsat yo\'q.';
          else data[f.name] = id;
        }
        break;
      }
      case 'datetime': {
        const s = str(v, 30);
        data[f.name] = s ? localInputToUtc(s) : null;
        if (s && !data[f.name]) errors[f.name] = "Sana noto'g'ri.";
        break;
      }
      case 'date': {
        const s = str(v, 10);
        if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) errors[f.name] = "Sana noto'g'ri.";
        data[f.name] = s || null;
        break;
      }
      case 'url': {
        const s = str(v, f.max || 500);
        if (s && !/^https?:\/\/[^\s]+$/i.test(s)) errors[f.name] = "To'liq havola kiriting (https://...).";
        data[f.name] = s;
        break;
      }
      case 'email': {
        const s = str(v, f.max || 254);
        if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) errors[f.name] = "Email noto'g'ri.";
        data[f.name] = s;
        break;
      }
      case 'password':
        data[f.name] = String(v || '');
        break;
      default:
        data[f.name] = f.type === 'text' ? str(v, f.max || 255) : String(v ?? '').replace(/\r\n/g, '\n').slice(0, f.max || 20000).trim();
    }
    const val = data[f.name];
    if (f.required && f.type !== 'password' && (val === null || val === undefined || val === '') && !errors[f.name]) errors[f.name] = 'Majburiy maydon.';
    if ((val === null || val === undefined) && f.default !== undefined && !f.required) data[f.name] = f.default;
    if (val === null && ['text', 'textarea', 'html', 'url', 'email'].includes(f.type)) data[f.name] = '';
  }
  return { data, errors };
}

async function save(res, req, ctx, { id = null } = {}) {
  const isNew = !id;
  if (!isNew && !inScope(res, ctx, id)) return { forbidden: true };
  const old = isNew ? {} : db.get(`SELECT * FROM ${res.table} WHERE id = ?`, id);
  const { data, errors } = parseForm(res, req.body || {}, ctx);

  const ff = res.fileField && res.fields.find((f) => f.name === res.fileField);
  let pending = false;
  if (ff) {
    const clear = req.body && (req.body[`${ff.name}__clear`] === '1' || req.body[`${ff.name}__clear`] === 'on');
    if (req.file) pending = true;
    else if (clear) data[ff.name] = null;
    if (ff.required && !req.file && (isNew || clear || !old[ff.name])) errors[ff.name] = 'Faylni tanlang.';
  }
  // O'qituvchi yaratgan yozuv egasi — o'zi
  if (isTeacherCtx(ctx) && isNew && res.teacher.owner) data[res.teacher.owner] = ctx.user.id;

  if (res.beforeSave) await res.beforeSave(data, { isNew, req, old, errors, ctx });
  if (Object.keys(errors).length) return { errors, data };

  if (pending) data[ff.name] = registerUpload(req.file, req.user.id, 'auth');
  for (const f of res.fields) if (f.virtual) delete data[f.name];

  // Bo'sh qoldirilgan ixtiyoriy maydon: NOT NULL ustunlarga standart qiymat yoziladi
  const meta = tableMeta(res.table);
  for (const k of Object.keys(data)) {
    const m = meta.get(k);
    if (data[k] === null && m && m.notnull) data[k] = m.dflt;
  }

  const cols = Object.keys(data);
  let savedId = id;
  if (isNew) {
    const r = db.run(`INSERT INTO ${res.table} (${cols.join(', ')}) VALUES (${db.placeholders(cols.length)})`, ...cols.map((c) => data[c]));
    savedId = r.lastInsertRowid;
  } else if (cols.length) {
    db.run(`UPDATE ${res.table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => data[c]), id);
  }
  if (ff && !isNew && old[ff.name] && ff.name in data && old[ff.name] !== data[ff.name]) removeUpload(old[ff.name]);
  if (res.afterSave) await res.afterSave(savedId, data, { isNew, req, old });
  return { id: savedId };
}

const META = new Map();
function tableMeta(table) {
  if (!META.has(table)) {
    META.set(table, new Map(db.all(`PRAGMA table_info(${table})`).map((c) => {
      let d = c.dflt_value;
      if (d === null || d === undefined) d = /INT|REAL|NUM/i.test(c.type) ? 0 : '';
      else if (/^'.*'$/.test(d)) d = d.slice(1, -1).replace(/''/g, "'");
      else if (/^-?\d+(\.\d+)?$/.test(d)) d = Number(d);
      else d = /INT|REAL|NUM/i.test(c.type) ? 0 : '';
      return [c.name, { notnull: !!c.notnull, dflt: d }];
    })));
  }
  return META.get(table);
}

function remove(res, req, ctx, id) {
  if (!inScope(res, ctx, id)) return { error: "Yozuv topilmadi yoki ruxsat yo'q." };
  const row = db.get(`SELECT * FROM ${res.table} WHERE id = ?`, id);
  if (!row) return { error: 'Yozuv topilmadi.' };
  if (res.beforeDelete) {
    const err = res.beforeDelete(row, { req });
    if (err) return { error: err };
  }
  db.run(`DELETE FROM ${res.table} WHERE id = ?`, id);
  if (res.fileField && row[res.fileField]) removeUpload(row[res.fileField]);
  if (res.afterDelete) res.afterDelete(row, { req });
  cleanupOrphans();
  return { ok: true, row };
}

/** Eksport uchun jadval (sarlavha + qatorlar) */
function exportRows(res, query, ctx) {
  const { rows, labels, columns } = list(res, query, ctx, { all: true });
  const header = ['ID', ...columns.map((c) => c.label)];
  return [header, ...rows.map((r) => [r.id, ...columns.map((c) => {
    const v = c.type ? displayValue(c, r, labels) : r[c.name];
    return typeof v === 'number' ? v : v === null || v === undefined ? '' : String(v);
  })])];
}

module.exports = { list, save, remove, refOptions, displayValue, exportRows, parseForm, fieldsFor, scopeOf, inScope };

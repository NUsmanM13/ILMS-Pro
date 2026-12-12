'use strict';
/**
 * Fon vazifalari: og'ir hisob-kitoblar (neyron tarmoqni o'qitish) alohida Worker Thread'da bajariladi —
 * asosiy jarayon (Event Loop) bloklanmaydi, server boshqa foydalanuvchilarga xizmat qilishda davom etadi.
 * Vazifa holati «jobs» jadvalida saqlanadi (bir nechta jarayon ham ko'ra oladi).
 */
const path = require('path');
const { Worker } = require('worker_threads');
const db = require('../db');

const HANDLERS = { 'neuro.train': path.join(__dirname, 'neuro-train.js') };

function running(kind) {
  return db.get("SELECT * FROM jobs WHERE kind = ? AND status IN ('queued', 'running') AND created_at > datetime('now', '-30 minutes') ORDER BY id DESC LIMIT 1", kind);
}

/** Vazifani boshlash. Bir turdagi vazifa bir vaqtda bittadan bajariladi. */
function start(kind, params, userId, onDone) {
  if (!HANDLERS[kind]) throw new Error(`Noma'lum vazifa: ${kind}`);
  const busy = running(kind);
  if (busy) return { id: busy.id, already: true };
  const id = db.run("INSERT INTO jobs (kind, status, params, created_by, started_at) VALUES (?, 'running', ?, ?, datetime('now'))", kind, JSON.stringify(params || {}), userId || null).lastInsertRowid;
  const w = new Worker(HANDLERS[kind], { workerData: { params, jobId: id }, resourceLimits: { maxOldGenerationSizeMb: 512 } });
  let finished = false;
  const finish = (status, result, error) => {
    if (finished) return;
    finished = true;
    db.run("UPDATE jobs SET status = ?, result = ?, error = ?, finished_at = datetime('now') WHERE id = ?", status, JSON.stringify(result || {}), String(error || '').slice(0, 1000), id);
    if (onDone) { try { onDone(status, result, error); } catch (_) { /* noop */ } }
  };
  w.on('message', (m) => finish(m && m.ok === false ? 'failed' : 'done', m, m && m.ok === false ? m.reason : ''));
  w.on('error', (e) => finish('failed', null, e.message));
  w.on('exit', (code) => { if (code !== 0) finish('failed', null, `Worker kodi ${code}`); });
  return { id, already: false };
}

function get(id) {
  const j = db.get('SELECT * FROM jobs WHERE id = ?', id);
  if (!j) return null;
  try { j.result = JSON.parse(j.result || '{}'); } catch { j.result = {}; }
  return j;
}

/** Sinxron rejim (testlar va seeder uchun) */
function runInline(kind, params) {
  if (kind === 'neuro.train') return require('../services/neuro').train(params);
  throw new Error(`Noma'lum vazifa: ${kind}`);
}

module.exports = { start, get, running, runInline };

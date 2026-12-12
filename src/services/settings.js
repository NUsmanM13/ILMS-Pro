'use strict';
/**
 * Tizim sozlamalari (settings jadvali).
 * Kesh qisqa muddatli (3 s): bir nechta jarayon (cluster) ishlaganda ham o'zgarishlar tez tarqaladi.
 * Maxfiy qiymatlar (integratsiya kalitlari) AES-256-GCM bilan shifrlangan holda saqlanadi.
 */
const db = require('../db');

const TTL_MS = 3000;
let cache = null;
let loadedAt = 0;

function all() {
  if (!cache || Date.now() - loadedAt > TTL_MS) {
    const next = {};
    for (const r of db.all('SELECT key, value FROM settings')) next[r.key] = r.value;
    cache = next;
    loadedAt = Date.now();
  }
  return cache;
}

function get(key, def = '') {
  const v = all()[key];
  return v === undefined ? def : v;
}

function int(key, def = 0) {
  const n = parseInt(get(key, def), 10);
  return Number.isFinite(n) ? n : def;
}

function set(key, value) {
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, String(value),
  );
  cache = null;
}

/* ---- Shifrlangan sozlamalar ---- */
const box = require('../lib/secretbox');
const setSecret = (key, value) => set(key, box.seal(value));
const getSecret = (key) => box.open(get(key, ''));

module.exports = { all, get, int, set, setSecret, getSecret };

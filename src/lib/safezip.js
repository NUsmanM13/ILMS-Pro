'use strict';
/**
 * Xavfsiz ZIP o'quvchi va siqilgan oqimlarni ochish (ZIP-bomba / Decompression DoS himoyasi).
 * Har bir yozuv va jami ochilgan hajm cheklangan, yozuvlar soni cheklangan, barcha ofsetlar bufer chegarasida tekshiriladi.
 */
const zlib = require('zlib');

const LIMITS = { entry: 32 * 1024 * 1024, total: 96 * 1024 * 1024, entries: 5000 };

class ZipLimitError extends Error {}

function budget(total = LIMITS.total) {
  return { left: total };
}

/** Cheklangan ochish: raw — ZIP (deflate-raw), aks holda zlib (PDF FlateDecode) */
function inflate(data, b = budget(), raw = true) {
  const max = Math.min(LIMITS.entry, b.left);
  if (max <= 0) throw new ZipLimitError('Ochilgan hajm cheklovi oshdi');
  let out;
  try {
    out = (raw ? zlib.inflateRawSync : zlib.inflateSync)(data, { maxOutputLength: max });
  } catch (e) {
    if (e instanceof RangeError || e.code === 'ERR_BUFFER_TOO_LARGE') throw new ZipLimitError('Ochilgan hajm cheklovi oshdi');
    throw e;
  }
  b.left -= out.length;
  return out;
}

/**
 * ZIP arxivni o'qish. filter(name) — kerakli yozuvlar (qolganlari ochilmaydi).
 * Qaytaradi: [{ name, data }]. Buzilgan yoki cheklovdan oshgan arxivda xato tashlaydi.
 */
function readZip(buf, filter = () => true, b = budget()) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('Fayl ZIP/XLSX formatida emas');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Fayl ZIP/XLSX formatida emas');
  const count = buf.readUInt16LE(eocd + 10);
  if (count > LIMITS.entries) throw new ZipLimitError('Arxivda juda ko‘p fayl');
  let off = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let n = 0; n < count; n++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) break;
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const usize = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    const name = buf.slice(off + 46, off + 46 + nameLen).toString('utf8');
    off += 46 + nameLen + extraLen + commentLen;
    if (!filter(name)) continue;
    if (usize > LIMITS.entry) throw new ZipLimitError('Arxiv ichidagi fayl juda katta');
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error('Buzilgan ZIP arxiv');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    if (start + csize > buf.length) throw new Error('Buzilgan ZIP arxiv');
    const data = buf.slice(start, start + csize);
    if (method === 8) out.push({ name, data: inflate(data, b, true) });
    else if (method === 0) out.push({ name, data });
    else throw new Error('Qo‘llab-quvvatlanmaydigan ZIP siqish usuli');
  }
  return out;
}

module.exports = { readZip, inflate, budget, LIMITS, ZipLimitError };

'use strict';
// Har bir test fayli o'zining vaqtinchalik ma'lumotlar katalogi bilan ishlaydi (haqiqiy bazaga tegmaydi)
const fs = require('fs');
const os = require('os');
const path = require('path');

function tempEnv(prefix = 'ilms-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  process.env.DATA_DIR = path.join(dir, 'data');
  process.env.UPLOAD_DIR = path.join(dir, 'uploads');
  process.env.SESSION_SECRET = 'test-secret-0123456789-abcdefghijklmnop';
  return dir;
}

module.exports = { tempEnv };

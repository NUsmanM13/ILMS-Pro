'use strict';
const { tempEnv } = require('./helpers');
tempEnv();
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');

test('baholash shkalasi: 56 — o\'tish chegarasi, 86/71 — a\'lo/yaxshi', () => {
  const G = require('../src/lib/grading');
  assert.equal(G.grade5(55.9), 2);
  assert.equal(G.grade5(56), 3);
  assert.equal(G.grade5(70.9), 3);
  assert.equal(G.grade5(71), 4);
  assert.equal(G.grade5(86), 5);
  assert.equal(G.grade5(null), null);
  assert.equal(require('../src/services/university').grade5(55), 2, 'universitet moduli ham shu shkalada');
  assert.equal(require('../src/services/exam').gradeFromPercent(55), 2, 'test markazi ham shu shkalada');
});

test("qat'iymas mantiq: normallashtirilgan centroid, grade5", () => {
  const F = require('../src/services/fuzzy');
  assert.ok(F.infer([1, 1, 1, 1]).score > 0.99);
  assert.ok(F.infer([0, 0, 0]).score < 0.01);
  const weak = F.infer([1, 1, 0.2]).score;
  assert.ok(weak < F.infer([0.8, 0.8, 0.8]).score, 'eng zaif bo\'lak natijani pasaytiradi');
  assert.equal(F.grade5(F.infer([1, 1, 1]).score), 5);
});

test('IRT EAP: 1000 ta javobda ham underflow yo\'q', () => {
  const I = require('../src/services/irt');
  const rs = Array.from({ length: 1000 }, (_, i) => ({ a: 1.7, b: ((i % 9) - 4) / 2, u: i % 4 ? 1 : 0 }));
  const r = I.eap(rs);
  assert.ok(Number.isFinite(r.theta) && r.theta > 0 && r.se > 0 && r.se < 0.2, JSON.stringify(r));
});

test('BKT: bitta test ichidagi 5 javob xotira barqarorligini oshirmaydi', () => {
  const N = require('../src/services/neuro');
  const P = { L0: 0.25, T: 0.15, S: 0.1, G: 0.2 };
  const t0 = Date.UTC(2026, 0, 1);
  const s1 = N.observeSession(null, [true, true, true, true, true], t0, P);
  const s2 = N.observeSession(s1, [true, true, true, true, true], t0 + 1000, P); // darhol qayta
  assert.ok(Math.abs(s2.stability - s1.stability) < 0.05, `oraliqsiz: ${s1.stability} → ${s2.stability}`);
  const s3 = N.observeSession(s1, [true, true, true, true, true], t0 + 5 * 86400000, P); // 5 kundan keyin
  assert.ok(s3.stability > s1.stability * 1.3, 'oraliqli takrorlash barqarorlikni oshiradi');
});

test('ZIP-bomba: ochilgan hajm cheklovi', () => {
  const SZ = require('../src/lib/safezip');
  const { zip } = require('../src/lib/xlsx');
  const buf = zip([{ name: 'a.xml', data: Buffer.alloc(3 * 1024 * 1024) }]);
  const old = SZ.LIMITS.entry;
  SZ.LIMITS.entry = 1024 * 1024;
  try {
    assert.throws(() => SZ.readZip(buf), SZ.ZipLimitError);
  } finally { SZ.LIMITS.entry = old; }
  assert.equal(SZ.readZip(buf)[0].data.length, 3 * 1024 * 1024);
  assert.throws(() => SZ.inflate(zlib.deflateRawSync(Buffer.alloc(4096)), { left: 100 }), SZ.ZipLimitError);
  assert.throws(() => SZ.readZip(Buffer.from('not a zip at all, definitely not')), /ZIP/);
});

test('open redirect himoyasi (safeNext)', () => {
  const { safeNext } = require('../src/lib/util');
  for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', '/a\\b', ' /x', '/x\ny']) assert.equal(safeNext(bad, 'F'), 'F', bad);
  assert.equal(safeNext('/dashboard?tab=1', 'F'), '/dashboard?tab=1');
});

test('xodim rollari: prefiks bo\'yicha ruxsatlar', () => {
  const perms = require('../src/lib/perms');
  const u = (r) => ({ role: 'admin', staff_role: r });
  assert.ok(perms.allowed(u(''), '/admin/settings'));
  assert.ok(perms.allowed(u('accountant'), '/admin/stipends'));
  assert.ok(!perms.allowed(u('accountant'), '/admin/r/users'));
  assert.ok(!perms.allowed(u('hr'), '/admin/finance'));
  assert.ok(!perms.allowed(u('tutor'), '/admin/tutorx'), 'prefiks to\'liq segment bo\'lishi kerak');
  assert.ok(!perms.allowed({ role: 'teacher' }, '/admin'));
});

test('savollar: 6 tur validatsiyasi va baholash', () => {
  const C = require('../src/services/content');
  assert.ok(C.cleanQuestion({ qtype: 'single', text: 'S?', data: { options: ['a'], correct: 0 } }).error);
  const q = C.cleanQuestion({ qtype: 'multi', text: 'M?', data: { options: ['a', 'b', 'c'], correct: [0, 2] } }).q;
  const g = (qq, id, body) => C.grade({ ...qq, id }, C.readAnswer({ ...qq, id }, body));
  assert.ok(q && g(q, 1, { q_1_m0: '1', q_1_m2: '1' }));
  assert.ok(!g(q, 1, { q_1_m0: '1' }));
  const f = C.cleanQuestion({ qtype: 'fill', text: 'F?', data: { answers: ["Al-Xorazmiy"] } }).q;
  assert.ok(g(f, 2, { q_2: '  al-xorazmiy ' }));
  assert.equal(C.dbFields(q).correct_option, null, 'single bo\'lmagan savolda correct_option NULL');
  const blocks = C.cleanBlocks([{ type: 'paragraph', text: '<script>x</script>' }, { type: 'bad' }, { type: 'image', file_id: '7' }]);
  assert.equal(blocks.length, 2);
  assert.deepEqual(C.fileIds(blocks), [7]);
});

test('shifrlangan sozlamalar (AES-256-GCM)', () => {
  const S = require('../src/services/settings');
  S.setSecret('integ_test', 'maxfiy-kalit');
  assert.ok(S.get('integ_test').startsWith('enc:v1:'));
  assert.ok(!S.get('integ_test').includes('maxfiy'));
  assert.equal(S.getSecret('integ_test'), 'maxfiy-kalit');
});

test('QR-kod SVG', () => {
  const svg = require('../src/lib/qr').svg('https://talim.univ.uz/qr/12/0123456789abcdef', { scale: 4 });
  assert.match(svg, /^<svg[\s\S]+<\/svg>$/);
});

test('statistika: Welch t-test va Cohen d', () => {
  const S = require('../src/lib/statistics');
  const a = [70, 75, 80, 85, 90, 72, 78, 88];
  const b = [60, 65, 70, 68, 72, 66, 64, 70];
  const t = S.welchT(a, b);
  assert.ok(t.p < 0.01, JSON.stringify(t));
});

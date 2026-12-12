'use strict';
/**
 * Yagona baholash shkalasi (O'zR OTMlarida 100 ballik → 5 ballik):
 * 86–100 → 5 «a'lo», 71–85 → 4 «yaxshi», 56–70 → 3 «qoniqarli», 0–55 → 2 «qoniqarsiz».
 * Chegaralar sozlamalarda (pass_score, grade4_from, grade5_from) — butun tizim shu modul orqali hisoblaydi.
 */
const settings = require('../services/settings');

const PASS = () => settings.int('pass_score', 56);
const G4 = () => settings.int('grade4_from', 71);
const G5 = () => settings.int('grade5_from', 86);

function grade5(total) {
  if (total === null || total === undefined || !Number.isFinite(+total)) return null;
  const t = +total;
  if (t >= G5()) return 5;
  if (t >= G4()) return 4;
  if (t >= PASS()) return 3;
  return 2;
}
const passed = (total) => total !== null && total !== undefined && +total >= PASS();
/** SQL ifodasi uchun chegaralar (parametr sifatida uzatiladi) */
const bounds = () => ({ pass: PASS(), g4: G4(), g5: G5() });

module.exports = { PASS, G4, G5, grade5, passed, bounds };

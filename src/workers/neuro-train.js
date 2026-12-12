'use strict';
// Worker Thread: neyron tarmoqni o'qitish (alohida SQLite ulanishi bilan)
const { parentPort, workerData } = require('worker_threads');
try {
  const out = require('../services/neuro').train(workerData.params || {});
  parentPort.postMessage({ ok: out.ok, reason: out.reason || '', samples: out.samples, auc: out.metrics && out.metrics.test ? out.metrics.test.auc : null,
    accuracy: out.metrics && out.metrics.test ? out.metrics.test.accuracy : null });
} catch (e) {
  parentPort.postMessage({ ok: false, reason: e.message });
}

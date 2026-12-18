const test = require('node:test');
const assert = require('node:assert/strict');
const ActiveFilterEngine = require('../active-filter-engine.js');

test('GIC Bandpass MNA solver peaks near target center frequency', () => {
  const design = ActiveFilterEngine.designGicBP({ f0: 1000, Q: 5, C: 10e-9 });
  const { ckt, out } = ActiveFilterEngine.buildGicBP(design, { ideal: true });
  const freqs = ActiveFilterEngine.logspace(200, 5000, 120);
  const res = ActiveFilterEngine.ac(ckt, [out], freqs);
  const db = res.out[out].db;

  assert.equal(db.length, freqs.length);
  assert.ok(db.every(v => Number.isFinite(v)), 'All GIC AC dB values must be finite');
  const metrics = ActiveFilterEngine.measureBP(res.f, db);
  assert.ok(Math.abs(metrics.f0 - 1000) / 1000 < 0.05, `Expected GIC BP peak near 1000 Hz, got ${metrics.f0}`);
});

test('FDNR 3rd-order Lowpass MNA solver passes DC and attenuates stopband', () => {
  const design = ActiveFilterEngine.designFdnrLP({ fc: 1000, C: 10e-9 });
  const { ckt, out } = ActiveFilterEngine.buildFdnrLP(design, { ideal: true });
  const freqs = ActiveFilterEngine.logspace(50, 20000, 100);
  const res = ActiveFilterEngine.ac(ckt, [out], freqs);
  const db = res.out[out].db;

  assert.ok(db.every(v => Number.isFinite(v)), 'All FDNR AC dB values must be finite');
  assert.ok(db[0] > db[db.length - 1] + 30, 'FDNR LP must strongly attenuate high frequencies');
});

test('OTA-C Biquad MNA solver produces finite response across frequency sweep', () => {
  const design = ActiveFilterEngine.designOta({ iabc: 200e-6, C: 10e-9 });
  const { ckt, lp } = ActiveFilterEngine.buildOta(design);
  const freqs = ActiveFilterEngine.logspace(100, 50000, 80);
  const res = ActiveFilterEngine.ac(ckt, [lp], freqs);
  const db = res.out[lp].db;

  assert.ok(db.every(v => Number.isFinite(v)), 'All OTA-C AC dB values must be finite');
  assert.ok(db[0] > db[db.length - 1] + 20, 'OTA-C LP must attenuate high frequencies');
});

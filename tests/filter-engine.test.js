const test = require('node:test');
const assert = require('node:assert/strict');
const FilterMath = require('../filter-engine.js');

function evalGainDb(model, fHz) {
  const resp = FilterMath.computeFrequencyResponse(model, fHz, fHz * 1.0001, 2);
  return resp.magDb[0];
}

test('Butterworth Bandpass N=4 [1000, 2500] Hz has exact 0 dB center gain and distinct biquads', () => {
  const proto = FilterMath.getNormalizedPrototype('butterworth', 4, 3, 40);
  const model = FilterMath.unnormalizeFilter(proto, 'bandpass', [1000, 2500], [500, 5000], false);

  assert.equal(model.stages.length, 4, 'N=4 LP prototype must produce 4 BP biquads (8th order)');
  const totalOrder = model.stages.reduce((acc, s) => acc + s.order, 0);
  assert.equal(totalOrder, 8);

  // Check distinct center frequencies (not duplicated pairs)
  const w0s = model.stages.map(s => Number(s.w0.toFixed(1)));
  const uniqueW0s = new Set(w0s);
  assert.equal(uniqueW0s.size, 4, `Expected 4 distinct biquad w0 values, got ${JSON.stringify(w0s)}`);

  const f0 = Math.sqrt(1000 * 2500);
  const centerDb = evalGainDb(model, f0);
  assert.ok(Math.abs(centerDb) < 0.05, `Center gain should be ~0 dB, got ${centerDb.toFixed(3)} dB`);

  const edge1Db = evalGainDb(model, 1000);
  const edge2Db = evalGainDb(model, 2500);
  assert.ok(Math.abs(edge1Db + 3.0) < 0.15, `Lower passband edge should be ~-3 dB, got ${edge1Db.toFixed(3)} dB`);
  assert.ok(Math.abs(edge2Db + 3.0) < 0.15, `Upper passband edge should be ~-3 dB, got ${edge2Db.toFixed(3)} dB`);
});

test('Bandstop N=2 produces 2 biquad stages (4th order total) with 0 dB DC/HF gain and deep notch', () => {
  const proto = FilterMath.getNormalizedPrototype('butterworth', 2, 3, 40);
  const model = FilterMath.unnormalizeFilter(proto, 'bandstop', [500, 2000], [800, 1250], false);

  assert.equal(model.stages.length, 2, 'N=2 LP prototype must produce 2 BS biquads (4th order)');
  const totalOrder = model.stages.reduce((acc, s) => acc + s.order, 0);
  assert.equal(totalOrder, 4);

  const dcDb = evalGainDb(model, 10);
  const hfDb = evalGainDb(model, 50000);
  const notchDb = evalGainDb(model, Math.sqrt(500 * 2000));
  assert.ok(Math.abs(dcDb) < 0.1, `Low-freq gain should be ~0 dB, got ${dcDb.toFixed(3)} dB`);
  assert.ok(Math.abs(hfDb) < 0.1, `High-freq gain should be ~0 dB, got ${hfDb.toFixed(3)} dB`);
  assert.ok(notchDb < -60, `Notch attenuation should be deep (< -60 dB), got ${notchDb.toFixed(2)} dB`);
});

test('Inverse Chebyshev and Elliptic preserve finite transmission zeros across LP, HP, BP, BS', () => {
  for (const approx of ['inv_chebyshev', 'elliptic']) {
    const proto = FilterMath.getNormalizedPrototype(approx, 4, 1, 40);
    for (const type of ['lowpass', 'highpass', 'bandpass', 'bandstop']) {
      const fp = (type === 'bandpass' || type === 'bandstop') ? [1000, 2000] : 1000;
      const fs = (type === 'bandpass') ? [500, 4000] : (type === 'bandstop' ? [1250, 1600] : (type === 'lowpass' ? 2000 : 500));
      const model = FilterMath.unnormalizeFilter(proto, type, fp, fs, false);
      const expectedOrder = (type === 'bandpass' || type === 'bandstop') ? 8 : 4;
      const totalOrder = model.stages.reduce((acc, s) => acc + s.order, 0);
      assert.equal(totalOrder, expectedOrder, `${approx} ${type} total order mismatch`);
      const hasFiniteZeros = model.stages.some(s => s.zeros && s.zeros.some(z => Math.abs(z.im) > 1e-6));
      assert.ok(hasFiniteZeros, `${approx} ${type} must preserve finite jw transmission zeros`);
    }
  }
});

test('Bessel N=10 hits exact -A_pass attenuation at fpass = 1000 Hz', () => {
  const proto = FilterMath.getNormalizedPrototype('bessel', 10, 3, 40);
  const model = FilterMath.unnormalizeFilter(proto, 'lowpass', 1000, 4000, false);

  const dcDb = evalGainDb(model, 10);
  const fpDb = evalGainDb(model, 1000);
  assert.ok(Math.abs(dcDb) < 0.05, `DC gain should be ~0 dB, got ${dcDb.toFixed(3)} dB`);
  assert.ok(Math.abs(fpDb + 3.0) < 0.05, `At fpass=1000 Hz gain should be -3.0 dB, got ${fpDb.toFixed(3)} dB`);
});

test('Normalized prototype Bode response does not clip below 1 Hz and covers passband', () => {
  const proto = FilterMath.getNormalizedPrototype('butterworth', 4, 3, 40);
  const model = FilterMath.unnormalizeFilter(proto, 'lowpass', 1.0, 2.5, true);
  const fpHz = 1.0 / (2 * Math.PI);
  const resp = FilterMath.computeFrequencyResponse(model, fpHz / 10, fpHz * 25, 200);

  assert.ok(resp.freqs[0] < 0.02, `Expected sub-1Hz start freq, got ${resp.freqs[0]}`);
  assert.ok(Math.abs(resp.magDb[0]) < 0.1, `Passband start should be ~0 dB, got ${resp.magDb[0].toFixed(2)} dB`);
  assert.ok(resp.magDb.every(v => Number.isFinite(v)), 'All dB values must be finite');
});

test('computeFrequencyResponse guards against inverted fMax <= fMin without NaN', () => {
  const proto = FilterMath.getNormalizedPrototype('butterworth', 3, 3, 40);
  const model = FilterMath.unnormalizeFilter(proto, 'highpass', 1000, 5, false);
  const resp = FilterMath.computeFrequencyResponse(model, 100, 50, 50);

  assert.ok(resp.freqs.every(v => Number.isFinite(v) && v > 0));
  assert.ok(resp.magDb.every(v => Number.isFinite(v)));
});

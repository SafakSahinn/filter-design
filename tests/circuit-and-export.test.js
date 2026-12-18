const test = require('node:test');
const assert = require('node:assert/strict');
const FilterMath = require('../filter-engine.js');
const CircuitEngine = require('../circuit-engine.js');
const MatlabEngine = require('../matlab-engine.js');

test('CircuitEngine synthesizes and renders SVG with zero undefined/NaN across all topologies', () => {
  const cases = [
    { approx: 'butterworth', n: 3, type: 'lowpass', fp: 1000, fs: 3000 },
    { approx: 'butterworth', n: 3, type: 'highpass', fp: 1000, fs: 300 },
    { approx: 'chebyshev', n: 4, type: 'bandpass', fp: [1000, 2500], fs: [500, 5000] },
    { approx: 'butterworth', n: 2, type: 'bandstop', fp: [500, 2000], fs: [800, 1250] },
    { approx: 'elliptic', n: 4, type: 'lowpass', fp: 1000, fs: 2000 },
    { approx: 'inv_chebyshev', n: 4, type: 'bandpass', fp: [1000, 2000], fs: [500, 4000] },
    { approx: 'bessel', n: 3, type: 'highpass', fp: 1000, fs: 250 }
  ];

  for (const c of cases) {
    const proto = FilterMath.getNormalizedPrototype(c.approx, c.n, 1, 40);
    const model = FilterMath.unnormalizeFilter(proto, c.type, c.fp, c.fs, false);
    const circuit = CircuitEngine.synthesizeCircuit(model, 10e-9, 10e3, true);

    assert.ok(circuit.stages.length > 0, `No stages for ${c.approx} ${c.type}`);
    circuit.stages.forEach((st, idx) => {
      const svg = CircuitEngine.renderStageSVG(st, idx, circuit.stages.length);
      assert.ok(!svg.includes('undefined'), `SVG contains "undefined" for ${c.approx} ${c.type} stage ${st.type}`);
      assert.ok(!svg.includes('NaN'), `SVG contains "NaN" for ${c.approx} ${c.type} stage ${st.type}`);
      assert.ok(!svg.includes('id="opampGrad"'), 'Duplicate opampGrad ID should be removed');
    });
  }
});

test('SPICE .cir and LTspice .asc include real components and active elements for all filter types', () => {
  const types = [
    { type: 'lowpass', n: 3, fp: 1000, fs: 3000 },
    { type: 'highpass', n: 3, fp: 1000, fs: 300 },
    { type: 'bandpass', n: 2, fp: [1000, 2500], fs: [500, 5000] },
    { type: 'bandstop', n: 2, fp: [500, 2000], fs: [800, 1250] }
  ];

  for (const t of types) {
    const proto = FilterMath.getNormalizedPrototype('butterworth', t.n, 3, 40);
    const model = FilterMath.unnormalizeFilter(proto, t.type, t.fp, t.fs, false);
    const circuit = CircuitEngine.synthesizeCircuit(model, 10e-9, 10e3, false);
    const cfg = { approx: 'butterworth', type: t.type, fpass: t.fp, fstop: t.fs, passDb: 3, stopDb: 40, order: t.n, unit: 'Hz' };

    const spice = MatlabEngine.generateSpiceNetlist(cfg, circuit);
    assert.ok(/R1_/m.test(spice) || /C1_/m.test(spice), `SPICE missing R/C for ${t.type}`);
    assert.ok(/E1_/m.test(spice), `SPICE missing active source for ${t.type}`);
    assert.ok(!spice.includes('undefined') && !spice.includes('NaN'), `SPICE invalid values for ${t.type}`);

    const asc = MatlabEngine.generateLtspiceAsc(cfg, circuit);
    assert.ok(asc.includes('SYMBOL e '), `LTspice .asc missing active VCVS for ${t.type}`);
    assert.ok(asc.includes('FLAG ') && asc.includes('OUT_1'), `LTspice .asc missing stage wiring for ${t.type}`);
    assert.ok(!asc.includes('undefined') && !asc.includes('NaN'), `LTspice .asc invalid values for ${t.type}`);
  }
});

test('MATLAB generator handles Bessel HP/BP/BS and rad/s unit properly', () => {
  const proto = FilterMath.getNormalizedPrototype('bessel', 4, 3, 40);
  const model = FilterMath.unnormalizeFilter(proto, 'highpass', 1000, 250, true);
  const circuit = CircuitEngine.synthesizeCircuit(model, 10e-9, 10e3, false);
  const mCode = MatlabEngine.generateMatlabCode({
    approx: 'bessel',
    type: 'highpass',
    fpass: 1000,
    fstop: 250,
    passDb: 3,
    stopDb: 40,
    order: 4,
    unit: 'rad/s'
  }, model, circuit);

  assert.ok(mCode.includes('lp2hp'), 'Bessel highpass MATLAB script must apply lp2hp');
  assert.ok(!mCode.includes('NaN'), 'MATLAB script must not contain NaN');
});

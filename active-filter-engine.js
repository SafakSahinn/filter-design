/**
 * FilterDesign Studio - Active Filter Applications Engine (GIC / FDNR / OTA-C)
 *
 * Small Modified Nodal Analysis (MNA) solver used by the "Aktif Filtre Projesi"
 * panel. Supports R, C, independent voltage source, op-amp with a single-pole
 * open-loop model A(s) = A0 / (1 + s/wa) and an OTA (VCCS, gm). The circuit is
 * written as G*x + C*dx/dt = b, so the same stamps serve AC (G + jwC) and
 * transient (backward Euler) analysis.
 */

const ActiveFilterEngine = (() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Netlist builder
  // ---------------------------------------------------------------------------
  function createCircuit() {
    const nodes = new Map([['0', -1]]);
    const elements = [];
    let nNodes = 0;
    let nBranches = 0;

    function node(name) {
      if (!nodes.has(name)) nodes.set(name, nNodes++);
      return nodes.get(name);
    }

    return {
      R(a, b, value) { elements.push({ type: 'R', a: node(a), b: node(b), value }); },
      C(a, b, value) { elements.push({ type: 'C', a: node(a), b: node(b), value }); },
      V(p, n, value) { elements.push({ type: 'V', p: node(p), n: node(n), value, br: nBranches++ }); },
      // Op-amp: output node driven by an ideal voltage source whose value obeys
      // (1 + s/wa) * Vout = A0 * (V+ - V-). gbw = Infinity -> ideal (A0 only).
      OPAMP(inp, inn, out, A0, gbwHz) {
        elements.push({ type: 'OP', p: node(inp), n: node(inn), o: node(out), A0, wa: (2 * Math.PI * gbwHz) / A0, br: nBranches++ });
      },
      // OTA: current gm*(V+ - V-) flows INTO node `out`.
      OTA(inp, inn, out, gm) { elements.push({ type: 'OTA', p: node(inp), n: node(inn), o: node(out), gm }); },
      finalize() {
        return { nodes, elements, nNodes, size: nNodes + nBranches };
      }
    };
  }

  // Build dense real G and C matrices plus the input vector b (for unit source).
  function stamp(ckt) {
    const N = ckt.size;
    const G = Array.from({ length: N }, () => new Float64Array(N));
    const Cm = Array.from({ length: N }, () => new Float64Array(N));
    const b = new Float64Array(N);
    const add = (M, i, j, v) => { if (i >= 0 && j >= 0) M[i][j] += v; };
    const nn = ckt.nNodes;

    for (const e of ckt.elements) {
      if (e.type === 'R' || e.type === 'C') {
        const M = e.type === 'R' ? G : Cm;
        const y = e.type === 'R' ? 1 / e.value : e.value;
        add(M, e.a, e.a, y); add(M, e.b, e.b, y);
        add(M, e.a, e.b, -y); add(M, e.b, e.a, -y);
      } else if (e.type === 'V') {
        const k = nn + e.br;
        add(G, e.p, k, 1); add(G, e.n, k, -1);
        add(G, k, e.p, 1); add(G, k, e.n, -1);
        b[k] = e.value;
      } else if (e.type === 'OP') {
        const k = nn + e.br;
        // branch current leaves the output source into node o
        add(G, e.o, k, 1);
        // A0*(Vp - Vn) - Vo - (1/wa) s Vo = 0
        add(G, k, e.p, e.A0); add(G, k, e.n, -e.A0); add(G, k, e.o, -1);
        if (isFinite(e.wa) && e.wa > 0) add(Cm, k, e.o, -1 / e.wa);
      } else if (e.type === 'OTA') {
        // KCL rows are "sum of currents leaving node = 0"; current gm*(Vp-Vn) enters o
        add(G, e.o, e.p, -e.gm); add(G, e.o, e.n, e.gm);
      }
    }
    return { G, C: Cm, b, N };
  }

  // ---------------------------------------------------------------------------
  // Linear solvers
  // ---------------------------------------------------------------------------
  // Complex Gaussian elimination with partial pivoting. A given as re/im arrays.
  function solveComplex(Are, Aim, bre, bim) {
    const N = bre.length;
    const ar = Are.map(r => Float64Array.from(r));
    const ai = Aim.map(r => Float64Array.from(r));
    const xr = Float64Array.from(bre);
    const xi = Float64Array.from(bim);
    for (let c = 0; c < N; c++) {
      let piv = c, best = -1;
      for (let r = c; r < N; r++) {
        const m = ar[r][c] * ar[r][c] + ai[r][c] * ai[r][c];
        if (m > best) { best = m; piv = r; }
      }
      if (best === 0) return null;
      if (piv !== c) {
        [ar[c], ar[piv]] = [ar[piv], ar[c]]; [ai[c], ai[piv]] = [ai[piv], ai[c]];
        [xr[c], xr[piv]] = [xr[piv], xr[c]]; [xi[c], xi[piv]] = [xi[piv], xi[c]];
      }
      const pr = ar[c][c], pi = ai[c][c];
      const den = pr * pr + pi * pi;
      for (let r = c + 1; r < N; r++) {
        const lr = ar[r][c], li = ai[r][c];
        if (lr === 0 && li === 0) continue;
        const fr = (lr * pr + li * pi) / den;
        const fi = (li * pr - lr * pi) / den;
        for (let k = c; k < N; k++) {
          const ur = ar[c][k], ui = ai[c][k];
          ar[r][k] -= fr * ur - fi * ui;
          ai[r][k] -= fr * ui + fi * ur;
        }
        xr[r] -= fr * xr[c] - fi * xi[c];
        xi[r] -= fr * xi[c] + fi * xr[c];
      }
    }
    for (let r = N - 1; r >= 0; r--) {
      let sr = xr[r], si = xi[r];
      for (let k = r + 1; k < N; k++) {
        sr -= ar[r][k] * xr[k] - ai[r][k] * xi[k];
        si -= ar[r][k] * xi[k] + ai[r][k] * xr[k];
      }
      const pr = ar[r][r], pi = ai[r][r];
      const den = pr * pr + pi * pi;
      xr[r] = (sr * pr + si * pi) / den;
      xi[r] = (si * pr - sr * pi) / den;
    }
    return { re: xr, im: xi };
  }

  // Real LU factorisation (partial pivoting), reused for every transient step.
  function luFactor(A) {
    const N = A.length;
    const M = A.map(r => Float64Array.from(r));
    const perm = Int32Array.from({ length: N }, (_, i) => i);
    for (let c = 0; c < N; c++) {
      let piv = c, best = Math.abs(M[c][c]);
      for (let r = c + 1; r < N; r++) if (Math.abs(M[r][c]) > best) { best = Math.abs(M[r][c]); piv = r; }
      if (best === 0) return null;
      if (piv !== c) { [M[c], M[piv]] = [M[piv], M[c]]; [perm[c], perm[piv]] = [perm[piv], perm[c]]; }
      for (let r = c + 1; r < N; r++) {
        const f = M[r][c] / M[c][c];
        M[r][c] = f;
        if (f !== 0) for (let k = c + 1; k < N; k++) M[r][k] -= f * M[c][k];
      }
    }
    return { M, perm, N };
  }

  function luSolve(lu, b) {
    const { M, perm, N } = lu;
    const x = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let s = b[perm[i]];
      for (let k = 0; k < i; k++) s -= M[i][k] * x[k];
      x[i] = s;
    }
    for (let i = N - 1; i >= 0; i--) {
      let s = x[i];
      for (let k = i + 1; k < N; k++) s -= M[i][k] * x[k];
      x[i] = s / M[i][i];
    }
    return x;
  }

  // ---------------------------------------------------------------------------
  // Analyses
  // ---------------------------------------------------------------------------
  function logspace(f1, f2, n) {
    const a = Math.log10(f1), b = Math.log10(f2);
    return Array.from({ length: n }, (_, i) => Math.pow(10, a + (b - a) * i / (n - 1)));
  }

  // AC sweep. outputs: array of node names. Returns {f, out: {name: {db, ph, re, im}}}
  function ac(ckt, outputs, freqs) {
    const { G, C, b, N } = stamp(ckt);
    const res = {};
    outputs.forEach(o => { res[o] = { db: [], ph: [] }; });
    const zero = new Float64Array(N);
    let prevPh = {};
    for (const f of freqs) {
      const w = 2 * Math.PI * f;
      const Aim = C.map(r => r.map(v => v * w));
      const sol = solveComplex(G, Aim, b, zero);
      outputs.forEach(o => {
        const idx = ckt.nodes.get(o);
        const re = sol ? sol.re[idx] : NaN, im = sol ? sol.im[idx] : NaN;
        const mag = Math.hypot(re, im);
        let ph = Math.atan2(im, re) * 180 / Math.PI;
        if (prevPh[o] !== undefined) { while (ph - prevPh[o] > 180) ph -= 360; while (ph - prevPh[o] < -180) ph += 360; }
        prevPh[o] = ph;
        res[o].db.push(20 * Math.log10(Math.max(mag, 1e-30)));
        res[o].ph.push(ph);
      });
    }
    return { f: freqs, out: res };
  }

  // AC input impedance sweep at the first voltage source (br 0, + on port, - on GND).
  // MNA KCL rows sum currents leaving each node, so branch current x[nNodes+0] flows
  // from the port into the source; current into the port is I = -x[nNodes+0], Z = V/I.
  function acZin(ckt, freqs) {
    const { G, C, b, N } = stamp(ckt);
    const k = ckt.nNodes + 0;
    const vSrc = b[k] || 1;
    const mag = [];
    const db = [];
    const ph = [];
    const zero = new Float64Array(N);
    let prevPh;
    for (const f of freqs) {
      const w = 2 * Math.PI * f;
      const Aim = C.map(r => r.map(v => v * w));
      const sol = solveComplex(G, Aim, b, zero);
      if (!sol) {
        mag.push(NaN);
        db.push(NaN);
        ph.push(NaN);
        continue;
      }
      const ire = -sol.re[k];
      const iim = -sol.im[k];
      const den = ire * ire + iim * iim;
      if (den === 0 || !isFinite(den)) {
        mag.push(NaN);
        db.push(NaN);
        ph.push(NaN);
        continue;
      }
      const zre = (vSrc * ire) / den;
      const zim = (-vSrc * iim) / den;
      const zm = Math.hypot(zre, zim);
      let zp = Math.atan2(zim, zre) * 180 / Math.PI;
      if (prevPh !== undefined) {
        while (zp - prevPh > 180) zp -= 360;
        while (zp - prevPh < -180) zp += 360;
      }
      prevPh = zp;
      mag.push(zm);
      db.push(20 * Math.log10(Math.max(zm, 1e-30)));
      ph.push(zp);
    }
    return { f: freqs, mag, db, ph };
  }

  // Transient with backward Euler from a zero initial state.
  // srcFn(t) gives the source amplitude (multiplies the stamped unit source).
  // Stops early once |v| exceeds `rail` on the output (models op-amp saturation).
  function transient(ckt, output, srcFn, tStop, h, rail = Infinity) {
    const { G, C, b, N } = stamp(ckt);
    const A = G.map((r, i) => r.map((v, j) => v + C[i][j] / h));
    const lu = luFactor(A);
    if (!lu) return null;
    const idx = ckt.nodes.get(output);
    let x = new Float64Array(N);
    const steps = Math.round(tStop / h);
    const keep = Math.max(1, Math.floor(steps / 800));
    const t = [0], v = [0];
    let railed = false;
    const rhs = new Float64Array(N);
    for (let n = 1; n <= steps; n++) {
      const tn = n * h;
      const u = srcFn(tn);
      for (let i = 0; i < N; i++) {
        let s = b[i] * u;
        const Ci = C[i];
        for (let j = 0; j < N; j++) if (Ci[j] !== 0) s += Ci[j] * x[j] / h;
        rhs[i] = s;
      }
      x = luSolve(lu, rhs);
      const vo = x[idx];
      if (!isFinite(vo) || Math.abs(vo) > rail) {
        t.push(tn); v.push(Math.sign(vo || 1) * rail); railed = true; break;
      }
      if (n % keep === 0) { t.push(tn); v.push(vo); }
    }
    return { t, v, railed };
  }

  // ---------------------------------------------------------------------------
  // Measurements on a magnitude curve (dB) with log-frequency interpolation
  // ---------------------------------------------------------------------------
  function crossing(f, db, target, from, dir) {
    for (let i = from; dir > 0 ? i < f.length - 1 : i > 0; i += dir) {
      const j = i + dir;
      if ((db[i] - target) * (db[j] - target) <= 0 && db[i] !== db[j]) {
        const t = (target - db[i]) / (db[j] - db[i]);
        return Math.pow(10, Math.log10(f[i]) + t * (Math.log10(f[j]) - Math.log10(f[i])));
      }
    }
    return NaN;
  }

  function measureBP(f, db) {
    let k = 0;
    for (let i = 1; i < db.length; i++) if (db[i] > db[k]) k = i;
    // parabolic refinement of the peak in log-f
    let f0 = f[k], peak = db[k];
    if (k > 0 && k < f.length - 1) {
      const y0 = db[k - 1], y1 = db[k], y2 = db[k + 1];
      const d = y0 - 2 * y1 + y2;
      if (d < 0) {
        const p = 0.5 * (y0 - y2) / d;
        const lf = Math.log10(f[k]) + p * (Math.log10(f[k + 1]) - Math.log10(f[k]));
        f0 = Math.pow(10, lf);
        peak = y1 - 0.25 * (y0 - y2) * p;
      }
    }
    const tgt = peak - 3.0103;
    const fLo = crossing(f, db, tgt, k, -1);
    const fHi = crossing(f, db, tgt, k, +1);
    const bw = fHi - fLo;
    return { f0, peak, fLo, fHi, bw, q: f0 / bw };
  }

  function measureLP(f, db) {
    const dc = db[0];
    return { dc, fc: crossing(f, db, dc - 3.0103, 0, +1) };
  }

  function attenAt(f, db, fx) {
    for (let i = 0; i < f.length - 1; i++) {
      if (f[i] <= fx && f[i + 1] >= fx) {
        const t = (Math.log10(fx) - Math.log10(f[i])) / (Math.log10(f[i + 1]) - Math.log10(f[i]));
        return db[i] + t * (db[i + 1] - db[i]);
      }
    }
    return NaN;
  }

  // ---------------------------------------------------------------------------
  // Application circuits (identical topology to the LTspice netlists in sim/)
  // ---------------------------------------------------------------------------
  // opamp = { ideal: bool, gbwHz, A0 }
  function opParams(op) {
    return op.ideal ? { A0: 1e6, gbw: Infinity } : { A0: op.A0 || 1e6, gbw: op.gbwHz };
  }

  // Uygulama 1: Antoniou GIC band-pass, Z1=R1, Z2=C2, Z3=R3, Z4=R4, Z5=R5,
  // C6 to ground at node 1, R6 from input (sets Q). H0 = 1 + R4/R5.
  function designGicBP({ f0, Q, C, k45 = 1 }) {
    const R = 1 / (2 * Math.PI * f0 * C);
    return { R1: R, R3: R, R4: R * k45, R5: R, R6: Q * R, C2: C, C6: C, H0: 1 + k45 };
  }

  function buildGicBP(d, op, polarity = 'correct') {
    const c = createCircuit();
    const p = opParams(op);
    c.V('in', '0', 1);
    c.R('in', 'n1', d.R6);
    c.C('n1', '0', d.C6);
    c.R('n1', 'n2', d.R1);
    c.C('n2', 'n3', d.C2);
    c.R('n3', 'n4', d.R3);
    c.R('n4', 'n5', d.R4);
    c.R('n5', '0', d.R5);
    if (polarity === 'correct') {
      c.OPAMP('n1', 'n3', 'n2', p.A0, p.gbw);
      c.OPAMP('n3', 'n5', 'n4', p.A0, p.gbw);
    } else {
      c.OPAMP('n3', 'n1', 'n2', p.A0, p.gbw);
      c.OPAMP('n5', 'n3', 'n4', p.A0, p.gbw);
    }
    return { ckt: c.finalize(), out: 'n4' };
  }

  // Uygulama 2: 3rd-order Butterworth LP via Bruton transform of the T ladder
  // Rs - L1=1 - C2=2 (shunt) - L3=1 - RL, frequency-scaled to fc with capacitor C.
  function designFdnrLP({ fc, C, withRb = true, rb = 1e6 }) {
    const R = 1 / (2 * Math.PI * fc * C);
    return { Cs: C, CL: C, R1: R, R3: R, C1: C, C3: C, R2: 2 * R, R4: 2 * R, R5: 2 * R, Rb1: withRb ? rb : Infinity, Rb2: withRb ? rb : Infinity };
  }

  function buildFdnrLP(d, op, polarity = 'correct') {
    const c = createCircuit();
    const p = opParams(op);
    c.V('in', '0', 1);
    c.C('in', 'a', d.Cs);
    if (isFinite(d.Rb1)) c.R('in', 'a', d.Rb1);
    c.R('a', 'f1', d.R1);
    c.R('f1', 'out', d.R3);
    c.C('out', '0', d.CL);
    if (isFinite(d.Rb2)) c.R('out', '0', d.Rb2);
    c.C('f1', 'f2', d.C1);
    c.R('f2', 'f3', d.R2);
    c.C('f3', 'f4', d.C3);
    c.R('f4', 'f5', d.R4);
    c.R('f5', '0', d.R5);
    if (polarity === 'correct') {
      c.OPAMP('f3', 'f1', 'f2', p.A0, p.gbw);
      c.OPAMP('f5', 'f3', 'f4', p.A0, p.gbw);
    } else {
      c.OPAMP('f1', 'f3', 'f2', p.A0, p.gbw);
      c.OPAMP('f3', 'f5', 'f4', p.A0, p.gbw);
    }
    return { ckt: c.finalize(), out: 'out' };
  }

  // Uygulama 3: two-integrator OTA-C biquad (LM13700). Input dividers 10k/Rp
  // keep the OTA differential input small; buffers are taken as ideal.
  const VT = 25.85e-3;
  function designOta({ iabc, C, Rp = 220, Rp3 = 314, Rs = 10e3 }) {
    const gm = iabc / (2 * VT);
    const k = Rp / (Rs + Rp);
    const k3 = Rp3 / (Rs + Rp3);
    const w0 = gm * k / C;
    return { gm, k, k3, C1: C, C2: C, f0: w0 / (2 * Math.PI), Q: k / k3, iabc };
  }

  function buildOta(d) {
    const c = createCircuit();
    c.V('in', '0', 1);
    // divider attenuation k, k3 is folded into each OTA's effective gm
    // OTA1: +(k*Vin) -(k*V2) -> n1 ; OTA3: +(0) -(k3*V1) -> n1 ; OTA2: +(k*V1) -> n2
    c.OTA('in', 'n2', 'n1', d.gm * d.k);
    c.OTA('0', 'n1', 'n1', d.gm * d.k3);
    c.OTA('n1', '0', 'n2', d.gm * d.k);
    c.C('n1', '0', d.C1);
    c.C('n2', '0', d.C2);
    return { ckt: c.finalize(), lp: 'n2', bp: 'n1' };
  }

  // General Antoniou GIC impedance circuit: n1 -Z1- n2 -Z2- n3 -Z3- n4 -Z4- n5 -Z5- 0
  // elems: 5 items [{ kind: 'R'|'C', value }, ...]
  // polarity: 'std' (A1: +n1/-n3, A2: +n3/-n5) | 'swap' (both op-amp inputs swapped)
  // opts.drive: omitted -> 1 V test source directly on n1 (for acZin)
  //             { Rs } -> 1 V source through Rs into n1
  //             { Cs, CL } -> 1 V source through Cs into n1, with shunt CL to ground (Bruton)
  function buildGicImpedance(elems, op, polarity = 'std', opts = {}) {
    const c = createCircuit();
    const p = opParams(op);
    if (opts && opts.drive) {
      c.V('in', '0', 1);
      if (opts.drive.Cs !== undefined || opts.drive.CL !== undefined) {
        if (opts.drive.Cs) c.C('in', 'n1', opts.drive.Cs);
        if (opts.drive.CL) c.C('n1', '0', opts.drive.CL);
      } else {
        c.R('in', 'n1', opts.drive.Rs);
      }
    } else {
      c.V('n1', '0', 1);
    }
    const pairs = [['n1', 'n2'], ['n2', 'n3'], ['n3', 'n4'], ['n4', 'n5'], ['n5', '0']];
    for (let i = 0; i < 5; i++) {
      const el = elems[i];
      const [a, b] = pairs[i];
      if (el.kind === 'C') c.C(a, b, el.value);
      else c.R(a, b, el.value);
    }
    if (polarity === 'std') {
      c.OPAMP('n1', 'n3', 'n2', p.A0, p.gbw);
      c.OPAMP('n3', 'n5', 'n4', p.A0, p.gbw);
    } else {
      c.OPAMP('n3', 'n1', 'n2', p.A0, p.gbw);
      c.OPAMP('n5', 'n3', 'n4', p.A0, p.gbw);
    }
    return { ckt: c.finalize(), out: 'n1' };
  }

  // Ideal Antoniou GIC input impedance: Z_in = Z1*Z3*Z5 / (Z2*Z4) = K * s^n
  function gicIdealZin(elems) {
    const factor = (el) => (el.kind === 'C' ? 1 / el.value : el.value);
    const numIdx = [0, 2, 4];
    const denIdx = [1, 3];
    let cNum = 0;
    let cDen = 0;
    let numK = 1;
    let denK = 1;
    for (const i of numIdx) {
      if (elems[i].kind === 'C') cNum++;
      numK *= factor(elems[i]);
    }
    for (const i of denIdx) {
      if (elems[i].kind === 'C') cDen++;
      denK *= factor(elems[i]);
    }
    const n = cDen - cNum;
    const K = numK / denK;
    let kind = 'other';
    if (n === 1) kind = 'inductor';
    else if (n === -1) kind = 'capacitor';
    else if (n === -2) kind = 'fdnr';
    else if (n === 0) kind = 'resistor';
    else if (n === 2) kind = 'fdnc';
    return { n, K, kind };
  }

  // Ideal GIC input impedance magnitude, dB-Ohm, and phase (deg) at frequency f (Hz)
  function gicIdealZinAt(elems, f) {
    const { n, K } = gicIdealZin(elems);
    const w = 2 * Math.PI * f;
    const mag = K * Math.pow(w, n);
    const db = 20 * Math.log10(Math.max(mag, 1e-30));
    const ph = n * 90;
    return { mag, db, ph };
  }

  return {
    createCircuit, ac, acZin, transient, logspace,
    measureBP, measureLP, attenAt,
    designGicBP, buildGicBP, buildGicImpedance, gicIdealZin, gicIdealZinAt,
    designFdnrLP, buildFdnrLP, designOta, buildOta, VT
  };
})();

if (typeof module !== 'undefined') module.exports = ActiveFilterEngine;

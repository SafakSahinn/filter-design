/**
 * FilterDesign Studio - Interactive Active Filter Project Explorer
 * 3-tab modal covering Antoniou GIC BP, Bruton FDNR LP, and LM13700 OTA-C Biquad.
 * Uses ActiveFilterEngine (MNA AC/transient solver) and window.ACTIVE_FILTER_LTSPICE.
 */

const ActiveFilterApps = (() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Formatting & math helpers (dot decimal separator throughout)
  // ---------------------------------------------------------------------------
  function sig4(val) {
    if (!isFinite(val)) return '—';
    const abs = Math.abs(val);
    if (abs === 0) return '0';
    if (abs >= 1000) return val.toFixed(1);
    return Number(val.toPrecision(4)).toPrecision(4);
  }

  function fmtR(v) {
    if (!isFinite(v)) return '∞';
    const abs = Math.abs(v);
    if (abs >= 1e6) return sig4(v / 1e6) + ' MΩ';
    if (abs >= 1e3) return sig4(v / 1e3) + ' kΩ';
    return sig4(v) + ' Ω';
  }

  function fmtC(v) {
    if (!isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs >= 1e-6) return sig4(v * 1e6) + ' µF';
    if (abs >= 1e-9) return sig4(v * 1e9) + ' nF';
    return sig4(v * 1e12) + ' pF';
  }

  function fmtF(v) {
    if (!isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs >= 1e6) return (v / 1e6).toFixed(2) + ' MHz';
    if (abs >= 1e3) {
      const k = v / 1e3;
      return (k >= 100 ? k.toFixed(1) : k >= 10 ? k.toFixed(2) : k.toFixed(3)) + ' kHz';
    }
    return (abs >= 100 ? v.toFixed(1) : v.toFixed(2)) + ' Hz';
  }

  function fmtI(v) {
    if (!isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs >= 1e-3) return (v * 1e3).toFixed(2) + ' mA';
    return (v * 1e6).toFixed(1) + ' µA';
  }

  function fmtG(v) {
    if (!isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs >= 1e-3) return (v * 1e3).toFixed(3) + ' mS';
    return (v * 1e6).toFixed(1) + ' µS';
  }

  function fmtL(v) {
    if (!isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs >= 1) return v.toFixed(3) + ' H';
    if (abs >= 1e-3) return (v * 1e3).toFixed(2) + ' mH';
    return (v * 1e6).toFixed(1) + ' µH';
  }

  function fmtPct(pct) {
    if (!isFinite(pct)) return '—';
    const sign = pct > 0 ? '+' : '';
    return sign + pct.toFixed(2) + '%';
  }

  function devClass(pct) {
    if (!isFinite(pct)) return 'afa-dev-muted';
    const a = Math.abs(pct);
    if (a < 1) return 'afa-dev-ok';
    if (a < 5) return 'afa-dev-warn';
    return 'afa-dev-bad';
  }

  function nearRel(a, b, tol = 0.01) {
    return Math.abs(a - b) <= Math.abs(b) * tol;
  }

  function valToSlider(v, min, max) {
    const clamped = Math.max(min, Math.min(max, v));
    return Math.round(1000 * Math.log(clamped / min) / Math.log(max / min));
  }

  function sliderToVal(s, min, max) {
    return min * Math.pow(max / min, Number(s) / 1000);
  }

  function getEngine() {
    if (typeof ActiveFilterEngine !== 'undefined') return ActiveFilterEngine;
    if (typeof window !== 'undefined' && window.ActiveFilterEngine) return window.ActiveFilterEngine;
    if (typeof require === 'function') {
      try { return require('./active-filter-engine.js'); } catch (_) { return null; }
    }
    return null;
  }

  function getLtspice() {
    return (typeof window !== 'undefined' && window.ACTIVE_FILTER_LTSPICE) ? window.ACTIVE_FILTER_LTSPICE : null;
  }

  // ---------------------------------------------------------------------------
  // Pure computation functions (used by UI and Node smoke tests)
  // ---------------------------------------------------------------------------
  function computeGic(params, eng) {
    const E = eng || getEngine();
    const { f0, Q, C, opIdeal, gbwHz, polarity } = params;
    const d = E.designGicBP({ f0, Q, C });
    const op = opIdeal ? { ideal: true } : { ideal: false, gbwHz, A0: 1e6 };
    const freqs = E.logspace(f0 / 30, f0 * 30, 600);
    const liveBuild = E.buildGicBP(d, op, polarity);
    const idealBuild = E.buildGicBP(d, { ideal: true }, 'correct');
    const acLive = E.ac(liveBuild.ckt, [liveBuild.out], freqs);
    const acIdeal = E.ac(idealBuild.ckt, [idealBuild.out], freqs);
    const liveData = acLive.out[liveBuild.out];
    const idealData = acIdeal.out[idealBuild.out];
    const meas = E.measureBP(freqs, liveData.db);
    return {
      design: d,
      freqs,
      live: liveData,
      ideal: idealData,
      meas,
      liveBuild
    };
  }

  // Growing oscillation that has not reached the rails yet within the window:
  // peak-to-peak of the last quarter exceeds the third quarter (and is > 1 mV).
  function detectGrowth(v) {
    const n = v.length;
    if (n < 40) return false;
    const p2p = (a, b) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < b; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; } return hi - lo; };
    const q3 = p2p(Math.floor(n * 0.5), Math.floor(n * 0.75));
    const q4 = p2p(Math.floor(n * 0.75), n);
    return q4 > 1e-3 && q4 > 1.2 * q3;
  }

  function computeGicTransient(params, liveBuild, eng) {
    const E = eng || getEngine();
    const { f0, Q, opIdeal, polarity } = params;
    const t1 = 1 / f0;
    const tw = 0.2 / f0;
    const tStop = (2 + 2 * Q) / f0;
    const h = (polarity === 'wrong' && !opIdeal) ? 0.2e-6 : tStop / 30000;
    const src = (t) => (t >= t1 && t <= t1 + tw) ? 0.1 : 0;
    const tr = E.transient(liveBuild.ckt, liveBuild.out, src, tStop, h, 15);
    return {
      tMs: tr ? tr.t.map(x => x * 1e3) : [],
      vMv: tr ? tr.v.map(x => x * 1e3) : [],
      railed: tr ? tr.railed : false,
      growing: tr ? (!tr.railed && detectGrowth(tr.v)) : false,
      tStopMs: tStop * 1e3
    };
  }

  function computeGicQCurve(params, eng) {
    const E = eng || getEngine();
    const { Q, C, opIdeal, gbwHz } = params;
    const op = opIdeal ? { ideal: true } : { ideal: false, gbwHz, A0: 1e6 };
    const fSweep = E.logspace(100, 50000, 40);
    const qVals = [];
    const unstable = [];
    for (const fx of fSweep) {
      const d = E.designGicBP({ f0: fx, Q, C });
      const b = E.buildGicBP(d, op, 'correct');
      const ac = E.ac(b.ckt, [b.out], E.logspace(fx / 3, fx * 3, 400));
      const ph = ac.out[b.out].ph;
      // A stable band-pass pole pair turns the phase by -180 deg across f0;
      // once finite GBW pushes the poles into the right half-plane the phase
      // turns by +180 deg instead (the |H| curve still shows a misleading peak).
      const bad = (ph[ph.length - 1] - ph[0]) > 0;
      const m = E.measureBP(ac.f, ac.out[b.out].db);
      unstable.push(bad);
      qVals.push(!bad && isFinite(m.q) && m.q > 0 ? m.q : NaN);
    }
    const iU = unstable.indexOf(true);
    return { f: fSweep, q: qVals, unstable, fUnstable: iU >= 0 ? fSweep[iU] : NaN };
  }

  function computeFdnr(params, eng) {
    const E = eng || getEngine();
    const { fc, C, withRb, opIdeal, gbwHz, polarity } = params;
    const d = E.designFdnrLP({ fc, C, withRb });
    const op = opIdeal ? { ideal: true } : { ideal: false, gbwHz, A0: 1e6 };
    const freqs = E.logspace(fc / 100, fc * 100, 500);
    const liveBuild = E.buildFdnrLP(d, op, polarity);
    const idealBuild = E.buildFdnrLP(d, { ideal: true }, 'correct');
    const acLive = E.ac(liveBuild.ckt, [liveBuild.out], freqs);
    const acIdeal = E.ac(idealBuild.ckt, [idealBuild.out], freqs);
    const liveData = acLive.out[liveBuild.out];
    const idealData = acIdeal.out[idealBuild.out];
    const meas = E.measureLP(freqs, liveData.db);
    const a2 = E.attenAt(freqs, liveData.db, 2 * fc) - meas.dc;
    const a5 = E.attenAt(freqs, liveData.db, 5 * fc) - meas.dc;
    return {
      design: d,
      freqs,
      live: liveData,
      ideal: idealData,
      meas: { dc: meas.dc, fc: meas.fc, atten2: a2, atten5: a5 },
      liveBuild
    };
  }

  function computeFdnrTransient(params, liveBuild, eng) {
    const E = eng || getEngine();
    const { fc, opIdeal, polarity } = params;
    const t1 = 1 / fc;
    const tStop = 10 / fc;
    const h = (polarity === 'wrong' && !opIdeal) ? 0.2e-6 : tStop / 30000;
    const src = (t) => (t >= t1 ? 0.1 : 0);
    const tr = E.transient(liveBuild.ckt, liveBuild.out, src, tStop, h, 15);
    return {
      tMs: tr ? tr.t.map(x => x * 1e3) : [],
      vMv: tr ? tr.v.map(x => x * 1e3) : [],
      railed: tr ? tr.railed : false,
      growing: tr ? (!tr.railed && detectGrowth(tr.v)) : false,
      tStopMs: tStop * 1e3
    };
  }

  function computeOta(params, eng) {
    const E = eng || getEngine();
    const { iabc, C, Rp3 } = params;
    const d = E.designOta({ iabc, C, Rp3 });
    const b = E.buildOta(d);
    const freqs = E.logspace(20, 50000, 500);
    const acRes = E.ac(b.ckt, [b.lp, b.bp], freqs);
    const lp = acRes.out[b.lp];
    const bp = acRes.out[b.bp];
    const measLp = E.measureLP(freqs, lp.db);
    const measBp = E.measureBP(freqs, bp.db);
    return {
      design: d,
      freqs,
      lp,
      bp,
      measLp,
      measBp
    };
  }

  function computeGicLab(params, eng) {
    const E = eng || getEngine();
    const { elems, opIdeal, gbwHz, polarity } = params;
    const freqs = E.logspace(10, 1e6, 400);
    const idealInfo = E.gicIdealZin(elems);
    const idealDb = [];
    const idealPh = [];
    for (const f of freqs) {
      const pt = E.gicIdealZinAt(elems, f);
      idealDb.push(pt.db);
      idealPh.push(pt.ph);
    }
    const op = opIdeal ? { ideal: true } : { ideal: false, gbwHz, A0: 1e6 };
    const liveBuild = E.buildGicImpedance(elems, op, polarity);
    const mna = E.acZin(liveBuild.ckt, freqs);
    return {
      freqs,
      idealInfo,
      ideal: { db: idealDb, ph: idealPh },
      mna
    };
  }

  function computeGicLabStability(params, eng) {
    const E = eng || getEngine();
    const { elems, opIdeal, gbwHz } = params;
    // Always evaluate stability with finite GBW (ideal op-amp hides polarity instability)
    const testGbw = opIdeal ? 1e6 : gbwHz;
    const { n, K } = E.gicIdealZin(elems);

    // Select a passive driver whose ideal closed-loop pole is real and negative
    let drive = null;
    let driveDesc = '';
    if (n === 1 || n === 0 || n === -1) {
      drive = { Rs: 1e3 };
      driveDesc = `Test: ${fmtR(1e3)} seri direnç ile sürüldü`;
    } else if (n === -2) {
      const D = 1 / K;
      const Cval = D / (2 * 100e-6); // ideal tau = D / (Cs + CL) = 100 us
      drive = { Cs: Cval, CL: Cval };
      driveDesc = `Test: Cs = ${fmtC(Cval)} seri, CL = ${fmtC(Cval)} paralel kondansatörle sürüldü (Bruton)`;
    } else {
      // n = 2 (FDNC) or n = -3: no damped passive R/C driver
      return { undefinedTest: true, gbwHz: testGbw, drive: null, driveDesc: '', std: null, swap: null };
    }

    const op = { ideal: false, gbwHz: testGbw, A0: 1e6 };
    const tStop = 2e-3;
    const h = 0.2e-6;
    const rail = 15;
    const src = (t) => (t >= 10e-6 ? 0.1 : 0);
    const out = { undefinedTest: false, gbwHz: testGbw, drive, driveDesc };
    for (const pol of ['std', 'swap']) {
      const b = E.buildGicImpedance(elems, op, pol, { drive });
      const tr = E.transient(b.ckt, b.out, src, tStop, h, rail);
      const railed = !tr || tr.railed;
      const growing = tr ? (!tr.railed && detectGrowth(tr.v)) : false;
      let vmax = NaN;
      if (tr && tr.v.length) {
        vmax = 0;
        for (let i = 0; i < tr.v.length; i++) {
          const a = Math.abs(tr.v[i]);
          if (a > vmax) vmax = a;
        }
      }
      out[pol] = { stable: !(railed || growing), railed, growing, vmax };
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Canvas 2D Plotter (devicePixelRatio aware, log/linear axes, auto-scale)
  // ---------------------------------------------------------------------------
  function fmtAxisTick(v, isLog) {
    if (v === 0) return '0';
    const abs = Math.abs(v);
    if (isLog) {
      if (abs >= 1e6) return (v / 1e6) + 'M';
      if (abs >= 1e3) return (v / 1e3) + 'k';
      if (abs >= 1) return String(Math.round(v * 100) / 100);
      return v.toPrecision(2);
    }
    if (abs >= 1e4) return (v / 1e3).toFixed(0) + 'k';
    if (Math.abs(v - Math.round(v)) < 1e-6) return String(Math.round(v));
    if (abs >= 10) return v.toFixed(1);
    return v.toFixed(2).replace(/0$/, '');
  }

  function niceStep(range, targetTicks) {
    if (!(range > 0) || !isFinite(range)) return 1;
    const rough = range / targetTicks;
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / mag;
    if (norm <= 1.2) return 1 * mag;
    if (norm <= 2.2) return 2 * mag;
    if (norm <= 3.0) return 2.5 * mag;
    if (norm <= 6.0) return 5 * mag;
    return 10 * mag;
  }

  function drawPlot(canvas, cfg) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const W = Math.round(rect.width);
    const H = Math.round(rect.height);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const pl = 52;
    const pr = 16;
    const pt = 14;
    const pb = 34;
    const pw = Math.max(40, W - pl - pr);
    const ph = Math.max(40, H - pt - pb);

    const xlog = !!cfg.xlog;
    const ylog = !!cfg.ylog;
    const xmin = cfg.xmin;
    const xmax = cfg.xmax;
    const series = cfg.series || [];

    // Compute Y bounds if not explicitly given
    let ymin = cfg.ymin;
    let ymax = cfg.ymax;
    if (ymin === undefined || ymax === undefined) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const s of series) {
        if (s.skipAutoScale) continue;
        for (let i = 0; i < s.x.length; i++) {
          const xv = s.x[i];
          const yv = s.y[i];
          if (!isFinite(xv) || !isFinite(yv)) continue;
          if (xv < xmin || xv > xmax) continue;
          if (ylog && yv <= 0) continue;
          if (yv < lo) lo = yv;
          if (yv > hi) hi = yv;
        }
      }
      if (!isFinite(lo) || !isFinite(hi)) {
        lo = ylog ? 1 : -10;
        hi = ylog ? 100 : 10;
      }
      if (ylog) {
        lo = Math.pow(10, Math.floor(Math.log10(lo * 0.85)));
        hi = Math.pow(10, Math.ceil(Math.log10(hi * 1.15)));
      } else {
        let span = hi - lo;
        if (span < 1e-6) {
          span = Math.max(Math.abs(hi) * 0.2, 1);
          lo -= span * 0.5;
          hi += span * 0.5;
        } else {
          lo -= span * 0.08;
          hi += span * 0.10;
        }
        if (cfg.yClampMin !== undefined) lo = Math.max(lo, cfg.yClampMin);
        if (cfg.yClampMax !== undefined) hi = Math.min(hi, cfg.yClampMax);
      }
      if (ymin === undefined) ymin = lo;
      if (ymax === undefined) ymax = hi;
    }

    const logXmin = xlog ? Math.log10(xmin) : xmin;
    const logXmax = xlog ? Math.log10(xmax) : xmax;
    const logYmin = ylog ? Math.log10(ymin) : ymin;
    const logYmax = ylog ? Math.log10(ymax) : ymax;

    const mapX = (v) => {
      const t = xlog ? (Math.log10(v) - logXmin) / (logXmax - logXmin) : (v - xmin) / (xmax - xmin);
      return pl + t * pw;
    };
    const mapY = (v) => {
      const t = ylog ? (Math.log10(v) - logYmin) / (logYmax - logYmin) : (v - ymin) / (ymax - ymin);
      return pt + ph * (1 - t);
    };

    // Plot area border fill
    ctx.fillStyle = '#fcfcfb';
    ctx.fillRect(pl, pt, pw, ph);

    // Shaded x-bands (e.g. unstable region)
    for (const bd of (cfg.bands || [])) {
      const x1 = Math.max(pl, mapX(Math.max(bd.x1, xmin)));
      const x2 = Math.min(pl + pw, mapX(Math.min(bd.x2, xmax)));
      if (!(x2 > x1)) continue;
      ctx.fillStyle = bd.color || 'rgba(235,87,87,0.10)';
      ctx.fillRect(x1, pt, x2 - x1, ph);
      if (bd.label) {
        ctx.save();
        ctx.fillStyle = bd.textColor || '#c0392b';
        ctx.font = '600 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(bd.label, (x1 + x2) / 2, pt + ph - 6);
        ctx.restore();
      }
    }

    ctx.font = '10.5px JetBrains Mono, monospace';

    // X Grid & ticks
    if (xlog) {
      const dMin = Math.floor(logXmin);
      const dMax = Math.ceil(logXmax);
      for (let d = dMin; d <= dMax; d++) {
        const base = Math.pow(10, d);
        for (const mult of [1, 2, 5]) {
          const val = base * mult;
          if (val < xmin * 0.999 || val > xmax * 1.001) continue;
          const x = mapX(val);
          ctx.beginPath();
          ctx.strokeStyle = mult === 1 ? 'rgba(55,53,47,0.14)' : 'rgba(55,53,47,0.06)';
          ctx.lineWidth = 1;
          ctx.moveTo(x, pt);
          ctx.lineTo(x, pt + ph);
          ctx.stroke();

          if (mult === 1 || (logXmax - logXmin) < 2.2) {
            ctx.fillStyle = '#6b6a67';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(fmtAxisTick(val, true), x, pt + ph + 5);
          }
        }
      }
    } else {
      const step = niceStep(xmax - xmin, 6);
      const first = Math.ceil(xmin / step) * step;
      for (let val = first; val <= xmax + step * 1e-6; val += step) {
        const x = mapX(val);
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(55,53,47,0.10)';
        ctx.lineWidth = 1;
        ctx.moveTo(x, pt);
        ctx.lineTo(x, pt + ph);
        ctx.stroke();
        ctx.fillStyle = '#6b6a67';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(fmtAxisTick(val, false), x, pt + ph + 5);
      }
    }

    // Y Grid & ticks
    if (ylog) {
      const dMin = Math.floor(logYmin);
      const dMax = Math.ceil(logYmax);
      for (let d = dMin; d <= dMax; d++) {
        const base = Math.pow(10, d);
        for (const mult of [1, 2, 5]) {
          const val = base * mult;
          if (val < ymin * 0.999 || val > ymax * 1.001) continue;
          const y = mapY(val);
          ctx.beginPath();
          ctx.strokeStyle = mult === 1 ? 'rgba(55,53,47,0.14)' : 'rgba(55,53,47,0.06)';
          ctx.lineWidth = 1;
          ctx.moveTo(pl, y);
          ctx.lineTo(pl + pw, y);
          ctx.stroke();

          if (mult === 1 || (logYmax - logYmin) < 2.0) {
            ctx.fillStyle = '#6b6a67';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(fmtAxisTick(val, true), pl - 6, y);
          }
        }
      }
    } else {
      const step = niceStep(ymax - ymin, 5);
      const first = Math.ceil(ymin / step) * step;
      for (let val = first; val <= ymax + step * 1e-6; val += step) {
        const y = mapY(val);
        if (y < pt - 1 || y > pt + ph + 1) continue;
        ctx.beginPath();
        ctx.strokeStyle = Math.abs(val) < 1e-9 ? 'rgba(55,53,47,0.22)' : 'rgba(55,53,47,0.09)';
        ctx.lineWidth = 1;
        ctx.moveTo(pl, y);
        ctx.lineTo(pl + pw, y);
        ctx.stroke();
        ctx.fillStyle = '#6b6a67';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fmtAxisTick(val, false), pl - 6, y);
      }
    }

    // Axis frame
    ctx.strokeStyle = 'rgba(55,53,47,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pl, pt, pw, ph);

    // Axis titles
    ctx.fillStyle = '#555450';
    ctx.font = '600 11px Inter, sans-serif';
    if (cfg.xlabel) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(cfg.xlabel, pl + pw / 2, H - 2);
    }
    if (cfg.ylabel) {
      ctx.save();
      ctx.translate(13, pt + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(cfg.ylabel, 0, 0);
      ctx.restore();
    }

    // Clipped plot interior
    ctx.save();
    ctx.beginPath();
    ctx.rect(pl, pt, pw, ph);
    ctx.clip();

    // Horizontal reference lines
    if (cfg.hlines) {
      for (const hl of cfg.hlines) {
        if (!isFinite(hl.y) || (ylog && hl.y <= 0)) continue;
        const y = mapY(hl.y);
        if (y < pt || y > pt + ph) continue;
        ctx.save();
        ctx.strokeStyle = hl.color || '#9aa0a6';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pl, y);
        ctx.lineTo(pl + pw, y);
        ctx.stroke();
        if (hl.label) {
          ctx.fillStyle = hl.color || '#6b6a67';
          ctx.font = '600 10px Inter, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(hl.label, pl + 6, y - 3);
        }
        ctx.restore();
      }
    }

    // Vertical reference lines
    if (cfg.vlines) {
      for (const vl of cfg.vlines) {
        if (!isFinite(vl.x) || (xlog && vl.x <= 0)) continue;
        const x = mapX(vl.x);
        if (x < pl || x > pl + pw) continue;
        ctx.save();
        ctx.strokeStyle = vl.color || 'rgba(61,90,254,0.45)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, pt);
        ctx.lineTo(x, pt + ph);
        ctx.stroke();
        if (vl.label) {
          ctx.fillStyle = vl.color || '#3d5afe';
          ctx.font = '600 10px JetBrains Mono, monospace';
          ctx.textAlign = x > pl + pw * 0.78 ? 'right' : 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(vl.label, x > pl + pw * 0.78 ? x - 4 : x + 4, pt + 5);
        }
        ctx.restore();
      }
    }

    // Data series
    for (const s of series) {
      if (!s.x || !s.y || s.x.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = s.color || '#3d5afe';
      ctx.lineWidth = s.width || 1.8;
      if (s.dash && s.dash.length) ctx.setLineDash(s.dash);

      if (s.markers || s.pointsOnly) {
        // Collect indices within visible X range
        const vis = [];
        for (let i = 0; i < s.x.length; i++) {
          const xv = s.x[i];
          const yv = s.y[i];
          if (!isFinite(xv) || !isFinite(yv)) continue;
          if (xlog && xv <= 0) continue;
          if (ylog && yv <= 0) continue;
          if (xv >= xmin * 0.99 && xv <= xmax * 1.01) vis.push(i);
        }
        let chosen = vis;
        if (s.markers && !s.pointsOnly) {
          const target = s.markerCount || 30;
          if (vis.length > target) {
            chosen = [];
            for (let k = 0; k < target; k++) {
              const idx = vis[Math.round(k * (vis.length - 1) / (target - 1))];
              chosen.push(idx);
            }
          }
        }
        ctx.setLineDash([]);
        const r = s.markerRadius || 3.4;
        for (const idx of chosen) {
          const px = mapX(s.x[idx]);
          const py = mapY(s.y[idx]);
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          if (s.filledMarker) {
            ctx.fillStyle = s.color || '#3d5afe';
            ctx.fill();
            if (s.ringColor) {
              ctx.strokeStyle = s.ringColor;
              ctx.lineWidth = 1.6;
              ctx.stroke();
            }
          } else {
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.strokeStyle = s.color || '#f47230';
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        }
      } else {
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < s.x.length; i++) {
          const xv = s.x[i];
          const yv = s.y[i];
          if (!isFinite(xv) || !isFinite(yv) || (xlog && xv <= 0) || (ylog && yv <= 0)) {
            started = false;
            continue;
          }
          const px = mapX(xv);
          const py = mapY(yv);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle in-plot note (bottom-left)
    if (cfg.note) {
      ctx.save();
      ctx.font = '10.5px Inter, sans-serif';
      const tw = ctx.measureText(cfg.note).width;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(pl + 6, pt + ph - 20, tw + 10, 16);
      ctx.fillStyle = '#787774';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.note, pl + 11, pt + ph - 12);
      ctx.restore();
    }

    ctx.restore();

    // Legend (top-right by default, or top-left for upward-sloping curves)
    const legItems = series.filter(s => s.label);
    if (legItems.length > 0) {
      ctx.save();
      ctx.font = '500 10.5px Inter, sans-serif';
      let maxW = 0;
      for (const item of legItems) {
        const w = ctx.measureText(item.label).width;
        if (w > maxW) maxW = w;
      }
      const rowH = 15;
      const boxW = maxW + 34;
      const boxH = legItems.length * rowH + 8;
      const bx = cfg.legendPos === 'top-left' ? (pl + 6) : (pl + pw - boxW - 6);
      const by = pt + 6;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeStyle = 'rgba(55,53,47,0.14)';
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      legItems.forEach((item, i) => {
        const ry = by + 4 + i * rowH + rowH / 2;
        ctx.save();
        if (item.markers || item.pointsOnly) {
          ctx.beginPath();
          ctx.arc(bx + 14, ry, item.markerRadius ? Math.min(item.markerRadius, 4) : 3.2, 0, Math.PI * 2);
          if (item.filledMarker) {
            ctx.fillStyle = item.color;
            ctx.fill();
          } else {
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.strokeStyle = item.color;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        } else {
          ctx.strokeStyle = item.color;
          ctx.lineWidth = Math.max(1.5, item.width || 1.8);
          if (item.dash && item.dash.length) ctx.setLineDash(item.dash);
          ctx.beginPath();
          ctx.moveTo(bx + 6, ry);
          ctx.lineTo(bx + 22, ry);
          ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = '#2f2e2b';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.label, bx + 27, ry);
      });
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // SVG Schematic Helpers
  // ---------------------------------------------------------------------------
  const STROKE = '#2f2e2b';
  const SW = 1.6;

  function svgWire(pts, color = STROKE, width = SW, dash = '') {
    const d = pts.map((p, i) => (i === 0 ? 'M' : 'L') + p[0] + ',' + p[1]).join(' ');
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  }

  function svgDot(x, y, color = STROKE, r = 3) {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
  }

  function svgTerminal(x, y, color = '#3d5afe') {
    return `<circle cx="${x}" cy="${y}" r="3.6" fill="#ffffff" stroke="${color}" stroke-width="1.8"/>`;
  }

  function svgLabel(x, y, text, opts = {}) {
    const anchor = opts.anchor || 'start';
    const size = opts.size || 11;
    const fill = opts.fill || '#191919';
    const weight = opts.weight || 600;
    const mono = opts.mono ? 'font-family="JetBrains Mono, monospace"' : 'font-family="Inter, sans-serif"';
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" ${mono} font-size="${size}" font-weight="${weight}" fill="${fill}">${text}</text>`;
  }

  // Zigzag resistor (body 30px, straight leads to endpoints)
  function svgResistor(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return '';
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const body = Math.min(30, len * 0.65);
    const lead = (len - body) / 2;
    const steps = 6;
    const amp = 5.2;
    const pts = [[x1, y1]];
    const sx = x1 + ux * lead;
    const sy = y1 + uy * lead;
    pts.push([sx, sy]);
    for (let i = 0; i < steps; i++) {
      const f = (i + 0.5) / steps;
      const side = (i % 2 === 0) ? 1 : -1;
      pts.push([
        +(sx + ux * (body * f) + nx * amp * side).toFixed(1),
        +(sy + uy * (body * f) + ny * amp * side).toFixed(1)
      ]);
    }
    pts.push([+(x1 + ux * (lead + body)).toFixed(1), +(y1 + uy * (lead + body)).toFixed(1)]);
    pts.push([x2, y2]);
    return svgWire(pts);
  }

  // Two-plate capacitor (plates 22px wide, gap 6px)
  function svgCapacitor(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return '';
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const gap = 6;
    const half = 11;
    const mid = len / 2;
    const p1x = x1 + ux * (mid - gap / 2);
    const p1y = y1 + uy * (mid - gap / 2);
    const p2x = x1 + ux * (mid + gap / 2);
    const p2y = y1 + uy * (mid + gap / 2);
    return (
      svgWire([[x1, y1], [+p1x.toFixed(1), +p1y.toFixed(1)]]) +
      svgWire([[+p2x.toFixed(1), +p2y.toFixed(1)], [x2, y2]]) +
      svgWire([
        [+(p1x - nx * half).toFixed(1), +(p1y - ny * half).toFixed(1)],
        [+(p1x + nx * half).toFixed(1), +(p1y + ny * half).toFixed(1)]
      ], STROKE, 2.0) +
      svgWire([
        [+(p2x - nx * half).toFixed(1), +(p2y - ny * half).toFixed(1)],
        [+(p2x + nx * half).toFixed(1), +(p2y + ny * half).toFixed(1)]
      ], STROKE, 2.0)
    );
  }

  function svgGround(x, y) {
    return (
      svgWire([[x, y], [x, y + 7]]) +
      svgWire([[x - 10, y + 7], [x + 10, y + 7]], STROKE, 1.8) +
      svgWire([[x - 6, y + 11], [x + 6, y + 11]], STROKE, 1.6) +
      svgWire([[x - 2.5, y + 15], [x + 2.5, y + 15]], STROKE, 1.4)
    );
  }

  function svgSource(x, y, label = 'Vin') {
    const r = 14;
    const sine = `M ${x - 7},${y} Q ${x - 3.5},${y - 7} ${x},${y} T ${x + 7},${y}`;
    return (
      `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff" stroke="${STROKE}" stroke-width="${SW}"/>` +
      `<path d="${sine}" fill="none" stroke="${STROKE}" stroke-width="1.5"/>` +
      svgLabel(x - r - 6, y + 4, label, { anchor: 'end', size: 11, weight: 700, fill: '#191919' })
    );
  }

  // Left-pointing op-amp: tip at (xTip, cy), base at (xBase, cy), height 50
  function svgLeftOpamp(xTip, xBase, cy, name, topSign, botSign, isWrong) {
    const signColor = isWrong ? '#eb5757' : '#2f2e2b';
    const triStroke = isWrong ? '#eb5757' : STROKE;
    const triFill = isWrong ? 'rgba(235,87,87,0.06)' : '#ffffff';
    return (
      `<polygon points="${xTip},${cy} ${xBase},${cy - 25} ${xBase},${cy + 25}" fill="${triFill}" stroke="${triStroke}" stroke-width="${SW}" stroke-linejoin="round"/>` +
      svgLabel(xBase - 11, cy - 8, topSign, { anchor: 'middle', size: 13, weight: 700, fill: signColor, mono: true }) +
      svgLabel(xBase - 11, cy + 16, botSign, { anchor: 'middle', size: 13, weight: 700, fill: signColor, mono: true }) +
      svgLabel((xTip + xBase) / 2 + 6, cy + 4, name, { anchor: 'middle', size: 11, weight: 700, fill: '#191919' })
    );
  }

  // Shared vertical Antoniou GIC chain helper
  function drawGicChain(opts) {
    const { x, y1, step = 60, elems, opNames = ['A1', 'A2'], topLabelsA, topLabelsB, wrong, wrongText } = opts;
    const y = [0, 1, 2, 3, 4].map(i => y1 + i * step);
    const yGnd = y[4] + 50;
    let out = '';

    // 5 vertical chain elements: Z1..Z4 between y[i]..y[i+1], Z5 from y[4] to yGnd
    for (let i = 0; i < 5; i++) {
      const ya = y[i];
      const yb = i < 4 ? y[i + 1] : yGnd;
      const el = elems[i];
      out += el.kind === 'C' ? svgCapacitor(x, ya, x, yb) : svgResistor(x, ya, x, yb);
      const ym = (ya + yb) / 2;
      out += svgLabel(x - 14, ym - 2, el.name, { anchor: 'end', size: 11, weight: 700, fill: '#191919' });
      out += svgLabel(x - 14, ym + 11, el.value, { anchor: 'end', size: 10.5, weight: 600, fill: '#3d5afe', mono: true });
    }
    out += svgGround(x, yGnd);

    // Node dots on chain
    for (let i = 0; i < 5; i++) {
      out += svgDot(x, y[i]);
    }

    // Op-amps to the right of chain, pointing left
    const xTip = x + 50;
    const xBase = x + 120;
    const xInner = x + 138;
    const xOuter = x + 156;

    const signA = wrong ? [topLabelsA[1], topLabelsA[0]] : topLabelsA;
    const signB = wrong ? [topLabelsB[1], topLabelsB[0]] : topLabelsB;

    // A1 wiring (centered at y[1])
    out += svgWire([[xTip, y[1]], [x, y[1]]]); // output -> node 2
    out += svgWire([[xBase, y[1] - 12], [xInner, y[1] - 12], [xInner, y[0]], [x, y[0]]]); // top pin -> node 1
    out += svgWire([[xBase, y[1] + 12], [xOuter, y[1] + 12], [xOuter, y[2]], [x, y[2]]]); // bot pin -> node 3

    // A2 wiring (centered at y[3])
    out += svgWire([[xTip, y[3]], [x, y[3]]]); // output -> node 4
    out += svgWire([[xBase, y[3] - 12], [xInner, y[3] - 12], [xInner, y[2]]]); // top pin -> joins node 3 wire
    out += svgDot(xInner, y[2]);
    out += svgWire([[xBase, y[3] + 12], [xOuter, y[3] + 12], [xOuter, y[4]], [x, y[4]]]); // bot pin -> node 5

    // Op-amp triangles drawn on top of pin stubs
    out += svgLeftOpamp(xTip, xBase, y[1], opNames[0], signA[0], signA[1], wrong);
    out += svgLeftOpamp(xTip, xBase, y[3], opNames[1], signB[0], signB[1], wrong);

    // Node name annotations (tiny muted labels near chain)
    const nPrefix = opNames[0] === 'B1' ? 'f' : 'n';
    for (let i = 0; i < 5; i++) {
      out += svgLabel(x + 7, y[i] - 5, nPrefix + (i + 1), { anchor: 'start', size: 9.5, weight: 600, fill: '#787774', mono: true });
    }

    if (wrong) {
      out += svgLabel(x + 85, yGnd + 16, wrongText || '⚠ Ters kutup', {
        anchor: 'middle', size: 11, weight: 700, fill: '#eb5757'
      });
    }

    return out;
  }

  function renderGicSvg(design, polarity) {
    const wrong = polarity === 'wrong';
    let s = '';
    // Input source (room on left for Vin label)
    s += svgWire([[44, 40], [58, 40]]);
    s += svgWire([[44, 40], [44, 62]]);
    s += svgSource(44, 76, 'Vin');
    s += svgWire([[44, 90], [44, 100]]);
    s += svgGround(44, 100);

    // R6 horizontal (58 -> 144)
    s += svgResistor(58, 40, 144, 40);
    s += svgLabel(101, 25, 'R6', { anchor: 'middle', size: 11, weight: 700 });
    s += svgLabel(101, 62, fmtR(design.R6), { anchor: 'middle', size: 10.5, weight: 600, fill: '#3d5afe', mono: true });

    // Wire to C6 & GIC chain
    s += svgWire([[144, 40], [300, 40]]);
    s += svgDot(180, 40);

    // C6 down to ground
    s += svgCapacitor(180, 40, 180, 100);
    s += svgGround(180, 100);
    s += svgLabel(166, 68, 'C6', { anchor: 'end', size: 11, weight: 700 });
    s += svgLabel(166, 81, fmtC(design.C6), { anchor: 'end', size: 10.5, weight: 600, fill: '#3d5afe', mono: true });

    // GIC chain at x=300, y1=40
    s += drawGicChain({
      x: 300,
      y1: 40,
      step: 60,
      opNames: ['A1', 'A2'],
      topLabelsA: ['+', '−'],
      topLabelsB: ['+', '−'],
      wrong,
      wrongText: '⚠ Ters kutup (A1/A2 girişleri ters)',
      elems: [
        { kind: 'R', name: 'R1', value: fmtR(design.R1) },
        { kind: 'C', name: 'C2', value: fmtC(design.C2) },
        { kind: 'R', name: 'R3', value: fmtR(design.R3) },
        { kind: 'R', name: 'R4', value: fmtR(design.R4) },
        { kind: 'R', name: 'R5', value: fmtR(design.R5) }
      ]
    });

    // Vout tap from node 4 (300, 220) to left (208, 220)
    s += svgWire([[300, 220], [208, 220]], '#3d5afe', 1.8);
    s += svgTerminal(208, 220, '#3d5afe');
    s += svgLabel(198, 224, 'Vout', { anchor: 'end', size: 11.5, weight: 700, fill: '#3d5afe' });

    return `<svg viewBox="0 0 495 365" xmlns="http://www.w3.org/2000/svg" class="afa-svg">${s}</svg>`;
  }

  function renderGicLabSvg(elems, polarity) {
    const wrong = polarity === 'swap';
    const xChain = 175;
    const yTop = 42;
    let s = '';

    // Input port terminal connected to node n1
    s += svgWire([[58, yTop], [xChain, yTop]], '#3d5afe', 1.8);
    s += svgTerminal(58, yTop, '#3d5afe');
    s += svgLabel(48, yTop + 4, 'Zin', { anchor: 'end', size: 11.5, weight: 700, fill: '#3d5afe' });
    s += svgLabel(96, yTop - 8, 'Giriş portu', { anchor: 'middle', size: 9.5, weight: 600, fill: '#787774' });

    s += drawGicChain({
      x: xChain,
      y1: yTop,
      step: 56,
      opNames: ['A1', 'A2'],
      topLabelsA: ['+', '−'],
      topLabelsB: ['+', '−'],
      wrong,
      wrongText: 'Ters kutup düzeni',
      elems: elems.map((el, i) => ({
        kind: el.kind,
        name: (el.kind === 'C' ? 'C' : 'R') + (i + 1),
        value: el.kind === 'C' ? fmtC(el.value) : fmtR(el.value)
      }))
    });

    return `<svg viewBox="0 0 365 352" xmlns="http://www.w3.org/2000/svg" class="afa-svg">${s}</svg>`;
  }

  function renderFdnrSvg(design, withRb, polarity) {
    const wrong = polarity === 'wrong';
    const yTop = 52;
    let s = '';

    // Input source (room on left for Vin label)
    s += svgWire([[42, yTop], [56, yTop]]);
    s += svgWire([[42, yTop], [42, yTop + 26]]);
    s += svgSource(42, yTop + 40, 'Vin');
    s += svgWire([[42, yTop + 54], [42, yTop + 68]]);
    s += svgGround(42, yTop + 68);

    // Cs horizontal (56 -> 132)
    s += svgCapacitor(56, yTop, 132, yTop);
    s += svgLabel(94, yTop + 23, 'Cs', { anchor: 'middle', size: 11, weight: 700 });
    s += svgLabel(94, yTop + 35, fmtC(design.Cs), { anchor: 'middle', size: 10, weight: 600, fill: '#3d5afe', mono: true });

    // Optional Rb1 parallel bridge above Cs
    if (withRb) {
      s += svgDot(62, yTop);
      s += svgDot(126, yTop);
      s += svgWire([[62, yTop], [62, 22], [74, 22]]);
      s += svgResistor(74, 22, 114, 22);
      s += svgWire([[114, 22], [126, 22], [126, yTop]]);
      s += svgLabel(94, 12, 'Rb1 1.000 MΩ', { anchor: 'middle', size: 9.5, weight: 600, fill: '#787774', mono: true });
    }

    // Node a -> R1 -> f1
    s += svgWire([[132, yTop], [152, yTop]]);
    s += svgLabel(142, yTop - 7, 'a', { anchor: 'middle', size: 9.5, weight: 600, fill: '#787774', mono: true });
    s += svgResistor(152, yTop, 238, yTop);
    s += svgLabel(195, yTop - 11, 'R1', { anchor: 'middle', size: 11, weight: 700 });
    s += svgLabel(195, yTop + 21, fmtR(design.R1), { anchor: 'middle', size: 10, weight: 600, fill: '#3d5afe', mono: true });

    // Node f1 at x=260
    s += svgWire([[238, yTop], [282, yTop]]);
    s += svgDot(260, yTop);
    s += svgWire([[260, yTop], [260, 118]]);

    // R3 horizontal (282 -> 382)
    s += svgResistor(282, yTop, 382, yTop);
    s += svgLabel(332, yTop - 11, 'R3', { anchor: 'middle', size: 11, weight: 700 });
    s += svgLabel(332, yTop + 21, fmtR(design.R3), { anchor: 'middle', size: 10, weight: 600, fill: '#3d5afe', mono: true });

    // Output bus from 382 -> 566 (CL & Rb2 clearly outside FDNR box)
    s += svgWire([[382, yTop], [566, yTop]]);
    s += svgDot(460, yTop);
    s += svgCapacitor(460, yTop, 460, yTop + 66);
    s += svgGround(460, yTop + 66);
    s += svgLabel(473, yTop + 31, 'CL', { anchor: 'start', size: 11, weight: 700 });
    s += svgLabel(473, yTop + 44, fmtC(design.CL), { anchor: 'start', size: 10, weight: 600, fill: '#3d5afe', mono: true });

    if (withRb) {
      s += svgDot(530, yTop);
      s += svgResistor(530, yTop, 530, yTop + 66);
      s += svgGround(530, yTop + 66);
      s += svgLabel(543, yTop + 31, 'Rb2', { anchor: 'start', size: 10.5, weight: 700, fill: '#555' });
      s += svgLabel(543, yTop + 44, '1.000 MΩ', { anchor: 'start', size: 9.5, weight: 600, fill: '#787774', mono: true });
    }

    s += svgTerminal(566, yTop, '#3d5afe');
    s += svgLabel(566, yTop - 10, 'Vout', { anchor: 'middle', size: 11.5, weight: 700, fill: '#3d5afe' });

    // Dashed bounding box for grounded FDNR (well clear of CL/Rb2 and f1 line)
    s += `<rect x="160" y="88" width="278" height="346" rx="8" fill="rgba(61,90,254,0.025)" stroke="rgba(61,90,254,0.38)" stroke-width="1.2" stroke-dasharray="5,4"/>`;
    s += svgLabel(170, 103, 'Topraklı FDNR (Antoniou GIC)', { anchor: 'start', size: 10.5, weight: 700, fill: '#3d5afe' });

    // GIC chain at x=260, y1=118 (FDNR: C1, R2, C3, R4, R5; B1: +f3/-f1, B2: +f5/-f3)
    s += drawGicChain({
      x: 260,
      y1: 118,
      step: 60,
      opNames: ['B1', 'B2'],
      topLabelsA: ['−', '+'],
      topLabelsB: ['−', '+'],
      wrong,
      wrongText: '⚠ Ters kutup (bobin düzeni)',
      elems: [
        { kind: 'C', name: 'C1', value: fmtC(design.C1) },
        { kind: 'R', name: 'R2', value: fmtR(design.R2) },
        { kind: 'C', name: 'C3', value: fmtC(design.C3) },
        { kind: 'R', name: 'R4', value: fmtR(design.R4) },
        { kind: 'R', name: 'R5', value: fmtR(design.R5) }
      ]
    });

    return `<svg viewBox="0 0 606 446" xmlns="http://www.w3.org/2000/svg" class="afa-svg">${s}</svg>`;
  }

  function svgOtaBlock(xBase, xTip, cy, name, topSign, botSign, gmLabel, gmDx = 0) {
    const dir = xTip > xBase ? 1 : -1;
    const xCirc1 = xTip - dir * 5;
    const xCirc2 = xTip + dir * 2;
    let out = '';
    // Triangle body
    out += `<polygon points="${xTip},${cy} ${xBase},${cy - 24} ${xBase},${cy + 24}" fill="#ffffff" stroke="${STROKE}" stroke-width="${SW}" stroke-linejoin="round"/>`;
    // Double output current-source circles at tip (standard OTA marker)
    out += `<circle cx="${xCirc1}" cy="${cy}" r="4.2" fill="#ffffff" stroke="${STROKE}" stroke-width="1.4"/>`;
    out += `<circle cx="${xCirc2}" cy="${cy}" r="4.2" fill="#ffffff" stroke="${STROKE}" stroke-width="1.4"/>`;
    // Input signs
    const sx = xBase + dir * 10;
    out += svgLabel(sx, cy - 7, topSign, { anchor: 'middle', size: 12.5, weight: 700, mono: true });
    out += svgLabel(sx, cy + 15, botSign, { anchor: 'middle', size: 12.5, weight: 700, mono: true });
    // Name
    out += svgLabel((xBase + xTip) / 2 - dir * 2, cy + 4, name, { anchor: 'middle', size: 10.5, weight: 700 });
    // Bias arrow I_ABC
    const bx = (xBase + xTip) / 2;
    out += svgWire([[bx, cy - 29], [bx, cy - 14]], '#00b894', 1.3);
    out += `<polygon points="${bx},${cy - 13} ${bx - 3},${cy - 19} ${bx + 3},${cy - 19}" fill="#00b894"/>`;
    out += svgLabel(bx, cy - 33, 'I_ABC', { anchor: 'middle', size: 9, weight: 700, fill: '#00997a', mono: true });
    // Live gm*k under OTA
    out += svgLabel((xBase + xTip) / 2 + gmDx, cy + 38, gmLabel, { anchor: 'middle', size: 10, weight: 600, fill: '#3d5afe', mono: true });
    return out;
  }

  function renderOtaSvg(design) {
    let s = '';
    const gmk = fmtG(design.gm * design.k);
    const gmk3 = fmtG(design.gm * design.k3);

    // Vin -> OTA1 (+) bottom input (90, 100)
    s += svgTerminal(32, 100, '#2f2e2b');
    s += svgLabel(32, 89, 'Vin', { anchor: 'middle', size: 11, weight: 700 });
    s += svgWire([[36, 100], [90, 100]]);

    // Feedback from V2 (468, 90) -> top rail y=26 -> OTA1 (-) (90, 80)
    s += svgWire([[468, 90], [468, 26], [70, 26], [70, 80], [90, 80]]);

    // OTA1 output (156, 90) -> V1 bus -> OTA2 (+)
    s += svgWire([[156, 90], [344, 90], [344, 80], [360, 80]]);

    // C1 at x=220 down to ground
    s += svgDot(220, 90);
    s += svgCapacitor(220, 90, 220, 152);
    s += svgGround(220, 152);
    s += svgLabel(234, 118, 'C1', { anchor: 'start', size: 11, weight: 700 });
    s += svgLabel(234, 131, fmtC(design.C1), { anchor: 'start', size: 10, weight: 600, fill: '#3d5afe', mono: true });

    // BP output tap at V1 (262, 90) -> up to (262, 54)
    s += svgDot(262, 90);
    s += svgWire([[262, 90], [262, 54]], '#8e44ad', 1.6);
    s += svgTerminal(262, 54, '#8e44ad');
    s += svgLabel(270, 58, 'BP çıkışı (V1)', { anchor: 'start', size: 10.5, weight: 700, fill: '#8e44ad' });

    // OTA3 (damping, left-pointing, tip 250, base 310, cy=205)
    // Output tip (244, 205) -> left to 192 -> up to V1 (192, 90)
    s += svgWire([[244, 205], [192, 205], [192, 90]]);
    s += svgDot(192, 90);
    // OTA3 (-) top pin (310, 195) -> right to 332 -> up to V1 (332, 90)
    s += svgWire([[310, 195], [332, 195], [332, 90]]);
    s += svgDot(332, 90);
    // OTA3 (+) bottom pin (310, 215) -> right to 340 -> ground
    s += svgWire([[310, 215], [340, 215], [340, 226]]);
    s += svgGround(340, 226);

    // OTA2 (-) bottom pin (360, 100) -> ground
    s += svgWire([[360, 100], [346, 100], [346, 114]]);
    s += svgGround(346, 114);

    // OTA2 output (426, 90) -> V2 (468, 90) -> LP out (538, 90)
    s += svgWire([[426, 90], [538, 90]]);
    s += svgDot(468, 90);
    s += svgCapacitor(468, 90, 468, 152);
    s += svgGround(468, 152);
    s += svgLabel(482, 118, 'C2', { anchor: 'start', size: 11, weight: 700 });
    s += svgLabel(482, 131, fmtC(design.C2), { anchor: 'start', size: 10, weight: 600, fill: '#3d5afe', mono: true });

    s += svgTerminal(538, 90, '#3d5afe');
    s += svgLabel(478, 76, 'LP çıkışı (V2)', { anchor: 'start', size: 10.5, weight: 700, fill: '#3d5afe' });

    // Draw OTA blocks on top of wires (slight gmDx offset keeps labels clear of ground symbols)
    s += svgOtaBlock(90, 150, 90, 'OTA1', '−', '+', 'gm·k = ' + gmk, 0);
    s += svgOtaBlock(360, 420, 90, 'OTA2', '+', '−', 'gm·k = ' + gmk, 14);
    s += svgOtaBlock(310, 250, 205, 'OTA3', '−', '+', 'gm·k3 = ' + gmk3, -10);

    // Footer divider note
    s += svgLabel(12, 264, `Giriş bölücüler: k = 220/(10k+220) = ${design.k.toFixed(5)}  |  k3 = ${design.k3.toFixed(5)}  |  I_ABC = ${fmtI(design.iabc)}`, {
      anchor: 'start', size: 9.5, weight: 500, fill: '#787774', mono: true
    });

    return `<svg viewBox="0 0 568 276" xmlns="http://www.w3.org/2000/svg" class="afa-svg">${s}</svg>`;
  }

  // ---------------------------------------------------------------------------
  // Module state
  // ---------------------------------------------------------------------------
  const GIC_LAB_PRESETS = [
    { id: 'ind2', label: 'Bobin (Z2=C)', kinds: ['R', 'C', 'R', 'R', 'R'] },
    { id: 'ind4', label: 'Bobin (Z4=C)', kinds: ['R', 'R', 'R', 'C', 'R'] },
    { id: 'fdnr13', label: 'FDNR (Z1=Z3=C)', kinds: ['C', 'R', 'C', 'R', 'R'] },
    { id: 'fdnr35', label: 'FDNR (Z3=Z5=C)', kinds: ['R', 'R', 'C', 'R', 'C'] },
    { id: 'allr', label: 'Hepsi R', kinds: ['R', 'R', 'R', 'R', 'R'] }
  ];

  function makeGicLabElems(kinds) {
    return kinds.map(k => ({ kind: k, value: k === 'C' ? 10e-9 : 10e3 }));
  }

  const DEFAULTS = {
    gic: { f0: 1000, Q: 5, C: 10e-9, opIdeal: false, gbwHz: 0.8e6, polarity: 'correct' },
    gicLab: { elems: makeGicLabElems(['R', 'C', 'R', 'R', 'R']), opIdeal: false, gbwHz: 1e6, polarity: 'std' },
    fdnr: { fc: 1000, C: 10e-9, withRb: true, opIdeal: false, gbwHz: 0.8e6, polarity: 'correct' },
    ota: { iabc: 150.9e-6, C: 10e-9, Rp3: 314 }
  };

  // LTspice AC summary points for OTA tuning curve (exact from sonuclar.md)
  const OTA_LTSPICE_TABLE = {
    iabcUa: [30.2, 75.5, 150.9, 301.8, 754.6],
    lpFc: [200.2, 499.1, 992.8, 1966.1, 4773.1],
    bpF0: [200.2, 498.5, 990.1, 1956.2, 4720.0]
  };

  const state = {
    activeTab: 'gic',
    gic: { ...DEFAULTS.gic },
    gicLab: {
      elems: DEFAULTS.gicLab.elems.map(e => ({ ...e })),
      opIdeal: DEFAULTS.gicLab.opIdeal,
      gbwHz: DEFAULTS.gicLab.gbwHz,
      polarity: DEFAULTS.gicLab.polarity
    },
    fdnr: { ...DEFAULTS.fdnr },
    ota: { ...DEFAULTS.ota }
  };

  let overlay = null;
  let resizeObs = null;
  let rafId = null;
  let tranTimer = null;
  let qCurveTimer = null;
  let gicLabStabTimer = null;

  // Cached computation results for smooth redraw on resize
  const cache = {
    gic: null,
    gicTran: null,
    gicQKey: '',
    gicQCurve: null,
    gicLab: null,
    gicLabStab: null,
    fdnr: null,
    fdnrTran: null,
    ota: null
  };

  // ---------------------------------------------------------------------------
  // Scoped CSS injection (<style id="afaStyles">)
  // ---------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById('afaStyles')) return;
    const style = document.createElement('style');
    style.id = 'afaStyles';
    style.textContent = `
      .afa-modal {
        max-width: 1240px !important;
        width: 96% !important;
        max-height: 94vh !important;
        display: flex;
        flex-direction: column;
      }
      .afa-header {
        border-bottom: 1px solid var(--border);
        padding: 12px 20px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: var(--bg);
        flex-shrink: 0;
      }
      .afa-title-wrap {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .afa-title {
        margin: 0;
        font-size: 15.5px;
        font-weight: 700;
        color: var(--text-h);
      }
      .afa-subtitle {
        margin: 1px 0 0;
        font-size: 11.5px;
        color: var(--muted);
      }
      .afa-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      .afa-close-btn {
        background: none;
        border: 1px solid transparent;
        border-radius: 6px;
        width: 32px;
        height: 32px;
        font-size: 22px;
        line-height: 1;
        cursor: pointer;
        color: var(--muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .afa-close-btn:hover {
        background: var(--hover);
        color: var(--text-h);
      }
      .afa-body {
        padding: 18px 22px 26px;
        overflow-y: auto;
        overscroll-behavior: contain;
        flex: 1;
        min-height: 0;
        background: var(--panel);
      }
      .afa-tab-pane {
        display: none;
        flex-direction: column;
        gap: 16px;
      }
      .afa-tab-pane.active {
        display: flex;
      }
      .afa-intro-grid {
        display: grid;
        grid-template-columns: 1.15fr 1fr;
        gap: 14px;
      }
      .afa-simple-box {
        background: rgba(61, 90, 254, 0.05);
        border: 1px solid rgba(61, 90, 254, 0.16);
        border-left: 4px solid var(--accent);
        border-radius: 8px;
        padding: 12px 15px;
        font-size: 13px;
        line-height: 1.6;
        color: var(--text);
      }
      .afa-simple-title {
        font-size: 12px;
        font-weight: 700;
        color: var(--accent);
        text-transform: uppercase;
        letter-spacing: 0.4px;
        margin-bottom: 4px;
      }
      .afa-formula-box {
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 12px 15px;
        font-size: 12.5px;
        line-height: 1.7;
        overflow-x: auto;
      }
      .afa-formula-title {
        font-size: 11.5px;
        font-weight: 700;
        color: var(--muted);
        text-transform: uppercase;
        letter-spacing: 0.4px;
        margin-bottom: 5px;
      }
      .afa-two-col {
        display: grid;
        grid-template-columns: 1fr 1.15fr;
        gap: 16px;
        align-items: start;
      }
      .afa-card {
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 14px 16px;
      }
      .afa-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
        flex-wrap: wrap;
      }
      .afa-card-title {
        font-size: 13px;
        font-weight: 700;
        color: var(--text-h);
      }
      .afa-ctrl-row {
        margin-bottom: 11px;
      }
      .afa-ctrl-label {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
        margin-bottom: 4px;
      }
      .afa-mono {
        font-family: var(--font-mono);
      }
      .afa-val {
        font-family: var(--font-mono);
        font-size: 12px;
        font-weight: 700;
        color: var(--accent);
      }
      .afa-slider {
        width: 100%;
        accent-color: var(--accent);
        cursor: pointer;
      }
      .afa-slider:disabled {
        opacity: 0.42;
        cursor: not-allowed;
      }
      .afa-hint {
        font-size: 11px;
        color: var(--muted);
        margin-top: 2px;
      }
      .afa-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 10px;
      }
      .afa-chip {
        padding: 4px 10px;
        font-size: 11.5px;
        font-weight: 600;
        font-family: var(--font-mono);
        border-radius: 999px;
        border: 1px solid var(--border);
        background: var(--panel);
        color: var(--text);
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .afa-chip:hover {
        border-color: var(--accent);
        color: var(--accent);
      }
      .afa-chip.active {
        background: rgba(61, 90, 254, 0.1);
        border-color: var(--accent);
        color: var(--accent);
      }
      .afa-seg-group {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-top: 4px;
      }
      .afa-seg-btn {
        flex: 1 1 auto;
        padding: 5px 9px;
        font-size: 11.5px;
        font-weight: 600;
        border-radius: 6px;
        border: 1px solid var(--border);
        background: var(--panel);
        color: var(--text);
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .afa-seg-btn.active {
        background: var(--accent);
        border-color: var(--accent);
        color: #ffffff;
      }
      .afa-seg-btn.afa-danger-active.active {
        background: var(--danger);
        border-color: var(--danger);
        color: #ffffff;
      }
      .afa-reset-btn {
        padding: 4px 10px;
        font-size: 11.5px;
        font-weight: 600;
        border-radius: 6px;
        border: 1px solid var(--border);
        background: var(--panel);
        color: var(--text);
        cursor: pointer;
      }
      .afa-reset-btn:hover {
        border-color: var(--accent);
        color: var(--accent);
      }
      .afa-design-lines {
        margin-top: 10px;
        padding: 9px 11px;
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 7px;
        font-family: var(--font-mono);
        font-size: 11.5px;
        line-height: 1.65;
        color: var(--text);
      }
      .afa-svg-wrap {
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .afa-svg {
        width: 100%;
        height: auto;
        max-height: 390px;
        display: block;
      }
      .afa-metrics {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
      }
      .afa-metric {
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 10px 12px;
      }
      .afa-metric-label {
        font-size: 11px;
        font-weight: 700;
        color: var(--muted);
        text-transform: uppercase;
        letter-spacing: 0.35px;
      }
      .afa-metric-val {
        font-family: var(--font-mono);
        font-size: 16px;
        font-weight: 700;
        color: var(--text-h);
        margin-top: 3px;
      }
      .afa-metric-sub {
        font-family: var(--font-mono);
        font-size: 11px;
        margin-top: 3px;
      }
      .afa-dev-ok { color: var(--ok); font-weight: 700; }
      .afa-dev-warn { color: #b45309; font-weight: 700; }
      .afa-dev-bad { color: var(--danger); font-weight: 700; }
      .afa-dev-muted { color: var(--muted); }
      .afa-plots-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 14px;
      }
      .afa-plot-card {
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .afa-plot-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .afa-plot-title {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--text-h);
      }
      .afa-canvas {
        width: 100%;
        height: 245px;
        display: block;
      }
      .afa-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        font-family: var(--font-mono);
      }
      .afa-badge-ok {
        background: rgba(47, 158, 110, 0.12);
        color: var(--ok);
        border: 1px solid rgba(47, 158, 110, 0.35);
      }
      .afa-badge-danger {
        background: rgba(235, 87, 87, 0.12);
        color: var(--danger);
        border: 1px solid rgba(235, 87, 87, 0.45);
      }
      .afa-badge-neutral {
        background: var(--panel);
        color: var(--muted);
        border: 1px solid var(--border);
      }
      .afa-warn-banner {
        background: rgba(234, 179, 8, 0.12);
        border: 1px solid rgba(234, 179, 8, 0.42);
        border-left: 4px solid #d97706;
        border-radius: 6px;
        padding: 8px 11px;
        font-size: 12px;
        line-height: 1.5;
        color: #78350f;
      }
      .afa-table-wrap {
        overflow-x: auto;
      }
      .afa-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        margin-top: 6px;
      }
      .afa-table th, .afa-table td {
        border: 1px solid var(--border);
        padding: 6px 9px;
        text-align: right;
        font-family: var(--font-mono);
        white-space: nowrap;
      }
      .afa-table th {
        background: var(--panel);
        font-family: var(--font-sans);
        font-weight: 700;
        color: var(--text-h);
      }
      .afa-table th:first-child, .afa-table td:first-child {
        text-align: left;
        font-family: var(--font-sans);
        font-weight: 600;
      }
      .afa-notes {
        margin-top: 10px;
        padding-left: 18px;
        font-size: 12.5px;
        line-height: 1.6;
        color: var(--text);
      }
      .afa-notes li {
        margin-bottom: 4px;
      }
      .afa-subhead {
        font-size: 12px;
        font-weight: 700;
        color: var(--text-h);
        margin: 10px 0 4px;
      }
      .afa-lab-rows {
        display: flex;
        flex-direction: column;
        gap: 7px;
        margin-bottom: 12px;
      }
      .afa-lab-row {
        display: grid;
        grid-template-columns: 28px 66px 1fr 78px;
        align-items: center;
        gap: 8px;
      }
      .afa-lab-zname {
        font-family: var(--font-mono);
        font-size: 12px;
        font-weight: 700;
        color: var(--text-h);
      }
      .afa-lab-rc {
        display: inline-flex;
        gap: 3px;
      }
      .afa-lab-rc-btn {
        width: 30px;
        padding: 3px 0;
        font-family: var(--font-mono);
        font-size: 11px;
        font-weight: 700;
        border-radius: 5px;
        border: 1px solid var(--border);
        background: var(--panel);
        color: var(--text);
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .afa-lab-rc-btn.active {
        background: var(--accent);
        border-color: var(--accent);
        color: #ffffff;
      }
      .afa-lab-zval {
        font-family: var(--font-mono);
        font-size: 11.5px;
        font-weight: 700;
        color: var(--accent);
        text-align: right;
        white-space: nowrap;
      }
      .afa-lab-stab-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-top: 10px;
      }
      .afa-danger-banner {
        margin-top: 8px;
        background: rgba(235, 87, 87, 0.10);
        border: 1px solid rgba(235, 87, 87, 0.42);
        border-left: 4px solid var(--danger);
        border-radius: 6px;
        padding: 8px 11px;
        font-size: 12px;
        line-height: 1.5;
        color: #991b1b;
      }
      @media (max-width: 900px) {
        .afa-intro-grid,
        .afa-two-col,
        .afa-plots-grid {
          grid-template-columns: 1fr;
        }
        .afa-metrics {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
    `;
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // Static HTML templates for the 3 tabs
  // ---------------------------------------------------------------------------
  function buildGicHtml() {
    return `
      <div class="afa-intro-grid afa-math-static">
        <div class="afa-simple-box">
          <div class="afa-simple-title">Basitçe</div>
          İki op-amp, bir kondansatör ve dirençlerle gerçek bir bobini taklit eden "yapay bobin" (GIC) kuruyoruz; böylece ağır, büyük ve kayıplı sarımlı bobinlere gerek kalmıyor. Bu yapay bobin girişteki kondansatörle paralel rezonansa girip yalnızca hedef frekansı geçiren keskin bir elek gibi çalışıyor. Op-amp'ların hız sınırı nedeniyle yüksek frekanslarda bu eleğin seçiciliği beklenenden fazla keskinleşebiliyor.
        </div>
        <div class="afa-formula-box">
          <div class="afa-formula-title">Temel Formüller</div>
          <div>$Z_{\\text{in}} = \\frac{Z_1 Z_3 Z_5}{Z_2 Z_4} = s C \\frac{R_1 R_3 R_5}{R_4} \\Rightarrow L = C R^2$</div>
          <div style="margin-top:4px;">$H(s) = H_0 \\frac{s/(R_6 C)}{s^2 + s/(R_6 C) + 1/(R^2 C^2)}, \\quad \\omega_0 = \\frac{1}{RC}, \\quad Q = \\frac{R_6}{R}$</div>
        </div>
      </div>

      <div class="afa-two-col">
        <div class="afa-card">
          <div class="afa-card-head">
            <span class="afa-card-title">Parametreler &amp; Op-Amp Ayarları</span>
            <button type="button" class="afa-reset-btn" id="afaGicReset">Nominal tasarıma dön</button>
          </div>

          <div class="afa-chips" id="afaGicPresets">
            <button type="button" class="afa-chip active" data-f0="1000">1 kHz</button>
            <button type="button" class="afa-chip" data-f0="10000">10 kHz</button>
            <button type="button" class="afa-chip" data-f0="30000">30 kHz</button>
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Merkez Frekansı (f0)</span><span class="afa-val" id="afaGicF0Val">1.000 kHz</span></div>
            <input type="range" class="afa-slider" id="afaGicF0" min="0" max="1000" step="1" />
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Kalite Faktörü (Q)</span><span class="afa-val" id="afaGicQVal">5.00</span></div>
            <input type="range" class="afa-slider" id="afaGicQ" min="0" max="1000" step="1" />
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Taban Kapasite (C = C2 = C6)</span><span class="afa-val" id="afaGicCVal">10.00 nF</span></div>
            <input type="range" class="afa-slider" id="afaGicC" min="0" max="1000" step="1" />
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Op-Amp Modeli</span></div>
            <div class="afa-seg-group" id="afaGicOpMode">
              <button type="button" class="afa-seg-btn" data-ideal="1">İdeal</button>
              <button type="button" class="afa-seg-btn active" data-ideal="0">Sonlu GBW</button>
            </div>
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Op-Amp GBW</span><span class="afa-val" id="afaGicGbwVal">0.80 MHz</span></div>
            <input type="range" class="afa-slider" id="afaGicGbw" min="0" max="1000" step="1" />
            <div class="afa-hint">LT1001 ≈ 0.8 MHz (İdeal modelde devre dışı)</div>
          </div>

          <div class="afa-ctrl-row" style="margin-bottom:0;">
            <div class="afa-ctrl-label"><span>Op-Amp Kutup Düzeni</span></div>
            <div class="afa-seg-group" id="afaGicPolarity">
              <button type="button" class="afa-seg-btn active" data-pol="correct">Doğru (A1 +n1/−n3, A2 +n3/−n5)</button>
              <button type="button" class="afa-seg-btn afa-danger-active" data-pol="wrong">Ters</button>
            </div>
          </div>

          <div class="afa-design-lines" id="afaGicDesignLines"></div>
        </div>

        <div class="afa-card">
          <div class="afa-card-head">
            <span class="afa-card-title">Antoniou GIC Bant Geçiren Şeması (Canlı Değerler)</span>
          </div>
          <div class="afa-svg-wrap" id="afaGicSvgWrap"></div>
        </div>
      </div>

      <div class="afa-metrics" id="afaGicMetrics"></div>

      <div class="afa-plots-grid">
        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Bode Genlik Tepkisi</span>
          </div>
          <canvas class="afa-canvas" id="afaGicMagCanvas"></canvas>
        </div>

        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Bode Faz Tepkisi</span>
          </div>
          <canvas class="afa-canvas" id="afaGicPhCanvas"></canvas>
        </div>

        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">GBW Etkisi: Ölçülen Q – f0</span>
          </div>
          <canvas class="afa-canvas" id="afaGicQCanvas"></canvas>
        </div>

        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Geçici Rejim (0.1 V Darbe Yanıtı)</span>
            <span class="afa-badge afa-badge-ok" id="afaGicTranBadge">Kararlı</span>
          </div>
          <div class="afa-warn-banner" id="afaGicIdealWrongNote" style="display:none;">
            İdeal op-amp modelinde kutup ters çevrilse de sonuç değişmez — kararsızlığı görmek için <strong>Sonlu GBW</strong> seçin. Projedeki kritik bulgu buydu: ideal AC analizi kararsızlığı göstermez, LT1001 transient kontrolü şart.
          </div>
          <canvas class="afa-canvas" id="afaGicTranCanvas"></canvas>
        </div>
      </div>

      <div class="afa-card afa-math-static">
        <div class="afa-card-title">LTspice 26 Ölçüm Özeti — Uygulama 1 ($f_0 = 1\\text{ kHz},\\; Q = 5,\\; H_0 = 2$)</div>
        <div class="afa-subhead">(a) Nominal Tasarım Karşılaştırması (1 kHz)</div>
        <div class="afa-table-wrap">
          <table class="afa-table">
            <thead>
              <tr>
                <th>Durum</th>
                <th>f0 (Hz)</th>
                <th>f0 Sapma (%)</th>
                <th>Tepe Kazancı (dB)</th>
                <th>−3 dB BW (Hz)</th>
                <th>Q = f0/BW</th>
                <th>Q Sapma (%)</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Teori (R = 15.915 kΩ, R6 = 79.577 kΩ)</td><td>1000.03</td><td>—</td><td>6.021</td><td>200.00</td><td>5.000</td><td>—</td></tr>
              <tr><td>LTspice (ideal op-amp)</td><td>1000.03</td><td>-0.000%</td><td>6.021</td><td>200.00</td><td>5.000</td><td>-0.000%</td></tr>
              <tr><td>LTspice (LT1001, ±15 V)</td><td>999.97</td><td>-0.006%</td><td>6.348</td><td>192.59</td><td>5.192</td><td>+3.841%</td></tr>
            </tbody>
          </table>
        </div>

        <div class="afa-subhead">(b) GBW Etkisi (LT1001, GBW ≈ 0.8 MHz, C = 10 nF, Q_nom = 5)</div>
        <div class="afa-table-wrap">
          <table class="afa-table">
            <thead>
              <tr>
                <th>f0,nom</th>
                <th>Ölçülen f0 (Hz)</th>
                <th>f0 Sapma (%)</th>
                <th>Tepe Kazancı (dB)</th>
                <th>BW (Hz)</th>
                <th>Ölçülen Q</th>
                <th>Q Sapma (%)</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>1 kHz</td><td>1000.0</td><td>-0.00%</td><td>6.35</td><td>192.6</td><td>5.19</td><td>+3.84%</td></tr>
              <tr><td>10 kHz</td><td>9992.1</td><td>-0.08%</td><td>10.06</td><td>1254.0</td><td>7.97</td><td>+59.36%</td></tr>
              <tr><td>30 kHz</td><td>29777.5</td><td>-0.74%</td><td>21.69</td><td>983.7</td><td>30.27</td><td>+505.43%</td></tr>
            </tbody>
          </table>
        </div>

        <ul class="afa-notes">
          <li><strong>Geçici rejim kanıtı (c):</strong> 1 kHz LT1001 devresinde 0.1 V darbe (t = 1 ms, genişlik 0.2 ms, 0–30 ms) için tepe çıkış |V(n4)|_max = 35.50 mV; 20–30 ms aralığında max |V(n4)| = 0.0005 mV (&lt; 1 mV ölçütü → <strong>GEÇTİ</strong>).</li>
          <li><strong>Ne görüyorum?</strong> Antoniou GIC'te f0 değeri GBW'ye karşı çok dayanıklıdır (30 kHz'de bile −0.74% sapma), ancak sonlu GBW'nin faz gecikmesi eşdeğer bobinde negatif kayıp yaratarak Q'yu hızla büyütür (+505% @ 30 kHz).</li>
          <li><strong>Kararlılık sınırı:</strong> Bu paneldeki tek kutuplu op-amp modeli (GBW = 0.8 MHz, Q = 5) ile devre ≈30 kHz civarında kararsızlaşır; "GBW Etkisi" grafiğinde kırmızı bölge. LTspice'ın 30 kHz noktası (Q = 30.27) bu sınırın hemen kıyısındadır: yalnız AC analizi kararlılığı kanıtlamaz, o noktada transient kontrolü şarttır.</li>
        </ul>
      </div>

      <div class="afa-card" id="afaGicLabCard">
        <div class="afa-card-head">
          <span class="afa-card-title">Eleman Seçimi Laboratuvarı</span>
        </div>

        <div class="afa-simple-box" style="margin-bottom:12px;">
          <div class="afa-simple-title">Basitçe</div>
          Antoniou GIC'te hangi Z elemanının kondansatör (C), hangisinin direnç (R) seçildiği giriş empedansındaki s'nin kuvvetini doğrudan değiştirir. Aynı devre yalnızca eleman seçimiyle bobin, FDNR, kondansatör, direnç ya da daha yüksek dereceli bir empedansa dönüşebilir; ancak hangi op-amp kutup düzeninin kararlı olduğu da bu seçime bağlıdır.
        </div>

        <div class="afa-chips" id="afaGicLabPresets">
          ${GIC_LAB_PRESETS.map((p, idx) => `<button type="button" class="afa-chip${idx === 0 ? ' active' : ''}" data-preset="${p.id}">${p.label}</button>`).join('')}
        </div>

        <div class="afa-two-col" style="margin-bottom:14px;">
          <div>
            <div class="afa-lab-rows" id="afaGicLabElems">
              ${[0, 1, 2, 3, 4].map(i => `
                <div class="afa-lab-row" data-zidx="${i}">
                  <span class="afa-lab-zname">Z${i + 1}</span>
                  <div class="afa-lab-rc">
                    <button type="button" class="afa-lab-rc-btn" data-idx="${i}" data-kind="R">R</button>
                    <button type="button" class="afa-lab-rc-btn" data-idx="${i}" data-kind="C">C</button>
                  </div>
                  <input type="range" class="afa-slider" id="afaGicLabSlider${i}" data-idx="${i}" min="0" max="1000" step="1" />
                  <span class="afa-lab-zval" id="afaGicLabVal${i}">10.00 kΩ</span>
                </div>
              `).join('')}
            </div>

            <div class="afa-ctrl-row">
              <div class="afa-ctrl-label"><span>Op-Amp Modeli</span></div>
              <div class="afa-seg-group" id="afaGicLabOpMode">
                <button type="button" class="afa-seg-btn" data-ideal="1">İdeal</button>
                <button type="button" class="afa-seg-btn active" data-ideal="0">Sonlu GBW</button>
              </div>
            </div>

            <div class="afa-ctrl-row">
              <div class="afa-ctrl-label"><span>Op-Amp GBW</span><span class="afa-val" id="afaGicLabGbwVal">1.00 MHz</span></div>
              <input type="range" class="afa-slider" id="afaGicLabGbw" min="0" max="1000" step="1" />
              <div class="afa-hint">A0 = 10⁶ (İdeal modelde devre dışı; kararlılık testi her zaman sonlu GBW ile yapılır)</div>
            </div>

            <div class="afa-ctrl-row" style="margin-bottom:0;">
              <div class="afa-ctrl-label"><span>Op-Amp Kutup Düzeni</span></div>
              <div class="afa-seg-group" id="afaGicLabPolarity">
                <button type="button" class="afa-seg-btn active" data-pol="std">Standart (A1: +n1/−n3)</button>
                <button type="button" class="afa-seg-btn afa-danger-active" data-pol="swap">Ters</button>
              </div>
            </div>

            <div class="afa-design-lines" id="afaGicLabResult"></div>

            <div class="afa-lab-stab-row" id="afaGicLabStabRow">
              <span class="afa-badge afa-badge-ok" id="afaGicLabStabStd">Standart: hesaplanıyor…</span>
              <span class="afa-badge afa-badge-danger" id="afaGicLabStabSwap">Ters: hesaplanıyor…</span>
              <span class="afa-hint" id="afaGicLabStabNote" style="margin-top:0;"></span>
            </div>
            <div class="afa-hint" id="afaGicLabStabUndefinedNote" style="display:none; margin-top:6px;">
              Bu tür için basit bir R/C sürücüyle sönümlü test devresi kurulamıyor; kararlılık gösterilmiyor.
            </div>
            <div class="afa-danger-banner" id="afaGicLabUnstableWarn" style="display:none;"></div>
          </div>

          <div class="afa-svg-wrap" id="afaGicLabSvgWrap"></div>
        </div>

        <div class="afa-plots-grid">
          <div class="afa-plot-card">
            <div class="afa-plot-head">
              <span class="afa-plot-title">Giriş Empedansı Genliği |Z_in|</span>
            </div>
            <canvas class="afa-canvas" id="afaGicLabMagCanvas"></canvas>
          </div>
          <div class="afa-plot-card">
            <div class="afa-plot-head">
              <span class="afa-plot-title">Giriş Empedansı Fazı ∠Z_in</span>
            </div>
            <canvas class="afa-canvas" id="afaGicLabPhCanvas"></canvas>
          </div>
        </div>
      </div>
    `;
  }

  function buildFdnrHtml() {
    return `
      <div class="afa-intro-grid afa-math-static">
        <div class="afa-simple-box">
          <div class="afa-simple-title">Basitçe</div>
          Hiç bobin kullanmadan bobinli bir merdiven filtresini kurmak için tüm elemanları bir kademe kaydırıyoruz: dirençler kondansatör, bobinler sıradan direnç, kondansatörler ise "süper kondansatör" (FDNR) oluyor. Giriş ve çıkış kondansatörleri doğru akımda açık devre olduğundan, op-amp girişlerine kararlı bir doğru akım yolu açmak için yüksek değerli kutuplama dirençleri ekleniyor.
        </div>
        <div class="afa-formula-box">
          <div class="afa-formula-title">Temel Formüller (Bruton Dönüşümü, $1/s$ Ölçekleme)</div>
          <div>$R \\to C, \\quad L \\to R, \\quad C \\to \\text{FDNR}\\;\\left(Z = \\frac{1}{s^2 D}\\right)$</div>
          <div style="margin-top:4px;">$D = \\frac{C_1 C_3 R_2 R_4}{R_5} = 2 C^2 R, \\quad R = \\frac{1}{2\\pi f_c C}, \\quad \\text{DC Kazanç} = -6.02\\text{ dB}$</div>
        </div>
      </div>

      <div class="afa-two-col">
        <div class="afa-card">
          <div class="afa-card-head">
            <span class="afa-card-title">Parametreler &amp; Op-Amp Ayarları</span>
            <button type="button" class="afa-reset-btn" id="afaFdnrReset">Nominal tasarıma dön</button>
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Kesim Frekansı (fc)</span><span class="afa-val" id="afaFdnrFcVal">1.000 kHz</span></div>
            <input type="range" class="afa-slider" id="afaFdnrFc" min="0" max="1000" step="1" />
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Taban Kapasite (C)</span><span class="afa-val" id="afaFdnrCVal">10.00 nF</span></div>
            <input type="range" class="afa-slider" id="afaFdnrC" min="0" max="1000" step="1" />
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Rb Kutuplama Dirençleri (DC Yol)</span></div>
            <div class="afa-seg-group" id="afaFdnrRb">
              <button type="button" class="afa-seg-btn active" data-rb="1">Var (1 MΩ)</button>
              <button type="button" class="afa-seg-btn" data-rb="0">Yok</button>
            </div>
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Op-Amp Modeli</span></div>
            <div class="afa-seg-group" id="afaFdnrOpMode">
              <button type="button" class="afa-seg-btn" data-ideal="1">İdeal</button>
              <button type="button" class="afa-seg-btn active" data-ideal="0">Sonlu GBW</button>
            </div>
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Op-Amp GBW</span><span class="afa-val" id="afaFdnrGbwVal">0.80 MHz</span></div>
            <input type="range" class="afa-slider" id="afaFdnrGbw" min="0" max="1000" step="1" />
            <div class="afa-hint">LT1001 ≈ 0.8 MHz (İdeal modelde devre dışı)</div>
          </div>

          <div class="afa-ctrl-row" style="margin-bottom:0;">
            <div class="afa-ctrl-label"><span>Op-Amp Kutup Düzeni</span></div>
            <div class="afa-seg-group" id="afaFdnrPolarity">
              <button type="button" class="afa-seg-btn active" data-pol="correct">Doğru (B1 +f3/−f1, B2 +f5/−f3)</button>
              <button type="button" class="afa-seg-btn afa-danger-active" data-pol="wrong">Ters (bobin düzeni)</button>
            </div>
          </div>

          <div class="afa-design-lines" id="afaFdnrDesignLines"></div>
        </div>

        <div class="afa-card">
          <div class="afa-card-head">
            <span class="afa-card-title">3. Derece Butterworth FDNR Şeması (Canlı Değerler)</span>
          </div>
          <div class="afa-svg-wrap" id="afaFdnrSvgWrap"></div>
        </div>
      </div>

      <div class="afa-metrics" id="afaFdnrMetrics"></div>

      <div class="afa-plots-grid">
        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Bode Genlik Tepkisi</span>
          </div>
          <canvas class="afa-canvas" id="afaFdnrMagCanvas"></canvas>
        </div>

        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Bode Faz Tepkisi</span>
          </div>
          <canvas class="afa-canvas" id="afaFdnrPhCanvas"></canvas>
        </div>

        <div class="afa-plot-card" style="grid-column: 1 / -1;">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Geçici Rejim (0.1 V Basamak Yanıtı)</span>
            <span class="afa-badge afa-badge-ok" id="afaFdnrTranBadge">Kararlı</span>
          </div>
          <div class="afa-warn-banner" id="afaFdnrIdealWrongNote" style="display:none;">
            İdeal op-amp modelinde kutup ters çevrilse de sonuç değişmez — kararsızlığı görmek için <strong>Sonlu GBW</strong> seçin. Projedeki kritik bulgu buydu: ideal AC analizi kararsızlığı göstermez, LT1001 transient kontrolü şart.
          </div>
          <div class="afa-warn-banner" id="afaFdnrWrongPhysNote" style="display:none;">
            Projede bu düzen LT1001 ile ≈4.7 kHz'de raya varan salınım verdi; burada doğrusal model kullanıldığı için salınım şekli değil, raya gidiş gösterilir.
          </div>
          <canvas class="afa-canvas" id="afaFdnrTranCanvas"></canvas>
        </div>
      </div>

      <div class="afa-card afa-math-static">
        <div class="afa-card-title">LTspice 26 Ölçüm Özeti — Uygulama 2 (3. Derece Butterworth FDNR, $f_c = 1\\text{ kHz}$)</div>
        <div class="afa-table-wrap">
          <table class="afa-table">
            <thead>
              <tr>
                <th>Durum</th>
                <th>DC Kazancı (10 Hz, dB)</th>
                <th>−3 dB Frekansı fc (Hz)</th>
                <th>fc Sapma (%)</th>
                <th>2 kHz Zayıflatma (dB)</th>
                <th>5 kHz Zayıflatma (dB)</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Teori (ideal Butterworth)</td><td>-6.021</td><td>1000.00</td><td>—</td><td>-18.13</td><td>-41.94</td></tr>
              <tr><td>Teori (Rb dahil)</td><td>-6.118</td><td>1002.23</td><td>+0.223%</td><td>-18.09</td><td>-41.85</td></tr>
              <tr><td>LTspice (ideal op-amp)</td><td>-6.118</td><td>1002.23</td><td>+0.223%</td><td>-18.09</td><td>-41.85</td></tr>
              <tr><td>LTspice (LT1001, ±15 V)</td><td>-6.118</td><td>1005.89</td><td>+0.589%</td><td>-18.16</td><td>-42.38</td></tr>
            </tbody>
          </table>
        </div>
        <ul class="afa-notes">
          <li><strong>Doğrulama &amp; Geçici rejim:</strong> İdeal op-amp LTspice eğrisi ile "Teori (Rb dahil)" en büyük farkı 0.0001 dB (&lt; 0.1 dB → <strong>GEÇTİ</strong>). LT1001 0.1 V basamak (t = 1 ms, 0–30 ms) için 20–30 ms ortalama çıkış 49.292 mV (beklenen ≈50 mV), tepeden tepeye dalgalanma 0.08 mV, tepe 54.21 mV → <strong>GEÇTİ</strong>.</li>
          <li><strong>Ne görüyorum?</strong> Çift sonlandırmalı merdiven yapısı DC'de −6.02 dB kazanç verir (Rb dirençleriyle −6.12 dB). FDNR'de Z1 ve Z3 kondansatör seçildiği için kararlı kutup düzeni GIC bobininin tam tersidir; aksi durumda LT1001 ≈4.7 kHz'de salınıma girer.</li>
        </ul>
      </div>
    `;
  }

  function buildOtaHtml() {
    return `
      <div class="afa-intro-grid afa-math-static">
        <div class="afa-simple-box">
          <div class="afa-simple-title">Basitçe</div>
          OTA-C filtresi elektronik bir "düğmeli musluk" gibi çalışır: kontrol akımını açıp kıstıkça OTA bloklarının iletkenliği değişir ve filtrenin merkez frekansı hiçbir direnç ya da kondansatör değiştirmeden akımla doğru orantılı olarak kayar. Girişteki direnç bölücüler ise sinyali küçülterek OTA'nın dar doğrusal giriş aralığında kalmasını sağlar.
        </div>
        <div class="afa-formula-box">
          <div class="afa-formula-title">Temel Formüller (LM13700, 3 OTA Biquad)</div>
          <div>$g_m = \\frac{I_{ABC}}{2 V_T}, \\quad \\omega_0 = \\frac{k\\,g_m}{C}, \\quad Q = \\frac{k}{k_3}$</div>
          <div style="margin-top:4px;">$H_{LP}(s) = \\frac{\\omega_0^2}{s^2 + s\\,\\omega_0/Q + \\omega_0^2}, \\quad H_{BP}(s) = \\frac{s\\,\\omega_0}{s^2 + s\\,\\omega_0/Q + \\omega_0^2}$</div>
        </div>
      </div>

      <div class="afa-two-col">
        <div class="afa-card">
          <div class="afa-card-head">
            <span class="afa-card-title">Kontrol Akımı &amp; Devre Parametreleri</span>
            <button type="button" class="afa-reset-btn" id="afaOtaReset">Nominal tasarıma dön</button>
          </div>

          <div class="afa-chips" id="afaOtaPresets">
            <button type="button" class="afa-chip" data-iabc="30.2e-6">30.2 µA</button>
            <button type="button" class="afa-chip" data-iabc="75.5e-6">75.5 µA</button>
            <button type="button" class="afa-chip active" data-iabc="150.9e-6">150.9 µA</button>
            <button type="button" class="afa-chip" data-iabc="301.8e-6">301.8 µA</button>
            <button type="button" class="afa-chip" data-iabc="754.6e-6">754.6 µA</button>
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Kontrol Akımı (I_ABC)</span><span class="afa-val" id="afaOtaIabcVal">150.9 µA</span></div>
            <input type="range" class="afa-slider" id="afaOtaIabc" min="0" max="1000" step="1" />
          </div>

          <div class="afa-ctrl-row">
            <div class="afa-ctrl-label"><span>Entegratör Kapasitesi (C = C1 = C2)</span><span class="afa-val" id="afaOtaCVal">10.00 nF</span></div>
            <input type="range" class="afa-slider" id="afaOtaC" min="0" max="1000" step="1" />
          </div>

          <div class="afa-ctrl-row" style="margin-bottom:0;">
            <div class="afa-ctrl-label"><span>Sönümleme Bölücü Direnci (Rp3 — Q Ayarı)</span><span class="afa-val" id="afaOtaRp3Val">314.0 Ω</span></div>
            <input type="range" class="afa-slider" id="afaOtaRp3" min="0" max="1000" step="1" />
            <div class="afa-hint">Nominal 314 Ω → Butterworth Q = 0.7071</div>
          </div>

          <div class="afa-design-lines" id="afaOtaDesignLines"></div>
        </div>

        <div class="afa-card">
          <div class="afa-card-head">
            <span class="afa-card-title">İki Entegratörlü OTA-C Biquad Şeması (Canlı Değerler)</span>
          </div>
          <div class="afa-svg-wrap" id="afaOtaSvgWrap"></div>
        </div>
      </div>

      <div class="afa-metrics" id="afaOtaMetrics"></div>

      <div class="afa-plots-grid">
        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Bode Genlik (LP &amp; BP, 20 Hz – 50 kHz)</span>
          </div>
          <canvas class="afa-canvas" id="afaOtaMagCanvas"></canvas>
        </div>

        <div class="afa-plot-card">
          <div class="afa-plot-head">
            <span class="afa-plot-title">Ayar Doğrusu: f0 – I_ABC (Log-Log)</span>
          </div>
          <canvas class="afa-canvas" id="afaOtaTuneCanvas"></canvas>
          <div class="afa-hint" style="margin-top:2px;">Yüksek akımda sapma (−4.55% @ 754.6 µA) → LM13700 makro modelinin parazitik etkileri.</div>
        </div>
      </div>

      <div class="afa-card afa-math-static">
        <div class="afa-card-title">LTspice 26 Ölçüm Özeti — Uygulama 3 (LM13700, $k=0.021526,\\; k_3=0.030444,\\; Q_{\\text{teori}}=0.7071$)</div>
        <div class="afa-subhead">AC Ölçüm Özeti</div>
        <div class="afa-table-wrap">
          <table class="afa-table">
            <thead>
              <tr>
                <th>I_ABC (µA)</th>
                <th>Teori f0 (Hz)</th>
                <th>LP DC (dB)</th>
                <th>LP f−3dB (Hz)</th>
                <th>LP fc Sapma (%)</th>
                <th>BP f0 (Hz)</th>
                <th>BP f0 Sapma (%)</th>
                <th>BP Tepe (dB)</th>
                <th>BP Q</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>30.2</td><td>200.1</td><td>-0.03</td><td>200.2</td><td>+0.02%</td><td>200.2</td><td>+0.03%</td><td>-3.05</td><td>0.707</td></tr>
              <tr><td>75.5</td><td>500.3</td><td>-0.02</td><td>499.1</td><td>-0.23%</td><td>498.5</td><td>-0.37%</td><td>-3.03</td><td>0.708</td></tr>
              <tr><td>150.9</td><td>1000.0</td><td>-0.02</td><td>992.8</td><td>-0.71%</td><td>990.1</td><td>-0.98%</td><td>-3.02</td><td>0.709</td></tr>
              <tr><td>301.8</td><td>2000.0</td><td>-0.02</td><td>1966.1</td><td>-1.70%</td><td>1956.2</td><td>-2.19%</td><td>-3.00</td><td>0.711</td></tr>
              <tr><td>754.6</td><td>5000.6</td><td>-0.02</td><td>4773.1</td><td>-4.55%</td><td>4720.0</td><td>-5.61%</td><td>-2.94</td><td>0.715</td></tr>
            </tbody>
          </table>
        </div>

        <div class="afa-subhead">DC Çalışma Noktası (Darlington Tampon Çıkış Kayması)</div>
        <div class="afa-table-wrap">
          <table class="afa-table" style="max-width:440px;">
            <thead>
              <tr>
                <th>I_ABC (µA)</th>
                <th>V1b,DC (mV)</th>
                <th>V2b,DC (mV)</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>30.2</td><td>-19.28</td><td>+74.85</td></tr>
              <tr><td>75.5</td><td>-24.76</td><td>+88.17</td></tr>
              <tr><td>150.9</td><td>-26.87</td><td>+93.36</td></tr>
              <tr><td>301.8</td><td>-28.33</td><td>+96.92</td></tr>
              <tr><td>754.6</td><td>-29.97</td><td>+100.13</td></tr>
            </tbody>
          </table>
        </div>

        <ul class="afa-notes">
          <li><strong>Ne görüyorum?</strong> I_ABC akımı 25 kat artırıldığında (30.2 → 754.6 µA) f0 neredeyse doğrusal biçimde 200 Hz'den ~4.77 kHz'e kayarken Q değeri sabit (0.707–0.715) kalır.</li>
          <li><strong>Yüksek akım kayması:</strong> 754.6 µA adımında −4.55% (LP) / −5.61% (BP) frekans düşüşü, LM13700 makro modelindeki dahili direnç ve parazitik kapasitelerden kaynaklanır; ayrıca Darlington tamponları çıkışta ~20–100 mV DC ofset üretir.</li>
        </ul>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // DOM creation & wiring
  // ---------------------------------------------------------------------------
  function init() {
    if (document.getElementById('afaModalOverlay')) {
      overlay = document.getElementById('afaModalOverlay');
      return;
    }
    injectStyles();

    overlay = document.createElement('div');
    overlay.id = 'afaModalOverlay';
    overlay.className = 'modal-overlay';
    overlay.style.display = 'none';

    overlay.innerHTML = `
      <div class="modal-container afa-modal" role="dialog" aria-modal="true" aria-label="Aktif Filtre Projesi">
        <div class="afa-header">
          <div class="afa-title-wrap">
            <span style="font-size:21px;">🔬</span>
            <div>
              <h3 class="afa-title">Aktif Filtre Projesi — İnteraktif İnceleme</h3>
              <p class="afa-subtitle">Antoniou GIC, Bruton FDNR ve LM13700 OTA-C (Canlı MNA Çözücü + LTspice 26 Referansı)</p>
            </div>
          </div>
          <div class="afa-tabs" id="afaTabBar">
            <button type="button" class="type-detail-tab-btn active" data-afa-tab="gic">🌀 GIC Bant Geçiren</button>
            <button type="button" class="type-detail-tab-btn" data-afa-tab="fdnr">🧲 FDNR Alçak Geçiren</button>
            <button type="button" class="type-detail-tab-btn" data-afa-tab="ota">🎚️ OTA-C Biquad</button>
          </div>
          <button type="button" class="afa-close-btn" id="afaCloseBtn" title="Kapat (Esc)">&times;</button>
        </div>
        <div class="afa-body" id="afaModalBody">
          <div class="afa-tab-pane active" id="afaPaneGic">${buildGicHtml()}</div>
          <div class="afa-tab-pane" id="afaPaneFdnr">${buildFdnrHtml()}</div>
          <div class="afa-tab-pane" id="afaPaneOta">${buildOtaHtml()}</div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    // Close handlers
    overlay.querySelector('#afaCloseBtn').addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay && overlay.style.display !== 'none') {
        close();
      }
    });

    // Tab switching
    overlay.querySelectorAll('[data-afa-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-afa-tab')));
    });

    bindGicControls();
    bindGicLabControls();
    bindFdnrControls();
    bindOtaControls();

    // Responsive canvas redraws
    const bodyEl = overlay.querySelector('#afaModalBody');
    if (typeof ResizeObserver !== 'undefined' && bodyEl) {
      resizeObs = new ResizeObserver(() => {
        if (overlay && overlay.style.display !== 'none') redrawActiveCanvases();
      });
      resizeObs.observe(bodyEl);
    }
    window.addEventListener('resize', () => {
      if (overlay && overlay.style.display !== 'none') redrawActiveCanvases();
    });
  }

  function renderStaticMath() {
    if (!overlay || !window.renderMathInElement) return;
    overlay.querySelectorAll('.afa-math-static').forEach(el => {
      if (el.getAttribute('data-math-done') === '1') return;
      try {
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false }
          ],
          throwOnError: false
        });
        el.setAttribute('data-math-done', '1');
      } catch (_) {
        // Ignore KaTeX errors gracefully
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Control bindings & sync helpers
  // ---------------------------------------------------------------------------
  function scheduleUpdate(tab, opts = {}) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = null;
      if (tab === 'gic') updateGic(opts);
      else if (tab === 'gicLab') updateGicLab(opts);
      else if (tab === 'fdnr') updateFdnr(opts);
      else if (tab === 'ota') updateOta();
    });
  }

  function syncGicInputs() {
    const s = state.gic;
    overlay.querySelector('#afaGicF0').value = valToSlider(s.f0, 100, 50000);
    overlay.querySelector('#afaGicQ').value = valToSlider(s.Q, 1, 20);
    overlay.querySelector('#afaGicC').value = valToSlider(s.C, 1e-9, 100e-9);
    const gbwEl = overlay.querySelector('#afaGicGbw');
    gbwEl.value = valToSlider(s.gbwHz, 100e3, 10e6);
    gbwEl.disabled = s.opIdeal;

    overlay.querySelectorAll('#afaGicOpMode .afa-seg-btn').forEach(b => {
      b.classList.toggle('active', (b.getAttribute('data-ideal') === '1') === s.opIdeal);
    });
    overlay.querySelectorAll('#afaGicPolarity .afa-seg-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-pol') === s.polarity);
    });
    overlay.querySelectorAll('#afaGicPresets .afa-chip').forEach(ch => {
      const pf0 = Number(ch.getAttribute('data-f0'));
      const isMatch = nearRel(s.f0, pf0, 0.01) && nearRel(s.Q, 5, 0.01) && nearRel(s.C, 10e-9, 0.01) && !s.opIdeal && nearRel(s.gbwHz, 0.8e6, 0.02) && s.polarity === 'correct';
      ch.classList.toggle('active', isMatch);
    });
  }

  function bindGicControls() {
    overlay.querySelector('#afaGicF0').addEventListener('input', (e) => {
      state.gic.f0 = sliderToVal(e.target.value, 100, 50000);
      syncGicPresetHighlight();
      scheduleUpdate('gic', { debounceTran: true, qCurve: false });
    });
    overlay.querySelector('#afaGicQ').addEventListener('input', (e) => {
      state.gic.Q = sliderToVal(e.target.value, 1, 20);
      syncGicPresetHighlight();
      scheduleUpdate('gic', { debounceTran: true, debounceQ: true });
    });
    overlay.querySelector('#afaGicC').addEventListener('input', (e) => {
      state.gic.C = sliderToVal(e.target.value, 1e-9, 100e-9);
      syncGicPresetHighlight();
      scheduleUpdate('gic', { debounceTran: true, debounceQ: true });
    });
    overlay.querySelector('#afaGicGbw').addEventListener('input', (e) => {
      state.gic.gbwHz = sliderToVal(e.target.value, 100e3, 10e6);
      syncGicPresetHighlight();
      scheduleUpdate('gic', { debounceTran: true, debounceQ: true });
    });
    overlay.querySelectorAll('#afaGicOpMode .afa-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.gic.opIdeal = btn.getAttribute('data-ideal') === '1';
        syncGicInputs();
        updateGic({ immediateTran: true, immediateQ: true });
      });
    });
    overlay.querySelectorAll('#afaGicPolarity .afa-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.gic.polarity = btn.getAttribute('data-pol');
        syncGicInputs();
        updateGic({ immediateTran: true, qCurve: false });
      });
    });
    overlay.querySelectorAll('#afaGicPresets .afa-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        state.gic = { ...DEFAULTS.gic, f0: Number(chip.getAttribute('data-f0')) };
        syncGicInputs();
        updateGic({ immediateTran: true, immediateQ: true });
      });
    });
    overlay.querySelector('#afaGicReset').addEventListener('click', () => {
      state.gic = { ...DEFAULTS.gic };
      syncGicInputs();
      updateGic({ immediateTran: true, immediateQ: true });
    });
  }

  function syncGicPresetHighlight() {
    const s = state.gic;
    overlay.querySelectorAll('#afaGicPresets .afa-chip').forEach(ch => {
      const pf0 = Number(ch.getAttribute('data-f0'));
      const isMatch = nearRel(s.f0, pf0, 0.01) && nearRel(s.Q, 5, 0.01) && nearRel(s.C, 10e-9, 0.01) && !s.opIdeal && nearRel(s.gbwHz, 0.8e6, 0.02) && s.polarity === 'correct';
      ch.classList.toggle('active', isMatch);
    });
  }

  function gicLabRange(kind) {
    return kind === 'C' ? [100e-12, 10e-6] : [100, 1e6];
  }

  function syncGicLabPresetHighlight() {
    const s = state.gicLab;
    overlay.querySelectorAll('#afaGicLabPresets .afa-chip').forEach(ch => {
      const preset = GIC_LAB_PRESETS.find(p => p.id === ch.getAttribute('data-preset'));
      const match = preset && preset.kinds.every((k, i) => {
        const el = s.elems[i];
        const defVal = k === 'C' ? 10e-9 : 10e3;
        return el.kind === k && nearRel(el.value, defVal, 0.02);
      });
      ch.classList.toggle('active', !!match);
    });
  }

  function syncGicLabInputs() {
    const s = state.gicLab;
    s.elems.forEach((el, i) => {
      const [lo, hi] = gicLabRange(el.kind);
      const sl = overlay.querySelector('#afaGicLabSlider' + i);
      if (sl) sl.value = valToSlider(el.value, lo, hi);
      overlay.querySelectorAll(`#afaGicLabElems .afa-lab-rc-btn[data-idx="${i}"]`).forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-kind') === el.kind);
      });
    });
    const gbwEl = overlay.querySelector('#afaGicLabGbw');
    if (gbwEl) {
      gbwEl.value = valToSlider(s.gbwHz, 100e3, 10e6);
      gbwEl.disabled = s.opIdeal;
    }
    overlay.querySelectorAll('#afaGicLabOpMode .afa-seg-btn').forEach(b => {
      b.classList.toggle('active', (b.getAttribute('data-ideal') === '1') === s.opIdeal);
    });
    overlay.querySelectorAll('#afaGicLabPolarity .afa-seg-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-pol') === s.polarity);
    });
    syncGicLabPresetHighlight();
  }

  function bindGicLabControls() {
    overlay.querySelectorAll('#afaGicLabPresets .afa-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const preset = GIC_LAB_PRESETS.find(p => p.id === chip.getAttribute('data-preset'));
        if (!preset) return;
        state.gicLab.elems = makeGicLabElems(preset.kinds);
        syncGicLabInputs();
        updateGicLab({ immediateStab: true });
      });
    });

    overlay.querySelectorAll('#afaGicLabElems .afa-lab-rc-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-idx'));
        const kind = btn.getAttribute('data-kind');
        if (state.gicLab.elems[idx].kind === kind) return;
        state.gicLab.elems[idx] = { kind, value: kind === 'C' ? 10e-9 : 10e3 };
        syncGicLabInputs();
        updateGicLab({ immediateStab: true });
      });
    });

    for (let i = 0; i < 5; i++) {
      const sl = overlay.querySelector('#afaGicLabSlider' + i);
      if (!sl) continue;
      sl.addEventListener('input', (e) => {
        const el = state.gicLab.elems[i];
        const [lo, hi] = gicLabRange(el.kind);
        el.value = sliderToVal(e.target.value, lo, hi);
        syncGicLabPresetHighlight();
        scheduleUpdate('gicLab', { debounceStab: true });
      });
    }

    overlay.querySelectorAll('#afaGicLabOpMode .afa-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.gicLab.opIdeal = btn.getAttribute('data-ideal') === '1';
        syncGicLabInputs();
        updateGicLab({ immediateStab: true });
      });
    });

    overlay.querySelector('#afaGicLabGbw').addEventListener('input', (e) => {
      state.gicLab.gbwHz = sliderToVal(e.target.value, 100e3, 10e6);
      scheduleUpdate('gicLab', { debounceStab: true });
    });

    overlay.querySelectorAll('#afaGicLabPolarity .afa-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.gicLab.polarity = btn.getAttribute('data-pol');
        syncGicLabInputs();
        updateGicLab({ immediateStab: false, reuseStab: true });
      });
    });
  }

  function syncFdnrInputs() {
    const s = state.fdnr;
    overlay.querySelector('#afaFdnrFc').value = valToSlider(s.fc, 100, 20000);
    overlay.querySelector('#afaFdnrC').value = valToSlider(s.C, 1e-9, 100e-9);
    const gbwEl = overlay.querySelector('#afaFdnrGbw');
    gbwEl.value = valToSlider(s.gbwHz, 100e3, 10e6);
    gbwEl.disabled = s.opIdeal;

    overlay.querySelectorAll('#afaFdnrRb .afa-seg-btn').forEach(b => {
      b.classList.toggle('active', (b.getAttribute('data-rb') === '1') === s.withRb);
    });
    overlay.querySelectorAll('#afaFdnrOpMode .afa-seg-btn').forEach(b => {
      b.classList.toggle('active', (b.getAttribute('data-ideal') === '1') === s.opIdeal);
    });
    overlay.querySelectorAll('#afaFdnrPolarity .afa-seg-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-pol') === s.polarity);
    });
  }

  function bindFdnrControls() {
    overlay.querySelector('#afaFdnrFc').addEventListener('input', (e) => {
      state.fdnr.fc = sliderToVal(e.target.value, 100, 20000);
      scheduleUpdate('fdnr', { debounceTran: true });
    });
    overlay.querySelector('#afaFdnrC').addEventListener('input', (e) => {
      state.fdnr.C = sliderToVal(e.target.value, 1e-9, 100e-9);
      scheduleUpdate('fdnr', { debounceTran: true });
    });
    overlay.querySelector('#afaFdnrGbw').addEventListener('input', (e) => {
      state.fdnr.gbwHz = sliderToVal(e.target.value, 100e3, 10e6);
      scheduleUpdate('fdnr', { debounceTran: true });
    });
    overlay.querySelectorAll('#afaFdnrRb .afa-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.fdnr.withRb = btn.getAttribute('data-rb') === '1';
        syncFdnrInputs();
        updateFdnr({ immediateTran: true });
      });
    });
    overlay.querySelectorAll('#afaFdnrOpMode .afa-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.fdnr.opIdeal = btn.getAttribute('data-ideal') === '1';
        syncFdnrInputs();
        updateFdnr({ immediateTran: true });
      });
    });
    overlay.querySelectorAll('#afaFdnrPolarity .afa-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.fdnr.polarity = btn.getAttribute('data-pol');
        syncFdnrInputs();
        updateFdnr({ immediateTran: true });
      });
    });
    overlay.querySelector('#afaFdnrReset').addEventListener('click', () => {
      state.fdnr = { ...DEFAULTS.fdnr };
      syncFdnrInputs();
      updateFdnr({ immediateTran: true });
    });
  }

  function syncOtaInputs() {
    const s = state.ota;
    overlay.querySelector('#afaOtaIabc').value = valToSlider(s.iabc, 10e-6, 2e-3);
    overlay.querySelector('#afaOtaC').value = valToSlider(s.C, 1e-9, 100e-9);
    overlay.querySelector('#afaOtaRp3').value = valToSlider(s.Rp3, 100, 2000);
    syncOtaPresetHighlight();
  }

  function syncOtaPresetHighlight() {
    const s = state.ota;
    overlay.querySelectorAll('#afaOtaPresets .afa-chip').forEach(ch => {
      const pi = Number(ch.getAttribute('data-iabc'));
      const isMatch = nearRel(s.iabc, pi, 0.01) && nearRel(s.C, 10e-9, 0.01) && nearRel(s.Rp3, 314, 0.01);
      ch.classList.toggle('active', isMatch);
    });
  }

  function bindOtaControls() {
    overlay.querySelector('#afaOtaIabc').addEventListener('input', (e) => {
      state.ota.iabc = sliderToVal(e.target.value, 10e-6, 2e-3);
      syncOtaPresetHighlight();
      scheduleUpdate('ota');
    });
    overlay.querySelector('#afaOtaC').addEventListener('input', (e) => {
      state.ota.C = sliderToVal(e.target.value, 1e-9, 100e-9);
      syncOtaPresetHighlight();
      scheduleUpdate('ota');
    });
    overlay.querySelector('#afaOtaRp3').addEventListener('input', (e) => {
      state.ota.Rp3 = sliderToVal(e.target.value, 100, 2000);
      syncOtaPresetHighlight();
      scheduleUpdate('ota');
    });
    overlay.querySelectorAll('#afaOtaPresets .afa-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        state.ota = { ...DEFAULTS.ota, iabc: Number(chip.getAttribute('data-iabc')) };
        syncOtaInputs();
        updateOta();
      });
    });
    overlay.querySelector('#afaOtaReset').addEventListener('click', () => {
      state.ota = { ...DEFAULTS.ota };
      syncOtaInputs();
      updateOta();
    });
  }

  // ---------------------------------------------------------------------------
  // Tab update & plot rendering
  // ---------------------------------------------------------------------------
  function updateGic(opts = {}) {
    const E = getEngine();
    if (!E || !overlay) return;
    const s = state.gic;

    // Live slider value labels
    overlay.querySelector('#afaGicF0Val').textContent = fmtF(s.f0);
    overlay.querySelector('#afaGicQVal').textContent = s.Q.toFixed(2);
    overlay.querySelector('#afaGicCVal').textContent = fmtC(s.C);
    overlay.querySelector('#afaGicGbwVal').textContent = s.opIdeal ? '∞ (İdeal)' : (s.gbwHz / 1e6).toFixed(2) + ' MHz';

    const res = computeGic(s, E);
    cache.gic = res;
    const d = res.design;
    const m = res.meas;

    // Live design lines (plain mono text)
    const Leq = d.C2 * d.R1 * d.R1;
    overlay.querySelector('#afaGicDesignLines').innerHTML =
      `R = 1/(2π·f0·C) = 1/(2π·${fmtF(s.f0)}·${fmtC(s.C)}) = <strong>${fmtR(d.R1)}</strong> (R1=R3=R4=R5)<br>` +
      `R6 = Q·R = ${s.Q.toFixed(2)}·${fmtR(d.R1)} = <strong>${fmtR(d.R6)}</strong><br>` +
      `H0 = 1 + R4/R5 = <strong>${d.H0.toFixed(0)}</strong> (6.02 dB)  |  L_eq = C·R² = <strong>${fmtL(Leq)}</strong>`;

    // Live SVG schematic
    overlay.querySelector('#afaGicSvgWrap').innerHTML = renderGicSvg(d, s.polarity);

    // Metrics row
    const f0Dev = ((m.f0 - s.f0) / s.f0) * 100;
    const qDev = ((m.q - s.Q) / s.Q) * 100;
    const h0Db = 20 * Math.log10(d.H0);
    const peakDiff = m.peak - h0Db;
    const bwTarget = s.f0 / s.Q;
    const bwDev = ((m.bw - bwTarget) / bwTarget) * 100;

    overlay.querySelector('#afaGicMetrics').innerHTML = `
      <div class="afa-metric">
        <div class="afa-metric-label">Ölçülen f0</div>
        <div class="afa-metric-val">${fmtF(m.f0)}</div>
        <div class="afa-metric-sub ${devClass(f0Dev)}">Sapma: ${fmtPct(f0Dev)} (hedef ${fmtF(s.f0)})</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">Ölçülen Q</div>
        <div class="afa-metric-val">${isFinite(m.q) ? m.q.toFixed(2) : '—'}</div>
        <div class="afa-metric-sub ${devClass(qDev)}">Sapma: ${fmtPct(qDev)} (hedef ${s.Q.toFixed(2)})</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">Tepe Kazancı</div>
        <div class="afa-metric-val">${isFinite(m.peak) ? m.peak.toFixed(2) + ' dB' : '—'}</div>
        <div class="afa-metric-sub ${devClass(peakDiff * 5)}">İdeal: ${h0Db.toFixed(2)} dB (${peakDiff >= 0 ? '+' : ''}${peakDiff.toFixed(2)} dB)</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">−3 dB Bant Genişliği</div>
        <div class="afa-metric-val">${fmtF(m.bw)}</div>
        <div class="afa-metric-sub ${devClass(bwDev)}">Sapma: ${fmtPct(bwDev)} (hedef ${fmtF(bwTarget)})</div>
      </div>
    `;

    // Ideal + Wrong polarity educational warning
    const warnEl = overlay.querySelector('#afaGicIdealWrongNote');
    if (warnEl) warnEl.style.display = (s.polarity === 'wrong' && s.opIdeal) ? 'block' : 'none';

    drawGicBode();

    // Q-vs-f0 sweep (only recompute if Q, C, gbwHz, or opIdeal changed)
    const qKey = `${s.Q.toFixed(4)}|${s.C.toExponential(4)}|${s.opIdeal ? 'I' : s.gbwHz.toFixed(0)}`;
    if (qKey !== cache.gicQKey || !cache.gicQCurve) {
      const runQ = () => {
        cache.gicQKey = qKey;
        cache.gicQCurve = computeGicQCurve(s, E);
        drawGicQPlot();
      };
      clearTimeout(qCurveTimer);
      if (opts.debounceQ) {
        qCurveTimer = setTimeout(runQ, 200);
        drawGicQPlot();
      } else {
        runQ();
      }
    } else {
      drawGicQPlot();
    }

    // Transient (120 ms debounce while dragging sliders)
    const runTran = () => {
      cache.gicTran = computeGicTransient(s, res.liveBuild, E);
      drawGicTranPlot();
    };
    clearTimeout(tranTimer);
    if (opts.debounceTran) {
      tranTimer = setTimeout(runTran, 120);
    } else {
      runTran();
    }
  }

  function drawGicBode() {
    if (!cache.gic || !overlay) return;
    const s = state.gic;
    const res = cache.gic;
    const lt = getLtspice();
    const fMin = s.f0 / 30;
    const fMax = s.f0 * 30;

    const magSeries = [
      { x: res.freqs, y: res.ideal.db, color: '#9aa0a6', width: 1.5, dash: [5, 4], label: 'İdeal teori' },
      { x: res.freqs, y: res.live.db, color: '#3d5afe', width: 2.2, label: s.opIdeal ? 'Canlı (İdeal)' : 'Canlı (Sonlu GBW)' }
    ];

    let note = '';
    const isNominalQC = nearRel(s.Q, 5, 0.01) && nearRel(s.C, 10e-9, 0.01);
    if (lt && lt.gic && isNominalQC && nearRel(s.f0, 1000, 0.01)) {
      magSeries.push({ x: lt.gic.ideal.f, y: lt.gic.ideal.db, color: '#f47230', markers: true, markerCount: 30, label: 'LTspice ideal', skipAutoScale: true });
      magSeries.push({ x: lt.gic.lt1001.f, y: lt.gic.lt1001.db, color: '#00b894', width: 1.7, dash: [6, 4], label: 'LTspice LT1001' });
    } else if (lt && lt.gic && isNominalQC && nearRel(s.f0, 10000, 0.01)) {
      magSeries.push({ x: lt.gic.gbw10k.f, y: lt.gic.gbw10k.db, color: '#00b894', width: 1.7, dash: [6, 4], label: 'LTspice LT1001 (10 kHz)' });
    } else if (lt && lt.gic && isNominalQC && nearRel(s.f0, 30000, 0.01)) {
      magSeries.push({ x: lt.gic.gbw30k.f, y: lt.gic.gbw30k.db, color: '#00b894', width: 1.7, dash: [6, 4], label: 'LTspice LT1001 (30 kHz)' });
    } else {
      note = 'LTspice referansı yalnız ön ayarlarda gösterilir';
    }

    drawPlot(overlay.querySelector('#afaGicMagCanvas'), {
      xlog: true,
      xmin: fMin,
      xmax: fMax,
      xlabel: 'Frekans (Hz)',
      ylabel: 'Genlik (dB)',
      series: magSeries,
      vlines: [{ x: s.f0, color: 'rgba(61,90,254,0.45)', label: 'f0=' + fmtF(s.f0) }],
      note
    });

    drawPlot(overlay.querySelector('#afaGicPhCanvas'), {
      xlog: true,
      xmin: fMin,
      xmax: fMax,
      xlabel: 'Frekans (Hz)',
      ylabel: 'Faz (°)',
      series: [
        { x: res.freqs, y: res.ideal.ph, color: '#9aa0a6', width: 1.5, dash: [5, 4], label: 'İdeal teori' },
        { x: res.freqs, y: res.live.ph, color: '#3d5afe', width: 2.2, label: 'Canlı model' }
      ],
      vlines: [{ x: s.f0, color: 'rgba(61,90,254,0.45)', label: 'f0' }]
    });
  }

  function drawGicQPlot() {
    if (!cache.gicQCurve || !cache.gic || !overlay) return;
    const s = state.gic;
    const qc = cache.gicQCurve;
    const curQ = cache.gic.meas.q;

    const series = [
      { x: qc.f, y: qc.q, color: '#3d5afe', width: 2.2, label: 'Canlı ölçülen Q' }
    ];

    if (nearRel(s.Q, 5, 0.01)) {
      series.push({
        x: [1000, 10000, 30000],
        y: [5.19, 7.97, 30.27],
        color: '#00b894',
        pointsOnly: true,
        filledMarker: false,
        markerRadius: 4.5,
        label: 'LTspice LT1001 (Q=5)'
      });
    }

    if (isFinite(curQ) && curQ > 0) {
      series.push({
        x: [s.f0],
        y: [curQ],
        color: '#eb5757',
        ringColor: '#ffffff',
        pointsOnly: true,
        filledMarker: true,
        markerRadius: 5.5,
        label: 'Mevcut f0',
        skipAutoScale: true
      });
    }

    drawPlot(overlay.querySelector('#afaGicQCanvas'), {
      xlog: true,
      xmin: 100,
      xmax: 50000,
      ymin: 0,
      yClampMax: 55,
      legendPos: 'top-left',
      xlabel: 'Tasarım f0 (Hz)',
      ylabel: 'Ölçülen Q',
      series,
      bands: isFinite(qc.fUnstable)
        ? [{ x1: Math.sqrt(qc.fUnstable * qc.f[Math.max(0, qc.f.indexOf(qc.fUnstable) - 1)]), x2: 50000, label: 'Kararsız' }]
        : [],
      hlines: [{ y: s.Q, color: '#9aa0a6', label: 'Hedef Q = ' + s.Q.toFixed(2) }]
    });
  }

  function drawGicTranPlot() {
    if (!cache.gicTran || !overlay) return;
    const s = state.gic;
    const tr = cache.gicTran;
    const lt = getLtspice();

    const badge = overlay.querySelector('#afaGicTranBadge');
    if (badge) {
      if (tr.railed) {
        const tLast = tr.tMs.length ? tr.tMs[tr.tMs.length - 1] : 0;
        badge.className = 'afa-badge afa-badge-danger';
        badge.textContent = `KARARSIZ: çıkış ±15 V besleme rayına gitti (t = ${tLast.toFixed(3)} ms)`;
      } else if (tr.growing) {
        badge.className = 'afa-badge afa-badge-danger';
        badge.textContent = 'KARARSIZ: salınım genliği büyüyor (henüz raya ulaşmadı)';
      } else {
        badge.className = 'afa-badge afa-badge-ok';
        badge.textContent = 'Kararlı';
      }
    }

    const series = [
      { x: tr.tMs, y: tr.vMv, color: (tr.railed || tr.growing) ? '#eb5757' : '#3d5afe', width: 2.0, label: 'Canlı Vout (mV)' }
    ];

    const isNom1k = nearRel(s.f0, 1000, 0.01) && nearRel(s.Q, 5, 0.01) && nearRel(s.C, 10e-9, 0.01) && s.polarity === 'correct';
    if (lt && lt.gic && lt.gic.tran && isNom1k) {
      const tx = [];
      const tv = [];
      for (let i = 0; i < lt.gic.tran.t.length; i++) {
        if (lt.gic.tran.t[i] <= tr.tStopMs) {
          tx.push(lt.gic.tran.t[i]);
          tv.push(lt.gic.tran.v[i]);
        }
      }
      series.push({ x: tx, y: tv, color: '#00b894', width: 1.6, dash: [6, 4], label: 'LTspice LT1001' });
    }

    const xEnd = tr.railed && tr.tMs.length ? Math.max(tr.tMs[tr.tMs.length - 1] * 1.15, tr.tStopMs * 0.15) : tr.tStopMs;
    drawPlot(overlay.querySelector('#afaGicTranCanvas'), {
      xlog: false,
      xmin: 0,
      xmax: xEnd,
      xlabel: 'Zaman (ms)',
      ylabel: 'Vout (mV)',
      series
    });
  }

  // --- GIC Element Selection Lab ---
  function formatGicLabFormula(elems) {
    const num = [];
    const den = [];
    for (const i of [0, 2, 4]) {
      if (elems[i].kind === 'R') num.push('R' + (i + 1));
      else den.push('sC' + (i + 1));
    }
    for (const i of [1, 3]) {
      if (elems[i].kind === 'R') den.push('R' + (i + 1));
      else num.push('sC' + (i + 1));
    }
    const numStr = num.length ? num.join('·') : '1';
    if (!den.length) return `Z1·Z3·Z5/(Z2·Z4) = ${numStr}`;
    const denStr = den.length === 1 ? den[0] : `(${den.join('·')})`;
    return `Z1·Z3·Z5/(Z2·Z4) = ${numStr}/${denStr}`;
  }

  function formatGicLabMeta(info) {
    const { n, K, kind } = info;
    const sup = { '-3': '⁻³', '-2': '⁻²', '-1': '⁻¹', '0': '⁰', '1': '¹', '2': '²' }[String(n)] || `^${n}`;
    const slope = (n * 20 > 0 ? '+' : '') + (n * 20) + ' dB/dek';
    let kindTr = 'Diğer (s⁻³)';
    let eqText = `K = ${sig4(K)} Ω·s⁻³`;
    if (kind === 'inductor') {
      kindTr = 'Bobin';
      eqText = `L = ${fmtL(K)}`;
    } else if (kind === 'fdnr') {
      kindTr = 'FDNR';
      eqText = `D = ${sig4(1 / K)} F·s`;
    } else if (kind === 'capacitor') {
      kindTr = 'Kondansatör';
      eqText = `C_eq = ${fmtC(1 / K)}`;
    } else if (kind === 'resistor') {
      kindTr = 'Direnç';
      eqText = `R_eq = ${fmtR(K)}`;
    } else if (kind === 'fdnc') {
      kindTr = 'FDNC';
      eqText = `K = ${sig4(K)} Ω·s²`;
    }
    return { sPow: `s${sup}`, kindTr, eqText, slope };
  }

  function updateGicLab(opts = {}) {
    const E = getEngine();
    if (!E || !overlay) return;
    const s = state.gicLab;

    // Live element and GBW labels
    s.elems.forEach((el, i) => {
      const vEl = overlay.querySelector('#afaGicLabVal' + i);
      if (vEl) vEl.textContent = el.kind === 'C' ? fmtC(el.value) : fmtR(el.value);
    });
    const gbwVal = overlay.querySelector('#afaGicLabGbwVal');
    if (gbwVal) gbwVal.textContent = s.opIdeal ? '∞ (İdeal)' : (s.gbwHz / 1e6).toFixed(2) + ' MHz';

    const res = computeGicLab(s, E);
    cache.gicLab = res;

    // Live result summary
    const formula = formatGicLabFormula(s.elems);
    const meta = formatGicLabMeta(res.idealInfo);
    const resEl = overlay.querySelector('#afaGicLabResult');
    if (resEl) {
      resEl.innerHTML =
        `${formula}<br>` +
        `Kuvvet: <strong>${meta.sPow}</strong> (n = ${res.idealInfo.n >= 0 ? '+' : ''}${res.idealInfo.n})  |  Tür: <strong>${meta.kindTr}</strong><br>` +
        `Eşdeğer: <strong>${meta.eqText}</strong>  |  Beklenen |Z| eğimi: <strong>${meta.slope}</strong>`;
    }

    // Live schematic
    const svgWrap = overlay.querySelector('#afaGicLabSvgWrap');
    if (svgWrap) svgWrap.innerHTML = renderGicLabSvg(s.elems, s.polarity);

    drawGicLabPlots();

    // Stability check (both polarities with finite GBW, debounced during slider drag)
    if (opts.reuseStab && cache.gicLabStab) {
      renderGicLabStability();
      return;
    }
    const runStab = () => {
      cache.gicLabStab = computeGicLabStability(s, E);
      renderGicLabStability();
    };
    clearTimeout(gicLabStabTimer);
    if (opts.debounceStab) {
      gicLabStabTimer = setTimeout(runStab, 180);
    } else {
      runStab();
    }
  }

  function renderGicLabStability() {
    if (!overlay || !cache.gicLabStab) return;
    const st = cache.gicLabStab;
    const pol = state.gicLab.polarity;
    const stdEl = overlay.querySelector('#afaGicLabStabStd');
    const swapEl = overlay.querySelector('#afaGicLabStabSwap');
    const noteEl = overlay.querySelector('#afaGicLabStabNote');
    const undefNoteEl = overlay.querySelector('#afaGicLabStabUndefinedNote');
    const warnEl = overlay.querySelector('#afaGicLabUnstableWarn');

    if (st.undefinedTest) {
      if (stdEl) {
        stdEl.textContent = 'Standart: – test tanımsız';
        stdEl.className = 'afa-badge afa-badge-neutral';
      }
      if (swapEl) {
        swapEl.textContent = 'Ters: – test tanımsız';
        swapEl.className = 'afa-badge afa-badge-neutral';
      }
      if (noteEl) noteEl.textContent = '';
      if (undefNoteEl) undefNoteEl.style.display = 'block';
      if (warnEl) warnEl.style.display = 'none';
      return;
    }

    if (undefNoteEl) undefNoteEl.style.display = 'none';
    if (stdEl) {
      stdEl.textContent = st.std.stable ? 'Standart: ✓ kararlı' : 'Standart: ✗ kararsız';
      stdEl.className = 'afa-badge ' + (st.std.stable ? 'afa-badge-ok' : 'afa-badge-danger');
    }
    if (swapEl) {
      swapEl.textContent = st.swap.stable ? 'Ters: ✓ kararlı' : 'Ters: ✗ kararsız';
      swapEl.className = 'afa-badge ' + (st.swap.stable ? 'afa-badge-ok' : 'afa-badge-danger');
    }
    if (noteEl) {
      noteEl.textContent = `${st.driveDesc} (GBW = ${(st.gbwHz / 1e6).toFixed(2)} MHz)`;
    }
    if (warnEl) {
      const sel = st[pol];
      if (!sel.stable) {
        const polName = pol === 'std' ? 'Standart' : 'Ters';
        const reason = sel.railed ? 'çıkış besleme rayına (±15 V) doydu' : 'salınım genliği zamanla büyüyor';
        warnEl.style.display = 'block';
        warnEl.innerHTML = `<strong>Kararsız kutup düzeni (${polName}):</strong> Geçici rejim testinde ${reason}. Kararlı çalışma için diğer kutup düzenini ya da farklı bir eleman yerleşimini deneyin. Aşağıdaki MNA eğrileri bu durumda yalnızca matematiksel küçük işaret çözümüdür; gerçek devre salınıma ya da doyuma gider.`;
      } else {
        warnEl.style.display = 'none';
      }
    }
  }

  function drawGicLabPlots() {
    if (!cache.gicLab || !overlay) return;
    const s = state.gicLab;
    const res = cache.gicLab;
    const liveLabel = s.opIdeal ? 'MNA (İdeal)' : `MNA (${(s.gbwHz / 1e6).toFixed(2)} MHz)`;

    drawPlot(overlay.querySelector('#afaGicLabMagCanvas'), {
      xlog: true,
      xmin: 10,
      xmax: 1e6,
      xlabel: 'Frekans (Hz)',
      ylabel: '|Z_in| (dBΩ)',
      series: [
        { x: res.freqs, y: res.ideal.db, color: '#9aa0a6', width: 1.5, dash: [5, 4], label: 'İdeal teori' },
        { x: res.freqs, y: res.mna.db, color: '#3d5afe', width: 2.2, label: liveLabel }
      ]
    });

    drawPlot(overlay.querySelector('#afaGicLabPhCanvas'), {
      xlog: true,
      xmin: 10,
      xmax: 1e6,
      xlabel: 'Frekans (Hz)',
      ylabel: 'Faz (°)',
      series: [
        { x: res.freqs, y: res.ideal.ph, color: '#9aa0a6', width: 1.5, dash: [5, 4], label: 'İdeal teori' },
        { x: res.freqs, y: res.mna.ph, color: '#3d5afe', width: 2.2, label: liveLabel }
      ]
    });
  }

  // --- FDNR tab ---
  function updateFdnr(opts = {}) {
    const E = getEngine();
    if (!E || !overlay) return;
    const s = state.fdnr;

    overlay.querySelector('#afaFdnrFcVal').textContent = fmtF(s.fc);
    overlay.querySelector('#afaFdnrCVal').textContent = fmtC(s.C);
    overlay.querySelector('#afaFdnrGbwVal').textContent = s.opIdeal ? '∞ (İdeal)' : (s.gbwHz / 1e6).toFixed(2) + ' MHz';

    const res = computeFdnr(s, E);
    cache.fdnr = res;
    const d = res.design;
    const m = res.meas;

    const Dval = 2 * s.C * s.C * d.R1;
    overlay.querySelector('#afaFdnrDesignLines').innerHTML =
      `R = 1/(2π·fc·C) = <strong>${fmtR(d.R1)}</strong> (R1=R3)  |  R2=R4=R5 = 2R = <strong>${fmtR(d.R2)}</strong><br>` +
      `Cs = CL = C1 = C3 = <strong>${fmtC(d.Cs)}</strong>  |  Rb = <strong>${s.withRb ? '1.000 MΩ' : 'Yok'}</strong><br>` +
      `D = 2·C²·R = <strong>${(Dval * 1e12).toFixed(3)} × 10⁻¹² F·s</strong>`;

    overlay.querySelector('#afaFdnrSvgWrap').innerHTML = renderFdnrSvg(d, s.withRb, s.polarity);

    const fcDev = ((m.fc - s.fc) / s.fc) * 100;
    const dcIdeal = -6.021;
    const dcDiff = m.dc - dcIdeal;
    const a2Diff = m.atten2 - (-18.13);
    const a5Diff = m.atten5 - (-41.94);

    overlay.querySelector('#afaFdnrMetrics').innerHTML = `
      <div class="afa-metric">
        <div class="afa-metric-label">DC Kazancı</div>
        <div class="afa-metric-val">${isFinite(m.dc) ? m.dc.toFixed(2) + ' dB' : '—'}</div>
        <div class="afa-metric-sub ${devClass(dcDiff * 5)}">İdeal: -6.02 dB (${dcDiff >= 0 ? '+' : ''}${dcDiff.toFixed(2)} dB)</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">Ölçülen fc (−3 dB)</div>
        <div class="afa-metric-val">${fmtF(m.fc)}</div>
        <div class="afa-metric-sub ${devClass(fcDev)}">Sapma: ${fmtPct(fcDev)} (hedef ${fmtF(s.fc)})</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">2·fc Zayıflatma (DC'ye göre)</div>
        <div class="afa-metric-val">${isFinite(m.atten2) ? m.atten2.toFixed(2) + ' dB' : '—'}</div>
        <div class="afa-metric-sub ${devClass(a2Diff * 4)}">Teori: -18.13 dB (${a2Diff >= 0 ? '+' : ''}${a2Diff.toFixed(2)} dB)</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">5·fc Zayıflatma (DC'ye göre)</div>
        <div class="afa-metric-val">${isFinite(m.atten5) ? m.atten5.toFixed(2) + ' dB' : '—'}</div>
        <div class="afa-metric-sub ${devClass(a5Diff * 2)}">Teori: -41.94 dB (${a5Diff >= 0 ? '+' : ''}${a5Diff.toFixed(2)} dB)</div>
      </div>
    `;

    overlay.querySelector('#afaFdnrIdealWrongNote').style.display = (s.polarity === 'wrong' && s.opIdeal) ? 'block' : 'none';
    overlay.querySelector('#afaFdnrWrongPhysNote').style.display = (s.polarity === 'wrong' && !s.opIdeal) ? 'block' : 'none';

    drawFdnrBode();

    const runTran = () => {
      cache.fdnrTran = computeFdnrTransient(s, res.liveBuild, E);
      drawFdnrTranPlot();
    };
    clearTimeout(tranTimer);
    if (opts.debounceTran) {
      tranTimer = setTimeout(runTran, 120);
    } else {
      runTran();
    }
  }

  function drawFdnrBode() {
    if (!cache.fdnr || !overlay) return;
    const s = state.fdnr;
    const res = cache.fdnr;
    const lt = getLtspice();
    const fMin = s.fc / 100;
    const fMax = s.fc * 100;

    const magSeries = [
      { x: res.freqs, y: res.ideal.db, color: '#9aa0a6', width: 1.5, dash: [5, 4], label: 'İdeal teori' },
      { x: res.freqs, y: res.live.db, color: '#3d5afe', width: 2.2, label: s.opIdeal ? 'Canlı (İdeal)' : 'Canlı (Sonlu GBW)' }
    ];

    let note = '';
    const isNominal = nearRel(s.fc, 1000, 0.01) && nearRel(s.C, 10e-9, 0.01) && s.withRb;
    if (lt && lt.fdnr && isNominal) {
      magSeries.push({ x: lt.fdnr.ideal.f, y: lt.fdnr.ideal.db, color: '#f47230', markers: true, markerCount: 30, label: 'LTspice ideal', skipAutoScale: true });
      magSeries.push({ x: lt.fdnr.lt1001.f, y: lt.fdnr.lt1001.db, color: '#00b894', width: 1.7, dash: [6, 4], label: 'LTspice LT1001' });
    } else {
      note = 'LTspice referansı nominal (1 kHz, 10 nF, Rb var) durumda gösterilir';
    }

    drawPlot(overlay.querySelector('#afaFdnrMagCanvas'), {
      xlog: true,
      xmin: fMin,
      xmax: fMax,
      yClampMin: -100,
      xlabel: 'Frekans (Hz)',
      ylabel: 'Genlik (dB)',
      series: magSeries,
      vlines: [{ x: s.fc, color: 'rgba(61,90,254,0.45)', label: 'fc=' + fmtF(s.fc) }],
      note
    });

    drawPlot(overlay.querySelector('#afaFdnrPhCanvas'), {
      xlog: true,
      xmin: fMin,
      xmax: fMax,
      xlabel: 'Frekans (Hz)',
      ylabel: 'Faz (°)',
      series: [
        { x: res.freqs, y: res.ideal.ph, color: '#9aa0a6', width: 1.5, dash: [5, 4], label: 'İdeal teori' },
        { x: res.freqs, y: res.live.ph, color: '#3d5afe', width: 2.2, label: 'Canlı model' }
      ],
      vlines: [{ x: s.fc, color: 'rgba(61,90,254,0.45)', label: 'fc' }]
    });
  }

  function drawFdnrTranPlot() {
    if (!cache.fdnrTran || !overlay) return;
    const s = state.fdnr;
    const tr = cache.fdnrTran;
    const lt = getLtspice();

    const badge = overlay.querySelector('#afaFdnrTranBadge');
    if (badge) {
      if (tr.railed) {
        const tLast = tr.tMs.length ? tr.tMs[tr.tMs.length - 1] : 0;
        badge.className = 'afa-badge afa-badge-danger';
        badge.textContent = `KARARSIZ: çıkış ±15 V besleme rayına gitti (t = ${tLast.toFixed(3)} ms)`;
      } else if (tr.growing) {
        badge.className = 'afa-badge afa-badge-danger';
        badge.textContent = 'KARARSIZ: salınım genliği büyüyor (henüz raya ulaşmadı)';
      } else {
        badge.className = 'afa-badge afa-badge-ok';
        badge.textContent = 'Kararlı';
      }
    }

    const series = [
      { x: tr.tMs, y: tr.vMv, color: (tr.railed || tr.growing) ? '#eb5757' : '#3d5afe', width: 2.0, label: 'Canlı Vout (mV)' }
    ];

    const isNom = nearRel(s.fc, 1000, 0.01) && nearRel(s.C, 10e-9, 0.01) && s.withRb && s.polarity === 'correct';
    if (lt && lt.fdnr && lt.fdnr.tran && isNom) {
      const tx = [];
      const tv = [];
      for (let i = 0; i < lt.fdnr.tran.t.length; i++) {
        if (lt.fdnr.tran.t[i] <= tr.tStopMs) {
          tx.push(lt.fdnr.tran.t[i]);
          tv.push(lt.fdnr.tran.v[i]);
        }
      }
      series.push({ x: tx, y: tv, color: '#00b894', width: 1.6, dash: [6, 4], label: 'LTspice LT1001' });
    }

    const xEnd = tr.railed && tr.tMs.length ? Math.max(tr.tMs[tr.tMs.length - 1] * 1.15, tr.tStopMs * 0.15) : tr.tStopMs;
    drawPlot(overlay.querySelector('#afaFdnrTranCanvas'), {
      xlog: false,
      xmin: 0,
      xmax: xEnd,
      xlabel: 'Zaman (ms)',
      ylabel: 'Vout (mV)',
      series
    });
  }

  // --- OTA tab ---
  function updateOta() {
    const E = getEngine();
    if (!E || !overlay) return;
    const s = state.ota;

    overlay.querySelector('#afaOtaIabcVal').textContent = fmtI(s.iabc);
    overlay.querySelector('#afaOtaCVal').textContent = fmtC(s.C);
    overlay.querySelector('#afaOtaRp3Val').textContent = fmtR(s.Rp3);

    const res = computeOta(s, E);
    cache.ota = res;
    const d = res.design;

    overlay.querySelector('#afaOtaDesignLines').innerHTML =
      `gm = I_ABC/(2·V_T) = ${fmtI(s.iabc)}/(51.70 mV) = <strong>${fmtG(d.gm)}</strong><br>` +
      `k = 220/10220 = <strong>${d.k.toFixed(5)}</strong>  |  k3 = ${s.Rp3.toFixed(1)}/(10k+${s.Rp3.toFixed(1)}) = <strong>${d.k3.toFixed(5)}</strong><br>` +
      `f0 = k·gm/(2π·C) = <strong>${fmtF(d.f0)}</strong>  |  Q = k/k3 = <strong>${d.Q.toFixed(4)}</strong>`;

    overlay.querySelector('#afaOtaSvgWrap').innerHTML = renderOtaSvg(d);

    const bpDev = ((res.measBp.f0 - d.f0) / d.f0) * 100;
    const qDev = ((res.measBp.q - d.Q) / d.Q) * 100;
    const bpPeakIdeal = 20 * Math.log10(d.Q);

    overlay.querySelector('#afaOtaMetrics').innerHTML = `
      <div class="afa-metric">
        <div class="afa-metric-label">Merkez Frekansı (f0)</div>
        <div class="afa-metric-val">${fmtF(d.f0)}</div>
        <div class="afa-metric-sub ${devClass(bpDev)}">BP ölçüm: ${fmtF(res.measBp.f0)} (${fmtPct(bpDev)})</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">LP −3 dB Kesim (fc)</div>
        <div class="afa-metric-val">${fmtF(res.measLp.fc)}</div>
        <div class="afa-metric-sub afa-dev-muted">LP DC kazancı: ${isFinite(res.measLp.dc) ? res.measLp.dc.toFixed(2) + ' dB' : '—'}</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">Kalite Faktörü (Q)</div>
        <div class="afa-metric-val">${d.Q.toFixed(3)}</div>
        <div class="afa-metric-sub ${devClass(qDev)}">BP ölçüm: ${isFinite(res.measBp.q) ? res.measBp.q.toFixed(3) : '—'} (${fmtPct(qDev)})</div>
      </div>
      <div class="afa-metric">
        <div class="afa-metric-label">BP Tepe Kazancı</div>
        <div class="afa-metric-val">${isFinite(res.measBp.peak) ? res.measBp.peak.toFixed(2) + ' dB' : '—'}</div>
        <div class="afa-metric-sub afa-dev-muted">Teori 20·log10(Q) = ${bpPeakIdeal.toFixed(2)} dB</div>
      </div>
    `;

    drawOtaPlots();
  }

  function drawOtaPlots() {
    if (!cache.ota || !overlay) return;
    const E = getEngine();
    const s = state.ota;
    const res = cache.ota;
    const lt = getLtspice();

    const magSeries = [];

    // Faint background of all 5 LTspice LP steps
    if (lt && lt.ota && lt.ota.steps) {
      lt.ota.steps.forEach((st, idx) => {
        magSeries.push({
          x: st.lp.f,
          y: st.lp.db,
          color: 'rgba(154,160,166,0.34)',
          width: 1.0,
          label: idx === 0 ? 'LTspice 5 adım (LP)' : '',
          skipAutoScale: true
        });
      });
    }

    // Live LP & BP
    magSeries.push({ x: res.freqs, y: res.lp.db, color: '#3d5afe', width: 2.2, label: 'Canlı LP' });
    magSeries.push({ x: res.freqs, y: res.bp.db, color: '#8e44ad', width: 2.2, label: 'Canlı BP' });

    // Match one of the 5 LTspice steps if nominal C & Rp3
    let note = '';
    let matchedIdx = -1;
    if (lt && lt.ota && nearRel(s.C, 10e-9, 0.01) && nearRel(s.Rp3, 314, 0.01)) {
      const iUa = s.iabc * 1e6;
      matchedIdx = lt.ota.iabc.findIndex(v => nearRel(iUa, v, 0.01));
    }
    if (matchedIdx >= 0) {
      const step = lt.ota.steps[matchedIdx];
      magSeries.push({ x: step.lp.f, y: step.lp.db, color: '#00b894', width: 1.7, dash: [6, 4], label: 'LTspice LP' });
      magSeries.push({ x: step.bp.f, y: step.bp.db, color: '#f47230', width: 1.7, dash: [6, 4], label: 'LTspice BP' });
    } else {
      note = 'LTspice LP/BP eğrileri 5 I_ABC ön ayarında gösterilir';
    }

    drawPlot(overlay.querySelector('#afaOtaMagCanvas'), {
      xlog: true,
      xmin: 20,
      xmax: 50000,
      yClampMin: -65,
      xlabel: 'Frekans (Hz)',
      ylabel: 'Genlik (dB)',
      series: magSeries,
      vlines: [{ x: res.design.f0, color: 'rgba(61,90,254,0.4)', label: 'f0=' + fmtF(res.design.f0) }],
      note
    });

    // Plot 2: Tuning line f0 vs I_ABC (log-log)
    const iSweepUa = E.logspace(10, 2000, 60);
    const k = 220 / 10220;
    const fTheory = iSweepUa.map(iUa => (k * ((iUa * 1e-6) / (2 * E.VT))) / (2 * Math.PI * s.C));

    const tuneSeries = [
      { x: iSweepUa, y: fTheory, color: '#3d5afe', width: 2.2, label: 'Teori doğrusu' }
    ];

    if (nearRel(s.C, 10e-9, 0.01)) {
      tuneSeries.push({
        x: OTA_LTSPICE_TABLE.iabcUa,
        y: OTA_LTSPICE_TABLE.lpFc,
        color: '#00b894',
        pointsOnly: true,
        filledMarker: true,
        markerRadius: 4.2,
        label: 'LTspice LP f−3dB'
      });
      tuneSeries.push({
        x: OTA_LTSPICE_TABLE.iabcUa,
        y: OTA_LTSPICE_TABLE.bpF0,
        color: '#f47230',
        pointsOnly: true,
        filledMarker: false,
        markerRadius: 5.0,
        label: 'LTspice BP f0'
      });
    }

    tuneSeries.push({
      x: [s.iabc * 1e6],
      y: [res.design.f0],
      color: '#eb5757',
      ringColor: '#ffffff',
      pointsOnly: true,
      filledMarker: true,
      markerRadius: 5.8,
      label: 'Mevcut nokta'
    });

    drawPlot(overlay.querySelector('#afaOtaTuneCanvas'), {
      xlog: true,
      ylog: true,
      xmin: 10,
      xmax: 2000,
      legendPos: 'top-left',
      xlabel: 'I_ABC (µA)',
      ylabel: 'f0 (Hz)',
      series: tuneSeries,
      note: nearRel(s.C, 10e-9, 0.01) ? '' : 'LTspice noktaları C = 10 nF iken gösterilir'
    });
  }

  function redrawActiveCanvases() {
    if (state.activeTab === 'gic') {
      drawGicBode();
      drawGicQPlot();
      drawGicTranPlot();
      drawGicLabPlots();
    } else if (state.activeTab === 'fdnr') {
      drawFdnrBode();
      drawFdnrTranPlot();
    } else if (state.activeTab === 'ota') {
      drawOtaPlots();
    }
  }

  function switchTab(tab) {
    const valid = ['gic', 'fdnr', 'ota'];
    state.activeTab = valid.includes(tab) ? tab : 'gic';

    overlay.querySelectorAll('[data-afa-tab]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-afa-tab') === state.activeTab);
    });
    const panes = { gic: '#afaPaneGic', fdnr: '#afaPaneFdnr', ota: '#afaPaneOta' };
    Object.keys(panes).forEach(k => {
      const el = overlay.querySelector(panes[k]);
      if (el) el.classList.toggle('active', k === state.activeTab);
    });

    const bodyEl = overlay.querySelector('#afaModalBody');
    if (bodyEl) bodyEl.scrollTop = 0;

    if (state.activeTab === 'gic') {
      syncGicInputs();
      updateGic({ immediateTran: true, immediateQ: true });
      syncGicLabInputs();
      updateGicLab({ immediateStab: true });
    } else if (state.activeTab === 'fdnr') {
      syncFdnrInputs();
      updateFdnr({ immediateTran: true });
    } else if (state.activeTab === 'ota') {
      syncOtaInputs();
      updateOta();
    }
    renderStaticMath();
  }

  function open(tab = 'gic') {
    init();
    overlay.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    switchTab(tab);
    requestAnimationFrame(() => redrawActiveCanvases());
  }

  function close() {
    if (overlay) {
      overlay.style.display = 'none';
      document.body.style.overflow = '';
    }
  }

  return {
    open,
    close,
    _calc: {
      fmtR, fmtC, fmtF, fmtI,
      computeGic, computeGicTransient, computeGicQCurve,
      computeGicLab, computeGicLabStability,
      computeFdnr, computeFdnrTransient, computeOta
    }
  };
})();

if (typeof window !== 'undefined') {
  window.ActiveFilterApps = ActiveFilterApps;
}
if (typeof module !== 'undefined') {
  module.exports = ActiveFilterApps;
}

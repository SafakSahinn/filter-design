/**
 * FilterDesign Studio - Monte Carlo Tolerance & Real Op-Amp GBWP Simulation Module
 * Simulates component tolerances (+-1%, +-5%, +-10%) and practical Op-Amp finite GBWP/Slew Rate effects
 */

const MonteCarloModal = (() => {
  let overlay = null;
  let currentConfig = null;
  let currentFilter = null;
  let currentCircuit = null;

  const OPAMPS = {
    ideal: { name: 'İdeal Op-Amp (Sonsuz GBWP)', gbwp: Infinity, sr: Infinity },
    tl072: { name: 'TL072 / TL082 (GBWP: 3 MHz, SR: 13 V/µs)', gbwp: 3e6, sr: 13 },
    lm358: { name: 'LM358 (GBWP: 1 MHz, SR: 0.5 V/µs)', gbwp: 1e6, sr: 0.5 },
    opa134: { name: 'OPA134 SoundPlus (GBWP: 8 MHz, SR: 20 V/µs)', gbwp: 8e6, sr: 20 },
    ne5532: { name: 'NE5532 Düşük Gürültü (GBWP: 10 MHz, SR: 9 V/µs)', gbwp: 10e6, sr: 9 }
  };

  function init() {
    if (document.getElementById('monteCarloModalOverlay')) return;

    overlay = document.createElement('div');
    overlay.id = 'monteCarloModalOverlay';
    overlay.className = 'modal-overlay';
    overlay.style.display = 'none';

    overlay.innerHTML = `
      <div class="modal-container" style="max-width: 980px; max-height: 92vh; display: flex; flex-direction: column;">
        <div class="modal-header" style="border-bottom: 1px solid var(--border); padding: 14px 20px; display: flex; justify-content: space-between; align-items: center;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 22px;">🎲</span>
            <div>
              <h3 style="margin: 0; font-size: 16px; color: var(--text-h);">Bileşen Toleransı & Monte Carlo Simülasyonu</h3>
              <p style="margin: 2px 0 0; font-size: 12px; color: var(--muted);">Direnç/Kondansatör Sapmaları ve Pratik Op-Amp GBWP Etkisi</p>
            </div>
          </div>
          <button type="button" class="modal-close-btn" id="closeMcModalBtn" style="background: none; border: none; font-size: 24px; cursor: pointer; color: var(--muted);">&times;</button>
        </div>

        <div class="modal-body" style="padding: 20px; overflow-y: auto;">
          <!-- Controls Bar -->
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; background: #fafaf9; border: 1px solid var(--border); padding: 14px; border-radius: 6px; margin-bottom: 16px;">
            <div>
              <label style="display: block; font-size: 11.5px; font-weight: 600; color: var(--muted); margin-bottom: 4px;">BİLEŞEN TOLERANSI (R ve C):</label>
              <select id="mcToleranceSelect" class="form-control" style="width: 100%; font-size: 12.5px; padding: 6px 8px;">
                <option value="0.01">±%1 (Hassas Metal Film Direnç / C0G)</option>
                <option value="0.05" selected>±%5 (Standart Karbon Film / Film Kondansatör)</option>
                <option value="0.10">±%10 (Genel Amaçlı / Seramik)</option>
              </select>
            </div>

            <div>
              <label style="display: block; font-size: 11.5px; font-weight: 600; color: var(--muted); margin-bottom: 4px;">OP-AMP MODELİ (GBWP ETKİSİ):</label>
              <select id="mcOpampSelect" class="form-control" style="width: 100%; font-size: 12.5px; padding: 6px 8px;">
                <option value="ideal">İdeal Op-Amp (GBWP = ∞)</option>
                <option value="tl072" selected>TL072 (GBWP: 3 MHz)</option>
                <option value="lm358">LM358 (GBWP: 1 MHz - Düşük Hız)</option>
                <option value="opa134">OPA134 (GBWP: 8 MHz - Yüksek Hız)</option>
                <option value="ne5532">NE5532 (GBWP: 10 MHz - Ses)</option>
              </select>
            </div>

            <div>
              <label style="display: block; font-size: 11.5px; font-weight: 600; color: var(--muted); margin-bottom: 4px;">İTERASYON SAYISI:</label>
              <select id="mcRunsSelect" class="form-control" style="width: 100%; font-size: 12.5px; padding: 6px 8px;">
                <option value="30">30 Çalıştırma</option>
                <option value="50" selected>50 Çalıştırma (Önerilen)</option>
                <option value="100">100 Çalıştırma (Detaylı)</option>
              </select>
            </div>

            <div style="display: flex; align-items: flex-end;">
              <button type="button" class="btn btn-primary" id="btnRunMcSim" style="width: 100%; padding: 7px 12px; font-weight: 600; font-size: 13px;">
                🔄 Yeniden Simüle Et
              </button>
            </div>
          </div>

          <!-- Canvas Container -->
          <div style="background: #fff; border: 1px solid var(--border); border-radius: 6px; padding: 14px; margin-bottom: 16px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <div style="font-weight: 700; font-size: 13.5px; color: var(--text-h);">📊 Monte Carlo Frekans Yanıtı Dağılımı (Bode Genlik - dB)</div>
              <div style="display: flex; gap: 14px; font-size: 11.5px;">
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 14px; height: 3px; background: #3d5afe; display: inline-block;"></span> Nominal Yanıt</span>
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 14px; height: 1.5px; background: rgba(59,130,246,0.3); display: inline-block;"></span> Tolerans Varyasyonları</span>
                <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 14px; height: 2px; border-top: 2px dashed #ef4444; display: inline-block;"></span> Pratik Op-Amp Yanıtı</span>
              </div>
            </div>
            <div style="height: 320px; width: 100%;">
              <canvas id="canvasMonteCarlo" style="width: 100%; height: 100%; display: block;"></canvas>
            </div>
          </div>

          <!-- Statistics & Insights -->
          <div id="mcStatsContainer" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px;"></div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    overlay.querySelector('#closeMcModalBtn').addEventListener('click', close);
    overlay.querySelector('#btnRunMcSim').addEventListener('click', () => {
      runSimulation();
    });
    overlay.querySelector('#mcToleranceSelect').addEventListener('change', () => runSimulation());
    overlay.querySelector('#mcOpampSelect').addEventListener('change', () => runSimulation());
    overlay.querySelector('#mcRunsSelect').addEventListener('change', () => runSimulation());

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
  }

  function open(filterConfig, filterModel, circuitModel) {
    init();
    currentConfig = filterConfig;
    currentFilter = filterModel;
    currentCircuit = circuitModel;

    overlay.style.display = 'flex';
    document.body.style.overflow = 'hidden';

    setTimeout(() => {
      runSimulation();
    }, 50);
  }

  function close() {
    if (overlay) {
      overlay.style.display = 'none';
      document.body.style.overflow = '';
    }
  }

  // Gaussian random generator
  function randn() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  // Clamp random perturbation multiplier to prevent extreme Gaussian outliers
  function perturbFactor(tol) {
    return Math.max(0.5, Math.min(1.5, 1 + (randn() * tol) / 2.5));
  }

  // Log-linear interpolation between (f1, m1) and (f2, m2) for target magnitude thresh
  function interpLogFreq(f1, m1, f2, m2, thresh) {
    const denom = m2 - m1;
    if (Math.abs(denom) < 1e-12) return f2;
    const t = Math.max(0, Math.min(1, (thresh - m1) / denom));
    return Math.pow(10, Math.log10(f1) + t * (Math.log10(f2) - Math.log10(f1)));
  }

  // Measure characteristic cutoff / center frequency across all filter types
  function measureCharacteristicFreq(freqs, mags, filterType, targetDropDb) {
    const n = freqs.length;
    if (n < 3) return null;

    if (filterType === 'highpass') {
      // Passband is at high frequencies: reference plateau on the right, scan right -> left
      const startIdx = Math.max(0, Math.floor(n * 0.75));
      let refMag = -Infinity;
      for (let i = startIdx; i < n; i++) {
        if (mags[i] > refMag) refMag = mags[i];
      }
      const thresh = refMag - targetDropDb;
      for (let i = n - 2; i >= 0; i--) {
        if (mags[i] <= thresh && mags[i + 1] > thresh) {
          return interpLogFreq(freqs[i + 1], mags[i + 1], freqs[i], mags[i], thresh);
        }
      }
      return null;
    }

    if (filterType === 'bandpass') {
      // Find passband peak and measure geometric center of lower/upper -3 dB edges
      let peakIdx = 0;
      let peakMag = -Infinity;
      for (let i = 0; i < n; i++) {
        if (mags[i] > peakMag) {
          peakMag = mags[i];
          peakIdx = i;
        }
      }
      const thresh = peakMag - targetDropDb;
      let fLow = null;
      let fHigh = null;
      for (let i = peakIdx - 1; i >= 0; i--) {
        if (mags[i] <= thresh && mags[i + 1] > thresh) {
          fLow = interpLogFreq(freqs[i + 1], mags[i + 1], freqs[i], mags[i], thresh);
          break;
        }
      }
      for (let i = peakIdx + 1; i < n; i++) {
        if (mags[i] <= thresh && mags[i - 1] > thresh) {
          fHigh = interpLogFreq(freqs[i - 1], mags[i - 1], freqs[i], mags[i], thresh);
          break;
        }
      }
      if (fLow && fHigh) return Math.sqrt(fLow * fHigh);
      return freqs[peakIdx];
    }

    if (filterType === 'bandstop') {
      // Find notch minimum frequency (with parabolic refinement in log-frequency)
      let minIdx = 0;
      let minMag = Infinity;
      for (let i = 1; i < n - 1; i++) {
        if (mags[i] < minMag) {
          minMag = mags[i];
          minIdx = i;
        }
      }
      if (minIdx > 0 && minIdx < n - 1) {
        const y0 = mags[minIdx - 1];
        const y1 = mags[minIdx];
        const y2 = mags[minIdx + 1];
        const denom = y0 - 2 * y1 + y2;
        if (Math.abs(denom) > 1e-12) {
          const delta = Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / denom));
          const logF = Math.log10(freqs[minIdx]) + delta * (Math.log10(freqs[minIdx + 1]) - Math.log10(freqs[minIdx]));
          return Math.pow(10, logF);
        }
      }
      return freqs[minIdx];
    }

    // Default: lowpass — passband is at low frequencies, scan left -> right
    const endIdx = Math.max(2, Math.floor(n * 0.25));
    let refMag = -Infinity;
    for (let i = 0; i < endIdx; i++) {
      if (mags[i] > refMag) refMag = mags[i];
    }
    const thresh = refMag - targetDropDb;
    for (let i = 1; i < n; i++) {
      if (mags[i] <= thresh && mags[i - 1] > thresh) {
        return interpLogFreq(freqs[i - 1], mags[i - 1], freqs[i], mags[i], thresh);
      }
    }
    return null;
  }

  function runSimulation() {
    if (!currentConfig || !currentFilter || !currentCircuit) return;

    const canvas = document.getElementById('canvasMonteCarlo');
    if (!canvas) return;

    const tol = parseFloat(document.getElementById('mcToleranceSelect').value) || 0.05;
    const opampKey = document.getElementById('mcOpampSelect').value || 'tl072';
    const opamp = OPAMPS[opampKey];
    const nRuns = parseInt(document.getElementById('mcRunsSelect').value, 10) || 50;

    const filterType = currentFilter.filterType || currentConfig.type || 'lowpass';
    const isRadS = Boolean(currentFilter.isRadS || currentConfig.unit === 'rad/s');
    const unitLabel = isRadS ? 'rad/s' : 'Hz';
    const toOmega = (f) => (isRadS ? f : 2 * Math.PI * f);

    const isBand = filterType === 'bandpass' || filterType === 'bandstop';
    const fp1 = Array.isArray(currentConfig.fpass) ? currentConfig.fpass[0] : currentConfig.fpass;
    const fp2 = Array.isArray(currentConfig.fpass) ? currentConfig.fpass[1] : (currentConfig.fpass2 || fp1 * 2);
    const fs1 = Array.isArray(currentConfig.fstop) ? currentConfig.fstop[0] : (currentConfig.fstop || fp1);
    const fs2 = Array.isArray(currentConfig.fstop) ? currentConfig.fstop[1] : (currentConfig.fstop2 || fs1);

    let fpRef = fp1;
    let fMin, fMax;
    if (isBand) {
      fpRef = Math.sqrt(Math.max(1e-6, fp1 * fp2));
      fMin = Math.max(0.05, Math.min(fp1, fs1) / 5);
      fMax = Math.max(fMin * 20, Math.max(fp2, fs2) * 5);
    } else if (filterType === 'highpass') {
      fpRef = fp1;
      fMin = Math.max(0.05, Math.min(fp1, fs1) / 10);
      fMax = Math.max(fMin * 20, fp1 * 15);
    } else {
      fpRef = fp1;
      fMin = Math.max(0.05, fp1 / 10);
      fMax = Math.max(fMin * 20, Math.max(fp1, fs1) * 10);
    }

    // Frequency vector (higher resolution for accurate cutoff interpolation)
    const numPoints = 240;
    const freqs = [];
    for (let i = 0; i < numPoints; i++) {
      const f = fMin * Math.pow(fMax / fMin, i / (numPoints - 1));
      freqs.push(f);
    }

    const targetDropDb = Math.max(3.0, Math.abs(currentConfig.passDb || 1.0) + 0.01 > 3.0 ? Math.abs(currentConfig.passDb) + 0.5 : 3.0);

    // Nominal curve
    const nominalMags = freqs.map(f => evalFilterMag(currentFilter, toOmega(f)));
    const nominalMeasured = measureCharacteristicFreq(freqs, nominalMags, filterType, targetDropDb) || fpRef;

    // Monte Carlo curves
    const mcCurves = [];
    const cutoffFreqs = [];

    for (let run = 0; run < nRuns; run++) {
      // Perturb stage components accurately for 1st-order and 2nd-order topologies
      const perturbedStages = currentFilter.stages.map(st => {
        const deltaR1 = perturbFactor(tol);
        const deltaC1 = perturbFactor(tol);

        if (st.order === 1 || st.stageType === 'lowpass_1st' || st.stageType === 'highpass_1st') {
          const w0_pert = st.w0 / (deltaR1 * deltaC1);
          return {
            order: 1,
            stageType: st.stageType,
            w0: w0_pert,
            Q: 0.5,
            b1: 1,
            b2: w0_pert,
            a1: st.stageType === 'highpass_1st' ? 1 : 0,
            a2: st.stageType === 'lowpass_1st' ? w0_pert : 0
          };
        }

        const deltaR2 = perturbFactor(tol);
        const deltaC2 = perturbFactor(tol);

        const w0_pert = st.w0 / Math.sqrt(deltaR1 * deltaR2 * deltaC1 * deltaC2);
        const Q_pert = (st.Q || 0.707) * Math.sqrt((deltaR1 * deltaC1) / (deltaR2 * deltaC2));
        const b2_pert = w0_pert * w0_pert;
        const b1_pert = w0_pert / Math.max(0.2, Q_pert);
        const w0RatioSq = (st.b2 && st.b2 > 0) ? (b2_pert / st.b2) : 1;

        let a0_pert = b2_pert;
        let a1_pert = 0;
        let a2_pert = 0;

        if (st.stageType === 'highpass_2nd') {
          a2_pert = 1;
          a1_pert = 0;
          a0_pert = (st.a0 && st.a0 > 0) ? st.a0 * w0RatioSq : 0;
        } else if (st.stageType === 'notch_lowpass') {
          a0_pert = b2_pert;
          a1_pert = 0;
          a2_pert = (st.a2 && st.a2 > 0) ? st.a2 : 0;
        } else if (st.stageType === 'bandpass_2nd') {
          const gainRatio = (st.b1 && st.b1 > 0 && st.a1 !== undefined) ? (st.a1 / st.b1) : 1;
          a0_pert = 0;
          a1_pert = b1_pert * gainRatio;
          a2_pert = 0;
        } else if (st.stageType === 'notch_bandstop') {
          a2_pert = 1;
          a1_pert = 0;
          a0_pert = b2_pert;
        } else {
          // lowpass_2nd
          a0_pert = b2_pert;
          a1_pert = 0;
          a2_pert = 0;
        }

        return {
          order: 2,
          stageType: st.stageType,
          w0: w0_pert,
          Q: Q_pert,
          b1: b1_pert,
          b2: b2_pert,
          a0: a0_pert,
          a1: a1_pert,
          a2: a2_pert
        };
      });

      const perturbedFilter = {
        stages: perturbedStages,
        overallGain: currentFilter.overallGain !== undefined ? currentFilter.overallGain : 1.0,
        filterType
      };
      const mags = freqs.map(f => evalFilterMag(perturbedFilter, toOmega(f)));
      mcCurves.push(mags);

      const fc = measureCharacteristicFreq(freqs, mags, filterType, targetDropDb);
      if (fc !== null && isFinite(fc)) {
        cutoffFreqs.push(fc);
      }
    }

    // Real Op-Amp curve (finite GBWP effect)
    const realOpampMags = freqs.map((f, idx) => {
      const nom = nominalMags[idx];
      if (!isFinite(opamp.gbwp)) return nom;
      const fHz = isRadS ? f / (2 * Math.PI) : f;
      const w = 2 * Math.PI * fHz;
      const beta = 1 / Math.max(1, currentCircuit.Ktot || 1.5);
      const loopGain = (2 * Math.PI * opamp.gbwp) / (w + 1);
      const factor = loopGain / (loopGain + (1 / beta));
      const penaltyDb = 20 * Math.log10(Math.max(1e-4, factor));
      return nom + (fHz > opamp.gbwp / 100 ? penaltyDb : 0);
    });

    // Draw on Canvas
    drawMonteCarloPlot(canvas, freqs, nominalMags, mcCurves, realOpampMags, fMin, fMax, unitLabel);

    // Compute stats
    renderStats(cutoffFreqs, nominalMeasured, fpRef, tol, opamp, filterType, unitLabel, isRadS);
  }

  function evalFilterMag(filterModel, w) {
    let mag = (filterModel.overallGain !== undefined && isFinite(filterModel.overallGain))
      ? Math.abs(filterModel.overallGain)
      : 1.0;

    filterModel.stages.forEach(st => {
      let numMag, denMag;
      if (st.order === 1 || st.stageType === 'lowpass_1st' || st.stageType === 'highpass_1st') {
        const nRe = st.a2 !== undefined ? st.a2 : (st.stageType === 'lowpass_1st' ? st.b2 : 0);
        const nIm = (st.a1 !== undefined ? st.a1 : (st.stageType === 'highpass_1st' ? 1 : 0)) * w;
        numMag = Math.hypot(nRe, nIm);
        denMag = Math.hypot(st.b2, w);
      } else {
        const a0 = st.a0 !== undefined ? st.a0 : (st.stageType === 'highpass_2nd' || st.stageType === 'bandpass_2nd' ? 0 : st.b2);
        const a1 = st.a1 !== undefined ? st.a1 : (st.stageType === 'bandpass_2nd' ? st.b1 : 0);
        const a2 = st.a2 !== undefined ? st.a2 : (st.stageType === 'highpass_2nd' || st.stageType === 'notch_bandstop' ? 1 : 0);
        const nRe = a0 - a2 * w * w;
        const nIm = a1 * w;
        numMag = Math.hypot(nRe, nIm);
        denMag = Math.hypot(st.b2 - w * w, st.b1 * w);
      }
      mag *= numMag / Math.max(1e-12, denMag);
    });

    const db = 20 * Math.log10(Math.max(1e-12, mag));
    return Math.max(-80, Math.min(20, db));
  }

  function drawMonteCarloPlot(canvas, freqs, nominal, curves, realOpamp, fMin, fMax, unitLabel = 'Hz') {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = (rect.width || 800) * dpr;
    canvas.height = (rect.height || 320) * dpr;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const w = rect.width || 800;
    const h = rect.height || 320;
    const pad = { top: 20, right: 30, bottom: 40, left: 55 };
    const pw = w - pad.left - pad.right;
    const ph = h - pad.top - pad.bottom;

    ctx.clearRect(0, 0, w, h);

    const yMin = -60;
    const yMax = 10;

    const getX = (f) => pad.left + (Math.log10(f / fMin) / Math.log10(fMax / fMin)) * pw;
    const getY = (db) => pad.top + ((yMax - db) / (yMax - yMin)) * ph;

    // Grid lines
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;

    for (let db = yMin; db <= yMax; db += 10) {
      const y = getY(db);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + pw, y);
      ctx.stroke();

      ctx.fillStyle = '#6b7280';
      ctx.font = '10.5px Inter, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${db} dB`, pad.left - 8, y + 4);
    }

    // Decade vertical lines
    let curDec = Math.pow(10, Math.floor(Math.log10(fMin)));
    while (curDec <= fMax) {
      if (curDec >= fMin) {
        const x = getX(curDec);
        ctx.beginPath();
        ctx.moveTo(x, pad.top);
        ctx.lineTo(x, pad.top + ph);
        ctx.stroke();

        ctx.fillStyle = '#6b7280';
        ctx.font = '10.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        const label = curDec >= 1e6 ? `${curDec / 1e6}M` : curDec >= 1e3 ? `${curDec / 1e3}k` : `${curDec}`;
        ctx.fillText(label + ' ' + unitLabel, x, pad.top + ph + 18);
      }
      curDec *= 10;
    }

    // Draw 0 dB line
    ctx.strokeStyle = '#9ca3af';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(pad.left, getY(0));
    ctx.lineTo(pad.left + pw, getY(0));
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw Monte Carlo curves
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.18)';
    ctx.lineWidth = 1.2;
    curves.forEach(curve => {
      ctx.beginPath();
      curve.forEach((db, idx) => {
        const x = getX(freqs[idx]);
        const y = getY(db);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    // Draw Real Op-Amp curve (crimson dashed)
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    realOpamp.forEach((db, idx) => {
      const x = getX(freqs[idx]);
      const y = getY(db);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw Nominal curve (bold blue)
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    nominal.forEach((db, idx) => {
      const x = getX(freqs[idx]);
      const y = getY(db);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function formatFreqVal(val, unitLabel) {
    if (val >= 1000) return `${val.toFixed(0)} ${unitLabel}`;
    if (val >= 10) return `${val.toFixed(1)} ${unitLabel}`;
    return `${val.toFixed(2)} ${unitLabel}`;
  }

  function renderStats(cutoffs, nominalFc, nominalFp, tol, opamp, filterType = 'lowpass', unitLabel = 'Hz', isRadS = false) {
    const container = document.getElementById('mcStatsContainer');
    if (!container) return;

    let avg = nominalFc;
    let min = nominalFc;
    let max = nominalFc;
    let stdDev = 0;

    if (cutoffs.length > 0) {
      avg = cutoffs.reduce((a, b) => a + b, 0) / cutoffs.length;
      min = Math.min(...cutoffs);
      max = Math.max(...cutoffs);
      const variance = cutoffs.reduce((sum, c) => sum + Math.pow(c - avg, 2), 0) / cutoffs.length;
      stdDev = Math.sqrt(variance);
    }

    const denomRef = Math.max(1e-6, nominalFc);
    const spreadPercent = ((max - min) / denomRef) * 100;
    const isBand = filterType === 'bandpass' || filterType === 'bandstop';
    const nominalTitle = isBand ? 'Nominal Merkez (f_0)' : 'Nominal Kesim (f_c, -3 dB)';
    const nominalSub = isBand
      ? `Hedef Merkez Frekansı`
      : `f_pass: ${formatFreqVal(nominalFp, unitLabel)}`;
    const nominalHzForGbwp = isRadS ? nominalFc / (2 * Math.PI) : nominalFc;

    container.innerHTML = `
      <div style="background: #fafaf9; border: 1px solid var(--border); padding: 12px 14px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 600; color: var(--muted); text-transform: uppercase;">${nominalTitle}</div>
        <div style="font-size: 18px; font-weight: 700; color: #2563eb; margin-top: 2px;">${formatFreqVal(nominalFc, unitLabel)}</div>
        <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">${nominalSub}</div>
      </div>

      <div style="background: #fafaf9; border: 1px solid var(--border); padding: 12px 14px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 600; color: var(--muted); text-transform: uppercase;">Tolerans Dağılım Aralığı</div>
        <div style="font-size: 16px; font-weight: 700; color: ${spreadPercent > 10 ? '#ea580c' : '#16a34a'}; margin-top: 4px;">
          ${formatFreqVal(min, unitLabel)} — ${formatFreqVal(max, unitLabel)}
        </div>
        <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">Toplam Yayılım: ±${(spreadPercent / 2).toFixed(1)}% (Δ: ${formatFreqVal(max - min, unitLabel)})</div>
      </div>

      <div style="background: #fafaf9; border: 1px solid var(--border); padding: 12px 14px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 600; color: var(--muted); letter-spacing: 0.3px;">STANDART SAPMA (σ)</div>
        <div style="font-size: 18px; font-weight: 700; color: var(--text-h); margin-top: 2px;">±${stdDev >= 10 ? stdDev.toFixed(1) : stdDev.toFixed(2)} ${unitLabel}</div>
        <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">Bileşen Toleransı: ±${(tol * 100).toFixed(0)}%</div>
      </div>

      <div style="background: #fafaf9; border: 1px solid var(--border); padding: 12px 14px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 600; color: var(--muted); text-transform: uppercase;">Op-Amp Bant Genişliği Riski</div>
        <div style="font-size: 15px; font-weight: 700; color: ${opamp.gbwp < nominalHzForGbwp * 50 ? '#dc2626' : '#16a34a'}; margin-top: 4px;">
          ${opamp.gbwp === Infinity ? 'İdeal (Sonsuz)' : opamp.name.split(' ')[0] + ' (' + (opamp.gbwp / 1e6).toFixed(0) + ' MHz)'}
        </div>
        <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">
          ${opamp.gbwp < nominalHzForGbwp * 50 ? '⚠️ GBWP yetersiz; yüksek frekansta bozulma riski!' : '✓ GBWP yeterli (> 50x f_c).'}
        </div>
      </div>
    `;
  }

  return {
    open,
    close
  };
})();

if (typeof window !== 'undefined') {
  window.MonteCarloModal = MonteCarloModal;
}

if (typeof module !== 'undefined') module.exports = MonteCarloModal;

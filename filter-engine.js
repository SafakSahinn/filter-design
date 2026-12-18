/**
 * FilterDesign Studio - Filter Mathematical Engine
 * Based on "Practical Analog and Digital Filter Design" (Chapters 1-4)
 */

const FilterMath = (() => {
  // Complex number helper
  class Complex {
    constructor(re = 0, im = 0) {
      this.re = re;
      this.im = im;
    }
    static from(r, i) { return new Complex(r, i); }
    add(c) { return new Complex(this.re + c.re, this.im + c.im); }
    sub(c) { return new Complex(this.re - c.re, this.im - c.im); }
    mul(c) {
      if (typeof c === 'number') return new Complex(this.re * c, this.im * c);
      return new Complex(this.re * c.re - this.im * c.im, this.re * c.im + this.im * c.re);
    }
    div(c) {
      if (typeof c === 'number') return new Complex(this.re / c, this.im / c);
      const denom = c.re * c.re + c.im * c.im;
      return new Complex((this.re * c.re + this.im * c.im) / denom, (this.im * c.re - this.re * c.im) / denom);
    }
    mag() { return Math.hypot(this.re, this.im); }
    arg() { return Math.atan2(this.im, this.re); }
    neg() { return new Complex(-this.re, -this.im); }
    conj() { return new Complex(this.re, -this.im); }
    sqrt() {
      const r = Math.hypot(this.re, this.im);
      const theta = Math.atan2(this.im, this.re);
      return new Complex(Math.sqrt(r) * Math.cos(theta / 2), Math.sqrt(r) * Math.sin(theta / 2));
    }
  }

  // Calculate order N based on specs (Section 2.2.2, 2.3.2, 2.4.2, 2.5.2)
  function calculateOrder(type, approx, passDb, stopDb, wp, ws) {
    // passDb is positive attenuation e.g. 1.0 dB
    // stopDb is positive attenuation e.g. 40 dB
    const A_pass = Math.abs(passDb);
    const A_stop = Math.abs(stopDb);
    
    let omega_ratio;
    if (type === 'lowpass') {
      omega_ratio = ws / wp;
    } else if (type === 'highpass') {
      omega_ratio = wp / ws;
    } else if (type === 'bandpass') {
      // wp is [wp1, wp2], ws is [ws1, ws2]
      const B = wp[1] - wp[0];
      const w02 = wp[0] * wp[1];
      const ws_equiv1 = Math.abs((ws[0] * ws[0] - w02) / (B * ws[0]));
      const ws_equiv2 = Math.abs((ws[1] * ws[1] - w02) / (B * ws[1]));
      omega_ratio = Math.min(ws_equiv1, ws_equiv2);
    } else if (type === 'bandstop') {
      const B = wp[1] - wp[0];
      const w02 = wp[0] * wp[1];
      const ws_equiv1 = Math.abs((B * ws[0]) / (ws[0] * ws[0] - w02));
      const ws_equiv2 = Math.abs((B * ws[1]) / (ws[1] * ws[1] - w02));
      omega_ratio = 1 / Math.max(ws_equiv1, ws_equiv2);
    }

    if (omega_ratio <= 1.0001) omega_ratio = 1.0001;

    let n = 1;
    const eps = Math.sqrt(Math.pow(10, A_pass / 10) - 1);
    const ratio_val = (Math.pow(10, A_stop / 10) - 1) / (eps * eps);

    if (approx === 'butterworth') {
      // Eq. 2.7
      const num = Math.log10((Math.pow(10, A_stop / 10) - 1) / (Math.pow(10, A_pass / 10) - 1));
      const den = 2 * Math.log10(omega_ratio);
      n = Math.ceil(num / den);
    } else if (approx === 'chebyshev' || approx === 'inv_chebyshev') {
      // Eq. 2.18 / 2.27
      const num = Math.acosh(Math.sqrt(ratio_val));
      const den = Math.acosh(omega_ratio);
      n = Math.ceil(num / den);
    } else if (approx === 'bessel') {
      // Bessel approximation: maximally flat group delay
      const num = Math.log10((Math.pow(10, A_stop / 10) - 1) / (Math.pow(10, A_pass / 10) - 1));
      const den = 2 * Math.log10(omega_ratio);
      n = Math.ceil(1.3 * (num / den));
    } else if (approx === 'elliptic') {
      // Elliptic approximation of order using elliptic modular functions (Eq. 2.37)
      const k = 1 / omega_ratio;
      const k1 = eps / Math.sqrt(Math.pow(10, A_stop / 10) - 1);
      const q = ellipticNominal(k);
      const q1 = ellipticNominal(k1);
      if (q > 0 && q1 > 0) {
        n = Math.ceil(Math.log(q1) / Math.log(q));
      } else {
        // Fallback approximation
        n = Math.max(1, Math.ceil(Math.acosh(Math.sqrt(ratio_val)) / (1.5 * Math.acosh(omega_ratio))));
      }
    }

    return Math.max(1, Math.min(10, n)); // Practical limit 10
  }

  function ellipticNominal(k) {
    if (k >= 1) return 0;
    const kp = Math.sqrt(Math.max(1e-12, 1 - k * k));
    const u = (1 - Math.sqrt(kp)) / (2 * (1 + Math.sqrt(kp)));
    return u + 2 * Math.pow(u, 5) + 15 * Math.pow(u, 9);
  }

  // Exact Landen descending sequence for Jacobian elliptic functions (Orfanidis / Parks-Burrus)
  function ellipLandenSequence(k, kpInitial = null) {
    const v = [k];
    let cur = k;
    for (let i = 0; i < 30 && cur > 1e-15; i++) {
      const kp = (i === 0 && kpInitial !== null)
        ? kpInitial
        : Math.sqrt(Math.max(0, 1 - cur * cur));
      cur = Math.pow(cur / (1 + kp), 2);
      v.push(cur);
    }
    return v;
  }

  function ellipCdReal(u, landenV) {
    let w = Math.cos(u * Math.PI * 0.5);
    for (let m = landenV.length - 1; m >= 1; m--) {
      w = ((1 + landenV[m]) * w) / (1 + landenV[m] * w * w);
    }
    return w;
  }

  function ellipSnReal(u, landenV) {
    let w = Math.sin(u * Math.PI * 0.5);
    for (let m = landenV.length - 1; m >= 1; m--) {
      w = ((1 + landenV[m]) * w) / (1 + landenV[m] * w * w);
    }
    return w;
  }

  function ellipCdComplex(uRe, uIm, landenV) {
    const ar = uRe * Math.PI * 0.5;
    const ai = uIm * Math.PI * 0.5;
    let w = new Complex(Math.cos(ar) * Math.cosh(ai), -Math.sin(ar) * Math.sinh(ai));
    for (let m = landenV.length - 1; m >= 1; m--) {
      const vm = landenV[m];
      const w2 = w.mul(w);
      const num = w.mul(1 + vm);
      const den = new Complex(1 + vm * w2.re, vm * w2.im);
      w = num.div(den);
    }
    return w;
  }

  function ellipSnComplex(uRe, uIm, landenV) {
    const ar = uRe * Math.PI * 0.5;
    const ai = uIm * Math.PI * 0.5;
    let w = new Complex(Math.sin(ar) * Math.cosh(ai), Math.cos(ar) * Math.sinh(ai));
    for (let m = landenV.length - 1; m >= 1; m--) {
      const vm = landenV[m];
      const w2 = w.mul(w);
      const num = w.mul(1 + vm);
      const den = new Complex(1 + vm * w2.re, vm * w2.im);
      w = num.div(den);
    }
    return w;
  }

  // Exact real v such that sn(j * v * K(k), k) = j * y
  function ellipAsnImag(y, landenV) {
    let ym = y;
    for (let m = 0; m < landenV.length - 1; m++) {
      const vm = landenV[m];
      const vm1 = landenV[m + 1];
      ym = (2 * ym) / ((1 + vm1) * (1 + Math.sqrt(1 + vm * vm * ym * ym)));
    }
    return (2 / Math.PI) * Math.asinh(ym);
  }

  // Normalized Prototype Poles and Zeros (Chapter 2)
  // All normalized so omega_pass = 1.0 rad/s (or omega_0 = 1 for Butterworth)
  function getNormalizedPrototype(approx, n, passDb, stopDb) {
    const A_pass = Math.abs(passDb);
    const A_stop = Math.abs(stopDb);
    const eps = Math.sqrt(Math.pow(10, A_pass / 10) - 1);

    const poles = [];
    const zeros = [];
    let gain = 1.0;
    const details = {
      approx,
      n,
      A_pass,
      A_stop,
      eps,
      m_factors: [],
      realPole: null
    };

    if (approx === 'butterworth') {
      // Les Thede Section 2.2: Butterworth Normalized Approximation
      // Eq. 2.7: eps = sqrt(10^(A_pass/10) - 1)
      // Eq. 2.9: R = eps^(-1/n) (circle radius)
      const R = Math.pow(eps, -1 / n);
      details.R = R;

      const numQuadratic = Math.floor(n / 2);
      for (let m = 0; m < numQuadratic; m++) {
        // Eq. 2.10a (even) / Eq. 2.10b (odd): theta_m = ((2*m + 1 + n) / (2*n)) * pi
        const theta = ((2 * m + 1 + n) / (2 * n)) * Math.PI;
        // Eq. 2.11: sigma_m = R * cos(theta_m)
        // Eq. 2.12: omega_m = R * sin(theta_m)
        const sigma = R * Math.cos(theta);
        const omega = R * Math.sin(theta);
        // Eq. 2.16 & 2.17: B1_m = -2*sigma_m, B2_m = sigma_m^2 + omega_m^2 = R^2
        const B1 = -2 * sigma;
        const B2 = sigma * sigma + omega * omega;

        poles.push(new Complex(sigma, omega));
        poles.push(new Complex(sigma, -omega));

        details.m_factors.push({
          m,
          theta_rad: theta,
          theta_deg: (theta * 180) / Math.PI,
          sigma,
          omega,
          B1,
          B2
        });
      }

      // Odd order has one real pole: Eq. 2.13: sigma_R = -R, omega_R = 0
      if (n % 2 !== 0) {
        const sigma_R = -R;
        poles.push(new Complex(sigma_R, 0));
        details.realPole = {
          sigma_R,
          B2: R
        };
      }
      gain = 1.0;
    } else if (approx === 'chebyshev') {
      // Les Thede Section 2.3: Chebyshev Normalized Approximation
      // Eq. 2.23: D = (1/n) * asinh(1/eps)
      const D = (1 / n) * Math.asinh(1 / eps);
      const sinhD = Math.sinh(D);
      const coshD = Math.cosh(D);
      details.D = D;
      details.sinhD = sinhD;
      details.coshD = coshD;

      const numQuadratic = Math.floor(n / 2);
      for (let m = 0; m < numQuadratic; m++) {
        // Eq. 2.24a/b: phi_m = ((2*m + 1) / (2*n)) * pi
        const phi = ((2 * m + 1) / (2 * n)) * Math.PI;
        // Eq. 2.25: sigma_m = -sinh(D) * sin(phi_m)
        // Eq. 2.26: omega_m = cosh(D) * cos(phi_m)
        const sigma = -sinhD * Math.sin(phi);
        const omega = coshD * Math.cos(phi);
        const B1 = -2 * sigma;
        const B2 = sigma * sigma + omega * omega;

        poles.push(new Complex(sigma, omega));
        poles.push(new Complex(sigma, -omega));

        details.m_factors.push({
          m,
          phi_rad: phi,
          phi_deg: (phi * 180) / Math.PI,
          sigma,
          omega,
          B1,
          B2
        });
      }

      // Odd order real pole: Eq. 2.27: sigma_R = -sinh(D)
      if (n % 2 !== 0) {
        const sigma_R = -sinhD;
        poles.push(new Complex(sigma_R, 0));
        details.realPole = {
          sigma_R,
          B2: sinhD
        };
      }

      // Eq. 2.32: For even n, DC gain adjustment G = 10^(0.05 * -A_pass) = 10^(-A_pass / 20)
      if (n % 2 === 0) {
        gain = Math.pow(10, -A_pass / 20);
        details.G_even = gain;
      } else {
        gain = 1.0;
      }
    } else if (approx === 'inv_chebyshev') {
      // Les Thede Section 2.4: Inverse Chebyshev Normalized Approximation
      const eps_s = 1 / Math.sqrt(Math.pow(10, A_stop / 10) - 1);
      const D = (1 / n) * Math.asinh(1 / eps_s);
      const sinhD = Math.sinh(D);
      const coshD = Math.cosh(D);
      details.eps_s = eps_s;
      details.D = D;
      details.sinhD = sinhD;
      details.coshD = coshD;

      const numQuadratic = Math.floor(n / 2);
      for (let m = 0; m < numQuadratic; m++) {
        const phi = ((2 * m + 1) / (2 * n)) * Math.PI;
        const sigma_ch = -sinhD * Math.sin(phi);
        const omega_ch = coshD * Math.cos(phi);
        const den = sigma_ch * sigma_ch + omega_ch * omega_ch;
        
        // Eq. 2.30 & 2.31: Invert Chebyshev poles
        const sigma = sigma_ch / den;
        const omega = -omega_ch / den;
        // Eq. 2.29: Transmission zeros on jw axis: wz = 1 / cos(phi)
        const wz = 1 / Math.cos(phi);

        poles.push(new Complex(sigma, omega));
        poles.push(new Complex(sigma, -omega));
        zeros.push(new Complex(0, wz));
        zeros.push(new Complex(0, -wz));

        const B1 = -2 * sigma;
        const B2 = sigma * sigma + omega * omega;

        details.m_factors.push({
          m,
          phi_rad: phi,
          phi_deg: (phi * 180) / Math.PI,
          sigma,
          omega,
          wz,
          B1,
          B2
        });
      }

      if (n % 2 !== 0) {
        const sigma_R = -1 / sinhD;
        poles.push(new Complex(sigma_R, 0));
        details.realPole = {
          sigma_R,
          B2: Math.abs(sigma_R)
        };
      }
      gain = 1.0;
    } else if (approx === 'elliptic') {
      // Les Thede Section 2.5: Exact Elliptic (Cauer) Normalized Approximation
      // Uses exact Landen transformation & Jacobian elliptic functions (cd, sn, asn)
      // Guarantees passband strictly in [-A_pass, 0] dB and stopband <= -A_stop dB
      const A_pass_eff = Math.max(1e-4, A_pass);
      const A_stop_eff = Math.max(A_pass_eff + 0.5, A_stop);
      const ep = Math.sqrt(Math.pow(10, A_pass_eff / 10) - 1);
      const es = Math.sqrt(Math.pow(10, A_stop_eff / 10) - 1);
      const k1 = Math.min(1 - 1e-12, Math.max(1e-12, ep / es));
      const k1p = Math.sqrt(Math.max(1e-30, 1 - k1 * k1));

      const numQuadratic = Math.floor(n / 2);
      const v_k1p = ellipLandenSequence(k1p, k1);
      let kpProd = 1.0;
      for (let i = 1; i <= numQuadratic; i++) {
        const ui = (2 * i - 1) / n;
        const sVal = ellipSnReal(ui, v_k1p);
        kpProd *= Math.pow(sVal, 4);
      }
      const kp = Math.min(1 - 1e-15, Math.max(1e-15, Math.pow(k1p, n) * kpProd));
      const k = Math.sqrt(Math.max(1e-30, 1 - kp * kp));

      const v_k1 = ellipLandenSequence(k1, k1p);
      const v0 = ellipAsnImag(1 / ep, v_k1) / n;
      const v_k = ellipLandenSequence(k, kp);

      details.k = k;
      details.k1 = k1;
      details.ws = 1 / k;
      details.v0 = v0;

      for (let m = 0; m < numQuadratic; m++) {
        const ui = (2 * m + 1) / n;
        const phi = ((2 * m + 1) / (2 * n)) * Math.PI;
        const zeta = ellipCdReal(ui, v_k);
        const wz = 1 / Math.max(1e-12, k * zeta);
        const cdVal = ellipCdComplex(ui, -v0, v_k);
        // p = j * cd((ui - j*v0)*K(k), k) => re = -Im(cd), im = Re(cd)
        const wp_re = -Math.abs(cdVal.im);
        const wp_im = Math.abs(cdVal.re);

        poles.push(new Complex(wp_re, wp_im));
        poles.push(new Complex(wp_re, -wp_im));
        zeros.push(new Complex(0, wz));
        zeros.push(new Complex(0, -wz));

        const B1 = -2 * wp_re;
        const B2 = wp_re * wp_re + wp_im * wp_im;

        details.m_factors.push({
          m,
          phi_rad: phi,
          phi_deg: (phi * 180) / Math.PI,
          sigma: wp_re,
          omega: wp_im,
          wz,
          B1,
          B2
        });
      }
      if (n % 2 === 1) {
        const snVal = ellipSnComplex(0, v0, v_k);
        const sigma_R = -Math.abs(snVal.im);
        poles.push(new Complex(sigma_R, 0));
        details.realPole = {
          sigma_R,
          B2: Math.abs(sigma_R)
        };
      }
      if (n % 2 === 0) {
        gain = Math.pow(10, -A_pass_eff / 20);
        details.G_even = gain;
      } else {
        gain = 1.0;
      }
    } else if (approx === 'bessel') {
      // Bessel-Thomson: Maximally Flat Group Delay (Normalized tables for n = 1 to 10)
      const besselTable = {
        1: [{ re: -1.0, im: 0 }],
        2: [{ re: -1.5, im: 0.8660 }],
        3: [{ re: -2.3222, im: 0 }, { re: -1.8389, im: 1.7544 }],
        4: [{ re: -2.1038, im: 2.6574 }, { re: -2.8962, im: 0.8672 }],
        5: [{ re: -3.6467, im: 0 }, { re: -3.3520, im: 1.7427 }, { re: -2.3247, im: 3.5710 }],
        6: [{ re: -2.5159, im: 4.4927 }, { re: -3.7357, im: 2.6263 }, { re: -4.2484, im: 0.8675 }],
        7: [{ re: -4.9717, im: 0 }, { re: -4.7083, im: 1.7402 }, { re: -3.9175, im: 3.5154 }, { re: -2.6857, im: 5.4207 }],
        8: [{ re: -2.8389, im: 6.3539 }, { re: -4.0701, im: 4.4073 }, { re: -5.0390, im: 2.6140 }, { re: -5.6044, im: 0.8687 }],
        9: [{ re: -6.2970, im: 0 }, { re: -6.0799, im: 1.7407 }, { re: -5.4410, im: 3.4984 }, { re: -4.3644, im: 5.3056 }, { re: -2.9789, im: 7.2915 }],
        10: [{ re: -3.1077, im: 8.2328 }, { re: -4.5126, im: 6.2087 }, { re: -5.6791, im: 4.3904 }, { re: -6.5414, im: 2.6074 }, { re: -7.0094, im: 0.8690 }]
      };
      const tablePoles = besselTable[n] || besselTable[4];
      // Raw table poles are normalized for unit group delay (tau_0 = 1 s).
      // Scale poles so that |H(j*1)| = 10^(-A_pass / 20) (exact passband edge at Omega_p = 1).
      const targetMag = Math.pow(10, -Math.max(0.01, A_pass) / 20);
      const evalRawBesselMag = (w) => {
        let mag = 1.0;
        tablePoles.forEach(p => {
          if (p.im === 0) {
            const b0 = Math.abs(p.re);
            mag *= b0 / Math.hypot(b0, w);
          } else {
            const B1 = -2 * p.re;
            const B2 = p.re * p.re + p.im * p.im;
            mag *= B2 / Math.hypot(B2 - w * w, B1 * w);
          }
        });
        return mag;
      };
      let lo = 1e-4;
      let hi = 50.0;
      while (evalRawBesselMag(hi) > targetMag && hi < 1e4) hi *= 2;
      for (let iter = 0; iter < 60; iter++) {
        const mid = 0.5 * (lo + hi);
        if (evalRawBesselMag(mid) > targetMag) lo = mid;
        else hi = mid;
      }
      const wScale = 0.5 * (lo + hi);
      details.besselScale = wScale;

      let mIdx = 0;
      tablePoles.forEach(p => {
        const re = p.re / wScale;
        const im = p.im / wScale;
        if (im === 0) {
          poles.push(new Complex(re, 0));
          details.realPole = { sigma_R: re, B2: Math.abs(re) };
        } else {
          poles.push(new Complex(re, im));
          poles.push(new Complex(re, -im));
          const B1 = -2 * re;
          const B2 = re * re + im * im;
          details.m_factors.push({
            m: mIdx++,
            sigma: re,
            omega: im,
            B1,
            B2
          });
        }
      });
      gain = 1.0;
    }

    return { poles, zeros, gain, n, approx, details };
  }

  // Group poles into 1st and 2nd order factors (Section 2.1.3 & Chapter 3)
  function factorPolesAndZeros(poles, zeros) {
    const factors = [];
    const usedPoles = new Array(poles.length).fill(false);
    const usedZeros = new Array(zeros.length).fill(false);

    // 1. Group complex conjugate pole pairs
    for (let i = 0; i < poles.length; i++) {
      if (usedPoles[i]) continue;
      const p1 = poles[i];

      if (Math.abs(p1.im) < 1e-6) {
        // Real pole (1st order factor: s - p1.re)
        usedPoles[i] = true;
        factors.push({
          order: 1,
          poles: [p1],
          zeros: [],
          // denominator: s + b0 where b0 = -p1.re
          b0: -p1.re,
          b1: 1,
          b2: 0,
          a0: -p1.re, // normalized DC gain = 1
          a1: 0,
          a2: 0
        });
      } else {
        // Find conjugate
        let conjIdx = -1;
        for (let j = i + 1; j < poles.length; j++) {
          if (!usedPoles[j] && Math.abs(poles[j].re - p1.re) < 1e-4 && Math.abs(poles[j].im + p1.im) < 1e-4) {
            conjIdx = j;
            break;
          }
        }
        if (conjIdx !== -1) {
          usedPoles[i] = true;
          usedPoles[conjIdx] = true;
          const p2 = poles[conjIdx];
          
          // (s - p1)(s - p2) = s^2 - 2*re*s + (re^2 + im^2)
          const b1 = -2 * p1.re;
          const b2 = p1.re * p1.re + p1.im * p1.im;

          // Check if there are complex zeros to pair
          let pairedZeros = [];
          let a0 = b2, a1 = 0, a2 = 0;

          // Find jw zero pair
          for (let z = 0; z < zeros.length; z++) {
            if (!usedZeros[z]) {
              for (let z2 = z + 1; z2 < zeros.length; z2++) {
                if (!usedZeros[z2] && Math.abs(zeros[z].im + zeros[z2].im) < 1e-4) {
                  usedZeros[z] = true;
                  usedZeros[z2] = true;
                  pairedZeros = [zeros[z], zeros[z2]];
                  const wz2 = zeros[z].im * zeros[z].im;
                  // For notch / transmission zero biquad stage, normalize DC gain:
                  // H(s) = ( (b2/wz^2)*s^2 + b2 ) / (s^2 + b1*s + b2)
                  // At s=0, H(0) = b2/b2 = 1.0 (0 dB); at s=jwz, num = 0 (-inf dB).
                  a0 = b2;
                  a1 = 0;
                  a2 = b2 / wz2;
                  break;
                }
              }
              if (pairedZeros.length > 0) break;
            }
          }

          factors.push({
            order: 2,
            poles: [p1, p2],
            zeros: pairedZeros,
            // quadratic: (a2*s^2 + a1*s + a0) / (s^2 + b1*s + b2)
            b2: b2, // constant term in s^2 + b1*s + b2
            b1: b1,
            a0: a0,
            a1: a1,
            a2: a2,
            Q: Math.sqrt(b2) / b1,
            w0: Math.sqrt(b2)
          });
        }
      }
    }

    return factors;
  }

  // Unnormalize Filter to target frequency and selectivity (Chapter 3)
  // Section 3.1: LP, Section 3.2: HP, Section 3.3: BP, Section 3.4: BS
  // Supports both Hz (default, converts via w = 2*pi*f) and rad/s (direct w)
  function unnormalizeFilter(prototype, filterType, fpass, fstop, isRadS = false) {
    const { poles, zeros, gain, n } = prototype;
    const stages = [];
    
    // Convert to angular frequency (rad/s)
    const toOmega = (val) => (isRadS ? val : 2 * Math.PI * val);

    if (filterType === 'lowpass') {
      const isInvCheby = prototype.approx === 'inv_chebyshev';
      const wp = isInvCheby 
        ? (Array.isArray(fstop) ? toOmega(fstop[0]) : toOmega(fstop))
        : (Array.isArray(fpass) ? toOmega(fpass[0]) : toOmega(fpass));
      const rawFactors = factorPolesAndZeros(poles, zeros);

      rawFactors.forEach(factor => {
        if (factor.order === 1) {
          // Section 3.1.1: Handling a first-order factor
          // s -> s / wp => (s/wp + b0) = (s + b0 * wp) / wp
          // H(s) = b2 / (s + b2) where b2 = b0 * wp
          const b2 = factor.b0 * wp;
          stages.push({
            order: 1,
            stageType: 'lowpass_1st',
            b1: 1,
            b2: b2,
            a2: b2,
            poles: [new Complex(factor.poles[0].re * wp, 0)],
            zeros: [],
            w0: b2,
            Q: 0.5
          });
        } else {
          // Section 3.1.2: Handling a second-order factor
          // (s/wp)^2 + b1*(s/wp) + b2 => s^2 + (b1*wp)*s + (b2*wp^2)
          const b1_un = factor.b1 * wp;
          const b2_un = factor.b2 * wp * wp;
          let a0_un = b2_un;
          let a2_un = 0;

          const scaledPoles = factor.poles.map(p => new Complex(p.re * wp, p.im * wp));
          const scaledZeros = factor.zeros.map(z => new Complex(z.re * wp, z.im * wp));

          if (factor.zeros.length > 0) {
            // Complex zeros: s^2 + wz^2 => s^2 + (wz*wp)^2
            // For proper lowpass transmission zero biquad, normalize DC gain to 1.0 (0 dB):
            // H(s) = ( (b2/wz^2)*s^2 + b2 ) / (s^2 + b1*s + b2)
            const wz_un = factor.zeros[0].im * wp;
            const wz2_un = wz_un * wz_un;
            a0_un = b2_un;
            a2_un = b2_un / wz2_un;
          }

          stages.push({
            order: 2,
            stageType: factor.zeros.length > 0 ? 'notch_lowpass' : 'lowpass_2nd',
            b1: b1_un,
            b2: b2_un,
            a0: a0_un,
            a1: 0,
            a2: a2_un,
            poles: scaledPoles,
            zeros: scaledZeros,
            w0: Math.sqrt(b2_un),
            Q: Math.sqrt(b2_un) / b1_un
          });
        }
      });
    } else if (filterType === 'highpass') {
      const isInvCheby = prototype.approx === 'inv_chebyshev';
      const wp = isInvCheby
        ? (Array.isArray(fstop) ? toOmega(fstop[0]) : toOmega(fstop))
        : (Array.isArray(fpass) ? toOmega(fpass[0]) : toOmega(fpass));
      const rawFactors = factorPolesAndZeros(poles, zeros);

      rawFactors.forEach(factor => {
        if (factor.order === 1) {
          // Section 3.2.1: First-order highpass
          // s -> wp / s => H(s) = s / (s + wp / b0)
          const b2 = wp / factor.b0;
          stages.push({
            order: 1,
            stageType: 'highpass_1st',
            b1: 1,
            b2: b2,
            a1: 1,
            poles: [new Complex(-b2, 0)],
            zeros: [new Complex(0, 0)],
            w0: b2,
            Q: 0.5
          });
        } else {
          // Section 3.2.2: Second-order highpass
          // s -> wp / s => H(s) = s^2 / (s^2 + (b1*wp/b2)*s + (wp^2/b2))
          // With transmission zeros +-jwz: H(s) = (s^2 + (wp/wz)^2) / (s^2 + (b1*wp/b2)*s + (wp^2/b2))
          const b2_un = (wp * wp) / factor.b2;
          const b1_un = (factor.b1 * wp) / factor.b2;

          const p1 = factor.poles[0];
          const d = p1.re * p1.re + p1.im * p1.im;
          const unPoles = [
            new Complex((wp * p1.re) / d, (-wp * p1.im) / d),
            new Complex((wp * p1.re) / d, (wp * p1.im) / d)
          ];

          let a0_un = 0;
          let unZeros = [new Complex(0, 0), new Complex(0, 0)];
          if (factor.zeros && factor.zeros.length > 0 && Math.abs(factor.zeros[0].im) > 1e-9) {
            const wz_un = wp / Math.abs(factor.zeros[0].im);
            a0_un = wz_un * wz_un;
            unZeros = [new Complex(0, wz_un), new Complex(0, -wz_un)];
          }

          stages.push({
            order: 2,
            stageType: 'highpass_2nd',
            b1: b1_un,
            b2: b2_un,
            a2: 1,
            a1: 0,
            a0: a0_un,
            poles: unPoles,
            zeros: unZeros,
            w0: Math.sqrt(b2_un),
            Q: Math.sqrt(b2_un) / b1_un
          });
        }
      });
    } else if (filterType === 'bandpass') {
      // Section 3.3: Exact Bandpass transformation
      // S = (s^2 + w0^2) / (B * s)
      const isInvCheby = prototype.approx === 'inv_chebyshev';
      const wp1 = Array.isArray(fpass) ? toOmega(fpass[0]) : toOmega(fpass * 0.7);
      const wp2 = Array.isArray(fpass) ? toOmega(fpass[1]) : toOmega(fpass * 1.4);
      const B_pass = Math.abs(wp2 - wp1);
      const w02 = wp1 * wp2;
      const w0 = Math.sqrt(w02);
      let B = B_pass;
      if (isInvCheby && Array.isArray(fstop) && fstop.length >= 2) {
        const ws1 = toOmega(fstop[0]);
        const ws2 = toOmega(fstop[1]);
        const r1 = Math.abs((ws1 * ws1 - w02) / (B_pass * ws1));
        const r2 = Math.abs((ws2 * ws2 - w02) / (B_pass * ws2));
        const omegaRatio = Math.max(1.0001, Math.min(r1, r2));
        B = B_pass * omegaRatio;
      }

      const rawFactors = factorPolesAndZeros(poles, zeros);

      rawFactors.forEach(factor => {
        if (factor.order === 1) {
          // Section 3.3.1: 1st order LP -> 2nd order BP
          // H_BP(s) = (b0*B)*s / (s^2 + (b0*B)*s + w0^2)
          const b1 = factor.b0 * B;
          const b2 = w02;
          const disc = b1 * b1 - 4 * b2;
          const stPoles = disc >= 0
            ? [new Complex((-b1 + Math.sqrt(disc)) / 2, 0), new Complex((-b1 - Math.sqrt(disc)) / 2, 0)]
            : [new Complex(-b1 / 2, Math.sqrt(-disc) / 2), new Complex(-b1 / 2, -Math.sqrt(-disc) / 2)];
          stages.push({
            order: 2,
            stageType: 'bandpass_2nd',
            b1: b1,
            b2: b2,
            a1: b1,
            a0: 0,
            a2: 0,
            poles: stPoles,
            zeros: [new Complex(0, 0)],
            w0: w0,
            Q: w0 / b1
          });
        } else {
          // Section 3.3.2: Exact 2nd order LP -> two 2nd order BP stages
          // Each LP pole p maps via s^2 - (B*p)*s + w0^2 = 0:
          // s_{1,2} = (B*p)/2 +- sqrt((B*p/2)^2 - w0^2)
          const p = factor.poles[0];
          const halfBp = new Complex((B * p.re) / 2, (B * p.im) / 2);
          const discSqrt = halfBp.mul(halfBp).sub(new Complex(w02, 0)).sqrt();
          const sRoots = [halfBp.add(discSqrt), halfBp.sub(discSqrt)];

          // Sort roots by |s| descending so pairing with zeros is consistent
          sRoots.sort((r1, r2) => r2.mag() - r1.mag());

          const pairData = sRoots.map(sr => {
            const b1k = -2 * sr.re;
            const b2k = sr.re * sr.re + sr.im * sr.im;
            const w0k = Math.sqrt(b2k);
            return {
              b1: b1k,
              b2: b2k,
              w0: w0k,
              Q: w0k / b1k,
              poles: [new Complex(sr.re, Math.abs(sr.im)), new Complex(sr.re, -Math.abs(sr.im))]
            };
          });

          const hasZeros = factor.zeros && factor.zeros.length > 0 && Math.abs(factor.zeros[0].im) > 1e-9;
          if (hasZeros) {
            // Finite transmission zeros +-j*wz map to two pairs +-j*wz1, +-j*wz2
            // with wz1 > w0 > wz2, wz1*wz2 = w0^2, wz1 - wz2 = B*wz
            const wz = Math.abs(factor.zeros[0].im);
            const Bwz = B * wz;
            const rad = Math.sqrt(Bwz * Bwz + 4 * w02);
            const wzPair = [(rad + Bwz) / 2, (rad - Bwz) / 2]; // [high, low]
            const a2Stage = Math.sqrt(factor.a2); // a2_1 * a2_2 = factor.a2 = b2 / wz^2

            pairData.forEach((pd, idx) => {
              const wzk = wzPair[idx];
              stages.push({
                order: 2,
                stageType: 'notch_bandpass',
                b1: pd.b1,
                b2: pd.b2,
                a2: a2Stage,
                a1: 0,
                a0: a2Stage * wzk * wzk,
                poles: pd.poles,
                zeros: [new Complex(0, wzk), new Complex(0, -wzk)],
                w0: pd.w0,
                Q: pd.Q
              });
            });
          } else {
            // All-pole LP -> product of numerators must equal b2 * (B*s)^2
            const scaleG = Math.sqrt((factor.b2 * B * B) / (pairData[0].b1 * pairData[1].b1));
            pairData.forEach(pd => {
              const a1k = scaleG * pd.b1;
              stages.push({
                order: 2,
                stageType: 'bandpass_2nd',
                b1: pd.b1,
                b2: pd.b2,
                a1: a1k,
                a0: 0,
                a2: 0,
                poles: pd.poles,
                zeros: [new Complex(0, 0)],
                w0: pd.w0,
                Q: pd.Q
              });
            });
          }
        }
      });
    } else if (filterType === 'bandstop') {
      // Section 3.4: Exact Bandstop transformation
      // S = (B * s) / (s^2 + w0^2)
      const isInvCheby = prototype.approx === 'inv_chebyshev';
      const wp1 = Array.isArray(fpass) ? toOmega(fpass[0]) : toOmega(fpass * 0.7);
      const wp2 = Array.isArray(fpass) ? toOmega(fpass[1]) : toOmega(fpass * 1.4);
      const B_pass = Math.abs(wp2 - wp1);
      const w02 = wp1 * wp2;
      const w0 = Math.sqrt(w02);
      let B = B_pass;
      if (isInvCheby && Array.isArray(fstop) && fstop.length >= 2) {
        const ws1 = toOmega(fstop[0]);
        const ws2 = toOmega(fstop[1]);
        const e1 = Math.abs((B_pass * ws1) / (ws1 * ws1 - w02));
        const e2 = Math.abs((B_pass * ws2) / (ws2 * ws2 - w02));
        const omegaRatio = Math.max(1.0001, 1 / Math.max(e1, e2));
        B = B_pass / omegaRatio;
      }

      const rawFactors = factorPolesAndZeros(poles, zeros);
      rawFactors.forEach(factor => {
        if (factor.order === 1) {
          // 1st order LP -> 2nd order BS notch:
          // H_BS(s) = (s^2 + w0^2) / (s^2 + (B/b0)*s + w0^2)
          const b1 = B / factor.b0;
          const b2 = w02;
          const disc = b1 * b1 - 4 * b2;
          const stPoles = disc >= 0
            ? [new Complex((-b1 + Math.sqrt(disc)) / 2, 0), new Complex((-b1 - Math.sqrt(disc)) / 2, 0)]
            : [new Complex(-b1 / 2, Math.sqrt(-disc) / 2), new Complex(-b1 / 2, -Math.sqrt(-disc) / 2)];
          stages.push({
            order: 2,
            stageType: 'notch_bandstop',
            b1: b1,
            b2: b2,
            a2: 1,
            a1: 0,
            a0: w02,
            poles: stPoles,
            zeros: [new Complex(0, w0), new Complex(0, -w0)],
            w0: w0,
            Q: w0 / b1
          });
        } else {
          // Exact 2nd order LP -> two 2nd order BS stages (total 4th order)
          // Each LP pole p maps via s^2 - (B/p)*s + w0^2 = 0:
          // s_{1,2} = q +- sqrt(q^2 - w0^2), where q = B / (2*p)
          const p = factor.poles[0];
          const q = new Complex(B / 2, 0).div(p);
          const discSqrt = q.mul(q).sub(new Complex(w02, 0)).sqrt();
          const sRoots = [q.add(discSqrt), q.sub(discSqrt)];
          sRoots.sort((r1, r2) => r2.mag() - r1.mag());

          const hasZeros = factor.zeros && factor.zeros.length > 0 && Math.abs(factor.zeros[0].im) > 1e-9;
          let wzPair = [w0, w0];
          if (hasZeros) {
            const wz = Math.abs(factor.zeros[0].im);
            const BdivWz = B / wz;
            const rad = Math.sqrt(BdivWz * BdivWz + 4 * w02);
            wzPair = [(rad + BdivWz) / 2, (rad - BdivWz) / 2];
          }

          sRoots.forEach((sr, idx) => {
            const b1k = -2 * sr.re;
            const b2k = sr.re * sr.re + sr.im * sr.im;
            const w0k = Math.sqrt(b2k);
            const wzk = wzPair[idx];
            stages.push({
              order: 2,
              stageType: 'notch_bandstop',
              b1: b1k,
              b2: b2k,
              a2: 1,
              a1: 0,
              a0: wzk * wzk,
              poles: [new Complex(sr.re, Math.abs(sr.im)), new Complex(sr.re, -Math.abs(sr.im))],
              zeros: [new Complex(0, wzk), new Complex(0, -wzk)],
              w0: w0k,
              Q: w0k / b1k
            });
          });
        }
      });
    }

    return { stages, overallGain: gain, filterType, isRadS };
  }

  // Calculate Frequency Response H(jw) (Section 3.5.1)
  function computeFrequencyResponse(filterModel, fMin, fMax, numPoints = 300) {
    const freqs = [];
    const magDb = [];
    const phaseDeg = [];
    const groupDelay = [];

    const safeMin = Math.max(1e-4, fMin);
    const safeMax = Math.max(safeMin * 1.1, fMax);
    const logMin = Math.log10(safeMin);
    const logMax = Math.log10(safeMax);
    const step = (logMax - logMin) / (numPoints - 1);

    for (let i = 0; i < numPoints; i++) {
      const f = Math.pow(10, logMin + i * step);
      const w = 2 * Math.PI * f;
      const s = new Complex(0, w);

      let totalH = new Complex(filterModel.overallGain, 0);

      filterModel.stages.forEach(st => {
        let num, den;
        if (st.order === 1) {
          // 1st order: (a1*s + a2) / (s + b2)
          const nRe = (st.a2 || 0);
          const nIm = (st.a1 || 0) * w;
          num = new Complex(nRe, nIm);
          den = new Complex(st.b2, w);
        } else {
          // 2nd order: (a2*s^2 + a1*s + a0) / (s^2 + b1*s + b2)
          // s^2 = -w^2, s = jw
          const nRe = (st.a0 || 0) - (st.a2 || 0) * w * w;
          const nIm = (st.a1 || 0) * w;
          num = new Complex(nRe, nIm);

          const dRe = st.b2 - w * w;
          const dIm = st.b1 * w;
          den = new Complex(dRe, dIm);
        }

        const stageH = num.div(den);
        totalH = totalH.mul(stageH);
      });

      freqs.push(f);
      const mag = totalH.mag();
      const db = 20 * Math.log10(Math.max(1e-12, mag));
      magDb.push(db);

      let deg = (totalH.arg() * 180) / Math.PI;
      phaseDeg.push(deg);
    }

    // Group delay = - d(phase)/dw
    for (let i = 0; i < numPoints; i++) {
      if (i === 0) {
        groupDelay.push(0);
      } else {
        const dw = 2 * Math.PI * (freqs[i] - freqs[i - 1]);
        let dPhi = ((phaseDeg[i] - phaseDeg[i - 1]) * Math.PI) / 180;
        // Unwrap phase jump
        if (dPhi > Math.PI) dPhi -= 2 * Math.PI;
        if (dPhi < -Math.PI) dPhi += 2 * Math.PI;
        groupDelay.push(-dPhi / dw);
      }
    }

    return { freqs, magDb, phaseDeg, groupDelay };
  }

  // Time-domain Step Response calculation via Bilinear Transform (Biquad IIR)
  function computeStepResponse(filterModel, tMax, numPoints = 250) {
    const times = [];
    const stepResponse = [];
    const dt = tMax / (numPoints - 1);
    const K = 2 / dt;
    const K2 = K * K;

    // Convert each analog stage into a discrete-time IIR filter
    const digitalStages = filterModel.stages.map(st => {
      if (st.order === 1) {
        const a1 = st.a1 || 0;
        const a0 = st.a2 || 0; // in 1st order LP, a0 = b2
        const b2 = st.b2;

        const a_d0 = K + b2;
        const a_d1 = b2 - K;
        const b_n0 = a1 * K + a0;
        const b_n1 = a0 - a1 * K;

        return {
          order: 1,
          b0: b_n0 / a_d0,
          b1: b_n1 / a_d0,
          a1: a_d1 / a_d0,
          x1: 0,
          y1: 0
        };
      } else {
        const a2 = st.a2 || 0;
        const a1 = st.a1 || 0;
        const a0 = (st.a0 !== undefined) ? st.a0 : st.b2;
        const b1 = st.b1;
        const b2 = st.b2;

        const a_d0 = K2 + b1 * K + b2;
        const a_d1 = 2 * (b2 - K2);
        const a_d2 = K2 - b1 * K + b2;

        const b_n0 = a2 * K2 + a1 * K + a0;
        const b_n1 = 2 * (a0 - a2 * K2);
        const b_n2 = a2 * K2 - a1 * K + a0;

        return {
          order: 2,
          b0: b_n0 / a_d0,
          b1: b_n1 / a_d0,
          b2: b_n2 / a_d0,
          a1: a_d1 / a_d0,
          a2: a_d2 / a_d0,
          x1: 0,
          x2: 0,
          y1: 0,
          y2: 0
        };
      }
    });

    for (let i = 0; i < numPoints; i++) {
      const t = i * dt;
      let u = 1.0; // Unit step input

      // Cascade propagation
      digitalStages.forEach(ds => {
        let y;
        if (ds.order === 1) {
          y = ds.b0 * u + ds.b1 * ds.x1 - ds.a1 * ds.y1;
          ds.x1 = u;
          ds.y1 = y;
        } else {
          y = ds.b0 * u + ds.b1 * ds.x1 + ds.b2 * ds.x2 - ds.a1 * ds.y1 - ds.a2 * ds.y2;
          ds.x2 = ds.x1;
          ds.x1 = u;
          ds.y2 = ds.y1;
          ds.y1 = y;
        }
        u = y;
      });

      times.push(t);
      stepResponse.push(u * (filterModel.overallGain || 1.0));
    }

    return { times, stepResponse };
  }

  return {
    Complex,
    calculateOrder,
    getNormalizedPrototype,
    factorPolesAndZeros,
    unnormalizeFilter,
    computeFrequencyResponse,
    computeStepResponse
  };
})();

if (typeof module !== 'undefined') module.exports = FilterMath;

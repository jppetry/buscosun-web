/**
 * F17 — shared statistics and the application of the forms A, B, C (freeze-f17.json `forms`). A and B are applied through the ENGINE's
 * `snowFactorOf` (src/pointForecast/fusion/alpineSnow.ts), so the judged numbers are those of the engine function; C is script only.
 */
import { snowFactorOf, xA, xB, isSnowWindow, probit, ALPINE_SNOW_K_MIN, ALPINE_SNOW_K_MAX } from '../../src/pointForecast/fusion/alpineSnow.ts';

export const MEMBERS_C = ['f15', 'd2', 'eu', 'ifs', 'aifs'];
export const WET = 0.96;

// --- linear algebra (small dense) ---
export function solveSym(A, b) {   // Gaussian elimination with partial pivoting; returns null when singular
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
export function invSym(A) { const n = A.length; const cols = []; for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; const c = solveSym(A, e); if (!c) return null; cols.push(c); } return A.map((_, i) => cols.map((c) => c[i])); }
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const phiN = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);

/** Probit by Fisher scoring (IRLS). X rows, y in {0,1}. */
export function fitProbit(X, y) {
  const p = X[0].length; let beta = new Array(p).fill(0), iter = 0, conv = false;
  for (; iter < 100; iter++) {
    const H = Array.from({ length: p }, () => new Array(p).fill(0)), g = new Array(p).fill(0);
    for (let i = 0; i < X.length; i++) {
      const z = dot(beta, X[i]), P = Math.min(1 - 1e-10, Math.max(1e-10, probit(z))), f = phiN(z);
      const w = (f * f) / (P * (1 - P)), s = (f * (y[i] - P)) / (P * (1 - P));
      for (let a = 0; a < p; a++) { g[a] += s * X[i][a]; for (let b = 0; b <= a; b++) H[a][b] += w * X[i][a] * X[i][b]; }
    }
    for (let a = 0; a < p; a++) for (let b = a + 1; b < p; b++) H[a][b] = H[b][a];
    const step = solveSym(H, g); if (!step) break;
    beta = beta.map((v, i) => v + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-9) { conv = true; var info = H; break; }
    var info = H;
  }
  const cov = invSym(info);
  return { beta, se: cov ? cov.map((r, i) => Math.sqrt(Math.max(0, r[i]))) : null, iter, converged: conv, n: X.length };
}

/** Quasi-Poisson GLM, log link, offset, by IRLS; SE with the Pearson dispersion. */
export function fitQuasiPoisson(X, y, off) {
  const p = X[0].length; let beta = new Array(p).fill(0), iter = 0, conv = false, XtWX = null;
  beta[0] = Math.log(y.reduce((a, b) => a + b, 0) / off.reduce((a, o) => a + Math.exp(o), 0));
  for (; iter < 100; iter++) {
    XtWX = Array.from({ length: p }, () => new Array(p).fill(0)); const g = new Array(p).fill(0);
    for (let i = 0; i < X.length; i++) {
      const mu = Math.exp(off[i] + dot(beta, X[i]));
      for (let a = 0; a < p; a++) { g[a] += (y[i] - mu) * X[i][a]; for (let b = 0; b <= a; b++) XtWX[a][b] += mu * X[i][a] * X[i][b]; }
    }
    for (let a = 0; a < p; a++) for (let b = a + 1; b < p; b++) XtWX[a][b] = XtWX[b][a];
    const step = solveSym(XtWX, g); if (!step) break;
    beta = beta.map((v, i) => v + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-9) { conv = true; break; }
  }
  let pear = 0; for (let i = 0; i < X.length; i++) { const mu = Math.exp(off[i] + dot(beta, X[i])); pear += ((y[i] - mu) ** 2) / mu; }
  const phi = pear / Math.max(1, X.length - p), cov = invSym(XtWX);
  return { beta, se: cov ? cov.map((r, i) => Math.sqrt(Math.max(0, phi * r[i]))) : null, phi, iter, converged: conv, n: X.length };
}

/** Non-negative least squares (Lawson–Hanson). */
export function nnls(A, b) {
  const n = A[0].length, x = new Array(n).fill(0), P = new Set();
  const AtA = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => A.reduce((s, r) => s + r[i] * r[j], 0)));
  const Atb = Array.from({ length: n }, (_, i) => A.reduce((s, r, k) => s + r[i] * b[k], 0));
  const grad = () => Atb.map((v, i) => v - AtA[i].reduce((s, a, j) => s + a * x[j], 0));
  const solveP = () => { const idx = [...P]; const s = solveSym(idx.map((i) => idx.map((j) => AtA[i][j])), idx.map((i) => Atb[i])); const z = new Array(n).fill(0); if (s) idx.forEach((i, k) => { z[i] = s[k]; }); return z; };
  for (let outer = 0; outer < 50; outer++) {
    const w = grad(); let best = -1, bv = 1e-10;
    for (let i = 0; i < n; i++) if (!P.has(i) && w[i] > bv) { bv = w[i]; best = i; }
    if (best < 0) break;
    P.add(best);
    for (let inner = 0; inner < 50; inner++) {
      const z = solveP();
      if ([...P].every((i) => z[i] > 0)) { for (let i = 0; i < n; i++) x[i] = z[i]; break; }
      let alpha = 1; for (const i of P) if (z[i] <= 0) alpha = Math.min(alpha, x[i] / (x[i] - z[i]));
      for (let i = 0; i < n; i++) x[i] += alpha * (z[i] - x[i]);
      for (const i of [...P]) if (x[i] <= 1e-12) { P.delete(i); x[i] = 0; }
    }
  }
  return x;
}

// --- truth ---
export const rhoOf = (rows) => { let a = 0, b = 0; for (const o of rows) if ((o.hn >= 5 || o.hnw >= 5) && o.hnw > 0 && o.hn > 0) { a += o.hnw; b += o.hn; } return b > 0 ? (100 * a) / b : null; };
export const wObs = (o, rho) => (o.hnw > 0 ? o.hnw : (o.hn * rho) / 100);

// --- fit of A, B, C on a train set (rows of features.json with truth) ---
export function fitAll(train) {
  const rho = rhoOf(train);
  const sw = train.filter((o) => isSnowWindow(o.x));
  const A = fitProbit(sw.map((o) => xA(o.x)), sw.map((o) => (o.hn >= 1 ? 1 : 0)));
  // cut: largest c <= 0.5 on a 0.01 grid with train POD >= 0.92 (all train snow days)
  const snowObs = train.filter((o) => o.hn >= 1);
  const podAt = (c) => { const co = { a: { beta: A.beta, cut: c }, b: { beta: [0, 0, 0, 0, 0, 0] } }; let hit = 0; for (const o of snowObs) if (o.x.SW * snowFactorOf(o.x, 1, co) >= WET) hit++; return hit / snowObs.length; };
  let cut = 0, podTrain = podAt(0);
  for (let c = 50; c >= 0; c--) { const pd = podAt(c / 100); if (pd >= 0.92) { cut = c / 100; podTrain = pd; break; } }
  const kept = sw.filter((o) => probit(dot(A.beta, xA(o.x))) >= cut);
  const B = fitQuasiPoisson(kept.map((o) => xB(o.x)), kept.map((o) => wObs(o, rho)), kept.map((o) => Math.log(o.x.SW)));
  // C: member weights by sector x region (NNLS), then the GLM of B on the mixed base
  const full = kept.filter((o) => MEMBERS_C.every((m) => m === 'f15' || o.mem[m]));
  const memVec = (o) => MEMBERS_C.map((m) => (m === 'f15' ? o.x.SW : o.mem[m].sw));
  const weights = {}, fitW = (rows) => nnls(rows.map(memVec), rows.map((o) => wObs(o, rho)));
  let C = { n: full.length, scored: full.length >= 100 };
  if (C.scored) {
    const global = fitW(full);
    for (const reg of ['north', 'inner', 'south']) {
      const rr = full.filter((o) => o.x.region === reg), wReg = rr.length >= 100 ? fitW(rr) : global;
      for (const sec of ['N', 'E', 'S', 'W']) { const rc = rr.filter((o) => o.x.sector === sec); weights[`${sec}|${reg}`] = { w: rc.length >= 100 ? fitW(rc) : wReg, n: rc.length, from: rc.length >= 100 ? 'cell' : rr.length >= 100 ? 'region' : 'global' }; }
    }
    const base = (o) => dot(weights[`${o.x.sector}|${o.x.region}`].w, memVec(o));
    const rc = full.filter((o) => base(o) > 0);
    const glm = fitQuasiPoisson(rc.map((o) => xB(o.x)), rc.map((o) => wObs(o, rho)), rc.map((o) => Math.log(base(o))));
    C = { ...C, members: MEMBERS_C, weights, global, glm };
  }
  return { rhoTrain: rho, trainRows: train.length, snowWindows: sw.length, A: { ...A, cut, podTrain }, B, C };
}

/** Forecast water of a row under a form, given a fit. */
export function applyForm(form, fit, o) {
  const x = o.x;
  if (form === 'raw' || !isSnowWindow(x)) return x.SW;
  const co = { a: { beta: fit.A.beta, cut: fit.A.cut }, b: { beta: fit.B.beta } };
  if (form === 'A') return x.SW * snowFactorOf(x, 1, co);
  if (form === 'B') return x.SW * snowFactorOf(x, 2, co);
  // C
  const kA = snowFactorOf(x, 1, co); if (kA === 0) return 0;
  if (!fit.C.scored || !MEMBERS_C.every((m) => m === 'f15' || o.mem[m])) return x.SW * snowFactorOf(x, 2, co);
  const w = fit.C.weights[`${x.sector}|${x.region}`].w, base = dot(w, MEMBERS_C.map((m) => (m === 'f15' ? x.SW : o.mem[m].sw)));
  if (!(base > 0)) return x.SW * snowFactorOf(x, 2, co);
  const k = Math.min(ALPINE_SNOW_K_MAX, Math.max(ALPINE_SNOW_K_MIN, (base * Math.exp(dot(fit.C.glm.beta, xB(x)))) / x.SW));
  return x.SW * k;
}

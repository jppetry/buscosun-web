/** HD rain radar — the ribbon: precipitation at the place from −2 h to +2 h, forecast lighter, and the time slider in one. */
import { hdClock, hdTone } from './hdSay';
import type { HdSample } from './hdStack';

const PAD = 8, MIN = 60_000;
/** Pointer position → minutes. */
export function hdRibbonT(c: HTMLCanvasElement, clientX: number): number { const r = c.getBoundingClientRect(); return ((clientX - r.left - PAD) / (r.width - 2 * PAD)) * 240 - 120; }

/** The forecast in the same colour, lighter (opaque, so that neighbouring bars leave no stripes). */
const pale = (hex: string): string => `rgb(${[1, 3, 5].map((i, k) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.72 + [244, 238, 223][k] * 0.28)).join()})`;

export function hdRibbon(c: HTMLCanvasElement, series: readonly HdSample[], t: number, now: number, end: number): void {
  const d = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, W = Math.round(w * d), H = Math.round(h * d), g = c.getContext('2d'); if (!g || !w) return;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const base = h - 22, X = (m: number) => PAD + ((m + 120) / 240) * (w - 2 * PAD), font = getComputedStyle(c).fontFamily;
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = '#ede6d3'; g.beginPath(); g.roundRect(0, 0, w, base, 12); g.fill();
  g.save(); g.clip(); g.fillStyle = 'rgba(250,246,234,.55)'; g.fillRect(X(0), 0, w, base);
  const top = (mm: number) => (mm < 0.08 ? 0 : 5 + Math.max(0, Math.min(1, Math.log(mm / 0.08) / Math.log(900))) * (base - 14)), bw = (w - 2 * PAD) / 240 + 0.6;
  for (let i = 0; i < series.length - 1; i++) {
    const a = series[i], b = series[i + 1], n = b.t - a.t;
    for (let k = 0; k < n; k++) {
      const f = k / n, y = top(a.mm) * (1 - f) + top(b.mm) * f; if (y < 0.5) continue;
      const m = a.t + k, col = hdTone({ t: m, mm: a.mm * (1 - f) + b.mm * f, snow: a.snow * (1 - f) + b.snow * f, hail: f < 0.5 ? a.hail : b.hail });
      g.fillStyle = m > 0 ? pale(col) : col; g.fillRect(X(m) - bw / 2, base - y, bw, y);
    }
  }
  g.restore();
  g.textBaseline = 'alphabetic';
  for (const m of [-120, -60, 0, 60, 120]) {
    if (m > end + 5) continue;
    g.textAlign = m === -120 ? 'left' : m === 120 ? 'right' : 'center'; g.font = `${m ? 500 : 700} 14px ${font}`; g.fillStyle = m ? '#6f5c3b' : '#2c2a26';
    g.fillText(m ? hdClock(now + m * MIN) : 'jetzt', m === -120 ? 2 : m === 120 ? w - 2 : X(m), h - 4);
  }
  g.fillStyle = 'rgba(44,42,38,.35)'; g.fillRect(X(0) - 0.75, 4, 1.5, base - 4);
  g.fillStyle = '#2c2a26'; g.beginPath(); g.roundRect(X(t) - 1.5, 0, 3, base, 1.5); g.fill(); g.beginPath(); g.arc(X(t), base, 8, 0, 7); g.fill(); g.fillStyle = '#faf6ea'; g.beginPath(); g.arc(X(t), base, 3, 0, 7); g.fill();
}

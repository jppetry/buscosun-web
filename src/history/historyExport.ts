/** Weather archive — export: table (CSV), picture (PNG) with title, place and source, code to embed. */

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One line per value. The source comes from the caller: it names the station, not the provider alone. */
export function rowsToCSV(rows: readonly { label: string; value: number }[], meta: { label: string; unit: string }, place: string, source: string): string {
  return [`# ${meta.label} (${meta.unit}), ${place}. Quelle: ${source}`, `Zeitraum;Wert (${meta.unit})`, ...rows.map((r) => `${r.label};${String(Math.round(r.value * 100) / 100).replace('.', ',')}`)].join('\n');
}

const COPIED = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor'];
/** The picture's colours live in the style sheet (light and dark); a file outside the page knows none of it, so they are written into the copy. */
function standalone(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll('*')], to = [clone, ...clone.querySelectorAll('*')];
  from.forEach((el, i) => { const c = getComputedStyle(el); for (const k of COPIED) (to[i] as SVGElement).style.setProperty(k, c.getPropertyValue(k)); });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const { width, height } = svg.viewBox.baseVal;
  clone.setAttribute('width', String(width)); clone.setAttribute('height', String(height));
  return new XMLSerializer().serializeToString(clone);
}

const wrap = (ctx: CanvasRenderingContext2D, text: string, w: number): string[] => {
  const out: string[] = []; let line = '';
  for (const word of text.split(' ')) { const t = line ? `${line} ${word}` : word; if (line && ctx.measureText(t).width > w) { out.push(line); line = word; } else line = t; }
  return [...out, line];
};

export async function svgToPng(svg: SVGSVGElement, o: { title: string; subtitle: string; source: string; filename: string }): Promise<void> {
  const { width: w, height: h } = svg.viewBox.baseVal, pad = 20, scale = Math.max(2, Math.min(4, 1600 / w)), root = getComputedStyle(svg.closest('.wa') ?? svg);
  const ink = root.getPropertyValue('--wa-ink').trim(), mut = root.getPropertyValue('--wa-mut').trim(), bg = root.getPropertyValue('--wa-cream').trim();
  const url = URL.createObjectURL(new Blob([standalone(svg)], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('picture')); img.src = url; });
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
    const font = (px: number, weight: number) => `${weight} ${px}px 'League Spartan', sans-serif`;
    const lines: { t: string; f: string; c: string; lh: number }[] = [];
    const add = (t: string, px: number, weight: number, c: string) => { ctx.font = font(px, weight); for (const l of wrap(ctx, t, w)) lines.push({ t: l, f: font(px, weight), c, lh: px * 1.25 }); };
    add(o.title, 24, 700, ink); add(o.subtitle, 16, 500, mut);
    const head = lines.length; add(o.source, 13, 500, mut);
    const th = (a: typeof lines) => a.reduce((s, l) => s + l.lh, 0), top = th(lines.slice(0, head)), foot = th(lines.slice(head));
    canvas.width = (w + 2 * pad) * scale; canvas.height = (pad + top + 12 + h + 12 + foot + pad) * scale;
    ctx.scale(scale, scale); ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.textBaseline = 'top';
    let y = pad;
    lines.forEach((l, i) => { if (i === head) { ctx.drawImage(img, pad, y + 12, w, h); y += h + 24; } ctx.font = l.f; ctx.fillStyle = l.c; ctx.fillText(l.t, pad, y); y += l.lh; });
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('picture');
    downloadBlob(blob, o.filename);
  } finally { URL.revokeObjectURL(url); }
}

/** `embed=1` opens the slim view without bars. */
export function embedSnippet(shareUrl: string): string {
  const u = new URL(shareUrl); u.searchParams.set('embed', '1'); u.hash = '';
  return `<iframe src="${u.toString().replace(/&/g, '&amp;')}" width="640" height="560" style="border:1px solid #E0D6BE;border-radius:12px" title="Wetterarchiv von buscosun" loading="lazy"></iframe>`;
}

// --- Used only by the former pro layer (`HistoryPro.tsx`, no longer on the page; removal is Jan's call, MANUELLE-SCHRITTE §164).
export const bucketsToCSV = (b: readonly { label: string; value: number | null }[], meta: { label: string; unit: string }, place: string, source: string) =>
  rowsToCSV(b.flatMap((x) => (x.value == null ? [] : [{ label: x.label, value: x.value }])), meta, place, source);
export const firstSvgIn = (el: HTMLElement | null): SVGSVGElement | null => el?.querySelector('svg') ?? null;

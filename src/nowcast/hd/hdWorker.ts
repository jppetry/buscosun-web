/** HD rain radar — fetches and unpacks one picture off the main thread. Grey + alpha → two bytes per cell, grey → one. */
import { decodeGrayAlphaPng, decodeGrayPng } from '../../sources/grayPng';

export interface HdJob { id: number; url: string; dual: boolean }
export interface HdReply { id: number; w: number; h: number; data: Uint8Array | null; /** HTTP status, 0 = network or decoding */ status: number }

export async function hdRead(url: string, dual: boolean): Promise<Omit<HdReply, 'id'>> {
  const res = await fetch(url);
  if (!res.ok) return { w: 0, h: 0, data: null, status: res.status };
  const buf = new Uint8Array(await res.arrayBuffer());
  if (!dual) { const g = await decodeGrayPng(buf); return { w: g.width, h: g.height, data: g.values, status: 200 }; }
  const g = await decodeGrayAlphaPng(buf), n = g.values.length, data = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { data[2 * i] = g.values[i]; data[2 * i + 1] = g.values2[i]; }
  return { w: g.width, h: g.height, data, status: 200 };
}

// Inside a worker only (the page imports `hdRead` as the fallback without one).
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) {
  const w = self as unknown as { onmessage: ((e: MessageEvent<HdJob>) => void) | null; postMessage(m: HdReply, t: Transferable[]): void };
  w.onmessage = (e) => {
    const { id, url, dual } = e.data;
    hdRead(url, dual).catch(() => ({ w: 0, h: 0, data: null, status: 0 })).then((r) => w.postMessage({ id, ...r }, r.data ? [r.data.buffer as ArrayBuffer] : []));
  };
}

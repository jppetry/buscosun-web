/**
 * Minimal reader for Mapbox Vector Tiles — just the layers the town picture needs (audit/dashboard.md §15). MapLibre has its own
 * reader, but inside a 278 KB chunk the dashboard does not want to wait for.
 */
export interface VtFeature { type: 1 | 2 | 3; tags: Record<string, string | number | boolean>; /** One array [x, y, x, y …] per line or ring, in tile units. */ geom: number[][] }
export interface VtLayer { extent: number; features: VtFeature[] }

const utf8 = new TextDecoder();
class Reader {
  p = 0;
  b: Uint8Array; end: number;
  constructor(b: Uint8Array) { this.b = b; this.end = b.length; }
  varint(): number {
    let r = 0, s = 1, c: number;
    do { c = this.b[this.p++]; r += (c & 127) * s; s *= 128; } while (c > 127);
    return r;
  }
  bytes(): Uint8Array { const n = this.varint(), a = this.b.subarray(this.p, this.p + n); this.p += n; return a; }
  skip(wire: number) { if (wire === 0) this.varint(); else if (wire === 2) this.bytes(); else this.p += wire === 1 ? 8 : 4; }
  /** Calls `f(field, wire)` for each field; `f` returns true when it has read the value. */
  each(f: (field: number, wire: number) => unknown) { while (this.p < this.end) { const k = this.varint(), w = k & 7; if (!f(k >> 3, w)) this.skip(w); } }
}
const zig = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);

function value(b: Uint8Array): string | number | boolean {
  const r = new Reader(b), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let out: string | number | boolean = '';
  r.each((f) => {
    if (f === 1) out = utf8.decode(r.bytes());
    else if (f === 2) { out = v.getFloat32(r.p, true); r.p += 4; } else if (f === 3) { out = v.getFloat64(r.p, true); r.p += 8; }
    else if (f === 4 || f === 5) out = r.varint(); else if (f === 6) out = zig(r.varint()); else if (f === 7) out = r.varint() === 1; else return false;
    return true;
  });
  return out;
}

function geometry(b: Uint8Array): number[][] {
  const r = new Reader(b), out: number[][] = [];
  let x = 0, y = 0, cur: number[] = [];
  while (r.p < r.end) {
    const c = r.varint(), op = c & 7;
    if (op === 7) { cur.push(cur[0], cur[1]); continue; }
    for (let n = c >> 3; n > 0; n--) {
      x += zig(r.varint()); y += zig(r.varint());
      if (op === 1) out.push((cur = []));
      cur.push(x, y);
    }
  }
  return out;
}

export function readTile(buf: ArrayBuffer, wanted: readonly string[]): Record<string, VtLayer> {
  const out: Record<string, VtLayer> = {}, tile = new Reader(new Uint8Array(buf));
  tile.each((f) => {
    if (f !== 3) return false;
    const b = tile.bytes(), l = new Reader(b), keys: string[] = [], vals: Array<string | number | boolean> = [], raw: Uint8Array[] = [];
    let name = '', extent = 4096;
    l.each((k) => {
      if (k === 1) name = utf8.decode(l.bytes()); else if (k === 2) raw.push(l.bytes()); else if (k === 3) keys.push(utf8.decode(l.bytes()));
      else if (k === 4) vals.push(value(l.bytes())); else if (k === 5) extent = l.varint(); else return false;
      return true;
    });
    if (!wanted.includes(name)) return true;
    out[name] = { extent, features: raw.map((x) => {
      const r = new Reader(x), ft: VtFeature = { type: 1, tags: {}, geom: [] };
      r.each((k) => {
        if (k === 2) { const t = new Reader(r.bytes()); while (t.p < t.end) { const a = t.varint(), v = t.varint(); ft.tags[keys[a]] = vals[v]; } }
        else if (k === 3) ft.type = r.varint() as VtFeature['type']; else if (k === 4) ft.geom = geometry(r.bytes()); else return false;
        return true;
      });
      return ft;
    }) };
    return true;
  });
  return out;
}

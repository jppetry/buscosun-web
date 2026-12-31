/**
 * HD rain radar — loads the pointer and the pictures (newest first, then the forecast, then the past) and keeps them fresh: a new
 * slot every 5 minutes, asked for while the page is visible. A new slot replaces the old one in one go, once all its pictures are in.
 */
import { DATA_BASE } from '../../sources/dataBase';
import { DACH_ANALYSIS, DACH_H, DACH_META, DACH_W, dachForecastFile, dachPath, dachStampMs, parseDachMeta, type DachMeta } from '../../sources/radarDach';
import { hdPastPick, type HdFrame, type HdStack } from './hdStack';
import { hdRead, type HdReply } from './hdWorker';

/** Older than this at the start: the page keeps the former view. */
export const HD_DEAD_MS = 45 * 60_000;
const POLL_MS = 45_000, SLOT_MS = 5 * 60_000, MIN = 60_000;

export const hdUrl = (path: string): string => `${DATA_BASE}/${path}`;

let early: Promise<DachMeta | null> | null = null;
async function readMeta(): Promise<DachMeta | null> {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch(hdUrl(DACH_META), { signal: ac.signal, cache: 'no-cache' });
    return r.ok ? parseDachMeta(await r.json()) : null;
  } catch { return null; } finally { clearTimeout(t); }
}
/** The first request leaves with the page's code, before anything is drawn. */
export function hdEarly(): void { early ??= readMeta(); }

/** One worker for all pictures; without one the main thread reads them. */
class Reader {
  private w: Worker | null = null;
  private n = 0;
  private wait = new Map<number, { url: string; dual: boolean; done: (r: Omit<HdReply, 'id'>) => void }>();
  constructor() {
    try {
      this.w = new Worker(new URL('./hdWorker.ts', import.meta.url), { type: 'module' });
      this.w.onmessage = (e: MessageEvent<HdReply>) => { const q = this.wait.get(e.data.id); this.wait.delete(e.data.id); q?.done(e.data); };
      this.w.onerror = () => { this.w?.terminate(); this.w = null; for (const q of this.wait.values()) void this.main(q.url, q.dual).then(q.done); this.wait.clear(); };
    } catch { this.w = null; }
  }
  private main(url: string, dual: boolean) { return hdRead(url, dual).catch(() => ({ w: 0, h: 0, data: null, status: 0 })); }
  read(url: string, dual: boolean): Promise<Omit<HdReply, 'id'>> {
    if (!this.w) return this.main(url, dual);
    return new Promise((done) => { const id = ++this.n; this.wait.set(id, { url, dual, done }); this.w!.postMessage({ id, url, dual }); });
  }
  close() { this.w?.terminate(); this.w = null; this.wait.clear(); }
}

export interface HdFeedState { stack: HdStack; /** all forecast pictures that exist are in */ forecast: boolean; /** the last hour is in */ hour: boolean }

export class HdFeed {
  private reader = new Reader();
  private have = new Map<string, HdFrame>();
  private timer = 0;
  private over = false;
  private busy = false;
  private cur: HdFeedState | null = null;
  constructor(private onState: (s: HdFeedState) => void, private onDead: () => void) {
    document.addEventListener('visibilitychange', this.wake);
    void this.start();
  }
  close() { this.over = true; clearTimeout(this.timer); document.removeEventListener('visibilitychange', this.wake); this.reader.close(); early = null; }
  /** One grey picture (250-m tile); null = not there. */
  async tile(path: string): Promise<{ w: number; h: number; data: Uint8Array } | null> {
    const r = await this.reader.read(hdUrl(path), false);
    if (r.status === 404 || r.status === 403) return null;
    if (!r.data) throw new Error(`Radarbild: ${r.status}`);
    return { w: r.w, h: r.h, data: r.data };
  }

  private wake = () => { if (document.visibilityState === 'visible') void this.refresh(); };
  private plan() {
    clearTimeout(this.timer);
    const age = this.cur ? Date.now() - this.cur.stack.now : 0;
    this.timer = window.setTimeout(() => void this.refresh(), Math.max(POLL_MS, SLOT_MS + 90_000 - age));
  }
  private async start() {
    hdEarly();
    let meta = await early;
    if (!meta) meta = await readMeta();   // one more try: a dropped connection must not bring the former view
    if (this.over) return;
    if (!meta || Date.now() - meta.validAtMs > HD_DEAD_MS || !(await this.load(meta))) { if (!this.over) this.onDead(); return; }
    this.plan();
  }
  private async refresh() {
    if (this.over || this.busy || !this.cur || document.visibilityState !== 'visible') return;
    clearTimeout(this.timer);
    const meta = await readMeta();
    if (meta && meta.validAtMs > this.cur.stack.now) await this.load(meta);
    if (!this.over) this.plan();
  }

  private async frame(id: string, ms: number): Promise<HdFrame | null> {
    const old = this.have.get(id);
    if (old) return old;
    for (let i = 0; i < 2 && !this.over; i++) {
      const r = await this.reader.read(hdUrl(dachPath(id.split('/')[0], id.split('/')[1])), true);
      if (r.data && r.w === DACH_W && r.h === DACH_H) { const f = { id, ms, data: r.data }; this.have.set(id, f); return f; }
      if (r.status === 404 || r.status === 403) return null;
    }
    return null;
  }
  /** `false` = not even the newest picture could be read. */
  private async load(meta: DachMeta): Promise<boolean> {
    this.busy = true;
    try {
      const first = !this.cur, now = meta.validAtMs, slot = (s: string) => `${s}/${DACH_ANALYSIS}`;
      const past = hdPastPick(meta.past, new Set([...this.have.keys()].filter((k) => k.endsWith(DACH_ANALYSIS)).map((k) => k.split('/')[0]))).slice(1);
      const ahead = meta.leads.map((l) => [`${meta.stamp}/${dachForecastFile(l)}`, now + l * MIN] as const);
      const want = new Set([slot(meta.stamp), ...past.map(slot), ...ahead.map((a) => a[0])]);
      const emit = (forecast: boolean, hour: boolean) => {
        const frames = [...this.have.values()].filter((f) => want.has(f.id)).sort((a, b) => a.ms - b.ms);
        this.cur = { stack: { meta, now, frames }, forecast, hour };
        this.onState(this.cur);
      };
      const all = (list: readonly (readonly [string, number])[]) => Promise.all(list.map((q) => this.frame(...q)));
      if (!(await this.frame(slot(meta.stamp), now)) || this.over) return false;
      if (first) emit(false, false);
      const near = past.filter((s) => dachStampMs(s) >= now - 61 * MIN), far = past.filter((s) => !near.includes(s)), of = (s: string[]) => s.map((q) => [slot(q), dachStampMs(q)] as const);
      const got = (await all(ahead)).filter(Boolean).length;
      if (this.over) return true;
      if (!first && ahead.length && !got) { this.have.delete(slot(meta.stamp)); return true; }   // connection gone in between: keep the old slot
      if (first) emit(true, false);
      await all(of(near));
      if (first && !this.over) emit(true, true);
      await all(of(far));
      if (this.over) return true;
      emit(true, true);
      for (const k of this.have.keys()) if (!want.has(k)) this.have.delete(k);
      return true;
    } finally { this.busy = false; }
  }
}

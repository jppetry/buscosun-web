/**
 * Early start of the first weather pictures of a map layer (goal 26.12.2026, audit/ladezeit-2s.md).
 *
 * The data index is asked for with the page (`liveManifest.ts`), but the pictures it names only went out once the map was
 * built — on a phone up to two seconds later. This module reads a copy of the running index answer and asks for the two
 * pictures around „now" of the layer in the address. The run files are immutable (`max-age` one year), so the reader
 * (`repackSource.ts`) finds them in the HTTP cache or joins the running request. A wrong guess costs one request, never data:
 * the reader still decides itself which run and which steps it shows.
 */
import { DATA_BASE } from './dataBase.ts';

interface Section { steps?: { step: number; file: string }[]; hsurf?: { url?: string; scope?: string } }

/** Layer slug → families of the index, the first one present counts (the reader's own order). */
const FAMILIES_BY_SLUG: Readonly<Record<string, readonly string[]>> = {
  wind: ['windHd', 'wind'], temperatur: ['temp'], boeen: ['gust'], bewoelkung: ['clouds'], gewitter: ['thunder'],
  blitzprognose: ['lightningfc'], rotation: ['rotation'], schnee: ['snowDepth'],
};

/** Addresses of the pictures around `nowMs` for `slug`, from the newest run that has the layer. Pure. */
export function fieldPictureUrls(index: unknown, slug: string, nowMs: number): string[] {
  const families = FAMILIES_BY_SLUG[slug];
  const runs = (index as { runs?: Record<string, unknown>[] } | null)?.runs;
  if (!families || !Array.isArray(runs)) return [];
  const byAge = [...runs].sort((a, b) => Date.parse(String(b.runAt)) - Date.parse(String(a.runAt)));
  for (const run of byAge) {
    const section = families.map((f) => run[f] as Section | undefined).find((s) => s?.steps?.length);
    if (!section?.steps) continue;
    const h = Math.floor((nowMs - Date.parse(String(run.runAt))) / 3_600_000);
    const urls = section.steps.filter((s) => s.step === h || s.step === h + 1).map((s) => `${DATA_BASE}/${String(run.path)}/${s.file}`);
    if (urls.length && section.hsurf?.scope === 'repo' && section.hsurf.url) urls.push(`${DATA_BASE}/${section.hsurf.url}`);
    return urls;
  }
  return [];
}

export async function warmFieldPictures(slugs: readonly string[], index: Promise<unknown>, nowMs: number = Date.now()): Promise<string[]> {
  const doc = await index;
  const urls = [...new Set(slugs.flatMap((s) => fieldPictureUrls(doc, s, nowMs)))];
  // The body has to be read to the end, otherwise the answer never reaches the cache.
  for (const url of urls) void fetch(url, { priority: 'high' }).then((r) => r.arrayBuffer()).catch(() => { /* the reader asks itself */ });
  return urls;
}

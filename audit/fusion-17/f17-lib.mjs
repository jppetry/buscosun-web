/**
 * F17 — shared helpers of the learned snow stage (audit/fusion-17.md). Freeze check, state file (checkpoint after every step), split,
 * seeded random numbers. Reads and writes only audit/fusion-17/ and C:\dev\buscosun-glacier-cache\slf\f17\ (never a repository).
 * Source of the measurements: WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const F17 = dirname(fileURLToPath(import.meta.url));
export const F17_CACHE = (process.env.F17_CACHE || 'C:/dev/buscosun-glacier-cache/slf/f17').replace(/\\/g, '/');
mkdirSync(F17_CACHE, { recursive: true });
export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const lfText = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
export function loadF17Freeze() {
  const text = lfText(join(F17, 'freeze-f17.json'));
  const hash = sha256(Buffer.from(text, 'utf8'));
  const want = readFileSync(join(F17, 'freeze-f17.sha256'), 'utf8').trim().split(/\s+/)[0];
  if (hash !== want) throw new Error(`freeze-f17.json hash ${hash} != ${want}`);
  return { FZ: JSON.parse(text), hash };
}
export const heldBack = (id) => BigInt(`0x${sha256(Buffer.from(`ns-slf:${id}`))}`) % 5n === 0n;
export function fnv1a32(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
export function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Checkpoint: audit/fusion-17/state.json lists the finished steps with their outputs; a restarted session resumes after the last one. */
const STATE = join(F17, 'state.json');
export const readState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { kind: 'f17/state', steps: {} });
export function markStep(step, info) {
  const s = readState();
  s.steps[step] = { doneAt: new Date().toISOString(), ...info };
  writeFileSync(STATE, `${JSON.stringify(s, null, 1)}\n`);
}

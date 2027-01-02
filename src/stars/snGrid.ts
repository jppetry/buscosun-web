/** Stargazing — a grid of bytes as a small file: mark, steps, rows, columns, then the differences to the left neighbour, deflated. */
import { deflateRaw, inflateRaw } from '../point/cubeFormat';

const HEAD = 12;
export async function packBytes(mark: string, steps: number, rows: number, cols: number, data: Uint8Array): Promise<Uint8Array> {
  if (data.length !== steps * rows * cols) throw new Error(`${mark}: ${data.length} Werte statt ${steps * rows * cols}`);
  const diff = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) diff[i] = i % cols ? data[i] - data[i - 1] : data[i];
  const body = await deflateRaw(diff), out = new Uint8Array(HEAD + body.length), dv = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = mark.charCodeAt(i);
  dv.setUint16(4, steps, true); dv.setUint16(6, rows, true); dv.setUint16(8, cols, true);
  out.set(body, HEAD);
  return out;
}
/** Throws on anything that is not exactly such a file with this many rows and columns. */
export async function readBytes(mark: string, rows: number, cols: number, file: Uint8Array): Promise<{ steps: number; data: Uint8Array }> {
  if (file.length < HEAD || [0, 1, 2, 3].some((i) => file[i] !== mark.charCodeAt(i))) throw new Error(`${mark}: keine solche Datei`);
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength), steps = dv.getUint16(4, true);
  if (dv.getUint16(6, true) !== rows || dv.getUint16(8, true) !== cols) throw new Error(`${mark}: anderes Raster`);
  const data = (await inflateRaw(file.subarray(HEAD))).slice();
  if (data.length !== steps * rows * cols) throw new Error(`${mark}: Datei unvollständig`);
  for (let i = 0; i < data.length; i++) if (i % cols) data[i] = data[i] + data[i - 1];
  return { steps, data };
}

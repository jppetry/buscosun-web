/**
 * The aerial picture on a fire card: the place from above with the fire's area drawn to scale. The outline comes from the
 * mapping or the detection grid when the page has one; otherwise a circle of the SAME AREA stands for it (the list foot says so).
 * Solid = mapped by EFFIS, dashed = estimate or upper bound. The picture is the undated satellite base map of this page,
 * not an image of the fire.
 */
import { useState, type ReactNode } from 'react';
import { radiusOfHa, scaleBar, shapeBox, shapePath, thumbView, zoomFor } from './thumbMath';

export type ThumbAreaKind = 'mapped' | 'estimate' | null;

const tileUrl = (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
/** Card pictures never need more than twice the CSS resolution. */
const density = (): 1 | 2 => (typeof window !== 'undefined' && window.devicePixelRatio > 1.4 ? 2 : 1);

export function FireThumb({ lat, lon, ha, kind, shape, color, size = 116, icon }: {
  lat: number; lon: number; ha: number | null; kind: ThumbAreaKind; shape?: GeoJSON.Geometry | null;
  color: string; size?: number; icon?: ReactNode;
}) {
  const [lost, setLost] = useState(false);
  const box = shape ? shapeBox(shape) : null;
  const r = ha != null && ha > 0 ? radiusOfHa(ha) : null;
  const z = zoomFor(lat, box ? box.spanM : r != null ? r * 2 : null, size, size);
  const v = thumbView(box?.lat ?? lat, box?.lon ?? lon, z, size, size, density());
  const path = box && shape ? shapePath(shape, v.project) : null;
  const rPx = r != null ? r / v.mpp : null;
  const bar = scaleBar(v.mpp, size * 0.42);
  const dash = kind === 'mapped' ? undefined : '5 4';
  const mark = path && box && box.spanM / v.mpp >= 5
    ? (w: number, stroke: string, fill: string) => <path d={path} fill={fill} fillRule="evenodd" stroke={stroke} strokeWidth={w} strokeLinejoin="round" strokeDasharray={dash} />
    : rPx != null && rPx >= 4
      ? (w: number, stroke: string, fill: string) => <circle cx={size / 2} cy={size / 2} r={rPx} fill={fill} stroke={stroke} strokeWidth={w} strokeDasharray={dash} />
      : (w: number, stroke: string) => <circle cx={size / 2} cy={size / 2} r={5} fill={color} stroke={stroke} strokeWidth={Math.min(w, 2)} />;
  return (
    <span className="ff-thumb" style={{ width: size, height: size }} aria-hidden="true">
      {!lost && v.tiles.map((t) => (
        <img
          key={t.key} src={tileUrl(t.z, t.x, t.y)} alt="" loading="lazy" decoding="async" draggable={false}
          style={{ left: t.left, top: t.top, width: t.size + 0.5, height: t.size + 0.5 }} onError={() => setLost(true)}
        />
      ))}
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        {mark(5, 'rgba(250,246,234,.92)', 'none')}
        {mark(2.5, color, `${color}59`)}
      </svg>
      {icon && <span className="ff-thumb-ic" style={{ color }}>{icon}</span>}
      <span className="ff-thumb-bar"><i style={{ width: bar.px }} />{bar.label}</span>
    </span>
  );
}

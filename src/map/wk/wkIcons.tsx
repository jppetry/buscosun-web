import type { ReactNode } from 'react';
import type { WxIcon } from './wkPoint';

const CLOUD = 'M7 19C4 19 3 17 3.6 15C2.2 14 2.5 11.5 5 11C5.5 8 8 7.5 10 9C12 7.5 15 8 16 11C18.5 11 20 13 19.5 15C21 16 20 19 17 19Z';
const Cloud = ({ fill = '#fff', ...p }: { fill?: string; transform?: string; opacity?: number }) => <path d={CLOUD} fill={fill} stroke="#6B7A8F" strokeWidth={1.4} {...p} />;
const Drops = ({ xs }: { xs: number[] }) => <g stroke="#3A6FA8" strokeWidth={1.6}>{xs.map((x) => <path key={x} d={`M${x} 21l-1.2 4.5`} />)}</g>;
const SmallSun = () => <><circle cx={10} cy={9} r={4.5} fill="#FAEEDA" stroke="#C97B47" strokeWidth={1.3} /><path d="M10 1.5V3M2.5 9H4M4.5 3.5l1 1M15.5 3.5l-1 1" stroke="#C97B47" strokeWidth={1.3} /></>;
const WX: Record<WxIcon, ReactNode> = {
  sun: <><circle cx={14} cy={14} r={5.5} fill="#FAEEDA" stroke="#C97B47" strokeWidth={1.4} /><path stroke="#C97B47" strokeWidth={1.4} d="M14 1.5V4M14 24v2.5M1.5 14H4M24 14h2.5M4.6 4.6l1.8 1.8M21.6 21.6l1.8 1.8M4.6 23.4l1.8-1.8M21.6 6.4l1.8-1.8" /></>,
  few: <><SmallSun /><Cloud transform="translate(3 3)" fill="#FAF6EA" /></>,
  partly: <><SmallSun /><Cloud transform="translate(2 1)" /></>,
  cloudy: <><Cloud transform="translate(4 -2)" opacity={0.65} /><Cloud transform="translate(0 2)" /></>,
  rain: <><Cloud /><Drops xs={[10, 14, 18]} /></>,
  heavy: <><Cloud fill="#E4E6EA" /><Drops xs={[8.5, 12, 15.5, 19]} /></>,
  snow: <><Cloud /><g fill="#3A6FA8"><circle cx={9} cy={22.5} r={1.2} /><circle cx={13} cy={25} r={1.2} /><circle cx={16.5} cy={22.5} r={1.2} /></g></>,
};
export const WxGlyph = ({ icon, size }: { icon: WxIcon; size: number }) => (
  <svg className="wk-wx" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">{WX[icon]}</svg>
);

const PARAM = {
  rain: <path d="M7 1.6C5 5 3.6 6.6 3.6 8.6a3.4 3.4 0 0 0 6.8 0C10.4 6.6 9 5 7 1.6Z" />,
  wind: <path d="M1 4Q4 3 7 4T12.5 4M1 7Q4 6 7 7T13 7M1 10Q3.5 9 6 10T10.5 10" />,
  gust: <path d="M1.5 4.6Q5 3.4 8.4 4.6M1.5 9.2Q4.5 8.2 7.6 9.2M8.2 4.6C11 4 11.6 6.7 9.4 7 8.2 7.15 8 5.8 8.9 5.6" />,
  cloud: <path d="M3 9Q1.6 6.6 3.7 6 4.7 4.2 6.7 5 8.7 4 9.9 6.2 12 6.6 11 9Z" />,
  thunder: <><path d="M3 7.6Q1.7 5.2 3.7 4.7 4.7 3.1 6.7 3.8 8.7 2.9 9.9 4.9 12 5.3 11 7.4Z" /><path d="M7.1 7.3 5.4 10h1.5l-1 2.6 2.8-3.4H7.1L8 7.3Z" fill="currentColor" stroke="none" /></>,
  snow: <path d="M7 1.4V8M3.9 2.9l6.2 3.6M10.1 2.9 3.9 6.5M1.8 11.6h10.4" />,
  warn: <path d="M7 2 12.6 11.8H1.4ZM7 5.6v3M7 10.2v.1" />,
};
export type ParamIcon = keyof typeof PARAM;
export const ParamGlyph = ({ icon }: { icon: ParamIcon }) => <svg className="wk-pi" viewBox="0 0 14 14" aria-hidden="true">{PARAM[icon]}</svg>;

const UI = {
  all: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  close: 'M6 6l12 12M18 6 6 18',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  tap: 'M9 11V5.500a1.500 1.500 0 0 1 3 0V11l5.500 1.200a2 2 0 0 1 1.500 2.300L18 20H10.500L6 14.500a1.500 1.500 0 0 1 2.200-2z',
};
export const UiGlyph = ({ icon }: { icon: keyof typeof UI }) => <svg className="wk-ui" viewBox="0 0 24 24" aria-hidden="true"><path d={UI[icon]} /></svg>;
export const PlayGlyph = ({ on }: { on: boolean }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={on ? 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z' : 'M8 5v14l11-7z'} /></svg>;

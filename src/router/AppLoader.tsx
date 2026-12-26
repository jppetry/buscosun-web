/**
 * Marken-Lader: buscosun-Marke mit Ladekreis, während ein Routen-Chunk lädt
 * (`HydrateFallback` des Routers + `<Suspense>`-Fallback im Layout).
 * Selbsttragend gestylt (designTokens.css ist eager geladen), damit kein
 * seiten-spezifisches CSS nötig ist, das ja erst mit dem Chunk käme.
 *
 * `cover`: dieselbe Ansicht als Vollbild-Abdeckung ÜBER einer schon gerenderten Seite
 * (Brandradar: bis Karte und Daten da sind) — gleiche Stelle, gleiche Farben, damit der
 * Übergang vom Chunk-Lader nicht springt. `done` blendet sie aus. `pending`: die Seite ist offen, aber Karte oder Daten
 * fehlen noch (`usePageCover`) — ein kleiner Hinweis sagt das, ohne die Bedienung zu sperren.
 */
const MARK = 'url(/buscosun-mark.svg) center / contain no-repeat';

const HINT = { map: 'Karte lädt …', data: 'Daten laden …' } as const;

export default function AppLoader({ cover = false, done = false, pending = null }: { cover?: boolean; done?: boolean; pending?: 'map' | 'data' | null }) {
  const page = (
    <div
      role="status"
      aria-hidden={done || undefined}
      style={{
        ...(cover
          ? {
            position: 'fixed' as const, inset: 0, zIndex: 400,
            opacity: done ? 0 : 1, visibility: done ? 'hidden' as const : 'visible' as const, pointerEvents: done ? 'none' as const : 'auto' as const,
            transition: 'opacity .2s ease, visibility 0s linear .2s',
          }
          : { minHeight: '100vh' }),
        display: 'grid', placeItems: 'center',
        background: 'var(--cream-50, #FAF6EA)',
      }}
    >
      <style>{'@keyframes app-spin{to{transform:rotate(360deg)}}'}</style>
      <div
        style={{
          gridArea: '1 / 1', width: 104, height: 104, borderRadius: '50%', boxSizing: 'border-box',
          border: '3px solid var(--sand-200, #E0D6BE)',
          borderTopColor: 'var(--terracotta-500, #C97B47)',
          animation: done ? 'none' : 'app-spin 0.9s linear infinite',
        }}
        aria-hidden="true"
      />
      <div
        style={{
          gridArea: '1 / 1', width: 56, height: 56,
          backgroundColor: 'var(--terracotta-500, #C97B47)',
          WebkitMask: MARK, mask: MARK,
        }}
        aria-hidden="true"
      />
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>lädt …</span>
    </div>
  );
  if (!done || !pending) return page;
  return (
    <>
      {page}
      <div
        role="status"
        style={{
          position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 30, pointerEvents: 'none',
          display: 'flex', alignItems: 'center', gap: 8, padding: '7px 13px', borderRadius: 999,
          background: 'var(--cream-50, #FAF6EA)', color: 'var(--ink-900, #2C2A26)', border: '1px solid var(--sand-200, #E0D6BE)',
          font: "600 13px/1.2 'Space Grotesk', system-ui, sans-serif", boxShadow: '0 2px 10px rgba(44, 42, 38, .18)',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 13, height: 13, borderRadius: '50%', boxSizing: 'border-box', border: '2px solid var(--sand-200, #E0D6BE)',
            borderTopColor: 'var(--terracotta-500, #C97B47)', animation: 'app-spin 0.9s linear infinite',
          }}
        />
        {HINT[pending]}
      </div>
    </>
  );
}

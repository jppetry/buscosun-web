/**
 * `/sternennacht` — stargazing. Until Jan switches `SN_LIVE` on, the page exists only with `?sn=1` (`src/stars/snFlag.ts`); without the
 * flag the route answers like an unknown path. Place, night and view stand in the query (`src/stars/snView.ts`).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import NotFoundRoute from './NotFoundRoute';
import AppLoader from '../AppLoader';
import { rememberSnFlag, snFlagFrom } from '../../stars/snFlag';

const SnPage = lazy(() => import('../../stars/SnPage'));

export default function StarsRoute() {
  const { search, state } = useLocation(), navigate = useNavigate();
  const enabled = useMemo(() => snFlagFrom(search), [search]);
  useEffect(() => { rememberSnFlag(search); }, [search]);
  // An explicit flag stays in the address, so the page also works where the browser keeps nothing.
  const flag = new URLSearchParams(search).get('sn');
  // The view before this one travels in the history entry, so the way back of the page and of the browser are the same.
  const from = (state as { snFrom?: string } | null)?.snFrom ?? null;
  const go = useCallback((url: string, replace = false, snFrom: string | null = null) => { void navigate(flag ? `${url}${url.includes('?') ? '&' : '?'}sn=${flag}` : url, { replace, state: snFrom ? { snFrom } : null }); }, [navigate, flag]);
  const back = useCallback(() => { void navigate(-1); }, [navigate]);
  if (!enabled) return <NotFoundRoute />;
  return <Suspense fallback={<AppLoader />}><SnPage search={search} go={go} from={from} back={back} /></Suspense>;
}

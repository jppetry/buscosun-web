/**
 * `/eventplaner` — event planner. Until Jan switches `EV_LIVE` on, the page exists only with `?ev=1` (`src/event/evFlag.ts`); without the
 * flag the route answers like an unknown path. Plan and part stand in the query (`src/event/evView.ts`), a shared plan behind `#`.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import NotFoundRoute from './NotFoundRoute';
import AppLoader from '../AppLoader';
import { evFlagFrom, rememberEvFlag } from '../../event/evFlag';

const EvPage = lazy(() => import('../../event/EvPage'));

export default function EventRoute() {
  const { search, hash } = useLocation(), navigate = useNavigate();
  const enabled = useMemo(() => evFlagFrom(search), [search]);
  useEffect(() => { rememberEvFlag(search); }, [search]);
  // An explicit flag stays in the address, so the page also works where the browser keeps nothing.
  const flag = new URLSearchParams(search).get('ev');
  const go = useCallback((url: string, replace = false) => { void navigate(flag ? `${url}${url.includes('?') ? '&' : '?'}ev=${flag}` : url, { replace }); }, [navigate, flag]);
  if (!enabled) return <NotFoundRoute />;
  return <Suspense fallback={<AppLoader />}><EvPage search={search} hash={hash} go={go} /></Suspense>;
}

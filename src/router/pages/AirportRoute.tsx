/** `/flughafenwetter/:view?` — airport weather (`src/airport/ApPage.tsx`). The address holds the view (`src/airport/apUrl.ts`). */
import { lazy, Suspense, useCallback } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import NotFoundRoute from './NotFoundRoute';
import AppLoader from '../AppLoader';
import { parseApUrl } from '../../airport/apUrl';

const ApPage = lazy(() => import('../../airport/ApPage'));

export default function AirportRoute() {
  const { airport } = useParams<{ airport?: string }>(), { search } = useLocation(), navigate = useNavigate(), view = parseApUrl(airport, search);
  const go = useCallback((url: string, replace = false) => { void navigate(url, { replace, preventScrollReset: replace }); }, [navigate]);
  if (!view) return <NotFoundRoute />;
  return <Suspense fallback={<AppLoader />}><ApPage view={view} go={go} lost={<NotFoundRoute />} /></Suspense>;
}

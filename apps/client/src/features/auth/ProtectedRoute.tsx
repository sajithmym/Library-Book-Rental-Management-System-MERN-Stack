import { Navigate, Outlet, useLocation } from 'react-router';
import { Container } from '../../components/layout/Container';
import { ErrorState, Loading } from '../../components/ui/Feedback';
import { routes, safeDestination } from '../../config/routes';
import { useSession } from './session';

export function ProtectedRoute() {
  const location = useLocation();
  const session = useSession();
  if (session.isPending)
    return (
      <Container className="py-8">
        <Loading>Checking your session…</Loading>
      </Container>
    );
  if (session.isError)
    return (
      <Container className="py-8">
        <ErrorState
          error={session.error}
          retry={() => void session.refetch()}
        />
      </Container>
    );
  if (!session.data)
    return (
      <Navigate
        to={
          routes.login +
          '?next=' +
          encodeURIComponent(
            safeDestination(location.pathname + location.search),
          )
        }
        replace
      />
    );
  return <Outlet />;
}

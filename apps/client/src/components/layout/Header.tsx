import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../../api/http';
import { clearPrivate } from '../../app/providers';
import { keys } from '../../config/query-keys';
import { routes } from '../../config/routes';
import { site } from '../../config/site';
import { uiText } from '../../config/ui.constants';
import { useSession } from '../../features/auth/session';
import { useCart } from '../../features/cart/cart';
import { useGuestCart } from '../../storage/guest-cart';
import { BookMark } from '../ui/BookMark';
import { Button } from '../ui/Button';
import { ErrorState } from '../ui/Feedback';
import { Container } from './Container';

const linkClass =
  'inline-flex min-h-11 items-center text-sm font-semibold text-muted underline-offset-4 hover:text-brand hover:underline';

export function Header() {
  const client = useQueryClient();
  const session = useSession();
  const { cart: guest } = useGuestCart();
  const { data: cart } = useCart(session.data?.id);
  const quantity = session.data
    ? cart?.totalQuantity
    : guest.items.reduce((sum, line) => sum + line.quantity, 0);
  const [failure, setFailure] = useState<unknown>();
  const [pending, setPending] = useState(false);

  async function logout() {
    setFailure(undefined);
    setPending(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      await client.cancelQueries({ queryKey: keys.session });
      client.setQueryData(keys.session, null);
      await clearPrivate(client);
    } catch (error) {
      setFailure(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <header className="border-b border-line">
      <Container className="flex min-h-17 flex-wrap items-center justify-between gap-x-4 py-2">
        <Link
          className="inline-flex min-h-11 items-center gap-2.5 font-heading text-2xl tracking-tight"
          to={routes.catalog}
          aria-label={site.name + ' home'}
        >
          <span className="grid size-8 place-items-center rounded-control border border-brand bg-brand-subtle text-brand">
            <BookMark />
          </span>
          {site.name}
        </Link>
        <nav aria-label={uiText.navigationLabel}>
          <ul className="flex flex-wrap items-center gap-x-4">
            <li>
              <Link className={linkClass} to={routes.catalog}>
                Catalog
              </Link>
            </li>
            <li>
              <Link className={linkClass + ' gap-1.5'} to={routes.cart}>
                Cart{' '}
                {Boolean(quantity) && (
                  <span className="rounded-full bg-brand-subtle px-2 text-brand">
                    {quantity}
                  </span>
                )}
              </Link>
            </li>
            {session.data ? (
              <>
                <li>
                  <Link className={linkClass} to={routes.orders}>
                    My rentals
                  </Link>
                </li>
                <li>
                  <Button
                    variant="secondary"
                    onClick={() => void logout()}
                    isLoading={pending}
                  >
                    {pending ? 'Logging out…' : 'Log out'}
                  </Button>
                </li>
              </>
            ) : (
              session.isSuccess && (
                <li>
                  <Link className={linkClass} to={routes.login}>
                    Log in
                  </Link>
                </li>
              )
            )}
          </ul>
        </nav>
      </Container>
      {failure != null && (
        <Container className="pb-3">
          <ErrorState error={failure} />
        </Container>
      )}
    </header>
  );
}

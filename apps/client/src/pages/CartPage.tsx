import { useState } from 'react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { formatMoney, LIMITS } from '@library/shared';
import type { BookDto, CartItemDto } from '@library/shared';
import { api } from '../api/http';
import { Container } from '../components/layout/Container';
import { Button } from '../components/ui/Button';
import { buttonStyles } from '../components/ui/button.styles';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState, Loading, Notice } from '../components/ui/Feedback';
import { Input } from '../components/ui/Fields';
import { keys } from '../config/query-keys';
import { routes } from '../config/routes';
import { useSession } from '../features/auth/session';
import { BookCover } from '../features/books/BookCover';
import {
  mergeGuestCart,
  useCart,
  useCartMutation,
} from '../features/cart/cart';
import {
  changeGuestItem,
  clearMergedGuestCart,
  itemKey,
  useGuestCart,
} from '../storage/guest-cart';

type Line = Omit<CartItemDto, 'unitFeeMinor' | 'lineTotalMinor'> & {
  price?: string;
};

function CartRow({
  line,
  busy,
  save,
  remove,
}: {
  line: Line;
  busy: boolean;
  save: (quantity: number) => void;
  remove: () => void;
}) {
  const [draft, setDraft] = useState(String(line.quantity));
  const quantity = Number(draft);
  const max = Math.max(
    line.quantity,
    Math.min(LIMITS.quantity, line.availableCopies),
  );
  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= max;
  return (
    <li className="grid grid-cols-[4rem_minmax(0,1fr)] gap-4 rounded-panel border border-line bg-surface p-4">
      <BookCover
        key={line.coverUrl ?? ''}
        title={line.title}
        url={line.coverUrl}
      />
      <div className="min-w-0 space-y-2">
        <Link
          to={routes.book(line.bookId)}
          className="block wrap-break-word font-semibold text-brand underline"
        >
          {line.title}
        </Link>
        <p className="text-sm text-muted">
          {line.format}
          {line.price ? ' · ' + line.price : ''}
        </p>
        {!line.isAvailable && (
          <Notice error>
            {'Only ' +
              line.availableCopies +
              ' copies are currently available.'}
          </Notice>
        )}
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && quantity !== line.quantity) save(quantity);
          }}
        >
          <div className="w-24">
            <Input
              label="Quantity"
              type="number"
              min={1}
              max={max}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={busy}
            />
          </div>
          <Button
            variant="secondary"
            type="submit"
            disabled={busy || !valid || quantity === line.quantity}
          >
            Update
          </Button>
          <Button variant="secondary" onClick={remove} disabled={busy}>
            Remove
          </Button>
        </form>
      </div>
    </li>
  );
}

function GuestItems({
  showTitle,
  busy,
}: {
  showTitle: boolean;
  busy: boolean;
}) {
  const { cart, storageAvailable } = useGuestCart();
  const [failure, setFailure] = useState('');
  const ids = [...new Set(cart.items.map((item) => item.bookId))];
  const books = useQueries({
    queries: ids.map((id) => ({
      queryKey: keys.book(id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api<BookDto>('/books/' + encodeURIComponent(id), { signal }),
    })),
  });

  if (!cart.items.length) return null;
  return (
    <section className="space-y-4" aria-label="Guest cart items">
      {showTitle && <h2 className="font-heading text-2xl">Guest cart</h2>}
      {!storageAvailable && (
        <Notice error>
          Your guest cart will only last while this page is open.
        </Notice>
      )}
      {failure && <Notice error>{failure}</Notice>}
      {books.some((book) => book.isPending) && (
        <Loading>Checking catalog availability…</Loading>
      )}
      <ul className="space-y-3">
        {cart.items.map((item) => {
          const query = books[ids.indexOf(item.bookId)];
          const book = query?.data;
          const availableCopies =
            book?.formats.find((variant) => variant.format === item.format)
              ?.availableCopies ?? 0;
          const line = {
            ...item,
            title: book?.title ?? 'Book details unavailable',
            coverUrl: book?.coverUrl ?? null,
            availableCopies,
            isAvailable:
              query?.isPending === true || availableCopies >= item.quantity,
          };
          function update(action: 'set' | 'remove', quantity: number) {
            setFailure('');
            try {
              changeGuestItem(
                { ...item, quantity },
                availableCopies,
                action,
                cart.mergeId,
              );
            } catch (error) {
              setFailure(
                error instanceof Error
                  ? error.message
                  : 'The guest cart could not be updated.',
              );
            }
          }
          return (
            <CartRow
              key={itemKey(item) + ':' + item.quantity}
              line={line}
              busy={busy}
              save={(quantity) => update('set', quantity)}
              remove={() => update('remove', item.quantity)}
            />
          );
        })}
      </ul>
    </section>
  );
}

export function CartPage() {
  const session = useSession();
  const { cart: guest } = useGuestCart();
  const userId = session.data?.id;
  const cart = useCart(userId);
  const mutation = useCartMutation(userId);
  const client = useQueryClient();
  const location = useLocation();
  const warning: unknown = location.state;
  const [message, setMessage] = useState(
    typeof warning === 'object' &&
      warning !== null &&
      'mergeWarning' in warning &&
      typeof warning.mergeWarning === 'string'
      ? warning.mergeWarning
      : '',
  );
  const [discard, setDiscard] = useState(false);
  const merge = useMutation({
    mutationFn: mergeGuestCart,
    onMutate: () => {
      setMessage('');
    },
    onSuccess: async (result) => {
      if (!userId) return;
      const key = keys.cart(userId);
      await client.cancelQueries({ queryKey: key });
      const merged = result.cart;
      if (merged) client.setQueryData(key, merged);
      else await client.invalidateQueries({ queryKey: key });
      if (!result.cleared)
        setMessage(
          'The guest cart changed during the merge. Review both carts before merging again.',
        );
    },
    meta: { userId },
  });
  const disabled = mutation.isPending || merge.isPending;
  const haveGuest = guest.items.length > 0;
  const saved = cart.data;
  const ready =
    Boolean(saved?.items.length) &&
    saved?.items.every((item) => item.isAvailable) &&
    !haveGuest;
  return (
    <Container className="space-y-6 py-8">
      <h1 className="font-heading text-section">Your cart</h1>
      {session.isPending && <Loading>Checking your session…</Loading>}
      {session.isError && (
        <ErrorState
          error={session.error}
          retry={() => void session.refetch()}
        />
      )}
      {session.isSuccess && !userId && (
        <>
          {haveGuest ? (
            <>
              <GuestItems showTitle={false} busy={false} />
              <p className="text-muted">
                Log in to save your cart and view the rental total before
                checkout.
              </p>
              <Link
                className={buttonStyles('primary')}
                to={
                  routes.login + '?next=' + encodeURIComponent(routes.checkout)
                }
              >
                Log in to checkout
              </Link>
            </>
          ) : (
            <EmptyState
              title="Your cart is empty"
              description="Choose a book and format to add a rental."
              action={
                <Link className={buttonStyles('primary')} to={routes.catalog}>
                  Browse books
                </Link>
              }
            />
          )}
        </>
      )}
      {userId && (
        <>
          {cart.isPending && <Loading>Loading your saved cart…</Loading>}
          {cart.isError && (
            <ErrorState error={cart.error} retry={() => void cart.refetch()} />
          )}
          {mutation.isError && <ErrorState error={mutation.error} />}
          {saved &&
            (saved.items.length ? (
              <section className="space-y-4" aria-label="Saved cart">
                {haveGuest && (
                  <h2 className="font-heading text-2xl">Saved cart</h2>
                )}
                <ul className="space-y-3">
                  {saved.items.map((line) => (
                    <CartRow
                      key={itemKey(line) + ':' + line.quantity}
                      line={{
                        ...line,
                        price: formatMoney(line.lineTotalMinor, saved.currency),
                      }}
                      busy={disabled}
                      save={(quantity) =>
                        mutation.mutate({
                          action: 'set',
                          item: { ...line, quantity },
                          version: saved.version,
                        })
                      }
                      remove={() =>
                        mutation.mutate({
                          action: 'remove',
                          item: line,
                          version: saved.version,
                        })
                      }
                    />
                  ))}
                </ul>
                <div className="space-y-2 rounded-panel border border-line bg-surface p-4">
                  <p className="font-semibold">
                    Estimated fee{' '}
                    {formatMoney(saved.totalFeeMinor, saved.currency)}
                  </p>
                  <p className="text-muted">
                    {saved.rentalDays} day rental period. Stock and fees are
                    confirmed at checkout.
                  </p>
                  {ready && (
                    <Link
                      className={buttonStyles('primary')}
                      to={routes.checkout}
                    >
                      Review checkout
                    </Link>
                  )}
                  {!ready && !haveGuest && (
                    <Notice error>
                      Review unavailable items before checkout.
                    </Notice>
                  )}
                </div>
              </section>
            ) : (
              <EmptyState
                title="Your saved cart is empty"
                description="Choose a book and format to add a rental."
                action={
                  <Link
                    className={buttonStyles('secondary')}
                    to={routes.catalog}
                  >
                    Browse books
                  </Link>
                }
              />
            ))}
          {haveGuest && (
            <div className="space-y-4 border-t border-line pt-5">
              <GuestItems showTitle busy={merge.isPending} />
              <p className="text-muted">
                Review your guest items before adding them to your saved cart.
              </p>
              {message && <Notice error>{message}</Notice>}
              {merge.isError && <ErrorState error={merge.error} />}
              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={() => merge.mutate()}
                  isLoading={merge.isPending}
                >
                  Merge guest cart
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setDiscard(true)}
                  disabled={merge.isPending}
                >
                  Discard guest cart
                </Button>
              </div>
            </div>
          )}
          {message && !haveGuest && <Notice error>{message}</Notice>}
          {discard && (
            <ConfirmDialog
              title="Discard guest cart?"
              text="Items in your saved cart will remain available."
              confirm={() => {
                if (!clearMergedGuestCart(guest.mergeId))
                  setMessage(
                    'The guest cart changed. Review its current items before discarding.',
                  );
                setDiscard(false);
              }}
              close={() => setDiscard(false)}
            />
          )}
        </>
      )}
    </Container>
  );
}

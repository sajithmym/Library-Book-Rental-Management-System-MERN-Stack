import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { ERROR_CODES, formatMoney, itemKey } from '@library/shared';
import { cartVersionSchema } from '@library/shared/validation';
import type { OrderDto, UserDto } from '@library/shared';
import { z } from 'zod';
import { api, ApiError } from '../api/http';
import { Container } from '../components/layout/Container';
import { Button } from '../components/ui/Button';
import { ButtonLink } from '../components/ui/ButtonLink';
import { ErrorState, Loading, Notice } from '../components/ui/Feedback';
import { keys } from '../config/query-keys';
import { routes } from '../config/routes';
import { useSession } from '../features/auth/session';
import { canCheckout, useCart } from '../features/cart/cart';
import { useGuestCart } from '../storage/guest-cart';

const intentSchema = z.strictObject({
  key: z.uuid(),
  version: cartVersionSchema,
});
type Intent = z.infer<typeof intentSchema>;

function readIntent(key: string): Intent | undefined {
  try {
    const value = window.sessionStorage.getItem(key);
    return value ? intentSchema.safeParse(JSON.parse(value)).data : undefined;
  } catch {
    return undefined;
  }
}

function Checkout({ userId }: { userId: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const cart = useCart(userId);
  const { cart: guest } = useGuestCart();
  const key = 'library.checkout.v1.' + userId;
  const [intent, setIntent] = useState(() => readIntent(key));

  function persist(value: Intent | undefined) {
    setIntent(value);
    try {
      if (value) window.sessionStorage.setItem(key, JSON.stringify(value));
      else window.sessionStorage.removeItem(key);
    } catch {
      // The mounted checkout retains its key if session storage is unavailable.
    }
  }

  const checkout = useMutation({
    mutationFn: (request: Intent) =>
      api<OrderDto>('/orders/checkout', {
        method: 'POST',
        body: { cartVersion: request.version },
        idempotencyKey: request.key,
      }),
    onSuccess: async (order) => {
      persist(undefined);
      void client.invalidateQueries({ queryKey: keys.books });
      // A confirmation can arrive after the reader has signed out.
      if (client.getQueryData<UserDto | null>(keys.session)?.id !== userId)
        return;
      client.setQueryData(keys.order(userId, order.id), order);
      void client.invalidateQueries({ queryKey: keys.cart(userId) });
      void client.invalidateQueries({
        queryKey: keys.orders(userId),
        refetchType: 'inactive',
      });
      await navigate(routes.order(order.id), { replace: true });
    },
    onError: (error) => {
      if (
        error instanceof ApiError &&
        (error.code === ERROR_CODES.cartChanged ||
          error.code === ERROR_CODES.cartEmpty ||
          error.code === ERROR_CODES.insufficientStock)
      ) {
        persist(undefined);
        void client.invalidateQueries({ queryKey: keys.cart(userId) });
        void client.invalidateQueries({ queryKey: keys.books });
      }
    },
    meta: { userId },
  });

  const saved = cart.isSuccess ? cart.data : undefined;
  const canStart = canCheckout(saved, guest.items.length > 0);
  function confirm() {
    if (checkout.isPending) return;
    // A lost response may follow a successful rental. Check the same key before creating another.
    if (intent) {
      checkout.mutate(intent);
      return;
    }
    if (!saved || !canStart) return;
    const next = { key: crypto.randomUUID(), version: saved.version };
    persist(next);
    checkout.mutate(next);
  }

  return (
    <Container className="space-y-5 py-8">
      <h1 className="font-heading text-section">Review checkout</h1>
      <Notice>
        This is a mock rental checkout. No payment details are collected.
      </Notice>
      {cart.isPending && <Loading>Loading your cart…</Loading>}
      {cart.isError && (
        <ErrorState error={cart.error} retry={() => void cart.refetch()} />
      )}
      {guest.items.length > 0 && (
        <Notice error>
          Review your guest cart before starting a new checkout.
        </Notice>
      )}
      {saved && (
        <section
          className="space-y-3 rounded-panel border border-line bg-surface p-5"
          aria-label="Rental summary"
        >
          {saved.items.length === 0 && <p>Your saved cart is empty.</p>}
          {saved.items.length > 0 && (
            <>
              <ul className="divide-y divide-line">
                {saved.items.map((item) => (
                  <li
                    key={itemKey(item)}
                    className="flex flex-wrap justify-between gap-2 py-2"
                  >
                    <span>
                      {item.title} · {item.format} × {item.quantity}
                    </span>
                    <span>
                      {formatMoney(item.lineTotalMinor, saved.currency)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="font-semibold">
                Total {formatMoney(saved.totalFeeMinor, saved.currency)}
              </p>
              <p className="text-muted">
                Due {saved.rentalDays} days after confirmation.
              </p>
              {saved.items.some((item) => !item.isAvailable) && (
                <Notice error>
                  Review unavailable items in your cart before checkout.
                </Notice>
              )}
            </>
          )}
        </section>
      )}
      {checkout.isError && <ErrorState error={checkout.error} />}
      {intent && !checkout.isPending && (
        <Notice>
          Check the previous checkout before starting another rental.
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button
          isLoading={checkout.isPending}
          disabled={!intent && (!canStart || checkout.isError)}
          onClick={confirm}
        >
          {checkout.isPending
            ? 'Confirming rental…'
            : intent
              ? 'Check previous checkout'
              : 'Confirm rental'}
        </Button>
        <ButtonLink variant="secondary" to={routes.cart}>
          Review cart
        </ButtonLink>
        {intent && (
          <Link className="text-brand underline" to={routes.orders}>
            View rentals
          </Link>
        )}
      </div>
    </Container>
  );
}

export function CheckoutPage() {
  const { data: user } = useSession();
  return user ? <Checkout key={user.id} userId={user.id} /> : null;
}

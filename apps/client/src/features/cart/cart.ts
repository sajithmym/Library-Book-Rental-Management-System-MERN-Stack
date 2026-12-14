import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  BookFormat,
  CartDto,
  CartItemInput,
  UserDto,
} from '@library/shared';
import { ERROR_CODES } from '@library/shared';
import { api, ApiError } from '../../api/http';
import {
  clearMergedGuestCart,
  guestCartSnapshot,
  GuestCartError,
} from '../../storage/guest-cart';
import { uiText } from '../../config/ui.constants';
import { keys } from '../../config/query-keys';

type MutationInput =
  | { action: 'add' | 'set'; item: CartItemInput; version: number }
  | {
      action: 'remove';
      item: { bookId: string; format: BookFormat };
      version: number;
    };

export function cartErrorMessage(error: unknown) {
  return error instanceof GuestCartError || error instanceof ApiError
    ? error.message
    : uiText.cart.updateFailed;
}

// A merge or edit can finish after logout or after a more recent cart update.
export async function cacheCart(
  client: QueryClient,
  userId: string | undefined,
  cart: CartDto,
) {
  const currentUser = () =>
    client.getQueryData<UserDto | null>(keys.session)?.id;
  if (!userId || currentUser() !== userId) return;
  const key = keys.cart(userId);
  await client.cancelQueries({ queryKey: key });
  if (currentUser() !== userId) return;
  client.setQueryData<CartDto>(key, (existing) =>
    existing && existing.version > cart.version ? existing : cart,
  );
}

export function canCheckout(
  saved: CartDto | undefined,
  hasGuestItems: boolean,
): boolean {
  return (
    !hasGuestItems &&
    !!saved &&
    saved.items.length > 0 &&
    saved.items.every((line) => line.isAvailable)
  );
}

export function useCart(userId: string | undefined) {
  return useQuery({
    queryKey: keys.cart(userId ?? ''),
    enabled: Boolean(userId),
    queryFn: ({ signal }) => api<CartDto>('/cart', { signal }),
    meta: { userId },
  });
}

export function useCartMutation(userId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: MutationInput) => {
      const path = '/cart/items';
      if (input.action === 'add')
        return api<CartDto>(path, {
          method: 'POST',
          body: { ...input.item, expectedVersion: input.version },
        });
      const line =
        path +
        '/' +
        encodeURIComponent(input.item.bookId) +
        '/' +
        encodeURIComponent(input.item.format);
      if (input.action === 'remove')
        return api<CartDto>(line + '?expectedVersion=' + input.version, {
          method: 'DELETE',
        });
      return api<CartDto>(line, {
        method: 'PATCH',
        body: { quantity: input.item.quantity, expectedVersion: input.version },
      });
    },
    onSuccess: (cart) => cacheCart(client, userId, cart),
    onError: (error) => {
      if (
        userId &&
        error instanceof ApiError &&
        (error.code === ERROR_CODES.cartChanged ||
          error.code === ERROR_CODES.insufficientStock)
      ) {
        void client.invalidateQueries({ queryKey: keys.cart(userId) });
        void client.invalidateQueries({ queryKey: keys.books });
      }
    },
    meta: { userId },
  });
}

export async function mergeGuestCart(): Promise<{
  cart?: CartDto;
  cleared: boolean;
}> {
  const guest = guestCartSnapshot();
  if (!guest.items.length) return { cleared: true };
  const result = await api<{ cart: CartDto; merged: true }>('/cart/merge', {
    method: 'POST',
    body: { mergeId: guest.mergeId, items: guest.items },
  });
  return { cart: result.cart, cleared: clearMergedGuestCart(guest.mergeId) };
}

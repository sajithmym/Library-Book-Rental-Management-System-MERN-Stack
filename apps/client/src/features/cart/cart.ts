import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
} from '../../storage/guest-cart';
import { keys } from '../../config/query-keys';

type MutationInput =
  | { action: 'add' | 'set'; item: CartItemInput; version: number }
  | {
      action: 'remove';
      item: { bookId: string; format: BookFormat };
      version: number;
    };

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
    onSuccess: async (cart) => {
      if (
        !userId ||
        client.getQueryData<UserDto | null>(keys.session)?.id !== userId
      )
        return;
      const key = keys.cart(userId);
      await client.cancelQueries({ queryKey: key });
      if (client.getQueryData<UserDto | null>(keys.session)?.id !== userId)
        return;
      client.setQueryData<CartDto>(key, (existing) =>
        existing && existing.version > cart.version ? existing : cart,
      );
    },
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

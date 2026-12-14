import { type QueryClient, useQuery } from '@tanstack/react-query';
import type { UserDto } from '@library/shared';
import { api, ApiError, isUnauthenticated } from '../../api/http';
import { clearPrivate } from '../../app/providers';
import { cacheCart, mergeGuestCart } from '../cart/cart';
import { uiText } from '../../config/ui.constants';
import { keys } from '../../config/query-keys';

export function useSession() {
  return useQuery({
    queryKey: keys.session,
    queryFn: async ({ signal }) => {
      try {
        return await api<UserDto>('/auth/me', { signal });
      } catch (error) {
        if (isUnauthenticated(error)) return null;
        throw error;
      }
    },
  });
}

export async function startSession(client: QueryClient, user: UserDto) {
  // Cancel reads from the previous session before publishing the new account.
  await clearPrivate(client);
  await client.cancelQueries({ queryKey: keys.session });
  client.setQueryData(keys.session, user);

  // Authentication has succeeded. A failed merge should take the reader to cart review.
  try {
    const merged = await mergeGuestCart();
    if (merged.cart) await cacheCart(client, user.id, merged.cart);
    return merged.cleared ? undefined : uiText.cart.mergeChanged;
  } catch (error) {
    return error instanceof ApiError ? error.message : uiText.cart.mergeFailed;
  }
}

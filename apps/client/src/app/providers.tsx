import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { isUnauthenticated, queryRetry } from '../api/http';
import { keys } from '../config/query-keys';
import type { UserDto } from '@library/shared';

export async function clearPrivate(client: QueryClient) {
  await client.cancelQueries({ queryKey: keys.private });
  client.removeQueries({ queryKey: keys.private });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    function clearExpired(error: unknown, userId: unknown) {
      if (
        isUnauthenticated(error) &&
        typeof userId === 'string' &&
        instance.getQueryData<UserDto | null>(keys.session)?.id === userId
      ) {
        instance.setQueryData(keys.session, null);
        void clearPrivate(instance);
      }
    }
    const instance = new QueryClient({
      queryCache: new QueryCache({
        onError: (error, query) => clearExpired(error, query.meta?.userId),
      }),
      mutationCache: new MutationCache({
        onError: (error, _variables, _context, mutation) =>
          clearExpired(error, mutation.meta?.userId),
      }),
      defaultOptions: {
        queries: { retry: queryRetry, staleTime: 20_000 },
        mutations: { retry: false },
      },
    });
    return instance;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

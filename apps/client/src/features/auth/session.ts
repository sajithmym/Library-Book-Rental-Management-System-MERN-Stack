import { useQuery } from '@tanstack/react-query';
import type { UserDto } from '@library/shared';
import { api, isUnauthenticated } from '../../api/http';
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

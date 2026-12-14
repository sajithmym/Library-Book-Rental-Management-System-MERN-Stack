import type { UserDto } from '@library/shared';
import type { WithId } from 'mongodb';
import type { UserRecord } from '../../config/models.js';

export function userDto(
  user: Pick<WithId<UserRecord>, '_id' | 'name' | 'email' | 'role'>,
): UserDto {
  return {
    id: user._id.toHexString(),
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

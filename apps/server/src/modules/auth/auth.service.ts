import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { ERROR_CODES, LIMITS, ROLES } from '@library/shared';
import type { UserDto } from '@library/shared';
import type { WithId } from 'mongodb';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { models } from '../../config/models.js';
import type { UserRecord } from '../../config/models.js';
import { AUTH, MESSAGES } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import { AppError } from '../../common/http/errors.js';
import { duplicateKey, idSchema } from '../../common/http/validate.js';

const email = z.string().trim().toLowerCase().pipe(z.email().max(LIMITS.email));
const password = z
  .string()
  .min(LIMITS.passwordMin)
  .refine(
    (value) => Buffer.byteLength(value) <= LIMITS.passwordBytes,
    MESSAGES.api.passwordBytes,
  );
export const loginSchema = z.strictObject({ email, password });
export const registerSchema = loginSchema.extend({
  name: z.string().trim().min(AUTH.minimumNameCharacters).max(LIMITS.name),
});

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

export async function register(
  input: z.infer<typeof registerSchema>,
  settings: Settings,
): Promise<UserDto> {
  const { name, email, password } = input;
  const record: UserRecord = {
    name,
    email,
    passwordHash: await bcrypt.hash(password, settings.BCRYPT_ROUNDS),
    role: ROLES.user,
    createdAt: new Date(),
  };
  try {
    const { insertedId } = await models().users.insertOne(record);
    return userDto({ ...record, _id: insertedId });
  } catch (error) {
    if (duplicateKey(error)) throw new AppError(ERROR_CODES.emailAlreadyExists);
    throw error;
  }
}

const dummyHashes = new Map<number, Promise<string>>();

export async function login(
  input: z.infer<typeof loginSchema>,
  settings: Settings,
): Promise<UserDto> {
  const user = await models().users.findOne({ email: input.email });
  let hash = user?.passwordHash;
  if (!hash) {
    let dummy = dummyHashes.get(settings.BCRYPT_ROUNDS);
    if (!dummy) {
      dummy = bcrypt
        .hash(
          randomBytes(AUTH.secretBytes).toString('base64url'),
          settings.BCRYPT_ROUNDS,
        )
        .catch((error: unknown) => {
          dummyHashes.delete(settings.BCRYPT_ROUNDS);
          throw error;
        });
      dummyHashes.set(settings.BCRYPT_ROUNDS, dummy);
    }
    hash = await dummy;
  }
  const matches = await bcrypt.compare(input.password, hash);
  if (!user || !matches) throw new AppError(ERROR_CODES.invalidCredentials);
  return userDto(user);
}

export function signSession(user: UserDto, settings: Settings): string {
  return jwt.sign({}, settings.JWT_SECRET, {
    subject: user.id,
    expiresIn: settings.JWT_TTL_SECONDS,
    algorithm: AUTH.algorithm,
    audience: settings.JWT_AUDIENCE,
    issuer: settings.JWT_ISSUER,
  });
}

export async function readSession(
  value: unknown,
  settings: Settings,
): Promise<UserDto> {
  if (typeof value !== 'string') throw new AppError(ERROR_CODES.authRequired);
  const userId = verifySession(value, settings);
  const user = await models().users.findOne(
    { _id: userId },
    { projection: { passwordHash: 0 } },
  );
  if (!user) throw new AppError(ERROR_CODES.sessionExpired);
  return userDto(user);
}

function verifySession(value: string, settings: Settings): ObjectId {
  try {
    const payload = jwt.verify(value, settings.JWT_SECRET, {
      algorithms: [AUTH.algorithm],
      issuer: settings.JWT_ISSUER,
      audience: settings.JWT_AUDIENCE,
    });
    if (typeof payload === 'string' || typeof payload.exp !== 'number')
      throw new Error();
    return new ObjectId(idSchema.parse(payload.sub));
  } catch {
    throw new AppError(ERROR_CODES.sessionExpired);
  }
}

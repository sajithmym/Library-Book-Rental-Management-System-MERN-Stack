import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { issueSession } from './session.service.js';
import type { loginSchema } from '@library/shared/validation';
import type { registerSchema } from './auth.schema.js';
import { ERROR_CODES, ROLES } from '@library/shared';
import { userDto } from './user.dto.js';
import type { WithId } from 'mongodb';
import { ObjectId } from 'mongodb';
import type { z } from 'zod';
import { models } from '../../config/models.js';
import type { UserRecord } from '../../config/models.js';
import { AUTH } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import { AppError } from '../../common/http/errors.js';
import { duplicateKey } from '../../common/http/validate.js';

export async function register(
  input: z.infer<typeof registerSchema>,
  settings: Settings,
) {
  const { name, email, password } = input;
  const passwordHash = await bcrypt.hash(password, settings.BCRYPT_ROUNDS);
  const _id = new ObjectId();
  const { token, hash } = issueSession(_id, settings);
  const record: WithId<UserRecord> = {
    _id,
    sessionHashes: [hash],
    name,
    email,
    passwordHash,
    role: ROLES.user,
    createdAt: new Date(),
  };
  try {
    await models().users.insertOne(record, { writeConcern: { w: 'majority' } });
    return { user: userDto(record), token };
  } catch (error) {
    if (duplicateKey(error)) throw new AppError(ERROR_CODES.emailAlreadyExists);
    throw error;
  }
}

const dummyHashes = new Map<number, Promise<string>>();

// Initialize before lookup on both paths, including the first request after a restart.
function dummyHash(rounds: number) {
  const existing = dummyHashes.get(rounds);
  if (existing) return existing;
  const pending = bcrypt
    .hash(randomBytes(AUTH.secretBytes).toString('base64url'), rounds)
    .catch((error: unknown) => {
      dummyHashes.delete(rounds);
      throw error;
    });
  dummyHashes.set(rounds, pending);
  return pending;
}

export async function login(
  input: z.infer<typeof loginSchema>,
  settings: Settings,
) {
  const dummy = await dummyHash(settings.BCRYPT_ROUNDS);
  const { users } = models();
  const user = await users.findOne(
    { email: input.email },
    { projection: { passwordHash: 1 } },
  );
  const matches = await bcrypt.compare(
    input.password,
    user?.passwordHash ?? dummy,
  );
  if (!user || !matches) throw new AppError(ERROR_CODES.invalidCredentials);

  const { token, hash } = issueSession(user._id, settings);
  const current = await users.findOneAndUpdate(
    { _id: user._id, passwordHash: user.passwordHash },
    { $push: { sessionHashes: { $each: [hash], $slice: -AUTH.maxSessions } } },
    {
      projection: { name: 1, email: 1, role: 1 },
      returnDocument: 'after',
      writeConcern: { w: 'majority' },
    },
  );
  if (!current) throw new AppError(ERROR_CODES.invalidCredentials);
  return { user: userDto(current), token };
}

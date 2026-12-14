import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ERROR_CODES } from '@library/shared';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { AppError } from '../../common/http/errors.js';
import { idSchema } from '../../common/http/validate.js';
import { models } from '../../config/models.js';
import { AUTH, MILLISECONDS, SERVER } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import { userDto } from './user.dto.js';

const claims = z.strictObject({
  sub: idSchema,
  jti: z.uuid(),
  iss: z.string(),
  aud: z.string(),
  iat: z.int().positive(),
  exp: z.int().positive(),
});
const fingerprint = (token: string) =>
  createHash(SERVER.hashAlgorithm).update(token).digest('hex');

export function issueSession(subject: ObjectId, settings: Settings) {
  const token = jwt.sign({}, settings.JWT_SECRET, {
    subject: subject.toHexString(),
    jwtid: randomUUID(),
    expiresIn: settings.JWT_TTL_SECONDS,
    algorithm: AUTH.algorithm,
    audience: settings.JWT_AUDIENCE,
    issuer: settings.JWT_ISSUER,
  });
  return { token, hash: fingerprint(token) };
}

function verifySession(value: unknown, settings: Settings) {
  if (typeof value !== 'string') return null;
  try {
    const payload = claims.safeParse(
      jwt.verify(value, settings.JWT_SECRET, {
        algorithms: [AUTH.algorithm],
        issuer: settings.JWT_ISSUER,
        audience: settings.JWT_AUDIENCE,
        maxAge: settings.JWT_TTL_SECONDS,
      }),
    );
    if (!payload.success) return null;
    const { iat, exp, sub } = payload.data;
    if (
      iat > Math.floor(Date.now() / MILLISECONDS.second) ||
      exp <= iat ||
      exp - iat > settings.JWT_TTL_SECONDS
    )
      return null;
    return { _id: new ObjectId(sub), hash: fingerprint(value) };
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
}

export async function readSession(value: unknown, settings: Settings) {
  if (value === undefined) throw new AppError(ERROR_CODES.authRequired);
  const session = verifySession(value, settings);
  if (!session) throw new AppError(ERROR_CODES.sessionExpired);
  // One indexed lookup verifies revocation and loads the current role.
  const user = await models().users.findOne(
    { _id: session._id, sessionHashes: session.hash },
    { projection: { name: 1, email: 1, role: 1 } },
  );
  if (!user) throw new AppError(ERROR_CODES.sessionExpired);
  return userDto(user);
}

export async function revokeSession(value: unknown, settings: Settings) {
  const session = verifySession(value, settings);
  if (!session) return;
  await models().users.updateOne(
    { _id: session._id },
    { $pull: { sessionHashes: session.hash } },
    { writeConcern: { w: 'majority' } },
  );
  return session._id.toHexString();
}

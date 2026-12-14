import { dictionary } from '@zxcvbn-ts/language-common';
import {
  LIMITS,
  meetsPasswordMinimum,
  PASSWORD_MESSAGES,
} from '@library/shared';
import { z } from 'zod';
import { AUTH, MESSAGES } from '../../config/settings.js';
import { plainText } from '../../common/http/validate.js';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(LIMITS.email));
const password = z
  .string()
  .min(1, PASSWORD_MESSAGES.required)
  .refine(
    (value) => Buffer.byteLength(value) <= LIMITS.passwordBytes,
    PASSWORD_MESSAGES.maximum,
  );

// Compare whole candidates and predictable variants locally. Never modify the secret used by bcrypt.
const common = new Set([
  ...dictionary['passwords-common'],
  ...AUTH.blockedPasswords,
]);
const sequences = AUTH.sequences.map((value) =>
  value.repeat(Math.ceil(LIMITS.passwordBytes / value.length)),
);

function isCommon(value: string) {
  if (Buffer.byteLength(value) > LIMITS.passwordBytes) return false;
  const normalized = value.normalize('NFKC').toLowerCase().trim();
  const compact = normalized.replace(/[\s\p{P}\p{S}]/gu, '');
  const base = compact.replace(/\d+$/, '');
  return (
    common.has(normalized) ||
    common.has(compact) ||
    common.has(base) ||
    !normalized ||
    /^(.{1,12})\1+$/u.test(compact || normalized) ||
    sequences.some((sequence) => sequence.startsWith(compact || normalized))
  );
}

// Existing hashes may predate the current registration policy.
export const loginSchema = z.strictObject({ email: emailSchema, password });
export const registerSchema = loginSchema.extend({
  name: plainText(LIMITS.name).min(AUTH.minimumNameCharacters),
  password: password
    .refine(meetsPasswordMinimum, PASSWORD_MESSAGES.minimum)
    .refine((value) => !isCommon(value), MESSAGES.api.commonPassword),
});

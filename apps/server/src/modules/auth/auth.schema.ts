import { dictionary } from '@zxcvbn-ts/language-common';
import { LIMITS } from '@library/shared';
import { registrationSchema } from '@library/shared/validation';
import { AUTH, MESSAGES } from '../../config/settings.js';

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

// Keep the password dictionary on the server and out of the client bundle.
export const registerSchema = registrationSchema.extend({
  password: registrationSchema.shape.password.refine(
    (value) => !isCommon(value),
    MESSAGES.api.commonPassword,
  ),
});

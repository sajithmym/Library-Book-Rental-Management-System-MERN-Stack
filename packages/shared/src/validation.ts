import { z } from 'zod';
import {
  FORMATS,
  itemKey,
  LIMITS,
  meetsPasswordMinimum,
  PASSWORD_MESSAGES,
} from './index.js';

export const idSchema = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .toLowerCase();

export function plainText(max: number) {
  return z
    .string()
    .trim()
    .max(max, 'Use no more than ' + max + ' characters.')
    .refine(
      (value) => !/\p{Cc}/u.test(value.replace(/[\n\t\r]/g, '')),
      'Remove control characters and try again.',
    );
}

const email = z.email();
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(
    LIMITS.email,
    'Use an email address of at most ' + LIMITS.email + ' characters.',
  )
  .refine(
    (value) => email.safeParse(value).success,
    'Enter a valid email address.',
  );

// Count characters for passphrases, but enforce bcrypt's limit in UTF-8 bytes.
const encoder = new TextEncoder();
const password = z
  .string()
  .min(1, PASSWORD_MESSAGES.required)
  .refine(
    (value) => encoder.encode(value).length <= LIMITS.passwordBytes,
    PASSWORD_MESSAGES.maximum,
  );

// Existing accounts may predate the registration policy. Never trim a password.
export const loginSchema = z.strictObject({ email: emailSchema, password });
export const registrationSchema = loginSchema.extend({
  name: plainText(LIMITS.name).min(
    LIMITS.nameMin,
    'Enter a name with at least ' + LIMITS.nameMin + ' characters.',
  ),
  password: password.refine(meetsPasswordMinimum, PASSWORD_MESSAGES.minimum),
});

export const cartVersionSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);
export const quantitySchema = z.number().int().min(1).max(LIMITS.quantity);
export const cartLineSchema = z.strictObject({
  bookId: idSchema,
  format: z.enum(FORMATS),
});
export const cartItemSchema = cartLineSchema.extend({
  quantity: quantitySchema,
});
export const cartItemsSchema = z
  .array(cartItemSchema)
  .max(LIMITS.cartLines)
  .refine(
    (items) => new Set(items.map(itemKey)).size === items.length,
    'A book and format can appear only once.',
  );

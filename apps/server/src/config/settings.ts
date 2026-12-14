import { randomBytes } from 'node:crypto';
import { LIMITS } from '@library/shared';
import { z } from 'zod';

const localSecret = randomBytes(48).toString('base64url');
const integer = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);
const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');
const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    APP_ORIGIN: z
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          ['http:', 'https:'].includes(url.protocol) && url.origin === value
        );
      })
      .default('http://127.0.0.1:5173'),
    JWT_SECRET: z
      .string()
      .refine((value) => Buffer.byteLength(value) >= 32)
      .optional(),
    JWT_ISSUER: z.string().min(1).default('library-api'),
    JWT_AUDIENCE: z.string().min(1).default('library-web'),
    JWT_TTL_SECONDS: integer(60, 86400, 3600),
    BCRYPT_ROUNDS: integer(10, 14, 12),
    RENTAL_DAYS: integer(1, 365, 14),
    RENTAL_FEE_MINOR: integer(1, 1_000_000_000, 10000),
    CURRENCY: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .refine((value) => Intl.supportedValuesOf('currency').includes(value))
      .default('LKR'),
    MAX_COVER_BYTES: integer(1, LIMITS.coverBytes, LIMITS.coverBytes),
    SMTP_HOST: z.string().min(1).default('127.0.0.1'),
    SMTP_PORT: integer(1, 65535, 1025),
    SMTP_SECURE: bool,
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.email().default('library@example.test'),
    EMAIL_POLL_MS: integer(250, 60000, 2000),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV === 'production') {
      if (
        !value.JWT_SECRET ||
        /^(replace|change|example)/i.test(value.JWT_SECRET)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['JWT_SECRET'],
          message: 'A generated production secret is required.',
        });
      }
      if (!value.APP_ORIGIN.startsWith('https://')) {
        context.addIssue({
          code: 'custom',
          path: ['APP_ORIGIN'],
          message: 'Production requires HTTPS.',
        });
      }
      if (!value.SMTP_USER || !value.SMTP_PASS) {
        context.addIssue({
          code: 'custom',
          path: ['SMTP_USER'],
          message: 'Production SMTP authentication is required.',
        });
      }
    }
    if (Boolean(value.SMTP_USER) !== Boolean(value.SMTP_PASS)) {
      context.addIssue({
        code: 'custom',
        path: ['SMTP_PASS'],
        message: 'Configure both SMTP login values.',
      });
    }
  });

export function loadSettings(source: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(
      'Check application settings: ' +
        parsed.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  }
  return { ...parsed.data, JWT_SECRET: parsed.data.JWT_SECRET ?? localSecret };
}

export type Settings = ReturnType<typeof loadSettings>;
export const SESSION_COOKIE = 'library_session';
export const EMAIL_MAX_ATTEMPTS = 5;
export const EMAIL_LEASE_MS = 120_000;

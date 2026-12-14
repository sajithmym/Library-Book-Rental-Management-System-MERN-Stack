import { z } from 'zod';
import { hostSchema, integer } from './validation.js';

const mailpit = {
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: 1025,
  SMTP_SECURE: false,
  MAIL_FROM: 'library@example.test',
};
const implicitTlsPort = 465;
const submissionPort = 587;
const googleAppPasswordLength = 16;
const smtpPassword = z.string().refine((value) => Boolean(value.trim()));
const optionalSender = z.union([z.literal(''), z.email()]).optional();

const providerSchema = z.discriminatedUnion('MAIL_PROVIDER', [
  z.object({ MAIL_PROVIDER: z.literal('mailpit') }),
  z.object({
    MAIL_PROVIDER: z.literal('private'),
    PRIVATE_SMTP_HOST: hostSchema,
    PRIVATE_SMTP_PORT: z
      .enum([String(implicitTlsPort), String(submissionPort)])
      .default(String(submissionPort))
      .transform(Number),
    PRIVATE_SMTP_USER: z.string().trim().min(1),
    PRIVATE_SMTP_PASS: smtpPassword,
    PRIVATE_MAIL_FROM: optionalSender,
  }),
  z.object({
    MAIL_PROVIDER: z.literal('gmail'),
    GMAIL_USER: z.email(),
    GMAIL_APP_PASSWORD: z
      .string()
      .transform((value) => value.replaceAll(' ', ''))
      .pipe(z.string().length(googleAppPasswordLength)),
  }),
  // Existing installations can keep their original SMTP_* variables.
  z.object({
    MAIL_PROVIDER: z.literal('smtp').optional(),
    SMTP_HOST: hostSchema.default(mailpit.SMTP_HOST),
    SMTP_PORT: integer(1, 65535, mailpit.SMTP_PORT),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().trim().optional(),
    SMTP_PASS: z.union([smtpPassword, z.literal('')]).optional(),
    MAIL_FROM: z.email().default(mailpit.MAIL_FROM),
  }),
]);

// Parse only the selected branch so credentials cannot cross between providers.
export const smtpSchema = providerSchema.transform((profile, ctx) => {
  const provider = profile.MAIL_PROVIDER;
  switch (provider) {
    case 'mailpit':
      return {
        ...mailpit,
        MAIL_PROVIDER: provider,
        SMTP_USER: undefined,
        SMTP_PASS: undefined,
      };
    case 'private': {
      const sender = profile.PRIVATE_MAIL_FROM || profile.PRIVATE_SMTP_USER;
      if (!z.email().safeParse(sender).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['PRIVATE_MAIL_FROM'],
          message: 'Provide a sender address for a non-email login.',
        });
        return z.NEVER;
      }
      return {
        MAIL_PROVIDER: provider,
        SMTP_HOST: profile.PRIVATE_SMTP_HOST,
        SMTP_PORT: profile.PRIVATE_SMTP_PORT,
        SMTP_SECURE: profile.PRIVATE_SMTP_PORT === implicitTlsPort,
        SMTP_USER: profile.PRIVATE_SMTP_USER,
        SMTP_PASS: profile.PRIVATE_SMTP_PASS,
        MAIL_FROM: sender,
      };
    }
    case 'gmail':
      return {
        MAIL_PROVIDER: provider,
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_PORT: implicitTlsPort,
        SMTP_SECURE: true,
        SMTP_USER: profile.GMAIL_USER,
        SMTP_PASS: profile.GMAIL_APP_PASSWORD,
        MAIL_FROM: profile.GMAIL_USER,
      };
    default:
      if (Boolean(profile.SMTP_USER) !== Boolean(profile.SMTP_PASS)) {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_PASS'],
          message: 'Configure both SMTP login values.',
        });
        return z.NEVER;
      }
      return { ...profile, MAIL_PROVIDER: 'smtp' as const };
  }
});

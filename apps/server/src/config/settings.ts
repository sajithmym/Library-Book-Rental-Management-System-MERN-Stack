import { randomBytes } from 'node:crypto';
import { ERROR_CODES, LIMITS } from '@library/shared';
import type { ErrorCode } from '@library/shared';
import { z } from 'zod';

export const MILLISECONDS = {
  second: 1000,
  minute: 60_000,
  day: 86_400_000,
} as const;
export const HTTP = {
  badRequest: 400,
  headers: {
    requestId: 'X-Request-Id',
    idempotencyKey: 'Idempotency-Key',
    retryAfter: 'Retry-After',
    cacheControl: 'Cache-Control',
    contentType: 'Content-Type',
    contentLength: 'Content-Length',
    origin: 'Origin',
  },
  content: { json: 'application/json', multipart: 'multipart/form-data' },
  cache: { noStore: 'no-store', revalidate: 'no-cache' },
  ok: 200,
  created: 201,
  failure: 500,
  readOnlyMethods: ['GET', 'HEAD', 'OPTIONS'],
  jsonBodyLimit: '32kb',
  maxDepth: 8,
  maxIssues: 10,
  retryAfterSeconds: 1,
  maxQueryBytes: 2048,
  timeouts: {
    headersTimeout: 10_000,
    requestTimeout: 30_000,
    keepAliveTimeout: 5000,
    connectionsCheckingInterval: 1000,
  },
  socketIdleMs: 15_000,
  rateLimitHeaders: 'draft-8',
  prematureStreamClose: 'ERR_STREAM_PREMATURE_CLOSE',
} as const;

export const API_ROUTES = {
  auth: '/auth',
  books: '/books',
  cart: '/cart',
  orders: '/orders',
  register: '/register',
  login: '/login',
  session: '/me',
  logout: '/logout',
  bookId: '/:bookId',
  cover: '/cover',
  cartItems: '/items',
  cartLine: '/items/:bookId/:format',
  cartMerge: '/merge',
  orderId: '/:orderId',
  checkout: '/checkout',
} as const;

export const DATABASE = {
  serverSelectionTimeoutMs: 3000,
  healthTimeoutMs: 2000,
  socketTimeoutMs: 6000,
  transactionMs: 6000,
  queryTimeoutMs: 2000,
  duplicateKeyCode: 11000,
  documentValidationCode: 121,
  mongosIdentifier: 'isdbgrid',
  migrationCommands: { apply: 'apply', status: 'status' },
  transactionLabels: {
    uncertainCommit: 'UnknownTransactionCommitResult',
    retryable: 'TransientTransactionError',
  },
  transientServerCodes: [
    50, 64, 91, 189, 262, 9001, 10107, 11600, 11602, 13435, 13436,
  ],
  collections: {
    users: 'users',
    books: 'books',
    carts: 'carts',
    receipts: 'cartMergeReceipts',
    orders: 'orders',
    emailJobs: 'emailJobs',
    migrations: 'schemaMigrations',
  },
} as const;

export const SERVER = {
  loopbackHost: '127.0.0.1',
  shutdownTimeoutMs: 35_000,
  workerShutdownMs: 60_000,
  hashAlgorithm: 'sha256',
  rateLimits: {
    global: { limit: 6000, windowMs: MILLISECONDS.minute },
    ip: { limit: 600, windowMs: MILLISECONDS.minute },
    authGlobal: { limit: 120, windowMs: MILLISECONDS.minute },
    account: { limit: 8, windowMs: 15 * MILLISECONDS.minute },
    cart: { limit: 90, windowMs: MILLISECONDS.minute },
    orders: { limit: 90, windowMs: MILLISECONDS.minute },
    credentials: { limit: 20, windowMs: 15 * MILLISECONDS.minute },
    catalog: { limit: 180, windowMs: MILLISECONDS.minute },
    checkout: { limit: 30, windowMs: MILLISECONDS.minute },
    upload: { limit: 40, windowMs: MILLISECONDS.minute },
  },
} as const;

export const AUTH = {
  cookie: 'library_session',
  cookieOptions: { httpOnly: true, sameSite: 'lax', path: '/' },
  algorithm: 'HS256',
  maxSessions: 5,
  maxClaimLength: 128,
  maxConcurrentHashes: 8,
  blockedPasswords: [
    'library',
    'libraryrental',
    'librarypassword',
    'changeme',
    'replacewithyourownpassword',
    'correcthorsebatterystaple',
  ],
  sequences: [
    '1234567890',
    '0123456789',
    'qwertyuiop',
    'abcdefghijklmnopqrstuvwxyz',
  ],
  minimumSecretSymbols: 12,
  minimumNameCharacters: 2,
  secretBytes: 32,
  localSecretBytes: 48,
  defaultTokenIssuer: 'library-api',
  defaultTokenAudience: 'library-web',
  tokenSeconds: { min: 60, max: 86_400, fallback: 3600 },
  bcrypt: { min: 10, max: 14, fallback: 12 },
} as const;

export const COVER = {
  bucket: 'bookCovers',
  purpose: 'book-cover',
  fields: { book: 'book', file: 'cover' },
  limits: {
    files: 1,
    fields: 1,
    parts: 2,
    fieldSize: 16 * 1024,
    fieldNameSize: 32,
    fieldNestingDepth: 0,
  },
  multipartOverhead: 64 * 1024,
  decodeSeconds: 5,
  malformedMultipart: [
    'Malformed content type',
    'Multipart: Boundary not found',
    'Malformed part header',
    'Unexpected end of form',
    'Unexpected end of file',
  ],
  maxConcurrentUploads: 4,
  orphanAgeMs: MILLISECONDS.day,
  auditDeleteFlag: '--delete',
  seedKeyMaxLength: 60,
  types: { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' },
} as const;

export const EMAIL = {
  maxAttempts: 5,
  leaseMs: 120_000,
  retryBackoffMs: [30_000, 120_000, 600_000, 1_800_000],
  smtpTimeouts: {
    dnsTimeout: 5000,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 20_000,
  },
  recipientCommand: 'RCPT TO',
  rejectedRecipientStatus: 550,
  format: {
    locale: 'en',
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  },
  errors: {
    leaseExhausted: 'LEASE_EXHAUSTED',
    orderMissing: 'ORDER_MISSING',
    recipientRejected: 'RECIPIENT_REJECTED',
    temporaryFailure: 'SMTP_UNAVAILABLE',
  },
  receipt: {
    heading: 'Rental confirmation',
    greeting: 'Thank you for renting from the library.',
    orderId: 'Order ID',
    rentalDate: 'Rental date',
    dueDate: 'Due date',
    quantity: 'Quantity',
    totalFee: 'Total fee',
  },
} as const;

export const SEED = {
  directory: '../../../../assets/demo-covers/',
  extension: '.webp',
  requestTimeoutMs: 10_000,
} as const;

export const DEFAULTS = {
  environment: 'development',
  browserOrigin: 'http://127.0.0.1:5173',
  port: { min: 1, max: 65535 },
  rentalDays: { min: 1, max: 365, fallback: 14 },
  rentalFeeMinor: { min: 1, max: 1_000_000_000, fallback: 10000 },
  currency: 'LKR',
  smtp: { port: 1025, from: 'library@example.test' },
  workerPollMs: { min: 250, max: 60_000, fallback: 2000 },
} as const;

export const MESSAGES = {
  logs: {
    apiRequestFailed: 'API request failed',
    audit: 'Security audit',
    request: 'API request',
    shutdown: 'Shutdown requested',
    shutdownTimeout: 'Shutdown deadline exceeded',
    coverStreamFailed: 'Cover download failed',
    coverCleanupFailed: 'Cover cleanup requires review',
    emailProcessingFailed:
      'Email queue processing failed. The worker will retry.',
    emailRetry: 'Rental email delivery failed. The worker will retry.',
    emailFailed: 'Rental email delivery stopped.',
    emailLeaseExhausted: 'Email jobs expired at the attempt limit.',
    emailLeaseLost:
      'Email delivery result arrived after the worker lost its lease.',
    recipientRejected: 'SMTP did not accept the recipient.',
  },
  api: {
    unknownFields: 'Remove unsupported fields and try again.',
    coverField: 'Attach a cover image.',
    coverFields: 'Use the cover field and only the required book fields.',
    coverMultipart: 'Send the book cover as multipart form data.',
    malformedMultipart:
      'The upload is incomplete or malformed. Attach the cover again.',
    bookJson: 'Provide valid book JSON.',
    bookFormats: 'Each format may only appear once.',
    cartDuplicates: 'A book and format can appear only once.',
    commonPassword: 'This password is too common. Choose a unique passphrase.',
    pagination: 'Choose an earlier page or a smaller page size.',
    invalidText: 'Remove control characters and try again.',
    invalidField: 'Check this value and try again.',
    dimensions:
      'Use a single image up to ' +
      LIMITS.coverPixelsPerSide +
      ' pixels per side.',
    unavailableBook: 'Unavailable book',
    cartQuantity: 'A cart line allows up to ' + LIMITS.quantity + ' copies.',
    cartSize: 'The cart is limited to ' + LIMITS.cartLines + ' lines.',
    availableCopies: (quantity: number) =>
      'Available copies: ' + quantity + '.',
  },
  startup: {
    runtimeSettings: 'Check the environment variables: ',
    applicationSettings: 'Check application settings: ',
    apiListening: (host: string, port: number) =>
      'Library API listening on ' + host + ':' + port + '.',
    envFile: 'Could not read the root .env file. Check its permissions.',
    database:
      'MongoDB startup failed. Check connection settings and replica-set readiness.',
    replica:
      'A writable MongoDB replica-set primary or sharded cluster is required.',
    disconnected: 'MongoDB is disconnected.',
    apiBind:
      'The API could not listen. Check API_HOST and whether PORT is in use.',
    apiFailed: 'API startup failed.',
    apiShutdown: 'The HTTP server could not close cleanly.',
    databaseShutdown: 'MongoDB could not close cleanly.',
    workerFailed: 'Email worker could not start or continue.',
    workerStarted: 'Rental email worker is running.',
  },
  audit: {
    usage: 'Use npm run audit:covers or append -- --delete for cleanup.',
    candidate: 'Stale cover candidate',
    summary: 'Cover audit',
    failed: 'Cover audit failed. Check database access and try again.',
  },
  migrations: {
    history:
      'The database migration history does not match this version of the application.',
    pending:
      'Database migrations are pending. Run npm run db:migrate before starting the library.',
    command: 'Use the apply or status migration command.',
    failed:
      'Database migration command failed. Check the connection and database permissions.',
    upToDate: 'Database schema is up to date.',
    applied: (id: string, date?: Date) =>
      'Applied ' + id + (date ? ' at ' + date.toISOString() : ''),
    pendingId: (id: string) => 'Pending ' + id,
  },
  seed: {
    librarian: 'Demo librarian',
    adminDevelopment: 'Admin seeding is for local development.',
    booksDevelopment: 'Book seeding is for local development.',
    credentials: 'Set valid SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD values.',
    conflict:
      'An existing account uses this email with a different role or password.',
    created: 'Demo librarian created.',
    exists: 'Demo librarian already exists.',
    adminFailure:
      'Demo librarian setup failed. Check MongoDB and the local settings.',
    loginFailure:
      'Demo librarian login failed. Check the API, APP_ORIGIN, and seed credentials.',
    fixtureFailure: 'Some book fixtures failed.',
    bookRejected: 'Book seed rejected',
    submissionFailed: 'Book fixture could not be submitted',
    catalogSummary: 'Demo catalog',
    stockExamples:
      'The first catalog page currently has limited stock examples.',
    catalogVerified: (covers: number) =>
      'Verified catalog and ' + covers + ' downloadable covers.',
    catalogFailure: 'Catalog verification failed.',
    countFailure: 'The catalog contains fewer books than the demo fixtures.',
    coverFailure: 'A catalog cover could not be read.',
    fallback:
      'Catalog setup failed. Check that the local API and database are running.',
  },
} as const;

export const API_ERRORS: Record<
  ErrorCode,
  { status: number; message: string }
> = {
  [ERROR_CODES.validation]: {
    status: 400,
    message: 'Please check the highlighted fields.',
  },
  [ERROR_CODES.invalidId]: {
    status: 400,
    message: 'The requested ID is invalid.',
  },
  [ERROR_CODES.authRequired]: {
    status: 401,
    message: 'Please log in to continue.',
  },
  [ERROR_CODES.invalidCredentials]: {
    status: 401,
    message: 'Email or password is incorrect.',
  },
  [ERROR_CODES.sessionExpired]: {
    status: 401,
    message: 'Your session has expired. Please log in again.',
  },
  [ERROR_CODES.forbidden]: {
    status: 403,
    message: 'You do not have permission to do this.',
  },
  [ERROR_CODES.originNotAllowed]: {
    status: 403,
    message: 'This request is not allowed.',
  },
  [ERROR_CODES.bookNotFound]: {
    status: 404,
    message: 'The requested book could not be found.',
  },
  [ERROR_CODES.coverNotFound]: {
    status: 404,
    message: 'The cover is unavailable.',
  },
  [ERROR_CODES.orderNotFound]: {
    status: 404,
    message: 'The requested rental order could not be found.',
  },
  [ERROR_CODES.cartItemNotFound]: {
    status: 404,
    message: 'The requested cart item could not be found.',
  },
  [ERROR_CODES.emailAlreadyExists]: {
    status: 409,
    message: 'An account with this email address already exists.',
  },
  [ERROR_CODES.bookAlreadyExists]: {
    status: 409,
    message: 'This demo book already exists.',
  },
  [ERROR_CODES.insufficientStock]: {
    status: 409,
    message: 'Some requested copies are no longer available. Review your cart.',
  },
  [ERROR_CODES.cartChanged]: {
    status: 409,
    message: 'Your cart has changed. Please review it and try again.',
  },
  [ERROR_CODES.cartEmpty]: { status: 409, message: 'Your cart is empty.' },
  [ERROR_CODES.idempotencyConflict]: {
    status: 409,
    message: 'This request key was already used for a different request.',
  },
  [ERROR_CODES.resourceConflict]: {
    status: 409,
    message: 'This resource already exists or has changed.',
  },
  [ERROR_CODES.fileTooLarge]: {
    status: 413,
    message: 'The file exceeds the size limit.',
  },
  [ERROR_CODES.unsupportedMediaType]: {
    status: 415,
    message: 'Use a supported request content type and UTF-8 encoding.',
  },
  [ERROR_CODES.unsupportedFile]: {
    status: 415,
    message: 'Upload a supported JPEG, PNG or WebP image.',
  },
  [ERROR_CODES.rateLimited]: {
    status: 429,
    message: 'Too many requests. Please try again later.',
  },
  [ERROR_CODES.badRequest]: {
    status: 400,
    message: 'The request is invalid.',
  },
  [ERROR_CODES.routeNotFound]: {
    status: 404,
    message: 'This endpoint does not exist.',
  },
  [ERROR_CODES.payloadTooLarge]: {
    status: 413,
    message: 'The request exceeds the size limit.',
  },
  [ERROR_CODES.internalError]: {
    status: 500,
    message: 'Something went wrong. Please try again.',
  },
  [ERROR_CODES.serviceUnavailable]: {
    status: 503,
    message:
      'The service is temporarily unavailable. Please try again shortly.',
  },
};

const localSecret = randomBytes(AUTH.localSecretBytes).toString('base64url');
const integer = (min: number, max: number, fallback: number) =>
  z
    .string()
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max))
    .default(fallback);
const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');
export const hostSchema = z.union([z.hostname(), z.ipv4(), z.ipv6()]);
const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default(DEFAULTS.environment),
    APP_ORIGIN: z
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          ['http:', 'https:'].includes(url.protocol) && url.origin === value
        );
      })
      .default(DEFAULTS.browserOrigin),
    JWT_SECRET: z
      .string()
      .refine((value) => Buffer.byteLength(value) >= AUTH.secretBytes)
      .optional(),
    JWT_ISSUER: z
      .string()
      .trim()
      .min(1)
      .max(AUTH.maxClaimLength)
      .default(AUTH.defaultTokenIssuer),
    JWT_AUDIENCE: z
      .string()
      .trim()
      .min(1)
      .max(AUTH.maxClaimLength)
      .default(AUTH.defaultTokenAudience),
    JWT_TTL_SECONDS: integer(
      AUTH.tokenSeconds.min,
      AUTH.tokenSeconds.max,
      AUTH.tokenSeconds.fallback,
    ),
    BCRYPT_ROUNDS: integer(
      AUTH.bcrypt.min,
      AUTH.bcrypt.max,
      AUTH.bcrypt.fallback,
    ),
    RENTAL_DAYS: integer(
      DEFAULTS.rentalDays.min,
      DEFAULTS.rentalDays.max,
      DEFAULTS.rentalDays.fallback,
    ),
    RENTAL_FEE_MINOR: integer(
      DEFAULTS.rentalFeeMinor.min,
      DEFAULTS.rentalFeeMinor.max,
      DEFAULTS.rentalFeeMinor.fallback,
    ),
    CURRENCY: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .refine((value) => Intl.supportedValuesOf('currency').includes(value))
      .default(DEFAULTS.currency),
    MAX_COVER_BYTES: integer(1, LIMITS.coverBytes, LIMITS.coverBytes),
    SMTP_HOST: hostSchema.default(SERVER.loopbackHost),
    SMTP_PORT: integer(
      DEFAULTS.port.min,
      DEFAULTS.port.max,
      DEFAULTS.smtp.port,
    ),
    SMTP_SECURE: bool,
    SMTP_USER: z.string().trim().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.email().default(DEFAULTS.smtp.from),
    EMAIL_POLL_MS: integer(
      DEFAULTS.workerPollMs.min,
      DEFAULTS.workerPollMs.max,
      DEFAULTS.workerPollMs.fallback,
    ),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV === 'production') {
      if (
        !value.JWT_SECRET ||
        /^(replace|change|example|default|your[-_ ])|\s/i.test(
          value.JWT_SECRET,
        ) ||
        new Set(value.JWT_SECRET).size < AUTH.minimumSecretSymbols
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
      if (!value.SMTP_USER || !value.SMTP_PASS?.trim()) {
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

export class ConfigurationError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ConfigurationError';
  }
}

export function loadSettings(source: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const keys = [
      ...new Set(parsed.error.issues.map((issue) => issue.path.join('.'))),
    ];
    throw new ConfigurationError(
      MESSAGES.startup.applicationSettings + keys.join(', ') + '.',
    );
  }
  return { ...parsed.data, JWT_SECRET: parsed.data.JWT_SECRET ?? localSecret };
}

export type Settings = ReturnType<typeof loadSettings>;

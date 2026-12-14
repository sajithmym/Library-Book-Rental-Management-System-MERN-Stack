import { createHmac, randomBytes } from 'node:crypto';
import { AUTH, SERVER } from './settings.js';

const correlationKey = randomBytes(AUTH.secretBytes);
export function pseudonym(value: string) {
  return createHmac(SERVER.hashAlgorithm, correlationKey)
    .update(value)
    .digest('hex');
}

// Log only known scalar metadata. Never serialize requests, headers, exceptions or nested values.
const allowed = [
  'requestId',
  'method',
  'resource',
  'route',
  'code',
  'status',
  'mongoCode',
  'durationMs',
  'actor',
  'source',
  'account',
  'outcome',
  'coverId',
  'jobId',
  'reason',
  'attempt',
  'count',
  'signal',
  'candidates',
  'removed',
  'deletionRequested',
] as const;
type Metadata = Partial<
  Record<(typeof allowed)[number], string | number | boolean | undefined>
>;

export function log(
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Metadata = {},
) {
  const metadata: Metadata = {};
  for (const field of allowed) {
    const value = fields[field];
    if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      typeof value === 'string'
    )
      metadata[field] = value;
  }
  console[level](
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      event,
      ...metadata,
    }),
  );
}

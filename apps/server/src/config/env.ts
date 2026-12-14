import { loadEnvFile } from 'node:process';
import { DEFAULT_API_PORT } from '@library/shared';
import { MongoClient } from 'mongodb';
import { z } from 'zod';
import { hostSchema } from './validation.js';
import { ConfigurationError, DEFAULTS, MESSAGES, SERVER } from './settings.js';

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default(DEFAULTS.environment),
    API_HOST: hostSchema.default(SERVER.loopbackHost),
    PORT: z
      .string()
      .regex(/^[0-9]+$/)
      .transform(Number)
      .pipe(z.number().int().min(DEFAULTS.port.min).max(DEFAULTS.port.max))
      .default(DEFAULT_API_PORT),
    MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/\S+$/),
  })
  .superRefine(({ MONGODB_URI, NODE_ENV }, ctx) => {
    try {
      // Parse with the same driver used to connect. Constructing the client does no I/O.
      const { options } = new MongoClient(MONGODB_URI);
      const database = /^mongodb(?:\+srv)?:\/\/[^/?]+\/[^/?]+(?:\?|$)/.test(
        MONGODB_URI,
      );
      if (
        database &&
        !options.tlsInsecure &&
        !options.tlsAllowInvalidCertificates &&
        !options.tlsAllowInvalidHostnames &&
        (NODE_ENV !== 'production' ||
          (options.tls && options.credentials?.username))
      )
        return;
    } catch {
      // The driver's diagnostic can contain the URI.
    }
    ctx.addIssue({
      code: 'custom',
      path: ['MONGODB_URI'],
      message: 'Invalid database connection.',
    });
  });

export function loadEnvironmentFile() {
  if (process.env.NODE_ENV !== 'production') {
    try {
      loadEnvFile(new URL('../../../../.env', import.meta.url));
    } catch (error) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      )) {
        throw new ConfigurationError(MESSAGES.startup.envFile, {
          cause: error,
        });
      }
    }
  }
}

export function loadRuntimeConfig() {
  loadEnvironmentFile();
  return loadConfig(process.env);
}

export function loadConfig(source: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path.join('.'))),
    ];
    throw new ConfigurationError(
      MESSAGES.startup.runtimeSettings + keys.join(', ') + '.',
    );
  }

  return result.data;
}

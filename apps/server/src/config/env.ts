import { loadEnvFile } from 'node:process';
import { DEFAULT_API_PORT } from '@library/shared';
import { z } from 'zod';
import { ConfigurationError, DEFAULTS, MESSAGES, SERVER } from './settings.js';

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default(DEFAULTS.environment),
  API_HOST: z.string().trim().min(1).default(SERVER.loopbackHost),
  PORT: z.coerce
    .number()
    .int()
    .min(DEFAULTS.port.min)
    .max(DEFAULTS.port.max)
    .default(DEFAULT_API_PORT),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/\S+$/),
});

export function loadRuntimeConfig() {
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

  return loadConfig(process.env);
}

export function loadConfig(source: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join('.'));
    throw new ConfigurationError(
      MESSAGES.startup.runtimeSettings + keys.join(', ') + '.',
    );
  }

  return result.data;
}

import { loadEnvFile } from 'node:process';
import { DEFAULT_API_PORT } from '@library/shared';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  API_HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(DEFAULT_API_PORT),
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
        throw new Error('Could not read the root .env file.', { cause: error });
      }
    }
  }

  return loadConfig(process.env);
}

export function loadConfig(source: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error(`Check the environment variables: ${keys.join(', ')}.`);
  }

  return result.data;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_API_PORT } from '@library/shared';
import { loadConfig } from '../src/config/env.js';

const localUri = 'mongodb://127.0.0.1:27017/library_test?replicaSet=rs0';

test('applies safe local defaults and validates the configured port', () => {
  assert.deepEqual(loadConfig({ MONGODB_URI: localUri }), {
    NODE_ENV: 'development',
    API_HOST: '127.0.0.1',
    PORT: DEFAULT_API_PORT,
    MONGODB_URI: localUri,
  });
  assert.equal(loadConfig({ PORT: '4100', MONGODB_URI: localUri }).PORT, 4100);
});

test('reports invalid configuration by variable name only', () => {
  assert.throws(
    () => loadConfig({ PORT: '65536', MONGODB_URI: 'incorrect-private-value' }),
    { message: 'Check the environment variables: PORT, MONGODB_URI.' },
  );
  assert.throws(() => loadConfig({}), /MONGODB_URI/);
});

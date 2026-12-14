import bcrypt from 'bcrypt';
import { ROLES } from '@library/shared';
import {
  connectDatabase,
  DatabaseConnectionError,
  closeDatabaseOnExit,
  getConnectedDatabase,
} from '../config/db.js';
import { loadRuntimeConfig } from '../config/env.js';
import { models } from '../config/models.js';
import {
  MigrationError,
  requireCurrentDatabaseSchema,
} from '../migrations/migrations.js';
import {
  ConfigurationError,
  loadSettings,
  MESSAGES,
} from '../config/settings.js';
import { registerSchema } from '../modules/auth/auth.service.js';

try {
  const runtime = loadRuntimeConfig();
  const settings = loadSettings();
  if (settings.NODE_ENV === 'production')
    throw new ConfigurationError(MESSAGES.seed.adminDevelopment);
  const input = registerSchema.safeParse({
    name: MESSAGES.seed.librarian,
    email: process.env.SEED_ADMIN_EMAIL,
    password: process.env.SEED_ADMIN_PASSWORD,
  });
  if (!input.success) throw new ConfigurationError(MESSAGES.seed.credentials);
  await connectDatabase(runtime.MONGODB_URI);
  await requireCurrentDatabaseSchema(getConnectedDatabase());
  const { email, name, password } = input.data;
  const { users } = models();
  const passwordHash = await bcrypt.hash(password, settings.BCRYPT_ROUNDS);
  const result = await users.updateOne(
    { email },
    {
      $setOnInsert: {
        name,
        email,
        passwordHash,
        role: ROLES.admin,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
  if (!result.upsertedCount) {
    const user = await users.findOne({ email });
    if (
      user?.role !== ROLES.admin ||
      !(await bcrypt.compare(password, user.passwordHash))
    ) {
      throw new ConfigurationError(MESSAGES.seed.conflict);
    }
  }
  console.info(
    result.upsertedCount ? MESSAGES.seed.created : MESSAGES.seed.exists,
  );
} catch (error) {
  console.error(
    error instanceof MigrationError ||
      error instanceof ConfigurationError ||
      error instanceof DatabaseConnectionError
      ? error.message
      : MESSAGES.seed.adminFailure,
  );
  process.exitCode = 1;
} finally {
  await closeDatabaseOnExit();
}

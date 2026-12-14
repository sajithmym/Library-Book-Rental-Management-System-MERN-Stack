import bcrypt from 'bcrypt';
import { ROLES } from '@library/shared';
import {
  connectDatabase,
  closeDatabase,
  getConnectedDatabase,
} from '../config/db.js';
import { loadRuntimeConfig } from '../config/env.js';
import { models } from '../config/models.js';
import {
  MigrationError,
  requireCurrentDatabaseSchema,
} from '../migrations/migrations.js';
import { loadSettings } from '../config/settings.js';
import { registerSchema } from '../modules/auth/auth.service.js';

try {
  const runtime = loadRuntimeConfig();
  const settings = loadSettings();
  if (settings.NODE_ENV === 'production')
    throw new Error('Admin seeding is for local development.');
  const input = registerSchema.safeParse({
    name: 'Demo librarian',
    email: process.env.SEED_ADMIN_EMAIL,
    password: process.env.SEED_ADMIN_PASSWORD,
  });
  if (!input.success)
    throw new Error(
      'Set valid SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD values.',
    );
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
      throw new Error(
        'An existing account uses this email with a different role or password.',
      );
    }
  }
  console.info(
    result.upsertedCount
      ? 'Demo librarian created.'
      : 'Demo librarian already exists.',
  );
} catch (error) {
  console.error(
    error instanceof MigrationError ||
      (error instanceof Error &&
        /^(Admin seeding|Set valid|An existing)/.test(error.message))
      ? error.message
      : 'Demo librarian setup failed. Check MongoDB and the local settings.',
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}

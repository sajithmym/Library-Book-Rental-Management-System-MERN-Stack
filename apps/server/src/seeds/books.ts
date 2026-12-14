import { readFile } from 'node:fs/promises';
import { API_BASE_PATH, ERROR_CODES, LIMITS } from '@library/shared';
import { z } from 'zod';
import { loadRuntimeConfig } from '../config/env.js';
import { loadSettings, SESSION_COOKIE } from '../config/settings.js';
import { demoBooks } from './books.data.js';

async function seed() {
  const { PORT } = loadRuntimeConfig();
  const { APP_ORIGIN, NODE_ENV } = loadSettings();
  if (NODE_ENV === 'production')
    throw new Error('Book seeding is for local development.');
  const base = 'http://127.0.0.1:' + PORT + API_BASE_PATH;
  const auth = await fetch(base + '/auth/login', {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Origin: APP_ORIGIN },
    body: JSON.stringify({
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    }),
  });
  const cookie = auth.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .find((value) => value?.startsWith(SESSION_COOKIE + '='));
  if (!auth.ok || !cookie)
    throw new Error(
      'Demo librarian login failed. Check the API, APP_ORIGIN, and seed credentials.',
    );
  let created = 0;
  let skipped = 0;
  let failed = 0;
  for (const book of demoBooks) {
    try {
      const cover = await readFile(
        new URL(
          '../../../../assets/demo-covers/' + book.seedKey + '.webp',
          import.meta.url,
        ),
      );
      const form = new FormData();
      form.append('book', JSON.stringify(book));
      form.append(
        'cover',
        new Blob([new Uint8Array(cover)], { type: 'image/webp' }),
        book.seedKey + '.webp',
      );
      const response = await fetch(base + '/books', {
        method: 'POST',
        redirect: 'error',
        headers: { Origin: APP_ORIGIN, Cookie: cookie },
        body: form,
      });
      if (response.status === 201) {
        created++;
        continue;
      }
      const body = z
        .object({ error: z.object({ code: z.string() }) })
        .safeParse(await response.json());
      if (body.data?.error.code === ERROR_CODES.bookAlreadyExists) {
        skipped++;
        continue;
      }
      console.error('Book seed rejected', {
        key: book.seedKey,
        status: response.status,
        requestId: response.headers.get('x-request-id'),
      });
      failed++;
    } catch {
      failed++;
      console.error('Book fixture could not be submitted', book.seedKey);
    }
  }
  console.info('Demo catalog', { created, skipped, failed });
  if (failed) throw new Error('Some book fixtures failed.');
  const catalog = await fetch(base + '/books?limit=' + LIMITS.pageSize);
  if (!catalog.ok) throw new Error('Catalog verification failed.');
  const body = z
    .object({
      data: z.array(
        z.object({
          coverUrl: z.string().startsWith(API_BASE_PATH + '/books/'),
          formats: z.array(z.object({ availableCopies: z.number() })),
        }),
      ),
      meta: z.object({ totalItems: z.number() }),
    })
    .parse(await catalog.json());
  if (body.meta.totalItems < demoBooks.length)
    throw new Error('Catalog contains fewer than twenty books.');
  const variants = body.data.flatMap((book) => book.formats);
  if (
    !variants.some((format) => format.availableCopies === 0) ||
    !body.data.some((book) => book.formats.length > 1)
  ) {
    console.info(
      'The first catalog page currently has limited stock examples.',
    );
  }
  for (const book of body.data) {
    const response = await fetch('http://127.0.0.1:' + PORT + book.coverUrl);
    if (!response.ok || !(await response.arrayBuffer()).byteLength)
      throw new Error('A catalog cover could not be read.');
  }
  console.info(
    'Verified catalog and ' + body.data.length + ' downloadable covers.',
  );
}

try {
  await seed();
} catch (error) {
  console.error(
    error instanceof Error &&
      /^(Book seeding|Demo librarian|Some book|Catalog verification|Catalog contains|A catalog cover)/.test(
        error.message,
      )
      ? error.message
      : 'Catalog setup failed. Check that the local API and database are running.',
  );
  process.exitCode = 1;
}

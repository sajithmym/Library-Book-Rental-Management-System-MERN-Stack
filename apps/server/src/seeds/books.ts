import { readFile } from 'node:fs/promises';
import { API_BASE_PATH, ERROR_CODES, LIMITS } from '@library/shared';
import { z } from 'zod';
import { loadRuntimeConfig } from '../config/env.js';
import {
  API_ROUTES,
  AUTH,
  ConfigurationError,
  COVER,
  HTTP,
  loadSettings,
  MESSAGES,
  SERVER,
  SEED,
} from '../config/settings.js';
import { demoBooks } from './books.data.js';

class SeedError extends Error {}

function request(url: string, init: RequestInit = {}) {
  return fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(SEED.requestTimeoutMs),
  });
}

async function seed() {
  const { PORT } = loadRuntimeConfig();
  const { APP_ORIGIN, NODE_ENV } = loadSettings();
  if (NODE_ENV === 'production')
    throw new SeedError(MESSAGES.seed.booksDevelopment);
  const localApi = 'http://' + SERVER.loopbackHost + ':' + PORT;
  const base = localApi + API_BASE_PATH;
  const auth = await request(base + API_ROUTES.auth + API_ROUTES.login, {
    method: 'POST',
    headers: {
      [HTTP.headers.contentType]: HTTP.content.json,
      [HTTP.headers.origin]: APP_ORIGIN,
    },
    body: JSON.stringify({
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    }),
  });
  const cookie = auth.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .find((value) => value?.startsWith(AUTH.cookie + '='));
  if (!auth.ok || !cookie) throw new SeedError(MESSAGES.seed.loginFailure);
  let created = 0;
  let skipped = 0;
  let failed = 0;
  for (const book of demoBooks) {
    try {
      const cover = await readFile(
        new URL(
          SEED.directory + book.seedKey + SEED.extension,
          import.meta.url,
        ),
      );
      const form = new FormData();
      form.append(COVER.fields.book, JSON.stringify(book));
      form.append(
        COVER.fields.file,
        new Blob([new Uint8Array(cover)], { type: COVER.types.webp }),
        book.seedKey + SEED.extension,
      );
      const response = await request(base + API_ROUTES.books, {
        method: 'POST',
        headers: { [HTTP.headers.origin]: APP_ORIGIN, Cookie: cookie },
        body: form,
      });
      if (response.status === HTTP.created) {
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
      console.error(MESSAGES.seed.bookRejected, {
        key: book.seedKey,
        status: response.status,
        requestId: response.headers.get(HTTP.headers.requestId),
      });
      failed++;
    } catch {
      failed++;
      console.error(MESSAGES.seed.submissionFailed, book.seedKey);
    }
  }
  console.info(MESSAGES.seed.catalogSummary, { created, skipped, failed });
  if (failed) throw new SeedError(MESSAGES.seed.fixtureFailure);
  const catalog = await request(
    base + API_ROUTES.books + '?limit=' + LIMITS.pageSize,
  );
  if (!catalog.ok) throw new SeedError(MESSAGES.seed.catalogFailure);
  const body = z
    .object({
      data: z.array(
        z.object({
          coverUrl: z
            .string()
            .startsWith(API_BASE_PATH + API_ROUTES.books + '/'),
          formats: z.array(z.object({ availableCopies: z.number() })),
        }),
      ),
      meta: z.object({ totalItems: z.number() }),
    })
    .parse(await catalog.json());
  if (body.meta.totalItems < demoBooks.length)
    throw new SeedError(MESSAGES.seed.countFailure);
  const variants = body.data.flatMap((book) => book.formats);
  if (
    !variants.some((format) => format.availableCopies === 0) ||
    !body.data.some((book) => book.formats.length > 1)
  ) {
    console.info(MESSAGES.seed.stockExamples);
  }
  for (const book of body.data) {
    const response = await request(localApi + book.coverUrl);
    if (!response.ok || !(await response.arrayBuffer()).byteLength)
      throw new SeedError(MESSAGES.seed.coverFailure);
  }
  console.info(MESSAGES.seed.catalogVerified(body.data.length));
}

try {
  await seed();
} catch (error) {
  console.error(
    error instanceof SeedError || error instanceof ConfigurationError
      ? error.message
      : MESSAGES.seed.fallback,
  );
  process.exitCode = 1;
}

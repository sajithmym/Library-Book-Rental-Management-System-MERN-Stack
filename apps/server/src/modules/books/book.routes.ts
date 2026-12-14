import { pipeline } from 'node:stream/promises';
import { ERROR_CODES } from '@library/shared';
import { Router } from 'express';
import type { RequestHandler, Request } from 'express';
import multer from 'multer';
import { AppError } from '../../common/http/errors.js';
import { requestLimit } from '../../common/http/protection.js';
import { sendSuccess } from '../../common/http/respond.js';
import { objectId, validate } from '../../common/http/validate.js';
import type { Settings } from '../../config/settings.js';
import { requireAdmin, requireAuth } from '../auth/auth.routes.js';
import { bookSchema, bookQuerySchema } from './book.schema.js';
import {
  bookDto,
  createBook,
  getBook,
  listBooks,
  replaceCover,
} from './book.service.js';
import { openCover } from './cover.service.js';

function coverBytes(req: Request, expectedFields: string[]): Buffer {
  const fields = Object.keys(req.body ?? {});
  if (
    !req.file ||
    fields.length !== expectedFields.length ||
    fields.some((field) => !expectedFields.includes(field))
  ) {
    throw new AppError(ERROR_CODES.validation);
  }
  return req.file.buffer;
}

export function bookRoutes(settings: Settings) {
  const router = Router();
  let inFlight = 0;
  const limitConcurrent: RequestHandler = (_req, res, next) => {
    if (inFlight >= 4) {
      res.setHeader('Retry-After', '1');
      throw new AppError(ERROR_CODES.rateLimited);
    }
    inFlight++;
    res.once('close', () => {
      inFlight--;
    });
    next();
  };
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: settings.MAX_COVER_BYTES,
      files: 1,
      fields: 1,
      parts: 3,
      fieldSize: 16 * 1024,
    },
  }).single('cover');
  const uploadGuards = [
    requireAuth(settings),
    requireAdmin,
    requestLimit(40),
    limitConcurrent,
    upload,
  ];

  router.get('/', requestLimit(180), async (req, res) => {
    const result = await listBooks(validate(bookQuerySchema, req.query));
    res.json({ success: true, ...result });
  });
  router.get('/:bookId', async (req, res) =>
    sendSuccess(res, bookDto(await getBook(objectId(req.params.bookId)))),
  );
  router.get('/:bookId/cover', async (req, res) => {
    const book = await getBook(objectId(req.params.bookId));
    const { stream, mediaType, size } = await openCover(book.coverFileId);
    res.set({
      'Content-Type': mediaType,
      'Content-Length': String(size),
      'Cache-Control': 'no-cache',
    });
    try {
      await pipeline(stream, res);
    } catch {
      console.warn('Cover streaming interrupted', {
        requestId: res.locals.requestId,
      });
      if (!res.destroyed) res.destroy();
    }
  });
  router.post('/', ...uploadGuards, async (req, res) => {
    const bytes = coverBytes(req, ['book']);
    const field: unknown = req.body.book;
    let json: unknown;
    try {
      if (typeof field !== 'string') throw new Error();
      json = JSON.parse(field);
    } catch {
      throw new AppError(ERROR_CODES.validation, [
        { field: 'book', message: 'Provide valid book JSON.' },
      ]);
    }
    sendSuccess(res, await createBook(validate(bookSchema, json), bytes), 201);
  });
  router.put('/:bookId/cover', ...uploadGuards, async (req, res) => {
    sendSuccess(
      res,
      await replaceCover(objectId(req.params.bookId), coverBytes(req, [])),
    );
  });
  return router;
}

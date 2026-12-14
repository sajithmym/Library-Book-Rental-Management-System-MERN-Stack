import { log } from '../../config/logger.js';
import { pipeline } from 'node:stream/promises';
import { ERROR_CODES } from '@library/shared';
import { Router } from 'express';
import type { RequestHandler, Request } from 'express';
import multer from 'multer';
import { AppError } from '../../common/http/errors.js';
import { noQuery, requestLimit } from '../../common/http/protection.js';
import { sendSuccess } from '../../common/http/respond.js';
import { objectId, validate } from '../../common/http/validate.js';
import { API_ROUTES, COVER, HTTP, MESSAGES } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import {
  authenticatedUser,
  requireAdmin,
  requireAuth,
} from '../auth/auth.routes.js';
import { bookSchema, bookQuerySchema } from './book.schema.js';
import {
  bookDto,
  createBook,
  getBook,
  listBooks,
  replaceCover,
} from './book.service.js';
import { openCover } from './cover.service.js';

function coverInput(req: Request, expectedFields: string[]) {
  const fields = Object.keys(req.body ?? {});
  if (!req.file) {
    throw new AppError(ERROR_CODES.validation, [
      { field: COVER.fields.file, message: MESSAGES.api.coverField },
    ]);
  }
  if (
    fields.length !== expectedFields.length ||
    fields.some((field) => !expectedFields.includes(field))
  ) {
    throw new AppError(ERROR_CODES.validation, [
      { field: COVER.fields.book, message: MESSAGES.api.coverFields },
    ]);
  }
  return { bytes: req.file.buffer, declaredType: req.file.mimetype };
}

export function bookRoutes(settings: Settings) {
  const router = Router();
  let inFlight = 0;
  const limitConcurrent: RequestHandler = (_req, res, next) => {
    if (inFlight >= COVER.maxConcurrentUploads) {
      res.setHeader(HTTP.headers.retryAfter, HTTP.retryAfterSeconds);
      throw new AppError(ERROR_CODES.rateLimited);
    }
    inFlight++;
    res.once('close', () => {
      inFlight--;
    });
    next();
  };
  const readMultipart = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: settings.MAX_COVER_BYTES,
      ...COVER.limits,
    },
  }).single(COVER.fields.file);
  const upload: RequestHandler = (req, res, next) => {
    if (!req.is(HTTP.content.multipart)) {
      throw new AppError(ERROR_CODES.unsupportedMediaType, [
        { field: COVER.fields.file, message: MESSAGES.api.coverMultipart },
      ]);
    }

    if (
      Number(req.headers['content-length']) >
      settings.MAX_COVER_BYTES + COVER.multipartOverhead
    )
      throw new AppError(ERROR_CODES.fileTooLarge);
    // Multer limit errors have codes. Busboy framing errors are plain Errors.
    readMultipart(req, res, (error: unknown) => {
      if (
        error instanceof Error &&
        COVER.malformedMultipart.some((message) => message === error.message)
      ) {
        next(
          new AppError(
            ERROR_CODES.badRequest,
            [
              {
                field: COVER.fields.file,
                message: MESSAGES.api.malformedMultipart,
              },
            ],
            { cause: error },
          ),
        );
        return;
      }
      next(error);
    });
  };
  const uploadGuards = [
    requireAuth(settings),
    requireAdmin,
    noQuery,
    requestLimit('upload'),
    requestLimit('upload', (_req, res) => authenticatedUser(res).id),
    limitConcurrent,
    upload,
  ];

  router.get('/', requestLimit('catalog'), async (req, res) => {
    const result = await listBooks(validate(bookQuerySchema, req.query));
    res.json({ success: true, ...result });
  });
  router.get(API_ROUTES.bookId, noQuery, async (req, res) =>
    sendSuccess(res, bookDto(await getBook(objectId(req.params.bookId)))),
  );
  router.get(
    API_ROUTES.bookId + API_ROUTES.cover,
    noQuery,
    async (req, res) => {
      const book = await getBook(objectId(req.params.bookId));
      const { stream, mediaType, size } = await openCover(book.coverFileId);
      res.set({
        [HTTP.headers.contentType]: mediaType,
        [HTTP.headers.contentLength]: String(size),
        [HTTP.headers.cacheControl]: HTTP.cache.revalidate,
      });
      try {
        await pipeline(stream, res);
      } catch (error) {
        const clientClosed =
          error instanceof Error &&
          'code' in error &&
          error.code === HTTP.prematureStreamClose;
        if (!clientClosed)
          log('warn', MESSAGES.logs.coverStreamFailed, {
            requestId: res.locals.requestId,
          });
        if (!res.destroyed) res.destroy();
      }
    },
  );
  router.post('/', ...uploadGuards, async (req, res) => {
    const cover = coverInput(req, [COVER.fields.book]);
    const field: unknown = req.body[COVER.fields.book];
    let json: unknown;
    try {
      if (typeof field !== 'string') throw new Error();
      json = JSON.parse(field);
    } catch {
      throw new AppError(ERROR_CODES.validation, [
        { field: COVER.fields.book, message: MESSAGES.api.bookJson },
      ]);
    }
    sendSuccess(
      res,
      await createBook(validate(bookSchema, json), cover),
      HTTP.created,
    );
  });
  router.put(
    API_ROUTES.bookId + API_ROUTES.cover,
    ...uploadGuards,
    async (req, res) => {
      sendSuccess(
        res,
        await replaceCover(objectId(req.params.bookId), coverInput(req, [])),
      );
    },
  );
  return router;
}

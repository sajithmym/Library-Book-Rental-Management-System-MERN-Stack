import { API_BASE_PATH, ERROR_CODES } from '@library/shared';
import type { BookDto } from '@library/shared';
import type { Filter, WithId, ObjectId } from 'mongodb';
import type { z } from 'zod';
import { AppError } from '../../common/http/errors.js';
import { duplicateKey } from '../../common/http/validate.js';
import { API_ROUTES, DATABASE } from '../../config/settings.js';
import { models } from '../../config/models.js';
import type { BookRecord } from '../../config/models.js';
import type { bookSchema, bookQuerySchema } from './book.schema.js';
import { deleteUnusedCover, storeCover } from './cover.service.js';

export function coverUrl(bookId: ObjectId) {
  return (
    API_BASE_PATH +
    API_ROUTES.books +
    '/' +
    bookId.toHexString() +
    API_ROUTES.cover
  );
}
export function bookDto(record: WithId<BookRecord>): BookDto {
  const { _id, title, author, description, category, formats } = record;
  return {
    id: _id.toHexString(),
    title,
    author,
    description,
    category,
    formats,
    coverUrl: coverUrl(_id),
  };
}

export async function getBook(id: ObjectId) {
  const book = await models().books.findOne({ _id: id });
  if (!book) throw new AppError(ERROR_CODES.bookNotFound);
  return book;
}

export async function listBooks(query: z.infer<typeof bookQuerySchema>) {
  const { q, category, format, availability, page, limit } = query;
  const filter: Filter<BookRecord> = {};
  if (q) {
    const regex = new RegExp(q.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: regex }, { author: regex }, { description: regex }];
  }
  if (category) filter.category = category;
  if (format || availability === 'available') {
    filter.formats = {
      $elemMatch: {
        ...(format ? { format } : {}),
        ...(availability === 'available'
          ? { availableCopies: { $gt: 0 } }
          : {}),
      },
    };
  }
  const { books } = models();
  const [rows, totalItems] = await Promise.all([
    books
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .maxTimeMS(DATABASE.queryTimeoutMs)
      .toArray(),
    books.countDocuments(filter, { maxTimeMS: DATABASE.queryTimeoutMs }),
  ]);
  return {
    data: rows.map(bookDto),
    meta: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
    },
  };
}

export async function createBook(
  input: z.infer<typeof bookSchema>,
  bytes: Buffer,
) {
  const { books } = models();
  const { seedKey, ...metadata } = input;
  if (seedKey && (await books.findOne({ seedKey }, { projection: { _id: 1 } })))
    throw new AppError(ERROR_CODES.bookAlreadyExists);
  const now = new Date();
  const coverFileId = await storeCover(bytes);
  const record: BookRecord = {
    ...metadata,
    ...(seedKey ? { seedKey } : {}),
    coverFileId,
    createdAt: now,
    updatedAt: now,
    formats: input.formats.map((variant) => ({
      ...variant,
      availableCopies: variant.totalCopies,
    })),
  };
  try {
    const { insertedId } = await books.insertOne(record);
    return bookDto({ ...record, _id: insertedId });
  } catch (error) {
    await deleteUnusedCover(coverFileId);
    if (duplicateKey(error)) throw new AppError(ERROR_CODES.bookAlreadyExists);
    throw error;
  }
}

export async function replaceCover(id: ObjectId, bytes: Buffer) {
  const previous = await getBook(id);
  const coverFileId = await storeCover(bytes);
  try {
    const changed = await models().books.findOneAndUpdate(
      { _id: id, coverFileId: previous.coverFileId },
      { $set: { coverFileId, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!changed) throw new AppError(ERROR_CODES.resourceConflict);
    await deleteUnusedCover(previous.coverFileId);
    return bookDto(changed);
  } catch (error) {
    await deleteUnusedCover(coverFileId);
    throw error;
  }
}

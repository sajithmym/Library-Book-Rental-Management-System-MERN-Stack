import { createHash } from 'node:crypto';
import { ERROR_CODES, FORMATS, LIMITS } from '@library/shared';
import type { BookFormat, CartDto, CartItemInput } from '@library/shared';
import type { ClientSession, ObjectId } from 'mongodb';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../common/http/errors.js';
import {
  duplicateKey,
  idSchema,
  objectId,
} from '../../common/http/validate.js';
import { models } from '../../config/models.js';
import type { CartLine, CartRecord } from '../../config/models.js';
import type { Settings } from '../../config/settings.js';
import { coverUrl } from '../books/book.service.js';

export const versionSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);
const quantitySchema = z.number().int().min(1).max(LIMITS.quantity);
const formatSchema = z.enum(FORMATS);
const itemSchema = z.strictObject({
  bookId: idSchema,
  format: formatSchema,
  quantity: quantitySchema,
});
export const addSchema = itemSchema.extend({ expectedVersion: versionSchema });
export const editSchema = z.strictObject({
  quantity: quantitySchema,
  expectedVersion: versionSchema,
});
export const removeSchema = z.strictObject({
  expectedVersion: z
    .string()
    .regex(/^(0|[1-9][0-9]*)$/)
    .transform(Number)
    .pipe(versionSchema),
});
export const lineSchema = z.strictObject({
  bookId: idSchema,
  format: formatSchema,
});
export const mergeSchema = z.strictObject({
  mergeId: z.uuid(),
  items: z
    .array(itemSchema)
    .min(1)
    .max(LIMITS.cartLines)
    .refine(
      (items) => new Set(items.map(lineKey)).size === items.length,
      'A book and format can appear only once.',
    ),
});
type LineKey = Pick<CartItemInput, 'bookId' | 'format'>;
export function lineKey(item: {
  bookId: string | ObjectId;
  format: BookFormat;
}): string {
  return item.bookId.toString() + ':' + item.format;
}

export async function getCart(userId: ObjectId): Promise<CartRecord> {
  const { carts } = models();
  try {
    await carts.updateOne(
      { userId },
      { $setOnInsert: { version: 0, items: [], updatedAt: new Date() } },
      { upsert: true },
    );
  } catch (error) {
    if (!duplicateKey(error)) throw error;
  }
  const cart = await carts.findOne({ userId });
  if (!cart) throw new AppError(ERROR_CODES.serviceUnavailable);
  return cart;
}

export async function cartDto(
  cart: CartRecord,
  settings: Settings,
): Promise<CartDto> {
  const ids = [
    ...new Map(
      cart.items.map((item) => [item.bookId.toHexString(), item.bookId]),
    ).values(),
  ];
  const books = await models()
    .books.find({ _id: { $in: ids } })
    .toArray();
  const byId = new Map(books.map((book) => [book._id.toHexString(), book]));
  const items = cart.items.map((item) => {
    const bookId = item.bookId.toHexString();
    const book = byId.get(bookId);
    const availableCopies =
      book?.formats.find((variant) => variant.format === item.format)
        ?.availableCopies ?? 0;
    return {
      bookId,
      format: item.format,
      quantity: item.quantity,
      availableCopies,
      title: book?.title ?? 'Unavailable book',
      coverUrl: book ? coverUrl(book._id) : null,
      isAvailable: availableCopies >= item.quantity,
      unitFeeMinor: settings.RENTAL_FEE_MINOR,
      lineTotalMinor: settings.RENTAL_FEE_MINOR * item.quantity,
    };
  });
  return {
    version: cart.version,
    items,
    currency: settings.CURRENCY,
    rentalDays: settings.RENTAL_DAYS,
    totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
    totalFeeMinor: items.reduce((sum, item) => sum + item.lineTotalMinor, 0),
  };
}

function assertQuantity(quantity: number) {
  if (quantity > LIMITS.quantity) {
    throw new AppError(ERROR_CODES.validation, [
      {
        field: 'quantity',
        message: 'A cart line allows up to ' + LIMITS.quantity + ' copies.',
      },
    ]);
  }
}

async function validateStock(items: CartLine[], session?: ClientSession) {
  const books = await models()
    .books.find(
      { _id: { $in: items.map((item) => item.bookId) } },
      session ? { session } : {},
    )
    .toArray();
  const byId = new Map(books.map((book) => [book._id.toHexString(), book]));
  for (const [index, item] of items.entries()) {
    assertQuantity(item.quantity);
    const available =
      byId
        .get(item.bookId.toHexString())
        ?.formats.find((variant) => variant.format === item.format)
        ?.availableCopies ?? 0;
    if (available < item.quantity) {
      throw new AppError(ERROR_CODES.insufficientStock, [
        {
          field: 'items.' + index + '.quantity',
          message: 'Available copies: ' + available + '.',
        },
      ]);
    }
  }
}

async function writeCart(
  cart: CartRecord,
  items: CartLine[],
  session?: ClientSession,
): Promise<CartRecord> {
  if (items.length > LIMITS.cartLines) {
    throw new AppError(ERROR_CODES.validation, [
      {
        field: 'items',
        message: 'The cart is limited to ' + LIMITS.cartLines + ' lines.',
      },
    ]);
  }
  const updatedAt = new Date();
  const changed = await models().carts.updateOne(
    { userId: cart.userId, version: cart.version },
    { $inc: { version: 1 }, $set: { items, updatedAt } },
    session ? { session } : {},
  );
  if (!changed.modifiedCount) throw new AppError(ERROR_CODES.cartChanged);
  return { ...cart, items, updatedAt, version: cart.version + 1 };
}

type CartAction =
  { type: 'add' | 'set'; quantity: number } | { type: 'remove' };
export async function changeCart(
  userId: ObjectId,
  key: LineKey,
  expectedVersion: number,
  action: CartAction,
) {
  const cart = await getCart(userId);
  if (expectedVersion !== cart.version)
    throw new AppError(ERROR_CODES.cartChanged);
  const current = cart.items.find((item) => lineKey(item) === lineKey(key));
  if (!current && action.type !== 'add')
    throw new AppError(ERROR_CODES.cartItemNotFound);
  const items = cart.items.filter((item) => lineKey(item) !== lineKey(key));
  if (action.type !== 'remove') {
    const quantity =
      action.type === 'add'
        ? (current?.quantity ?? 0) + action.quantity
        : action.quantity;
    const line = { bookId: objectId(key.bookId), format: key.format, quantity };
    if (quantity > (current?.quantity ?? 0)) await validateStock([line]);
    if (current) items.splice(cart.items.indexOf(current), 0, line);
    else items.push(line);
  }
  return writeCart(cart, items);
}

export async function mergeCart(
  userId: ObjectId,
  input: z.infer<typeof mergeSchema>,
) {
  const { carts, receipts } = models();
  const { mergeId } = input;
  const normalized = input.items.toSorted((a, b) =>
    lineKey(a).localeCompare(lineKey(b)),
  );
  const payloadHash = createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex');
  await getCart(userId);

  try {
    return await mongoose.connection.getClient().withSession((session) =>
      session.withTransaction(async () => {
        const receipt = await receipts.findOne(
          { userId, mergeId },
          { session },
        );
        if (receipt && receipt.payloadHash !== payloadHash)
          throw new AppError(ERROR_CODES.idempotencyConflict);
        const cart = await carts.findOne({ userId }, { session });
        if (!cart) throw new AppError(ERROR_CODES.serviceUnavailable);
        if (receipt) return cart;

        const lines = new Map(cart.items.map((line) => [lineKey(line), line]));
        const changed = normalized.map((item) => {
          const key = lineKey(item);
          const line = {
            bookId: objectId(item.bookId),
            format: item.format,
            quantity: (lines.get(key)?.quantity ?? 0) + item.quantity,
          };
          lines.set(key, line);
          return line;
        });
        await validateStock(changed, session);
        const result = await writeCart(cart, [...lines.values()], session);
        await receipts.insertOne(
          { userId, mergeId, payloadHash, appliedAt: new Date() },
          { session },
        );
        return result;
      }),
    );
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    const receipt = await receipts.findOne({ userId, mergeId });
    if (!receipt) throw error;
    if (receipt.payloadHash !== payloadHash)
      throw new AppError(ERROR_CODES.idempotencyConflict);
    return getCart(userId);
  }
}

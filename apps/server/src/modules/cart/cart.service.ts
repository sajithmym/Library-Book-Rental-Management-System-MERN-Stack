import { createHash } from 'node:crypto';
import { ERROR_CODES, LIMITS } from '@library/shared';
import { cartVersionSchema } from '@library/shared/validation';
import type { CartDto, CartItemInput } from '@library/shared';
import { rentalFee, totalFee } from './fees.js';
import type { ClientSession, ObjectId } from 'mongodb';
import { transaction } from '../../common/transaction.js';
import type { z } from 'zod';
import { storedLines, lineKey, type mergeSchema } from './cart.schema.js';
import { AppError } from '../../common/http/errors.js';
import { duplicateKey, objectId } from '../../common/http/validate.js';
import { models } from '../../config/models.js';
import type { CartLine, CartRecord } from '../../config/models.js';
import { MESSAGES, SERVER } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import { coverUrl } from '../books/book.service.js';

type LineKey = Pick<CartItemInput, 'bookId' | 'format'>;
type CartSnapshot = Pick<CartRecord, 'userId' | 'version' | 'items'>;

export async function getCart(
  userId: ObjectId,
  session?: ClientSession,
): Promise<CartSnapshot> {
  const cart = await models().carts.findOne(
    { userId },
    session ? { session } : {},
  );
  if (
    cart &&
    (!cartVersionSchema.safeParse(cart.version).success ||
      !storedLines.safeParse(cart.items).success)
  )
    throw new AppError(ERROR_CODES.internalError);
  // A never-used cart is version zero. Reads and failed mutations leave no row.
  return cart ?? { userId, version: 0, items: [] };
}

// A cart may contain multiple formats of the same book. Fetch each title once.
async function booksById(items: CartLine[], session?: ClientSession) {
  const ids = new Map(
    items.map((item) => [item.bookId.toHexString(), item.bookId]),
  );
  const books = ids.size
    ? await models()
        .books.find(
          { _id: { $in: [...ids.values()] } },
          session ? { session } : {},
        )
        .toArray()
    : [];
  return new Map(books.map((book) => [book._id.toHexString(), book]));
}

export async function cartDto(
  cart: CartSnapshot,
  settings: Settings,
): Promise<CartDto> {
  const byId = await booksById(cart.items);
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
      title: book?.title ?? MESSAGES.api.unavailableBook,
      coverUrl: book ? coverUrl(book._id) : null,
      isAvailable: availableCopies >= item.quantity,
      ...rentalFee(settings.RENTAL_FEE_MINOR, item.quantity),
    };
  });
  return {
    version: cart.version,
    items,
    currency: settings.CURRENCY,
    rentalDays: settings.RENTAL_DAYS,
    totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
    totalFeeMinor: totalFee(items),
  };
}

function assertQuantity(quantity: number) {
  if (quantity > LIMITS.quantity) {
    throw new AppError(ERROR_CODES.validation, [
      {
        field: 'quantity',
        message: MESSAGES.api.cartQuantity,
      },
    ]);
  }
}

async function validateStock(
  items: CartLine[],
  field: (index: number) => string,
  session?: ClientSession,
) {
  const byId = await booksById(items, session);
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
          field: field(index),
          message: MESSAGES.api.availableCopies(available),
        },
      ]);
    }
  }
}

async function writeCart(
  cart: CartSnapshot,
  items: CartLine[],
  session?: ClientSession,
): Promise<CartRecord> {
  if (items.length > LIMITS.cartLines) {
    throw new AppError(ERROR_CODES.validation, [
      {
        field: 'items',
        message: MESSAGES.api.cartSize,
      },
    ]);
  }
  const updatedAt = new Date();
  const changed = await models().carts.updateOne(
    { userId: cart.userId, version: cart.version },
    { $inc: { version: 1 }, $set: { items, updatedAt } },
    { ...(session ? { session } : {}), upsert: cart.version === 0 },
  );
  if (!changed.modifiedCount && !changed.upsertedCount)
    throw new AppError(ERROR_CODES.cartChanged);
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
  const target = lineKey(key);
  const index = cart.items.findIndex((item) => lineKey(item) === target);
  const current = cart.items[index];
  if (!current && action.type !== 'add')
    throw new AppError(ERROR_CODES.cartItemNotFound);
  const items = [...cart.items];
  if (action.type === 'remove') items.splice(index, 1);
  else {
    const quantity =
      action.type === 'add'
        ? (current?.quantity ?? 0) + action.quantity
        : action.quantity;
    const line = { bookId: objectId(key.bookId), format: key.format, quantity };
    // Stock can drop after a book is added. Readers must still be able to reduce a stale line.
    if (quantity > (current?.quantity ?? 0))
      await validateStock([line], () => 'quantity');
    if (current) items[index] = line;
    else items.push(line);
  }
  try {
    return await writeCart(cart, items);
  } catch (error) {
    if (duplicateKey(error)) throw new AppError(ERROR_CODES.cartChanged);
    throw error;
  }
}

export async function mergeCart(
  userId: ObjectId,
  input: z.infer<typeof mergeSchema>,
) {
  const { receipts } = models();
  const { mergeId } = input;
  // A retry may list the same guest items in a different order.
  const normalized = input.items.toSorted((a, b) =>
    lineKey(a).localeCompare(lineKey(b)),
  );
  const payloadHash = createHash(SERVER.hashAlgorithm)
    .update(JSON.stringify(normalized))
    .digest('hex');

  try {
    return await transaction(async (session) => {
      const receipt = await receipts.findOne({ userId, mergeId }, { session });
      if (receipt && receipt.payloadHash !== payloadHash)
        throw new AppError(ERROR_CODES.idempotencyConflict);
      const cart = await getCart(userId, session);
      if (receipt) return cart;

      const lines = new Map(cart.items.map((line) => [lineKey(line), line]));
      const changed = input.items.map((item) => {
        const key = lineKey(item);
        const line = {
          bookId: objectId(item.bookId),
          format: item.format,
          quantity: (lines.get(key)?.quantity ?? 0) + item.quantity,
        };
        lines.set(key, line);
        return line;
      });
      await validateStock(
        changed,
        (index) => 'items.' + index + '.quantity',
        session,
      );
      const result = await writeCart(cart, [...lines.values()], session);
      await receipts.insertOne(
        { userId, mergeId, payloadHash, appliedAt: new Date() },
        { session },
      );
      return result;
    });
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    const receipt = await receipts.findOne({ userId, mergeId });
    if (!receipt) throw new AppError(ERROR_CODES.cartChanged);
    if (receipt.payloadHash !== payloadHash)
      throw new AppError(ERROR_CODES.idempotencyConflict);
    return getCart(userId);
  }
}

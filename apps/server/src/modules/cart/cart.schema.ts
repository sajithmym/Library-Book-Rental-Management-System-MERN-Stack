import { itemKey, LIMITS, type BookFormat } from '@library/shared';
import {
  cartItemSchema,
  cartItemsSchema,
  cartVersionSchema,
  quantitySchema,
} from '@library/shared/validation';
import { ObjectId } from 'mongodb';
import { z } from 'zod';

export const addSchema = cartItemSchema.extend({
  expectedVersion: cartVersionSchema,
});
export const editSchema = z.strictObject({
  quantity: quantitySchema,
  expectedVersion: cartVersionSchema,
});
export const removeSchema = z.strictObject({
  expectedVersion: z
    .string()
    .regex(/^(0|[1-9][0-9]*)$/)
    .transform(Number)
    .pipe(cartVersionSchema),
});
export const mergeSchema = z.strictObject({
  mergeId: z.uuid(),
  items: cartItemsSchema.min(1),
});

export function lineKey(item: {
  bookId: string | ObjectId;
  format: BookFormat;
}) {
  return itemKey({ bookId: item.bookId.toString(), format: item.format });
}

// Persisted lines use MongoDB IDs. Validate them before computing fees or changing stock.
export const storedLines = z
  .array(cartItemSchema.extend({ bookId: z.instanceof(ObjectId) }))
  .max(LIMITS.cartLines)
  .refine((items) => new Set(items.map(lineKey)).size === items.length);

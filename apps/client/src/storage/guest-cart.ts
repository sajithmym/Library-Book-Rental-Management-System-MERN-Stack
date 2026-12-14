import { useSyncExternalStore } from 'react';
import { FORMATS, LIMITS } from '@library/shared';
import type { CartItemInput } from '@library/shared';
import { z } from 'zod';

const STORAGE_KEY = 'library.guest-cart.v1';
const schema = z.strictObject({
  version: z.literal(1),
  mergeId: z.uuid(),
  items: z
    .array(
      z.strictObject({
        bookId: z
          .string()
          .regex(/^[a-f0-9]{24}$/i)
          .toLowerCase(),
        format: z.enum(FORMATS),
        quantity: z.number().int().min(1).max(LIMITS.quantity),
      }),
    )
    .max(LIMITS.cartLines)
    .refine((items) => new Set(items.map(itemKey)).size === items.length),
});
type GuestCart = z.infer<typeof schema>;
type Snapshot = { cart: GuestCart; storageAvailable: boolean };
export function itemKey(
  item: Pick<CartItemInput, 'bookId' | 'format'>,
): string {
  return item.bookId + ':' + item.format;
}
function newCart(items: CartItemInput[] = []): GuestCart {
  return { version: 1, mergeId: crypto.randomUUID(), items };
}
function readFromStorage(): Snapshot {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { cart: newCart(), storageAvailable: true };
    try {
      const result = schema.safeParse(JSON.parse(raw));
      return {
        cart: result.success ? result.data : newCart(),
        storageAvailable: true,
      };
    } catch {
      return { cart: newCart(), storageAvailable: true };
    }
  } catch {
    return { cart: newCart(), storageAvailable: false };
  }
}
let snapshot = readFromStorage();
const listeners = new Set<() => void>();
function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}
function syncStorage(event?: StorageEvent) {
  if (event && event.key !== STORAGE_KEY && event.key !== null) return;
  if (snapshot.storageAvailable) {
    const current = readFromStorage();
    if (!current.storageAvailable)
      publish({ cart: snapshot.cart, storageAvailable: false });
    else if (
      current.cart.mergeId !== snapshot.cart.mergeId &&
      (current.cart.items.length || snapshot.cart.items.length)
    )
      publish(current);
  }
}
function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener('storage', syncStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', syncStorage);
  };
}

function replace(items: CartItemInput[]) {
  const next = newCart(items);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    publish({ cart: next, storageAvailable: true });
  } catch {
    publish({ cart: next, storageAvailable: false });
  }
}

export function useGuestCart() {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export function guestCartSnapshot() {
  syncStorage();
  return snapshot.cart;
}

export function changeGuestItem(
  item: CartItemInput,
  available: number,
  action: 'add' | 'set' | 'remove',
  expectedMergeId?: string,
) {
  syncStorage();
  const { cart } = snapshot;
  if (expectedMergeId && expectedMergeId !== cart.mergeId)
    throw new Error(
      'The guest cart changed in another tab. Review the current items.',
    );
  const index = cart.items.findIndex((line) => itemKey(line) === itemKey(item));
  const existing = cart.items[index];
  const items = [...cart.items];
  if (action === 'remove') {
    if (index !== -1) items.splice(index, 1);
  } else {
    const quantity =
      action === 'add'
        ? item.quantity + (existing?.quantity ?? 0)
        : item.quantity;
    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > LIMITS.quantity
    )
      throw new Error(
        'Choose a quantity between 1 and ' + LIMITS.quantity + '.',
      );
    if (quantity > (existing?.quantity ?? 0) && quantity > available)
      throw new Error('That quantity is no longer available in this format.');
    const line = { ...item, quantity };
    if (index !== -1) items[index] = line;
    else {
      if (items.length === LIMITS.cartLines)
        throw new Error('Your cart has reached its item limit.');
      items.push(line);
    }
  }
  replace(items);
}

export function clearMergedGuestCart(mergedId: string) {
  syncStorage();
  if (snapshot.cart.mergeId !== mergedId) return !snapshot.cart.items.length;
  replace([]);
  return true;
}

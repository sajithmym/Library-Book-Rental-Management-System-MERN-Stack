import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const item = {
  bookId: '0123456789abcdef01234567',
  format: 'Hardcover',
  quantity: 1,
} as const;
const key = 'library.guest-cart.v1';

beforeEach(() => {
  window.localStorage.clear();
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
});

test('guest quantities persist while stale tabs cannot overwrite a newer cart', async () => {
  const store = await import('../storage/guest-cart');
  const initial = store.guestCartSnapshot();
  store.changeGuestItem(item, 4, 'add', initial.mergeId);
  const first = store.guestCartSnapshot();
  expect(first.mergeId).not.toBe(initial.mergeId);

  store.changeGuestItem({ ...item, quantity: 2 }, 4, 'set', first.mergeId);
  expect(store.clearMergedGuestCart(first.mergeId)).toBe(false);
  expect(() => store.changeGuestItem(item, 4, 'remove', first.mergeId)).toThrow(
    /another tab/,
  );

  vi.resetModules();
  const restored = await import('../storage/guest-cart');
  expect(restored.guestCartSnapshot().items).toEqual([
    { ...item, quantity: 2 },
  ]);
  expect(
    restored.clearMergedGuestCart(restored.guestCartSnapshot().mergeId),
  ).toBe(true);
  expect(restored.guestCartSnapshot().items).toEqual([]);
});

test('corrupt storage falls back safely and unavailable persistence keeps an in-memory cart', async () => {
  window.localStorage.setItem(key, '{invalid json');
  const store = await import('../storage/guest-cart');
  expect(store.guestCartSnapshot().items).toEqual([]);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
  });
  store.changeGuestItem(item, 1, 'add');
  expect(store.guestCartSnapshot().items).toEqual([item]);
  expect(() => store.changeGuestItem(item, 1, 'add')).toThrow(
    /no longer available/,
  );
});

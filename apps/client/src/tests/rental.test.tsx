import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import {
  API_BASE_PATH,
  ROLES,
  type BookDto,
  type CartDto,
} from '@library/shared';
import { keys } from '../config/query-keys';
import { uiText } from '../config/ui.constants';
import { cacheCart, cartErrorMessage } from '../features/cart/cart';
import { BookPage } from '../pages/BookPage';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { guestCartSnapshot } from '../storage/guest-cart';

const book: BookDto = {
  id: '0123456789abcdef01234567',
  title: 'The Paper Hero',
  author: 'Ben Hill',
  description: 'Teamwork',
  category: 'Comics',
  coverUrl: '/cover',
  formats: [
    { format: 'Hardcover', availableCopies: 0, totalCopies: 1 },
    { format: 'Paperback', availableCopies: 2, totalCopies: 3 },
  ],
};
const reader = {
  id: 'reader',
  name: 'Reader',
  email: 'reader@example.test',
  role: ROLES.user,
};
function savedCart(quantity: number): CartDto {
  return {
    version: 5,
    items: [
      {
        bookId: book.id,
        format: 'Paperback',
        quantity,
        title: book.title,
        coverUrl: book.coverUrl,
        availableCopies: 2,
        isAvailable: quantity <= 2,
        unitFeeMinor: 100,
        lineTotalMinor: 100 * quantity,
      },
    ],
    totalQuantity: quantity,
    totalFeeMinor: 100 * quantity,
    currency: 'USD',
    rentalDays: 7,
  };
}

function visit(path: string, cart?: CartDto) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(keys.session, cart ? reader : null);
  client.setQueryData(keys.book(book.id), book);
  if (cart) client.setQueryData(keys.cart(reader.id), cart);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/books/:bookId" element={<BookPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  guestCartSnapshot();
});

test('book quantities explain invalid input, account for existing copies and reset on format change', () => {
  visit('/books/' + book.id);
  const quantity = screen.getByRole<HTMLInputElement>('spinbutton');
  const add = screen.getByRole<HTMLButtonElement>('button', {
    name: 'Add to cart',
  });
  function enter(value: string) {
    fireEvent.change(quantity, { target: { value } });
  }
  for (const value of ['', '0', '-1', '1.5', '1e0', '3']) {
    enter(value);
    expect(add.disabled).toBe(true);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(
      value === '3'
        ? uiText.fields.quantityLimit(2)
        : uiText.fields.wholeQuantity,
    );
    expect(quantity.getAttribute('aria-describedby')).toBe(alert.id);
    fireEvent.click(add);
  }
  expect(guestCartSnapshot().items).toHaveLength(0);
  enter('1');
  fireEvent.click(add);
  expect(guestCartSnapshot().items[0]?.quantity).toBe(1);
  enter('2');
  expect(screen.getByRole('alert').textContent).toBe(
    uiText.fields.quantityLimit(1),
  );
  expect(screen.queryByText('Added to your cart.')).toBeNull();
  fireEvent.change(screen.getByLabelText('Format'), {
    target: { value: 'Hardcover' },
  });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(quantity.disabled).toBe(true);
  expect(add.disabled).toBe(true);
});

test('a reader can reduce a stale quantity, but cannot increase it or check out until it is available', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ success: true, data: { ...savedCart(2), version: 6 } }),
    );
  vi.stubGlobal('fetch', request);
  visit('/cart', savedCart(3));
  const update = screen.getByRole<HTMLButtonElement>('button', {
    name: 'Update',
  });
  const quantity = screen.getByRole('spinbutton');
  expect(screen.queryByText('Review checkout')).toBeNull();
  fireEvent.change(quantity, { target: { value: '4' } });
  expect(screen.getByText(uiText.fields.quantityLimit(3))).toBeTruthy();
  expect(update.disabled).toBe(true);
  fireEvent.change(quantity, { target: { value: '2' } });
  fireEvent.click(update);
  await screen.findByText('Review checkout');
  expect(request).toHaveBeenCalledWith(
    API_BASE_PATH + '/cart/items/' + book.id + '/Paperback',
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ quantity: 2, expectedVersion: 5 }),
    }),
  );
});

test('checkout reuses the original request key and version after a lost response and reload', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockRejectedValue(new Error('connection lost'));
  vi.stubGlobal('fetch', request);
  visit('/checkout', savedCart(1));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm rental' }));
  await screen.findByText(uiText.errors.offline);
  cleanup();
  visit('/checkout', { ...savedCart(0), items: [], version: 6 });
  fireEvent.click(
    screen.getByRole('button', { name: 'Check previous checkout' }),
  );
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const headers = request.mock.calls.map(([, options]) =>
    new Headers(options?.headers).get('Idempotency-Key'),
  );
  expect(headers[0]).toBeTruthy();
  expect(headers[1]).toBe(headers[0]);
  for (const [, options] of request.mock.calls)
    expect(options?.body).toBe(JSON.stringify({ cartVersion: 5 }));
});

test('late responses cannot overwrite a newer cart or restore private data after logout', async () => {
  const client = new QueryClient();
  const key = keys.cart(reader.id);
  client.setQueryData(keys.session, reader);
  client.setQueryData(key, savedCart(2));
  await cacheCart(client, reader.id, { ...savedCart(1), version: 4 });
  expect(client.getQueryData(key)).toEqual(savedCart(2));
  const pending = cacheCart(client, reader.id, { ...savedCart(1), version: 6 });
  client.setQueryData(keys.session, null);
  client.removeQueries({ queryKey: key });
  await pending;
  expect(client.getQueryData(key)).toBeUndefined();
});

test('unexpected cart errors keep diagnostics out of the UI', () => {
  expect(cartErrorMessage(new Error('private detail'))).toBe(
    uiText.cart.updateFailed,
  );
});

test('a late checkout confirmation does not cache private order data after logout', async () => {
  const client = visit('/checkout', savedCart(1));
  const request = vi.fn<typeof fetch>().mockImplementationOnce(async () => {
    client.setQueryData(keys.session, null);
    return Response.json({ success: true, data: { id: 'confirmed' } });
  });
  vi.stubGlobal('fetch', request);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm rental' }));
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(
    client.getQueryData(keys.order(reader.id, 'confirmed')),
  ).toBeUndefined();
});

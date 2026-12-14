export const keys = {
  session: ['session'] as const,
  books: ['books'] as const,
  catalog: (query: string) => ['books', 'list', query] as const,
  book: (id: string) => ['books', 'detail', id] as const,
  private: ['private'] as const,
  cart: (userId: string) => ['private', userId, 'cart'] as const,
  orders: (userId: string) => ['private', userId, 'orders'] as const,
  order: (userId: string, orderId: string) =>
    ['private', userId, 'orders', 'detail', orderId] as const,
};

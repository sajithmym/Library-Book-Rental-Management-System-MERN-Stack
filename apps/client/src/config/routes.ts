export const routes = {
  catalog: '/books',
  book: (id: string) => '/books/' + encodeURIComponent(id),
  login: '/login',
  register: '/register',
  cart: '/cart',
  checkout: '/checkout',
  orders: '/orders',
  order: (id: string) => '/orders/' + encodeURIComponent(id),
} as const;

export function safeDestination(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  )
    return routes.catalog;
  try {
    const url = new URL(value, window.location.origin);
    const valid =
      [routes.catalog, routes.cart, routes.checkout, routes.orders].some(
        (path) => path === url.pathname,
      ) || /^\/(books|orders)\/[a-f0-9]{24}$/i.test(url.pathname);
    return url.origin === window.location.origin && valid
      ? url.pathname + url.search
      : routes.catalog;
  } catch {
    return routes.catalog;
  }
}

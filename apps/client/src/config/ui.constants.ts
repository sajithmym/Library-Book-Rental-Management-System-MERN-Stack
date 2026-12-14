import type { HealthState } from '../api/health';

export const uiText = {
  navigationLabel: 'Main navigation',
  skipToContent: 'Skip to content',
  errors: {
    service:
      'The library service could not complete this request. Please try again.',
    unavailable:
      'The library is temporarily unavailable. Please try again shortly.',
    unexpected: 'The library returned an unexpected response.',
    timedOut: 'The request timed out. Please try again.',
    offline: 'The library service could not be reached. Please try again.',
    rateLimited: (seconds: number) =>
      'Too many requests. Try again in ' +
      seconds +
      (seconds === 1 ? ' second.' : ' seconds.'),
  },
  fields: {
    format: 'Format',
    quantity: 'Quantity',
  },
  catalog: {
    navigation: 'Catalog',
    open: 'View catalog',
    title: 'Book catalog',
    emptyTitle: 'The catalog is coming soon',
    emptyDetail: 'Book listings and rental availability will appear here.',
  },
  library: {
    titleStart: 'Explore the',
    titleEnd: 'library',
    introduction:
      'A home for fiction, non-fiction, academic books, and comics.',
  },
  serviceStatus: {
    title: 'Service status',
    refresh: 'Refresh status',
    refreshPending: 'Checking status…',
    states: {
      checking: {
        label: 'Checking connection',
        detail: 'Contacting the library API.',
      },
      ready: {
        label: 'Online',
        detail: 'The library API and database are ready.',
      },
      unavailable: {
        label: 'Temporarily unavailable',
        detail: 'The API responded, but the database is not ready.',
      },
      offline: {
        label: 'Connection unavailable',
        detail: 'Could not confirm that the library API is ready.',
      },
    } satisfies Record<HealthState, { label: string; detail: string }>,
  },
  renderError: {
    title: 'The library could not load',
    detail: 'Reload the page to try again.',
    retry: 'Reload page',
  },
} as const;

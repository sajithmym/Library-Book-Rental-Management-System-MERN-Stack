import { ERROR_CODES, HEALTH_ENDPOINT } from '@library/shared';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { Providers } from '../app/providers';
import { Catalog } from '../features/books/Catalog';
import { App } from '../app/App';
import { AppErrorBoundary } from '../app/AppErrorBoundary';
import { Button } from '../components/ui/Button';
import { uiText } from '../config/ui.constants';
import { ServiceStatus } from '../features/health/ServiceStatus';

const { states, refresh, refreshPending } = uiText.serviceStatus;

function readyResponse(): Response {
  return Response.json({ success: true, data: { status: 'ready' } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('renders a native button and blocks interaction while loading', () => {
  const onClick = vi.fn();
  const { rerender } = render(<Button onClick={onClick}>Save</Button>);
  const button = screen.getByRole<HTMLButtonElement>('button', {
    name: 'Save',
  });

  expect(button.type).toBe('button');
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledTimes(1);

  rerender(
    <Button onClick={onClick} isLoading>
      Saving
    </Button>,
  );
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-busy')).toBe('true');
  expect(button.textContent).toBe('Saving');
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledTimes(1);
});

test('shows the catalog empty state alongside the real health contract', async () => {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (input === HEALTH_ENDPOINT) return readyResponse();
    if (String(input).endsWith('/auth/me'))
      return Response.json(
        {
          success: false,
          error: { code: ERROR_CODES.authRequired, message: 'Please log in.' },
        },
        { status: 401 },
      );
    return Response.json({
      success: true,
      data: [],
      meta: { page: 1, limit: 10, totalItems: 0, totalPages: 0 },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  const catalog = screen.getByRole('region', { name: uiText.catalog.title });
  expect(
    await within(catalog).findByRole('heading', {
      name: 'The catalog is empty',
    }),
  ).toBeTruthy();
  expect(await screen.findByText(states.ready.label)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith(
    HEALTH_ENDPOINT,
    expect.objectContaining({ headers: { Accept: 'application/json' } }),
  );
});

test('announces a safe service outage and prevents refresh during the request', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json(
        {
          success: false,
          error: {
            code: ERROR_CODES.serviceUnavailable,
            message: 'Private diagnostic',
          },
        },
        { status: 503 },
      ),
    ),
  );
  render(<ServiceStatus />);

  const pending = screen.getByRole<HTMLButtonElement>('button', {
    name: refreshPending,
  });
  expect(pending.disabled).toBe(true);
  expect(pending.getAttribute('aria-busy')).toBe('true');
  const status = within(screen.getByRole('status'));
  expect(status.getByText(states.checking.label)).toBeTruthy();
  expect(await status.findByText(states.unavailable.label)).toBeTruthy();
  expect(screen.queryByText('Private diagnostic')).toBeNull();
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: refresh }).disabled,
  ).toBe(false);
});

test.each([
  [
    'a network rejection',
    () => Promise.reject(new Error('Private diagnostic')),
  ],
  [
    'invalid JSON',
    () => Promise.resolve(new Response('<html>Private diagnostic</html>')),
  ],
  [
    'an unexpected API error',
    () => Promise.resolve(new Response('Private diagnostic', { status: 500 })),
  ],
] as const)(
  'offers a recoverable safe message after %s',
  async (_name, response) => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(response)
      .mockResolvedValueOnce(readyResponse());
    vi.stubGlobal('fetch', fetchMock);
    render(<ServiceStatus />);

    const status = within(screen.getByRole('status'));
    expect(await status.findByText(states.offline.label)).toBeTruthy();
    expect(screen.queryByText('Private diagnostic')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: refresh }));
    expect(await status.findByText(states.ready.label)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  },
);

test('offers a safe recovery action after a render error', () => {
  function FailedPage(): never {
    throw new Error('Private diagnostic');
  }

  const onCaughtError = vi.fn();
  render(
    <AppErrorBoundary>
      <FailedPage />
    </AppErrorBoundary>,
    { onCaughtError },
  );

  expect(
    within(screen.getByRole('alert')).getByText(uiText.renderError.title),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: uiText.renderError.retry }),
  ).toBeTruthy();
  expect(screen.queryByText('Private diagnostic')).toBeNull();
  expect(onCaughtError).toHaveBeenCalled();
});

test('invalid catalog pagination can be cleared without resending the same bad query', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json(
        {
          success: false,
          error: {
            code: ERROR_CODES.validation,
            message: 'Invalid page size.',
          },
        },
        { status: 400 },
      ),
    )
    .mockResolvedValueOnce(
      Response.json({
        success: true,
        data: [],
        meta: { page: 1, limit: 10, totalItems: 0, totalPages: 0 },
      }),
    );
  vi.stubGlobal('fetch', request);
  render(
    <Providers>
      <MemoryRouter initialEntries={['/books?limit=999']}>
        <Catalog />
      </MemoryRouter>
    </Providers>,
  );
  await screen.findByText('Invalid page size.');
  expect(screen.queryByText('Try again')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await screen.findByText('The catalog is empty');
  expect(request).toHaveBeenCalledTimes(2);
});

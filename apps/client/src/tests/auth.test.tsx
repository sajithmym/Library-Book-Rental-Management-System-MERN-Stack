import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { API_BASE_PATH, ERROR_CODES, PASSWORD_MESSAGES } from '@library/shared';
import { keys } from '../config/query-keys';
import { AuthPage } from '../pages/AuthPage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function showForm(registerAccount: boolean) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(keys.session, null);
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AuthPage registerAccount={registerAccount} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return request;
}

function enter(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

test('registration focuses the first invalid field and checks password characters and bytes before sending', async () => {
  const request = showForm(true);
  enter('Name', ' a ');
  enter('Email', 'incomplete');
  enter('Password', '📚'.repeat(14));
  fireEvent.click(screen.getByRole('button'));
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(3));
  expect(document.activeElement).toBe(screen.getByLabelText('Name'));
  expect(screen.getByText(PASSWORD_MESSAGES.minimum).getAttribute('role')).toBe(
    'alert',
  );
  expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe(
    'true',
  );
  enter('Name', 'Reader');
  enter('Email', 'reader@example.test');
  enter('Password', '📚'.repeat(19));
  await screen.findByText(PASSWORD_MESSAGES.maximum);
  fireEvent.click(screen.getByRole('button'));
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(1));
  expect(request).not.toHaveBeenCalled();
});

test('a server password rejection is linked to its field and cleared when corrected', async () => {
  const request = showForm(true);
  const message = 'Choose a unique passphrase.';
  request.mockResolvedValueOnce(
    Response.json(
      {
        success: false,
        error: {
          code: ERROR_CODES.validation,
          message: 'Check the form.',
          details: [{ field: 'password', message }],
        },
      },
      { status: 400 },
    ),
  );
  enter('Name', '  Reader  ');
  enter('Email', 'Reader@Example.test');
  enter('Password', 'passwordpassword');
  fireEvent.click(screen.getByRole('button'));
  const alert = await screen.findByRole('alert');
  const password = screen.getByLabelText('Password');
  expect(alert.textContent).toBe(message);
  expect(password.getAttribute('aria-describedby')).toBe(alert.id);
  expect(document.activeElement).toBe(password);
  expect(request).toHaveBeenCalledWith(
    API_BASE_PATH + '/auth/register',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        email: 'reader@example.test',
        password: 'passwordpassword',
        name: 'Reader',
      }),
    }),
  );
  enter('Password', 'a longer example passphrase');
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});

test('login preserves the original password for older accounts and clears the failure on edit', async () => {
  const request = showForm(false);
  request.mockResolvedValueOnce(
    Response.json(
      {
        success: false,
        error: {
          code: ERROR_CODES.invalidCredentials,
          message: 'Check your credentials.',
        },
      },
      { status: 401 },
    ),
  );
  enter('Email', 'Reader@Example.test');
  enter('Password', ' old pass ');
  fireEvent.click(screen.getByRole('button'));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Check your credentials.',
  );
  expect(request).toHaveBeenCalledWith(
    API_BASE_PATH + '/auth/login',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        email: 'reader@example.test',
        password: ' old pass ',
      }),
    }),
  );
  enter('Password', 'updated pass');
  expect(screen.queryByRole('alert')).toBeNull();
});

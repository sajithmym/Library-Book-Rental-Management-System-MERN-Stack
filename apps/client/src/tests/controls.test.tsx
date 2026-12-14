import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { ButtonLink } from '../components/ui/ButtonLink';
import { Input } from '../components/ui/Input';
import { QuantityControl } from '../components/ui/QuantityControl';
import { Select } from '../components/ui/Select';

afterEach(cleanup);

test('shares the field styling across input types and dropdowns', () => {
  render(
    <>
      <Input label="Name" />
      <Input label="Search" type="search" />
      <Input label="Email" type="email" />
      <Input label="Password" type="password" />
      <QuantityControl max={4} />
      <Select label="Format">
        <option>Paperback</option>
      </Select>
    </>,
  );

  const inputTypes = {
    Name: 'text',
    Search: 'search',
    Email: 'email',
    Password: 'password',
    Quantity: 'number',
  };
  for (const [label, type] of Object.entries(inputTypes)) {
    const input = screen.getByLabelText<HTMLInputElement>(label);
    expect(input.type).toBe(type);
    expect(input.classList.contains('library-field')).toBe(true);
  }
  expect(
    screen
      .getByRole('combobox', { name: 'Format' })
      .classList.contains('library-field'),
  ).toBe(true);
});

test('combines field hints and errors with existing descriptions and forwards the input ref', () => {
  const ref = createRef<HTMLInputElement>();
  render(
    <>
      <p id="form-note">Enter your account details.</p>
      <Input
        ref={ref}
        id="reader-email"
        label="Email"
        type="email"
        name="email"
        autoComplete="email"
        aria-describedby="form-note"
        hint="Use your library email."
        error="Enter a valid email address."
      />
    </>,
  );

  const input = screen.getByRole<HTMLInputElement>('textbox', {
    name: 'Email',
  });
  expect(ref.current).toBe(input);
  expect(input.type).toBe('email');
  expect(input.autocomplete).toBe('email');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(input.getAttribute('aria-describedby')).toBe(
    'form-note reader-email-hint reader-email-error',
  );
  expect(screen.getByRole('alert').textContent).toBe(
    'Enter a valid email address.',
  );
  expect(document.getElementById('reader-email-hint')?.textContent).toBe(
    'Use your library email.',
  );
});

test('uses native select values, options, and form submission', () => {
  const onChange = vi.fn();
  render(
    <form aria-label="Filters">
      <Select
        label="Format"
        name="format"
        defaultValue=""
        required
        onChange={onChange}
      >
        <option value="">Choose a format</option>
        <option value="Paperback">Paperback</option>
        <option value="E-Book" disabled>
          E-Book
        </option>
      </Select>
    </form>,
  );

  const select = screen.getByRole<HTMLSelectElement>('combobox', {
    name: 'Format',
  });
  expect(select.checkValidity()).toBe(false);
  expect(
    screen.getByRole<HTMLOptionElement>('option', { name: 'E-Book' }).disabled,
  ).toBe(true);
  fireEvent.change(select, { target: { value: 'Paperback' } });
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(select.checkValidity()).toBe(true);
  const form = screen.getByRole<HTMLFormElement>('form', { name: 'Filters' });
  expect(new FormData(form).get('format')).toBe('Paperback');
});

test('the quantity control keeps integer constraints and the supplied stock maximum', () => {
  render(<QuantityControl max={4} defaultValue={1} />);
  const input = screen.getByRole<HTMLInputElement>('spinbutton', {
    name: 'Quantity',
  });
  expect(input.min).toBe('1');
  expect(input.max).toBe('4');
  expect(input.step).toBe('1');
  expect(input.inputMode).toBe('numeric');
  fireEvent.change(input, { target: { value: '5' } });
  expect(input.validity.rangeOverflow).toBe(true);
  fireEvent.change(input, { target: { value: '1.5' } });
  expect(input.validity.stepMismatch).toBe(true);
});

test('button-styled navigation renders as a link', () => {
  render(
    <MemoryRouter>
      <ButtonLink variant="secondary" to="/cart">
        View cart
      </ButtonLink>
    </MemoryRouter>,
  );

  expect(
    screen.getByRole('link', { name: 'View cart' }).getAttribute('href'),
  ).toBe('/cart');
  expect(screen.queryByRole('button')).toBeNull();
});

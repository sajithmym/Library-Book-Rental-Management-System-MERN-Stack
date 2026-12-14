import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { LIMITS } from '@library/shared';
import type { BookDto, BookFormat } from '@library/shared';
import { api, ApiError } from '../api/http';
import { Container } from '../components/layout/Container';
import { Button } from '../components/ui/Button';
import { ButtonLink } from '../components/ui/ButtonLink';
import { ErrorState, Loading, Notice } from '../components/ui/Feedback';
import { QuantityControl } from '../components/ui/QuantityControl';
import { Select } from '../components/ui/Select';
import { keys } from '../config/query-keys';
import { routes } from '../config/routes';
import { uiText } from '../config/ui.constants';
import { useSession } from '../features/auth/session';
import { BookCover } from '../features/books/BookCover';
import { useCart, useCartMutation } from '../features/cart/cart';
import { changeGuestItem, useGuestCart } from '../storage/guest-cart';

function RentalForm({ book }: { book: BookDto }) {
  const { cart: guestCart } = useGuestCart();
  const session = useSession();
  const userId = session.data?.id;
  const cart = useCart(userId);
  const mutation = useCartMutation(userId);
  const [format, setFormat] = useState<BookFormat | undefined>(
    (
      book.formats.find((variant) => variant.availableCopies > 0) ??
      book.formats[0]
    )?.format,
  );
  const [quantity, setQuantity] = useState('1');
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const selected = book.formats.find((variant) => variant.format === format);
  const lines = userId ? (cart.data?.items ?? []) : guestCart.items;
  const alreadyAdded =
    lines.find((line) => line.bookId === book.id && line.format === format)
      ?.quantity ?? 0;
  const max = Math.max(
    0,
    Math.min(LIMITS.quantity, selected?.availableCopies ?? 0) - alreadyAdded,
  );
  const amount = Number(quantity);
  const ready =
    !session.isPending && !session.isError && (!userId || Boolean(cart.data));

  async function add() {
    if (
      !format ||
      !selected ||
      !Number.isInteger(amount) ||
      amount < 1 ||
      amount > max
    )
      return;
    setMessage(undefined);
    const item = { bookId: book.id, format, quantity: amount };
    try {
      if (userId) {
        if (!cart.data) return;
        await mutation.mutateAsync({
          action: 'add',
          item,
          version: cart.data.version,
        });
      } else
        changeGuestItem(
          item,
          selected.availableCopies,
          'add',
          guestCart.mergeId,
        );
      setQuantity('1');
      setMessage({ text: 'Added to your cart.', error: false });
    } catch (error) {
      setMessage({
        text:
          error instanceof Error
            ? error.message
            : 'The cart could not be updated.',
        error: true,
      });
    }
  }

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label={uiText.fields.format}
          value={format ?? ''}
          onChange={(event) => {
            setFormat(
              book.formats.find(
                (variant) => variant.format === event.target.value,
              )?.format,
            );
            setQuantity('1');
            setMessage(undefined);
          }}
        >
          {book.formats.map((variant) => (
            <option key={variant.format} value={variant.format}>
              {variant.format} ({variant.availableCopies} available)
            </option>
          ))}
        </Select>
        <QuantityControl
          max={Math.max(1, max)}
          value={quantity}
          disabled={!max}
          onChange={(event) => setQuantity(event.target.value)}
        />
      </div>
      {max === 0 && (
        <Notice>
          {selected?.availableCopies
            ? 'You already have the available copies in your cart.'
            : 'This format is out of stock.'}
        </Notice>
      )}
      {session.isError && (
        <ErrorState
          error={session.error}
          retry={() => void session.refetch()}
        />
      )}
      {cart.isError && (
        <ErrorState error={cart.error} retry={() => void cart.refetch()} />
      )}
      {message && <Notice error={message.error}>{message.text}</Notice>}
      <div className="flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          isLoading={mutation.isPending}
          disabled={
            !ready ||
            !max ||
            !Number.isInteger(amount) ||
            amount < 1 ||
            amount > max
          }
        >
          {mutation.isPending ? 'Adding…' : 'Add to cart'}
        </Button>
        <ButtonLink variant="secondary" to={routes.cart}>
          View cart
        </ButtonLink>
      </div>
    </form>
  );
}

export function BookPage() {
  const { bookId = '' } = useParams();
  const book = useQuery({
    queryKey: keys.book(bookId),
    queryFn: ({ signal }) =>
      api<BookDto>('/books/' + encodeURIComponent(bookId), { signal }),
  });
  return (
    <Container className="space-y-5 py-8">
      <Link
        className="inline-flex min-h-11 items-center text-brand underline"
        to={routes.catalog}
      >
        Back to catalog
      </Link>
      {book.isPending && <Loading>Loading book…</Loading>}
      {book.isError && (
        <ErrorState
          error={book.error}
          {...(book.error instanceof ApiError && book.error.status === 404
            ? {}
            : { retry: () => void book.refetch() })}
        />
      )}
      {book.data && (
        <article className="grid gap-6 md:grid-cols-[minmax(0,18rem)_1fr] md:gap-10">
          <BookCover
            key={book.data.coverUrl}
            title={book.data.title}
            url={book.data.coverUrl}
            className="max-w-60 md:max-w-none"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-brand">
              {book.data.category}
            </p>
            <h1 className="mt-2 wrap-break-word font-heading text-4xl md:text-5xl">
              {book.data.title}
            </h1>
            <p className="mt-2 text-muted">{book.data.author}</p>
            <p className="mt-5 max-w-prose whitespace-pre-line wrap-break-word">
              {book.data.description}
            </p>
            <RentalForm key={book.data.id} book={book.data} />
          </div>
        </article>
      )}
    </Container>
  );
}

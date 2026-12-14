import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { CATEGORIES, ERROR_CODES, FORMATS, LIMITS } from '@library/shared';
import type { BookDto } from '@library/shared';
import { ApiError, pageApi } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { ErrorState, Loading } from '../../components/ui/Feedback';
import { EmptyState } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { keys } from '../../config/query-keys';
import { routes } from '../../config/routes';
import { site } from '../../config/site';
import { uiText } from '../../config/ui.constants';
import { BookCover } from './BookCover';

const SEARCH_DELAY_MS = 300;
const searchFields = [
  'q',
  'category',
  'format',
  'availability',
  'page',
  'limit',
] as const;

function normalizedSearch(input: URLSearchParams) {
  const params = new URLSearchParams();
  for (const field of searchFields) {
    const value = input.get(field)?.trim();
    if (value) params.set(field, value);
  }
  return params.toString();
}

function withFilter(
  params: URLSearchParams,
  field: (typeof searchFields)[number],
  value: string,
) {
  const next = new URLSearchParams(params);
  if (value) next.set(field, value);
  else next.delete(field);
  if (field !== 'page') next.delete('page');
  return next;
}

export function Catalog() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [draft, setDraft] = useState({ value: q, previousUrl: q });
  if (draft.previousUrl !== q) setDraft({ value: q, previousUrl: q });

  const query = normalizedSearch(params);
  const hasFilters = Boolean(
    draft.value ||
    q ||
    params.get('category') ||
    params.get('format') ||
    params.get('availability'),
  );
  const books = useQuery({
    queryKey: keys.catalog(query),
    queryFn: ({ signal }) => pageApi<BookDto>('/books?' + query, signal),
    placeholderData: keepPreviousData,
  });

  // A bookmarked URL can contain invalid page or limit values with no visible filters.
  const invalidQuery =
    books.error instanceof ApiError &&
    books.error.code === ERROR_CODES.validation;

  useEffect(() => {
    const value = draft.value.trim();
    if (value === q) return;
    const timeout = window.setTimeout(() => {
      setParams((prev) => withFilter(prev, 'q', value), {
        replace: true,
        preventScrollReset: true,
      });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [draft.value, q, setParams]);

  function change(field: (typeof searchFields)[number], value: string) {
    setParams((prev) => withFilter(prev, field, value), {
      preventScrollReset: true,
    });
  }

  return (
    <div className="space-y-5">
      <form
        role="search"
        className="grid gap-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          change('q', draft.value.trim());
        }}
      >
        <Input
          label="Search books"
          type="search"
          placeholder="Title, author or description"
          maxLength={LIMITS.search}
          value={draft.value}
          onChange={(event) =>
            setDraft({ value: event.target.value, previousUrl: q })
          }
        />
        <Select
          label="Category"
          value={params.get('category') ?? ''}
          onChange={(event) => change('category', event.target.value)}
        >
          <option value="">All categories</option>
          {CATEGORIES.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </Select>
        <Select
          label={uiText.fields.format}
          value={params.get('format') ?? ''}
          onChange={(event) => change('format', event.target.value)}
        >
          <option value="">All formats</option>
          {FORMATS.map((format) => (
            <option key={format}>{format}</option>
          ))}
        </Select>
        <Select
          label="Availability"
          value={params.get('availability') ?? ''}
          onChange={(event) => change('availability', event.target.value)}
        >
          <option value="">Any availability</option>
          <option value="available">Available now</option>
        </Select>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm text-muted">
          {books.isPlaceholderData
            ? 'Updating results…'
            : books.data
              ? books.data.meta.totalItems +
                (books.data.meta.totalItems === 1 ? ' book' : ' books')
              : ''}
        </p>
        {(hasFilters || invalidQuery) && (
          <Button
            variant="secondary"
            onClick={() => {
              setDraft({ value: '', previousUrl: '' });
              setParams({}, { preventScrollReset: true });
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      {books.isPending && <Loading>Loading books…</Loading>}
      {books.isError && (
        <ErrorState
          error={books.error}
          {...(invalidQuery ? {} : { retry: () => void books.refetch() })}
        />
      )}
      {books.data && !books.data.data.length && (
        <EmptyState
          title={
            hasFilters
              ? 'No matching books'
              : books.data.meta.page > 1
                ? 'No books on this page'
                : 'The catalog is empty'
          }
          description={
            hasFilters
              ? 'Try a different search term or clear the filters.'
              : books.data.meta.page > 1
                ? 'Return to an earlier page to see available titles.'
                : 'Book listings will appear here once the collection is loaded.'
          }
        />
      )}
      {books.data && books.data.data.length > 0 && (
        <ul
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          aria-busy={books.isPlaceholderData}
        >
          {books.data.data.map((book) => (
            <li key={book.id}>
              <Link
                className="flex h-full gap-4 rounded-panel border border-line bg-surface p-4 hover:border-brand sm:block"
                to={routes.book(book.id)}
              >
                <BookCover
                  key={book.coverUrl}
                  title={book.title}
                  url={book.coverUrl}
                  className="max-w-24 sm:max-w-none"
                />
                <div className="min-w-0 space-y-1 sm:mt-4">
                  <p className="text-xs font-semibold text-brand">
                    {book.category}
                  </p>
                  <h3 className="wrap-break-word font-heading text-xl">
                    {book.title}
                  </h3>
                  <p className="text-sm text-muted">{book.author}</p>
                  <p className="text-sm">
                    {book.formats
                      .filter((variant) => variant.availableCopies > 0)
                      .map((variant) => variant.format)
                      .join(', ') || 'Out of stock'}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {books.data && (
        <Pagination
          meta={books.data.meta}
          onPage={(page) => {
            change('page', String(page));
            document.getElementById(site.sections.catalog)?.scrollIntoView();
          }}
        />
      )}
    </div>
  );
}

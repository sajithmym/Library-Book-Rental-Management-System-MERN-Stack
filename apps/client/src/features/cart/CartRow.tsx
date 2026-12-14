import { useState } from 'react';
import { Link } from 'react-router';
import { LIMITS, type CartItemDto } from '@library/shared';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/Feedback';
import { QuantityControl } from '../../components/ui/QuantityControl';
import { routes } from '../../config/routes';
import { BookCover } from '../books/BookCover';
import { readQuantity } from './quantity';

type Line = Omit<CartItemDto, 'unitFeeMinor' | 'lineTotalMinor'> & {
  price?: string;
};

export function CartRow({
  line,
  busy,
  save,
  remove,
}: {
  line: Line;
  busy: boolean;
  save: (quantity: number) => void;
  remove: () => void;
}) {
  const [draft, setDraft] = useState(String(line.quantity));
  // A drop in stock must not prevent a reader from reducing an existing quantity.
  const max = Math.max(
    line.quantity,
    Math.min(LIMITS.quantity, line.availableCopies),
  );
  const { amount, error } = readQuantity(draft, max);
  const canSave = !busy && amount !== undefined && amount !== line.quantity;
  return (
    <li className="grid grid-cols-[4rem_minmax(0,1fr)] gap-4 rounded-panel border border-line bg-surface p-4">
      <BookCover
        key={line.coverUrl ?? ''}
        title={line.title}
        url={line.coverUrl}
      />
      <div className="min-w-0 space-y-2">
        <Link
          to={routes.book(line.bookId)}
          className="block wrap-break-word font-semibold text-brand underline"
        >
          {line.title}
        </Link>
        <p className="text-sm text-muted">
          {line.format}
          {line.price ? ' · ' + line.price : ''}
        </p>
        {!line.isAvailable && (
          <Notice error>
            {'Only ' +
              line.availableCopies +
              ' copies are currently available.'}
          </Notice>
        )}
        <form
          className="flex flex-wrap gap-2 sm:items-start"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) save(amount);
          }}
        >
          <div className="w-full min-w-0 sm:w-44">
            <QuantityControl
              max={max}
              error={error}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={busy}
            />
          </div>
          <Button
            className="sm:mt-6.5"
            variant="secondary"
            type="submit"
            disabled={!canSave}
          >
            Update
          </Button>
          <Button
            className="sm:mt-6.5"
            variant="secondary"
            onClick={remove}
            disabled={busy}
          >
            Remove
          </Button>
        </form>
      </div>
    </li>
  );
}

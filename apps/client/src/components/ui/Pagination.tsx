import { LIMITS } from '@library/shared';
import type { Pagination as Page } from '@library/shared';
import { Button } from './Button';

export function Pagination({
  meta,
  onPage,
}: {
  meta: Page;
  onPage: (page: number) => void;
}) {
  if (meta.totalPages < 2 && meta.page === 1) return null;
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <Button
        variant="secondary"
        disabled={meta.page <= 1}
        onClick={() => onPage(meta.page - 1)}
      >
        Previous
      </Button>
      <span className="text-sm text-muted" aria-current="page">
        Page {meta.page} of {Math.max(1, meta.totalPages)}
      </span>
      <Button
        variant="secondary"
        disabled={
          meta.page >= meta.totalPages ||
          meta.page >= LIMITS.page ||
          meta.page * meta.limit > LIMITS.maxOffset
        }
        onClick={() => onPage(meta.page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}

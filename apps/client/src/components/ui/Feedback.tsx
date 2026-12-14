import { ApiError } from '../../api/http';
import { Button } from './Button';

export function Loading({ children = 'Loading…' }: { children?: string }) {
  return (
    <p role="status" className="py-6 text-muted">
      {children}
    </p>
  );
}

export function Notice({
  children,
  error = false,
}: {
  children: string;
  error?: boolean;
}) {
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={
        error
          ? 'rounded-panel border border-danger px-4 py-3 text-danger'
          : 'rounded-panel border border-line bg-brand-subtle px-4 py-3 text-brand'
      }
    >
      {children}
    </p>
  );
}

export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div className="space-y-3">
      <Notice error>
        {error instanceof ApiError
          ? error.message
          : 'Something went wrong. Please try again.'}
      </Notice>
      {error instanceof ApiError && error.requestId && (
        <p className="break-all text-xs text-muted">
          Request reference {error.requestId}
        </p>
      )}
      {retry && (
        <Button variant="secondary" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

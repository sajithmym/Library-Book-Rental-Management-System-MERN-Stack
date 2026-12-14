import type { ComponentPropsWithRef } from 'react';
import { useId } from 'react';

const control =
  'min-h-11 w-full rounded-control border border-control-line bg-surface px-3 text-content aria-invalid:border-danger';
type LabelProps = { label: string; error?: string | undefined };
export function Input({
  label,
  error,
  id,
  ...props
}: LabelProps & ComponentPropsWithRef<'input'>) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={controlId} className="text-sm font-semibold">
        {label}
      </label>
      <input
        {...props}
        id={controlId}
        className={control}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? controlId + '-error' : undefined}
      />
      {error && (
        <p id={controlId + '-error'} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
export function Select({
  label,
  error,
  id,
  children,
  ...props
}: LabelProps & ComponentPropsWithRef<'select'>) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={controlId} className="text-sm font-semibold">
        {label}
      </label>
      <select
        {...props}
        id={controlId}
        className={control}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? controlId + '-error' : undefined}
      >
        {children}
      </select>
      {error && (
        <p id={controlId + '-error'} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

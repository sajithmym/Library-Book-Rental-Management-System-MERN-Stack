import { useId } from 'react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

export type FieldLabelProps = {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
};

type FieldControlProps = Pick<
  ComponentPropsWithoutRef<'input'>,
  'id' | 'aria-describedby' | 'aria-invalid'
>;

type FormFieldProps = FieldLabelProps &
  FieldControlProps & {
    children: (control: FieldControlProps) => ReactNode;
  };

export function FormField({
  label,
  hint,
  error,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  children,
}: FormFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = hint ? controlId + '-hint' : undefined;
  const errorId = error ? controlId + '-error' : undefined;
  const description = [describedBy, hintId, errorId].filter(Boolean).join(' ');

  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={controlId} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id: controlId,
        'aria-describedby': description || undefined,
        'aria-invalid': error ? true : invalid,
      })}
      {hintId && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {errorId && (
        <p id={errorId} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

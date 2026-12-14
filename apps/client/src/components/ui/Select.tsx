import type { ComponentPropsWithRef } from 'react';
import { FormField } from './FormField';
import type { FieldLabelProps } from './FormField';

export function Select({
  label,
  hint,
  error,
  id,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...props
}: FieldLabelProps & ComponentPropsWithRef<'select'>) {
  return (
    <FormField
      label={label}
      hint={hint}
      error={error}
      id={id}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    >
      {(control) => (
        <select
          {...props}
          {...control}
          className={['library-field', 'library-select', className]
            .filter(Boolean)
            .join(' ')}
        />
      )}
    </FormField>
  );
}

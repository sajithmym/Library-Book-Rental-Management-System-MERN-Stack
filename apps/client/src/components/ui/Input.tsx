import type { ComponentPropsWithRef } from 'react';
import { FormField } from './FormField';
import type { FieldLabelProps } from './FormField';

export function Input({
  label,
  hint,
  error,
  id,
  type = 'text',
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...props
}: FieldLabelProps & ComponentPropsWithRef<'input'>) {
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
        <input
          {...props}
          {...control}
          type={type}
          className={['library-field', className].filter(Boolean).join(' ')}
        />
      )}
    </FormField>
  );
}

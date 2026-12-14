import type { ComponentPropsWithRef } from 'react';
import { buttonStyles } from './button.styles';
import type { ButtonVariant } from './button.styles';

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  isLoading?: boolean;
};

export function Button({
  variant = 'primary',
  isLoading = false,
  disabled,
  type = 'button',
  className,
  children,
  'aria-busy': busy,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={isLoading || disabled}
      aria-busy={isLoading || busy}
      className={buttonStyles(variant, className)}
    >
      {isLoading && (
        <span
          aria-hidden="true"
          className="size-4 shrink-0 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin"
        />
      )}
      {children}
    </button>
  );
}

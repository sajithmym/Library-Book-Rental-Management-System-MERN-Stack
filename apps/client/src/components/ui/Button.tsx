import type { ComponentPropsWithoutRef } from 'react';
import { buttonStyles } from './button.styles';
import type { ButtonVariant } from './button.styles';

type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: ButtonVariant;
  isLoading?: boolean;
};

export function Button({
  variant = 'primary',
  isLoading = false,
  disabled,
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={isLoading || disabled}
      aria-busy={isLoading || undefined}
      className={buttonStyles(variant, className)}
    />
  );
}

import type { ComponentPropsWithRef } from 'react';
import { Link } from 'react-router';
import { buttonStyles } from './button.styles';
import type { ButtonVariant } from './button.styles';

export function ButtonLink({
  variant = 'primary',
  className,
  ...props
}: ComponentPropsWithRef<typeof Link> & { variant?: ButtonVariant }) {
  return <Link {...props} className={buttonStyles(variant, className)} />;
}

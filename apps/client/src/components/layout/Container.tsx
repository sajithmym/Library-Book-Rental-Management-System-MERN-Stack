import type { ComponentPropsWithoutRef } from 'react';

export function Container({
  className,
  ...props
}: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      {...props}
      className={['mx-auto w-full max-w-page px-page-gutter', className]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

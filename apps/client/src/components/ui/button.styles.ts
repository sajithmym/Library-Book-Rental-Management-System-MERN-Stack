const base =
  'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-control border px-4 py-2 text-center text-sm font-semibold no-underline focus-visible:outline-offset-2 motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-60';

const variants = {
  primary:
    'border-transparent bg-brand text-on-brand hover:not-disabled:bg-brand-hover',
  secondary:
    'border-control-line bg-surface text-brand hover:not-disabled:border-brand hover:not-disabled:bg-brand-subtle',
  danger:
    'border-transparent bg-danger text-on-brand hover:not-disabled:bg-danger-hover',
} as const;

export type ButtonVariant = keyof typeof variants;

export function buttonStyles(
  variant: ButtonVariant,
  className?: string,
): string {
  return [base, variants[variant], className].filter(Boolean).join(' ');
}

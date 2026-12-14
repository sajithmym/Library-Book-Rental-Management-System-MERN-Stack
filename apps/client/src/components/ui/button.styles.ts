const base =
  'inline-flex min-h-11 items-center justify-center gap-3 rounded-control border px-4 py-2 text-sm font-semibold no-underline motion-safe:transition-colors focus-visible:transition-none disabled:cursor-not-allowed disabled:opacity-60';

const variants = {
  primary:
    'border-transparent bg-brand text-on-brand hover:not-disabled:bg-brand-hover',
  secondary:
    'border-control-line bg-surface text-brand enabled:hover:border-brand enabled:hover:bg-brand-subtle',
  danger:
    'border-transparent bg-danger text-on-brand enabled:hover:bg-danger-hover',
} as const;

export type ButtonVariant = keyof typeof variants;

export function buttonStyles(
  variant: ButtonVariant,
  className?: string,
): string {
  return [base, variants[variant], className].filter(Boolean).join(' ');
}

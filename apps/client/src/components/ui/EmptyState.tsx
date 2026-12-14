import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
};

export function EmptyState({
  title,
  description,
  icon,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex items-start gap-4 rounded-panel border border-dashed border-control-line bg-surface p-5 sm:items-center sm:p-6">
      {icon && (
        <span
          className="grid size-11 shrink-0 place-items-center rounded-control bg-brand-subtle text-brand"
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-0.5 text-muted">{description}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

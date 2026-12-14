import type { HealthState } from '../../api/health';
import { Button } from '../../components/ui/Button';
import { site } from '../../config/site';
import { uiText } from '../../config/ui.constants';
import { useServiceStatus } from './useServiceStatus';

const indicatorStyles = {
  checking: 'bg-muted',
  ready: 'bg-success',
  unavailable: 'bg-warning',
  offline: 'bg-warning',
} satisfies Record<HealthState, string>;

export function ServiceStatus() {
  const { status, refresh } = useServiceStatus();
  const {
    title,
    states,
    refreshPending,
    refresh: refreshLabel,
  } = uiText.serviceStatus;
  const { label, detail } = states[status];
  const isChecking = status === 'checking';

  return (
    <section
      className="scroll-mt-6 rounded-panel border border-line bg-surface p-5 sm:p-6"
      id={site.sections.status}
      aria-labelledby="service-heading"
    >
      <h2
        className="font-heading text-2xl leading-tight text-brand"
        id="service-heading"
      >
        {title}
      </h2>
      <div role="status" className="mt-3.5 mb-4 text-sm">
        <p className="mb-0.5 flex items-center gap-2 font-semibold">
          <span
            className={`size-2 shrink-0 rounded-full ${indicatorStyles[status]}`}
            aria-hidden="true"
          />
          {label}
        </p>
        <p className="text-muted">{detail}</p>
      </div>
      <Button variant="secondary" onClick={refresh} isLoading={isChecking}>
        {isChecking ? refreshPending : refreshLabel}
      </Button>
    </section>
  );
}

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
      className="grid scroll-mt-6 gap-3 border-t border-line pt-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      id={site.sections.status}
      aria-labelledby="service-heading"
    >
      <div>
        <h2 className="font-semibold" id="service-heading">
          {title}
        </h2>
        <div
          role="status"
          className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm"
        >
          <p className="inline-flex items-center gap-2 font-semibold">
            <span
              className={`size-2 shrink-0 rounded-full ${indicatorStyles[status]}`}
              aria-hidden="true"
            />
            {label}
          </p>
          <p className="text-muted">{detail}</p>
        </div>
      </div>
      <Button
        className="justify-self-start"
        variant="secondary"
        onClick={refresh}
        isLoading={isChecking}
      >
        {isChecking ? refreshPending : refreshLabel}
      </Button>
    </section>
  );
}

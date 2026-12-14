import type { HealthState } from '../../api/health';
import { site } from '../../config/site';
import { useServiceStatus } from './useServiceStatus';

const statusContent: Record<HealthState, { label: string; detail: string }> = {
  checking: {
    label: 'Checking connection',
    detail: 'Contacting the library API.',
  },
  ready: { label: 'Online', detail: 'The library API and database are ready.' },
  unavailable: {
    label: 'Temporarily unavailable',
    detail: 'The API responded, but the database is not ready.',
  },
  offline: {
    label: 'Connection unavailable',
    detail: 'Could not confirm that the library API is ready.',
  },
};

export function ServiceStatus() {
  const { status, refresh } = useServiceStatus();
  const { label, detail } = statusContent[status];

  return (
    <section
      className="status-card"
      id={site.sections.status}
      aria-labelledby="service-heading"
    >
      <h2 id="service-heading">Service status</h2>
      <div role="status" className="status-card__result">
        <p className="status-card__state">
          <span className="status-dot" data-state={status} aria-hidden="true" />
          {label}
        </p>
        <p className="muted">{detail}</p>
      </div>
      <button
        className="button button--secondary"
        type="button"
        onClick={refresh}
        disabled={status === 'checking'}
      >
        Refresh status
      </button>
    </section>
  );
}

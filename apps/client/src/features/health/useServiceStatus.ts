import { useEffect, useState } from 'react';
import { fetchHealth } from '../../api/health';
import type { HealthState } from '../../api/health';

export function useServiceStatus() {
  const [status, setStatus] = useState<HealthState>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    void fetchHealth(controller.signal).then(
      (nextStatus) => {
        if (!controller.signal.aborted) setStatus(nextStatus);
      },
      () => {
        if (!controller.signal.aborted) setStatus('offline');
      },
    );

    return () => controller.abort();
  }, [attempt]);

  function refresh() {
    setStatus('checking');
    setAttempt((previous) => previous + 1);
  }

  return { status, refresh };
}

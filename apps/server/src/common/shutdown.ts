import { log } from '../config/logger.js';
import { MESSAGES } from '../config/settings.js';

// Keep a second signal from interrupting an in-flight write or SMTP delivery.
export function onShutdown(timeoutMs: number, stop: () => void) {
  let stopping = false;
  function shutdown(signal: NodeJS.Signals) {
    if (stopping) return;
    stopping = true;
    log('info', MESSAGES.logs.shutdown, { signal });
    setTimeout(() => {
      log('error', MESSAGES.logs.shutdownTimeout);
      process.exit(1);
    }, timeoutMs).unref();
    stop();
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

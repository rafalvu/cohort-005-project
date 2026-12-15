export const NOTIFICATION_POLL_INTERVAL_MS = 30_000;

type PollerOptions = {
  intervalMs?: number;
  /** Resolves when the server is reachable and the Notification view can be refreshed. */
  probe: (signal: AbortSignal) => Promise<void>;
  /** Called only for the current account, after a successful probe. */
  onSuccess: () => void;
  onError: () => void;
};

/**
 * Polls while active and visible, never overlaps requests, and discards any
 * result that belongs to a previous account or a stopped poller.
 */
export function createNotificationPoller(options: PollerOptions) {
  const interval = options.intervalMs ?? NOTIFICATION_POLL_INTERVAL_MS;
  let generation = 0;
  let running = false;
  let visible = true;
  let inFlight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function schedule() {
    clearTimer();
    if (running && visible) timer = setTimeout(() => void poll(), interval);
  }

  async function poll() {
    clearTimer();
    if (!running || !visible || inFlight) return;
    const mine = generation;
    inFlight = true;
    controller = new AbortController();
    try {
      await options.probe(controller.signal);
      if (mine === generation) options.onSuccess();
    } catch {
      if (mine === generation) options.onError();
    } finally {
      if (mine === generation) {
        inFlight = false;
        controller = null;
        schedule();
      }
    }
  }

  function cancel() {
    generation += 1;
    controller?.abort();
    controller = null;
    inFlight = false;
    clearTimer();
  }

  return {
    /** Begin polling for an account; any previous account's work is discarded. */
    start() {
      cancel();
      running = true;
      schedule();
    },
    stop() {
      running = false;
      cancel();
    },
    /** Immediate refresh (focus, reconnect, retry). No-op while one is in flight. */
    refreshNow() {
      void poll();
    },
    setVisible(next: boolean) {
      visible = next;
      if (!next) clearTimer();
      else if (running) void poll();
    },
  };
}

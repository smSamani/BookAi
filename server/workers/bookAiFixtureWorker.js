// A fixture-only lifecycle companion. The database is the durable work queue;
// an interval is only a wake signal, and ticks never overlap.
const OUTCOMES = ["completed", "no_automated_response", "blocked", "failed", "deferred", "busy", "noop"];

export function createBookAiFixtureWorker({ processor, intervalMs = 500, batchSize = 20 } = {}) {
  if (typeof processor?.scanOnce !== "function") throw new TypeError("A fixture turn processor is required.");
  if (!Number.isInteger(intervalMs) || intervalMs < 50 || intervalMs > 60_000) throw new TypeError("Invalid fixture worker interval.");
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) throw new TypeError("Invalid fixture worker batch size.");
  const totals = Object.fromEntries(OUTCOMES.map(outcome => [outcome, 0]));
  let timer;
  let inFlight;
  let closed = false;
  let closePromise;
  let running = false;
  let lastFailure = false;
  let scans = 0;

  function tick() {
    if (!running || closed) return Promise.resolve();
    if (inFlight) return inFlight;
    inFlight = Promise.resolve().then(() => processor.scanOnce({ limit: batchSize }))
      .then(outcomes => {
        for (const item of outcomes) {
          if (OUTCOMES.includes(item.outcome)) totals[item.outcome]++;
        }
        scans++;
        lastFailure = false;
      })
      .catch(() => { lastFailure = true; })
      .finally(() => { inFlight = undefined; });
    return inFlight;
  }

  return Object.freeze({
    start() {
      if (closed) throw new Error("Fixture worker is closed.");
      if (running) return;
      running = true;
      timer = setInterval(() => { void tick(); }, intervalMs);
      timer.unref?.();
      void tick();
    },
    tick,
    close() {
      if (closePromise) return closePromise;
      running = false;
      closed = true;
      clearInterval(timer);
      // All concurrent close callers drain the same scan before teardown.
      closePromise = Promise.resolve(inFlight).then(() => undefined);
      return closePromise;
    },
    health() {
      return Object.freeze({ status: running ? lastFailure ? "degraded" : "healthy" : "stopped", running, scans, totals: { ...totals } });
    },
  });
}

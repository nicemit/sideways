/**
 * Combine abort signals with a small compatibility shim. Node 20+ supports
 * AbortSignal.any, but keeping the helper makes runtime behavior explicit and
 * easy to test.
 */
export function combineSignals(signals: Array<AbortSignal | undefined>): AbortSignal {
  const present = signals.filter((signal): signal is AbortSignal => Boolean(signal));
  if (present.length === 0) return new AbortController().signal;
  if (present.length === 1) return present[0]!;

  const controller = new AbortController();
  const abort = (signal: AbortSignal) => {
    if (!controller.signal.aborted) controller.abort(signal.reason);
  };
  for (const signal of present) {
    if (signal.aborted) {
      abort(signal);
      break;
    }
    signal.addEventListener("abort", () => abort(signal), { once: true });
  }
  return controller.signal;
}

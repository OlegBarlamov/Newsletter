import { useEffect, useState } from 'react';

/**
 * The current time, re-rendering every `intervalMs` and once more at `wakeAt` (e.g. when a
 * cooldown ends), so relative labels and time-based states stay current.
 */
export function useNow(intervalMs = 30_000, wakeAt?: number | null): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);

  useEffect(() => {
    if (wakeAt == null) return;
    const delay = Math.max(0, wakeAt - Date.now()) + 50;
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [wakeAt]);

  return now;
}

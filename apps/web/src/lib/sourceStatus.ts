import type { SourceSummary } from '@news-insight/shared';

/**
 * Client mirror of the server's `REFRESH_COOLDOWN_MIN` (SPEC §6, default 15). The contract has
 * no cooldown field, so the UI derives it from `status.lastFetchedAt`; the server stays the
 * authority and reports `skipped` for any source still within its cooldown.
 */
const envCooldown = Number(import.meta.env.VITE_REFRESH_COOLDOWN_MIN);
export const REFRESH_COOLDOWN_MS =
  (Number.isFinite(envCooldown) && envCooldown >= 0 ? envCooldown : 15) * 60_000;

const fetchedAt = (s: SourceSummary) => {
  const time = s.status.lastFetchedAt ? Date.parse(s.status.lastFetchedAt) : NaN;
  return Number.isNaN(time) ? null : time;
};

/**
 * When the feed was last updated: the newest fetch of an enabled source that did not fail.
 * `null` when nothing has been fetched yet.
 */
export function lastUpdatedAt(sources: SourceSummary[]): string | null {
  let newest: number | null = null;
  for (const s of sources) {
    if (!s.enabled || s.status.lastStatus === 'error') continue;
    const time = fetchedAt(s);
    if (time !== null && (newest === null || time > newest)) newest = time;
  }
  return newest === null ? null : new Date(newest).toISOString();
}

/**
 * When the first enabled source leaves its cooldown (ms since epoch; may be in the past). Until
 * then a refresh would skip every source. `null` when some enabled source was never fetched
 * (it is always refreshable) or there are no enabled sources.
 */
export function cooldownEndsAt(
  sources: SourceSummary[],
  cooldownMs = REFRESH_COOLDOWN_MS,
): number | null {
  const enabled = sources.filter((s) => s.enabled);
  if (enabled.length === 0 || cooldownMs <= 0) return null;
  let earliest = Infinity;
  for (const s of enabled) {
    const time = fetchedAt(s);
    if (time === null) return null;
    earliest = Math.min(earliest, time + cooldownMs);
  }
  return earliest;
}

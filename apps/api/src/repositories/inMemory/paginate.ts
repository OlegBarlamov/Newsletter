import type { KeysetPosition, Page, PageRequest } from '../types';

/** Ids are compared numerically when both are numeric (in-memory / SQLite integer ids). */
function compareIds(a: string, b: string) {
  const na = Number(a);
  const nb = Number(b);
  return Number.isInteger(na) && Number.isInteger(nb) ? na - nb : a.localeCompare(b);
}

/** Negative when `a` comes first in newest-first order. */
export function compareNewestFirst(a: KeysetPosition, b: KeysetPosition) {
  return b.at.localeCompare(a.at) || compareIds(b.id, a.id);
}

/** Keyset pagination over an in-memory collection (used by the in-memory repositories). */
export function paginateInMemory<T>(
  items: Iterable<T>,
  positionOf: (item: T) => KeysetPosition,
  { limit, after }: PageRequest,
): Page<T> {
  const sorted = [...items].sort((a, b) => compareNewestFirst(positionOf(a), positionOf(b)));
  const rest = after
    ? sorted.filter((item) => compareNewestFirst(after, positionOf(item)) < 0)
    : sorted;
  const pageItems = rest.slice(0, limit);
  const last = pageItems.at(-1);
  return { items: pageItems, next: rest.length > limit && last ? positionOf(last) : null };
}

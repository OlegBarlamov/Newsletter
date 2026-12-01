import type { ArticleRef } from '@news-insight/shared';
import { useToggleReadingList } from '../api/hooks';
import { BookmarkIcon } from './Icons';

/**
 * Saved uses the accent colour in every state (idle, hover, focus, active, in flight); only the
 * background tint changes. The text colour switches instantly (no transition), so the icon never
 * passes through grey while flipping.
 */
const SAVED_CLASS = 'text-brand-600 hover:bg-brand-50 active:bg-brand-100';
const UNSAVED_CLASS = 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:bg-slate-200';

/** Icon toggle for the To Read list. Optimistic: the icon flips before the server answers. */
export function BookmarkButton({
  article,
  readingListId,
}: {
  article: ArticleRef;
  readingListId?: string;
}) {
  const toggle = useToggleReadingList();
  // While the request is in flight, show the target state right away (the cache patch in
  // `onMutate` lands a tick later, after pending queries are cancelled).
  const saved = toggle.isPending ? !toggle.variables.readingListId : Boolean(readingListId);
  const label = saved ? 'Remove from To Read' : 'Save to To Read';

  return (
    <button
      type="button"
      // aria-disabled (not disabled) keeps keyboard focus on the button while the save is in flight.
      onClick={() => !toggle.isPending && toggle.mutate({ article, readingListId })}
      aria-disabled={toggle.isPending || undefined}
      aria-label={label}
      title={label}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control transition-[background-color] aria-disabled:cursor-wait ${
        saved ? SAVED_CLASS : UNSAVED_CLASS
      }`}
    >
      <BookmarkIcon filled={saved} />
    </button>
  );
}

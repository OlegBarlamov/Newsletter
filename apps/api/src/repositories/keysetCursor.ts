import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../lib/cursor';
import type { KeysetPosition } from './types';

/** Opaque API cursor (`nextCursor`) <-> repository keyset position. */

const KeysetCursorSchema = z.object({
  at: z.iso.datetime({ offset: true }),
  id: z.string().min(1),
});

export const encodeKeysetCursor = (position: KeysetPosition | null) =>
  position ? encodeCursor(position) : null;

/** An unreadable cursor is a 400 `INVALID_CURSOR`. */
export const decodeKeysetCursor = (cursor: string | undefined): KeysetPosition | undefined =>
  cursor === undefined ? undefined : decodeCursor(cursor, KeysetCursorSchema);

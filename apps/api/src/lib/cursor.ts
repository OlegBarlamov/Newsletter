import type { z } from 'zod';
import { ApiError } from './errors';

/** Opaque cursor: base64url-encoded JSON. Clients must not rely on its contents. */
export function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

/** Decode and validate a cursor; anything unreadable is a 400 `INVALID_CURSOR`. */
export function decodeCursor<S extends z.ZodType>(cursor: string, schema: S): z.output<S> {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw invalidCursor();
  return parsed.data;
}

const invalidCursor = () =>
  new ApiError(400, 'INVALID_CURSOR', 'The pagination cursor is invalid.');

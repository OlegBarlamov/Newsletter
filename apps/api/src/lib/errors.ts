import { ERROR_STATUS, type ErrorCode } from '@news-insight/shared';

/** An error that maps to a specific HTTP status and the shared `{ error: { code, message } }` shape. */
export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** An `ApiError` for one of the shared error codes, with its HTTP status from `ERROR_STATUS`. */
export const apiError = (code: ErrorCode, message: string) =>
  new ApiError(ERROR_STATUS[code], code, message);

export const notFound = (message: string) => apiError('NOT_FOUND', message);

/** 501 for skeleton code that a later track fills in. */
export const notImplemented = (what: string) =>
  apiError('NOT_IMPLEMENTED', `${what} is not implemented yet.`);

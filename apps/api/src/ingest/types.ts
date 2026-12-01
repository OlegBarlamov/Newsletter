import type { RefreshResponse, SourceSummary } from '@news-insight/shared';

/**
 * Feed ingestion (SPEC §2 "Ingestion"): `refresh` fetches the latest articles of every
 * latest-capable source, stores the new ones and records `source_status`. A source fetched
 * within `REFRESH_COOLDOWN_MIN` is reported as `skipped` unless `force` is set.
 */
export interface IngestService {
  refresh(opts?: { force?: boolean }): Promise<RefreshResponse>;
  /** Every configured source with its last fetch status (`GET /api/sources`, `/api/health`). */
  status(): Promise<SourceSummary[]>;
}

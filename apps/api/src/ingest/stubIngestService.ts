import type { SourceStatus, SourceSummary } from '@news-insight/shared';
import { notImplemented } from '../lib/errors';
import type { SourceStatusRepository } from '../repositories/types';
import type { SourceInfo } from '../sources/types';
import type { IngestService } from './types';

const NEVER_FETCHED: SourceStatus = {
  lastFetchedAt: null,
  lastStatus: null,
  lastItems: null,
  lastError: null,
};

/** Skeleton: `status` reads `source_status`; `refresh` is not implemented (M-API, then G). */
export class StubIngestService implements IngestService {
  constructor(
    private readonly sources: SourceInfo[],
    private readonly statuses: SourceStatusRepository,
  ) {}

  async refresh(): Promise<never> {
    throw notImplemented('Feed refresh');
  }

  async status(): Promise<SourceSummary[]> {
    const rows = new Map((await this.statuses.list()).map((r) => [r.sourceId, r]));
    return this.sources.map((source) => {
      const row = rows.get(source.id);
      const status: SourceStatus = row
        ? {
            lastFetchedAt: row.lastFetchedAt,
            lastStatus: row.lastStatus,
            lastItems: row.lastItems,
            lastError: row.lastError,
          }
        : NEVER_FETCHED;
      return { ...source, status };
    });
  }
}

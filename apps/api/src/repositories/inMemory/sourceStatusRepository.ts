import type { SourceStatusRecord, SourceStatusRepository } from '../types';

export class InMemorySourceStatusRepository implements SourceStatusRepository {
  private rows = new Map<string, SourceStatusRecord>();

  async list() {
    return [...this.rows.values()].map((r) => ({ ...r }));
  }

  async upsert(record: SourceStatusRecord) {
    this.rows.set(record.sourceId, { ...record });
  }

  /** Capture the current state; calling the returned function restores it. */
  snapshot(): () => void {
    const rows = new Map(this.rows);
    return () => {
      this.rows = rows;
    };
  }
}

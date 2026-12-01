import type {
  NewReadingListEntry,
  PageRequest,
  ReadingListRecord,
  ReadingListRepository,
} from '../types';
import { paginateInMemory } from './paginate';
import { InMemoryTable } from './table';

export class InMemoryReadingListRepository implements ReadingListRepository {
  readonly table = new InMemoryTable<ReadingListRecord>();

  async add(entry: NewReadingListEntry) {
    const existing = this.table.find((r) => r.urlNormalized === entry.urlNormalized);
    if (existing) return { record: existing, created: false };
    return { record: this.table.insert(entry), created: true };
  }

  async remove(id: string) {
    return this.table.delete(id);
  }

  async list(page: PageRequest) {
    return paginateInMemory(this.table.values(), (r) => ({ at: r.addedAt, id: r.id }), page);
  }

  async count() {
    return this.table.size;
  }

  async findIdsByNormalizedUrls(urlsNormalized: string[]) {
    const wanted = new Set(urlsNormalized);
    const ids = new Map<string, string>();
    for (const record of this.table.values()) {
      if (wanted.has(record.urlNormalized)) ids.set(record.urlNormalized, record.id);
    }
    return ids;
  }
}

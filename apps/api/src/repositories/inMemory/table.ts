/**
 * A tiny in-memory table: rows by id with auto-increment ids. Rows are replaced, never mutated
 * in place, so a shallow copy of the map is a full snapshot (used for transaction rollback).
 */
export class InMemoryTable<T extends { id: string }> {
  private rows = new Map<string, T>();
  private nextId = 1;

  get size() {
    return this.rows.size;
  }

  values() {
    return this.rows.values();
  }

  get(id: string) {
    return this.rows.get(id) ?? null;
  }

  find(predicate: (row: T) => boolean) {
    for (const row of this.rows.values()) if (predicate(row)) return row;
    return null;
  }

  insert(data: Omit<T, 'id'>): T {
    const row = { ...data, id: String(this.nextId++) } as T;
    this.rows.set(row.id, row);
    return row;
  }

  replace(row: T) {
    this.rows.set(row.id, row);
    return row;
  }

  delete(id: string) {
    return this.rows.delete(id);
  }

  /** Capture the current state; calling the returned function restores it. */
  snapshot(): () => void {
    const rows = new Map(this.rows);
    const nextId = this.nextId;
    return () => {
      this.rows = rows;
      this.nextId = nextId;
    };
  }
}

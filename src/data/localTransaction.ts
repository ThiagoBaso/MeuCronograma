import type { SQLiteDatabase } from 'expo-sqlite';

const pending = new WeakMap<SQLiteDatabase, Promise<unknown>>();
const listeners = new Set<() => void>();
export function onLocalDataChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// Serialize app writes on the shared Expo connection, so refresh, sync and forms
// do not nest transactions or accidentally join one another's transaction.
export function localTransaction<T>(db: SQLiteDatabase, task: () => Promise<T>, notify = true): Promise<T> {
  const previous = pending.get(db) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => {
    let result!: T;
    await db.withTransactionAsync(async () => { result = await task(); });
    if (notify) for (const listener of listeners) listener();
    return result;
  });
  pending.set(db, next);
  return next;
}

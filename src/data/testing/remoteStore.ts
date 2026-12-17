import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';

type Row = Record<string, unknown>;
type Table = keyof Database['public']['Tables'];

// In-memory transport for integration tests. SQL on the local side remains real.
// This is not a substitute for checking RLS/migrations in a real Supabase project.
export function createRemoteStore(options: { pageCap?: number; beforePage?: (table: Table, after: unknown) => void;
  beforeUploadResponse?: (table: Table, row: Row) => Promise<void> } = {}) {
  const rows = new Map<Table, Map<string, Row>>();
  const uploads: Array<{ table: Table; row: Row }> = [];
  const pages: Array<{ table: Table; after: unknown; limit: number; count: number }> = [];
  function tableRows(table: Table) {
    if (!rows.has(table)) rows.set(table, new Map());
    return rows.get(table)!;
  }
  const client = {
    from(table: Table) {
      return {
        select() {
          const filters: Row = {};
          let greater: { key: string; value: unknown } | undefined;
          let order: { key: string; ascending: boolean } | undefined;
          let limit = Infinity;
          function matches() {
            let result = [...tableRows(table).values()].filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value)
              && (!greater || String(row[greater.key]) > String(greater.value)));
            if (order) result = result.sort((a, b) => (String(a[order!.key]) < String(b[order!.key]) ? -1 : String(a[order!.key]) > String(b[order!.key]) ? 1 : 0) * (order!.ascending ? 1 : -1));
            return result.slice(0, Math.min(limit, options.pageCap ?? Infinity));
          }
          const query = {
            eq(key: string, value: unknown) { filters[key] = value; return query; },
            gt(key: string, value: unknown) { greater = { key, value }; return query; },
            order(key: string, value: { ascending: boolean }) { order = { key, ascending: value.ascending }; return query; },
            limit(value: number) { limit = value; return query; },
            async maybeSingle() { return { data: matches()[0] ?? null, error: null }; },
            then(resolve: (value: { data: Row[]; error: null }) => unknown) {
              options.beforePage?.(table, greater?.value);
              const data = matches();
              pages.push({ table, after: greater?.value, limit, count: data.length });
              return Promise.resolve(resolve({ data, error: null }));
            },
          };
          return query;
        },
        upsert(row: Row) {
          const old = tableRows(table).get(String(row.id));
          const latest = old && String(old.updated_at) >= String(row.updated_at) ? old : { ...row };
          tableRows(table).set(String(row.id), latest);
          uploads.push({ table, row: { ...row } });
          return { select: () => ({ single: async () => {
            await options.beforeUploadResponse?.(table, row);
            return { data: latest, error: null };
          } }) };
        },
      };
    },
  } as unknown as SupabaseClient<Database>;
  return {
    client, uploads, pages,
    getRows: (table: Table) => [...tableRows(table).values()],
    put: (table: Table, row: Row) => { tableRows(table).set(String(row.id), row); },
  };
}

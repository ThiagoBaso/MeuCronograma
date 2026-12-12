import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';

type Row = Record<string, unknown>;
type Table = keyof Database['public']['Tables'];

// In-memory transport for integration tests. SQL on the local side remains real.
// This is not a substitute for checking RLS/migrations in a real Supabase project.
export function createRemoteStore() {
  const rows = new Map<Table, Map<string, Row>>();
  const uploads: Array<{ table: Table; row: Row }> = [];
  function tableRows(table: Table) {
    if (!rows.has(table)) rows.set(table, new Map());
    return rows.get(table)!;
  }
  const client = {
    from(table: Table) {
      return {
        select() {
          const filters: Row = {};
          function matches() {
            return [...tableRows(table).values()].filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value));
          }
          const query = {
            eq(key: string, value: unknown) { filters[key] = value; return query; },
            async maybeSingle() { return { data: matches()[0] ?? null, error: null }; },
            then(resolve: (value: { data: Row[]; error: null }) => unknown) {
              return Promise.resolve(resolve({ data: matches(), error: null }));
            },
          };
          return query;
        },
        upsert(row: Row) {
          const old = tableRows(table).get(String(row.id));
          const latest = old && String(old.updated_at) >= String(row.updated_at) ? old : { ...row };
          tableRows(table).set(String(row.id), latest);
          uploads.push({ table, row: { ...row } });
          return { select: () => ({ single: async () => ({ data: latest, error: null }) }) };
        },
      };
    },
  } as unknown as SupabaseClient<Database>;
  return {
    client, uploads,
    getRows: (table: Table) => [...tableRows(table).values()],
    put: (table: Table, row: Row) => { tableRows(table).set(String(row.id), row); },
  };
}

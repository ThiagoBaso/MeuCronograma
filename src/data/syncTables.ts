import type { Database } from './database.types';

export type SyncTable = keyof Database['public']['Tables'];
export const SYNC_TABLES: SyncTable[] = [
  'subjects', 'subject_pauses', 'schedule_slots', 'task_series', 'tasks', 'task_notes', 'subject_notes', 'subject_note_versions',
];
export const SYNC_PAGE_SIZE = 100;

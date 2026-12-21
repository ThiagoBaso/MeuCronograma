import type { Database } from './database.types';

export type SyncTable = Exclude<keyof Database['public']['Tables'], 'note_attachments' | 'record_custom_colors'>;
export type BackupTable = Exclude<SyncTable, 'custom_themes'>;
export const BACKUP_TABLES: BackupTable[] = [
  'subjects', 'subject_pauses', 'schedule_slots', 'task_series', 'tasks', 'task_notes', 'subject_notes', 'subject_note_versions', 'note_labels', 'note_label_links',
];
export const SYNC_TABLES: SyncTable[] = [...BACKUP_TABLES, 'custom_themes'];
export const SYNC_PAGE_SIZE = 100;

import { BACKUP_TABLES, type BackupTable } from './syncTables';
import { noteAttachmentIds, readNoteDocument } from '@/types/noteDocument';
import { MAX_FILE_BYTES, validateAttachment } from '@/types/noteAttachments';
import { isCustomColor } from '@/types/domain';

export type BackupRow = Record<string, string | number | null>;
export type BackupAttachment = { id: string; note_id: string; name: string; mime_type: string; byte_size: number; created_at: string; sha256: string };
export type BackupData = { id: string; createdAt: string; tables: Record<BackupTable, BackupRow[]>; attachments: BackupAttachment[] };
export type BackupEnvelope = { format: 'meucronograma.backup' | 'meucronograma.note'; version: 1; data: BackupData; sha256: string };
export const MAX_BACKUP_BYTES = 512 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 32 * 1024 * 1024;
export const MAX_BACKUP_FILES = 5000;
export const BACKUP_COLUMNS: Record<BackupTable, string[]> = {
  subjects: ['id','name','teacher','color_id','custom_color','updated_at','deleted_at','kind','archived_at'],
  subject_pauses: ['id','subject_id','started_at','ended_at','updated_at','deleted_at'],
  schedule_slots: ['id','subject_id','weekday','start_time','end_time','room','updated_at','deleted_at'],
  task_series: ['id','root_id','subject_id','title','description','color_id','custom_color','due_time','frequency','weekdays_mask','start_date','end_date','anchor_date','missed_policy','updated_at','deleted_at','reminder_minutes'],
  tasks: ['id','subject_id','title','description','due_date','due_time','color_id','custom_color','completed','updated_at','deleted_at','series_id','recurrence_root_id','occurrence_date','is_override','missed_policy','completed_at','reminder_minutes'],
  task_notes: ['id','task_id','text','created_at','updated_at','deleted_at'],
  subject_notes: ['id','subject_id','title','content','created_at','updated_at','deleted_at','document_json','parent_note_id','favorited_at'],
  subject_note_versions: ['id','note_id','title','content','document_json','note_updated_at','kind','created_at','updated_at','deleted_at'],
  note_labels: ['id','name','created_at','updated_at','deleted_at'],
  note_label_links: ['id','note_id','label_id','created_at','updated_at','deleted_at'],
};
const numeric = new Set(['weekday','weekdays_mask','completed','is_override','reminder_minutes']);
const nullable = new Set(['teacher','deleted_at','archived_at','ended_at','room','subject_id','due_date','end_date','due_time','series_id','recurrence_root_id','occurrence_date','completed_at','document_json','parent_note_id','favorited_at','reminder_minutes','custom_color']);
export function record(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
export function backupId(value: unknown): value is string { return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(value); }
export function backupHash(value: unknown): value is string { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value); }
function invalid(): never { throw new Error('O backup está incompleto, corrompido ou usa um formato incompatível.'); }

export function validateBackupData(value: unknown): BackupData {
  if (!record(value) || !backupId(value.id) || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))
    || !record(value.tables) || !Array.isArray(value.attachments) || value.attachments.length > MAX_BACKUP_FILES) invalid();
  const legacy = !('note_labels' in value.tables) && !('note_label_links' in value.tables);
  const expected = legacy ? BACKUP_TABLES.filter((table) => table !== 'note_labels' && table !== 'note_label_links') : BACKUP_TABLES;
  if (Object.keys(value.tables).sort().join(',') !== [...expected].sort().join(',')) invalid();
  if (legacy) { value.tables.note_labels = []; value.tables.note_label_links = []; }
  const ids = new Map<BackupTable, Set<string>>();
  let count = 0;
  for (const table of BACKUP_TABLES) {
    const rows = value.tables[table];
    if (!Array.isArray(rows) || (count += rows.length) > 100000) invalid();
    const found = new Set<string>();
    ids.set(table, found);
    for (const row of rows) {
      if (record(row) && (table === 'tasks' || table === 'task_series') && !('reminder_minutes' in row)) row.reminder_minutes = null;
      if (record(row) && BACKUP_COLUMNS[table].includes('custom_color') && !('custom_color' in row)) row.custom_color = null;
      if (!record(row) || Object.keys(row).sort().join(',') !== [...BACKUP_COLUMNS[table]].sort().join(',') || !backupId(row.id) || found.has(row.id)) invalid();
      found.add(row.id);
      for (const column of BACKUP_COLUMNS[table]) {
        const item = row[column];
        if (item === null && nullable.has(column)) continue;
        if (numeric.has(column) ? !Number.isSafeInteger(item) : typeof item !== 'string') invalid();
        if (column.endsWith('_date') && typeof item === 'string') {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(item) || !Number.isFinite(Date.parse(item)) || new Date(item).toISOString().slice(0,10) !== item) invalid();
        }
        if (column.endsWith('_at') && typeof item === 'string' && !Number.isFinite(Date.parse(item))) invalid();
        if ((column.endsWith('_time')) && typeof item === 'string' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(item)) invalid();
        if (column.endsWith('_id') && !backupId(item)) invalid();
      }
      if (['completed','is_override'].some((column) => column in row && row[column] !== 0 && row[column] !== 1)) invalid();
      if ('weekday' in row && (Number(row.weekday) < 0 || Number(row.weekday) > 6)) invalid();
      if ('reminder_minutes' in row && row.reminder_minutes !== null && ![0,5,10,15,30,60].includes(Number(row.reminder_minutes))) invalid();
      if ('weekdays_mask' in row && (Number(row.weekdays_mask) < 0 || Number(row.weekdays_mask) > 127)) invalid();
      if ('color_id' in row && !['red','blue','purple','yellow','green','orange'].includes(String(row.color_id))) invalid();
      if ('custom_color' in row && row.custom_color !== null && !isCustomColor(row.custom_color)) invalid();
      if (table === 'subjects' && !['academic','everyday'].includes(String(row.kind))) invalid();
      if (table === 'subject_note_versions' && !['automatic','manual','before_delete','before_restore','restored','before_sync'].includes(String(row.kind))) invalid();
      if ('missed_policy' in row && !['carry','close'].includes(String(row.missed_policy))) invalid();
      if (table === 'task_series' && !['daily','weekly','monthly'].includes(String(row.frequency))) invalid();
      if (typeof row.updated_at !== 'string' || !Number.isFinite(Date.parse(row.updated_at))) invalid();
      if (typeof row.document_json === 'string') readNoteDocument(row.document_json);
    }
  }
  const data = value as unknown as BackupData;
  const linked: Partial<Record<BackupTable, Record<string, BackupTable>>> = {
    subject_pauses: { subject_id: 'subjects' }, schedule_slots: { subject_id: 'subjects' }, task_series: { subject_id: 'subjects' },
    tasks: { subject_id: 'subjects', series_id: 'task_series' }, task_notes: { task_id: 'tasks' },
    subject_notes: { subject_id: 'subjects' }, subject_note_versions: { note_id: 'subject_notes' },
    note_label_links: { note_id: 'subject_notes', label_id: 'note_labels' },
  };
  for (const table of BACKUP_TABLES) for (const row of data.tables[table]) {
    for (const [column, target] of Object.entries(linked[table] ?? {})) {
      if (row[column] === null && table !== 'tasks' && table !== 'task_series') invalid();
      if (row[column] !== null && !ids.get(target)?.has(String(row[column]))) invalid();
    }
  }
  const assets = new Set<string>();
  let size = 0;
  for (const asset of data.attachments) {
    if (!record(asset) || !backupId(asset.id) || assets.has(asset.id) || !ids.get('subject_notes')?.has(asset.note_id)
      || typeof asset.name !== 'string' || typeof asset.mime_type !== 'string' || typeof asset.created_at !== 'string'
      || !/^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/.test(asset.mime_type) || asset.mime_type.length > 255 || asset.id.length > 100
      || !Number.isFinite(Date.parse(asset.created_at)) || !backupHash(asset.sha256)) invalid();
    validateAttachment(asset.name, asset.mime_type, asset.byte_size, 'file');
    if (asset.byte_size > MAX_FILE_BYTES || (size += asset.byte_size) > MAX_BACKUP_BYTES) invalid();
    assets.add(asset.id);
  }
  for (const table of ['subject_notes','subject_note_versions'] as const) for (const row of data.tables[table]) {
    if (typeof row.document_json !== 'string') continue;
    for (const id of noteAttachmentIds(readNoteDocument(row.document_json))) {
      if (!assets.has(id)) throw new Error('Há anexos desta anotação que não estão disponíveis neste aparelho. Recupere os arquivos antes de criar um backup completo.');
    }
  }
  return data;
}

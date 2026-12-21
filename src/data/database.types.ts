type Table<Row, Insert = Row, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type BaseRow = {
  id: string;
  user_id: string;
  updated_at: string;
  deleted_at: string | null;
};

export interface Database {
  public: {
    Tables: {
      record_custom_colors: Table<{ id: string; user_id: string; entity_type: 'subjects' | 'tasks' | 'task_series'; color: string; updated_at: string }>;
      subjects: Table<BaseRow & {
        name: string; teacher: string | null; kind: 'academic' | 'everyday'; archived_at: string | null;
        color_id: 'red' | 'blue' | 'purple' | 'yellow' | 'green' | 'orange';
      }>;
      schedule_slots: Table<BaseRow & {
        subject_id: string; weekday: number; start_time: string; end_time: string; room: string | null;
      }>;
      tasks: Table<BaseRow & {
        subject_id: string | null; title: string; description: string; due_date: string | null; due_time: string | null; reminder_minutes: number | null;
        color_id: 'red' | 'blue' | 'purple' | 'yellow' | 'green' | 'orange'; completed: boolean;
        series_id: string | null; recurrence_root_id: string | null; occurrence_date: string | null;
        is_override: boolean; missed_policy: 'carry' | 'close'; completed_at: string | null;
      }>;
      task_series: Table<BaseRow & {
        root_id: string; subject_id: string | null; title: string; description: string;
        color_id: 'red' | 'blue' | 'purple' | 'yellow' | 'green' | 'orange'; due_time: string | null; reminder_minutes: number | null;
        frequency: 'daily' | 'weekly' | 'monthly'; weekdays_mask: number; start_date: string;
        end_date: string | null; anchor_date: string; missed_policy: 'carry' | 'close';
      }>;
      subject_pauses: Table<BaseRow & {
        subject_id: string; started_at: string; ended_at: string | null;
      }>;
      task_notes: Table<BaseRow & {
        task_id: string; text: string; created_at: string;
      }>;
      subject_notes: Table<BaseRow & {
        subject_id: string; title: string; content: string; created_at: string;
        document_json: string | null; parent_note_id: string | null; favorited_at: string | null;
      }>;
      subject_note_versions: Table<BaseRow & {
        note_id: string; title: string; content: string; document_json: string | null;
        note_updated_at: string; kind: import('./noteVersions').NoteVersionKind; created_at: string;
      }>;
      note_labels: Table<BaseRow & { name: string; created_at: string }>;
      note_label_links: Table<BaseRow & { note_id: string; label_id: string; created_at: string }>;
      custom_themes: Table<BaseRow & {
        name: string; base: 'light' | 'dark'; primary_color: string; secondary_color: string;
        background_color: string; surface_color: string; text_color: string; advanced_colors: string;
      }>;
      note_attachments: Table<{
        id: string; user_id: string; note_id: string; name: string; mime_type: string;
        byte_size: number; sha256: string; created_at: string;
      }>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

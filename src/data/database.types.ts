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
      subjects: Table<BaseRow & {
        name: string; teacher: string | null;
        color_id: 'red' | 'blue' | 'purple' | 'yellow' | 'green' | 'orange';
      }>;
      schedule_slots: Table<BaseRow & {
        subject_id: string; weekday: number; start_time: string; end_time: string; room: string | null;
      }>;
      tasks: Table<BaseRow & {
        subject_id: string; title: string; description: string; due_date: string;
        color_id: 'red' | 'blue' | 'purple' | 'yellow' | 'green' | 'orange'; completed: boolean;
      }>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

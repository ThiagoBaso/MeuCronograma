-- Apply after 202611300001_initial_schema.sql, before syncing this app version.
alter table public.subjects
  add column kind text not null default 'academic' check (kind in ('academic', 'everyday')),
  add column archived_at timestamptz;

alter table public.tasks
  alter column subject_id drop not null,
  alter column due_date drop not null,
  add column due_time text check (
    due_time is null or (due_date is not null and due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  );

-- The composite FK (subject_id, user_id) still enforces ownership for non-null subjects.
-- Existing RLS policies and last-edit-wins triggers continue to apply.
create index subjects_user_archive on public.subjects(user_id, archived_at);

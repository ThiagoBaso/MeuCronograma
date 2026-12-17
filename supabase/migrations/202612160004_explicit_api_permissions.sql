-- Apply after all preceding migrations. New projects may disable automatic
-- Data API grants. Keep anonymous visitors local and grant only the operations
-- used by synchronization; logical deletion uses UPDATE, never DELETE.
grant usage on schema public to authenticated;

revoke all privileges on table
  public.subjects,
  public.subject_pauses,
  public.schedule_slots,
  public.task_series,
  public.tasks,
  public.task_notes,
  public.subject_notes,
  public.subject_note_versions
from public, anon, authenticated;

grant select, insert, update on table
  public.subjects,
  public.subject_pauses,
  public.schedule_slots,
  public.task_series,
  public.tasks,
  public.task_notes,
  public.subject_notes,
  public.subject_note_versions
to authenticated;

-- Policies from preceding migrations restrict these operations to auth.uid().
alter table public.subjects enable row level security;
alter table public.subject_pauses enable row level security;
alter table public.schedule_slots enable row level security;
alter table public.task_series enable row level security;
alter table public.tasks enable row level security;
alter table public.task_notes enable row level security;
alter table public.subject_notes enable row level security;
alter table public.subject_note_versions enable row level security;

create table public.task_notes (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null,
  text text not null check (length(trim(text)) > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  foreign key (task_id, user_id) references public.tasks(id, user_id)
);

create index task_notes_user_task_created on public.task_notes(user_id, task_id, created_at);
alter table public.task_notes enable row level security;
create policy "users manage their own task notes" on public.task_notes
for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create trigger task_notes_keep_latest_edit before update on public.task_notes
for each row execute function public.keep_latest_edit();

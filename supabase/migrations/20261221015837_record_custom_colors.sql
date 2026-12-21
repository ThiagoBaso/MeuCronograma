-- Keep the original sync rows compatible with app versions that read every column.
create table public.record_custom_colors (
  id uuid not null,
  user_id uuid not null,
  entity_type text not null check (entity_type in ('subjects', 'tasks', 'task_series')),
  color text not null check (color ~ '^#[0-9A-F]{6}$'),
  updated_at timestamptz not null,
  subject_ref uuid generated always as (case when entity_type = 'subjects' then id end) stored,
  task_ref uuid generated always as (case when entity_type = 'tasks' then id end) stored,
  series_ref uuid generated always as (case when entity_type = 'task_series' then id end) stored,
  primary key (user_id, entity_type, id),
  foreign key (subject_ref, user_id) references public.subjects(id, user_id) on delete cascade,
  foreign key (task_ref, user_id) references public.tasks(id, user_id) on delete cascade,
  foreign key (series_ref, user_id) references public.task_series(id, user_id) on delete cascade
);

create index record_custom_colors_subject_ref on public.record_custom_colors(subject_ref, user_id) where subject_ref is not null;
create index record_custom_colors_task_ref on public.record_custom_colors(task_ref, user_id) where task_ref is not null;
create index record_custom_colors_series_ref on public.record_custom_colors(series_ref, user_id) where series_ref is not null;

alter table public.record_custom_colors enable row level security;
revoke all on public.record_custom_colors from anon, authenticated;
grant select, insert, update on public.record_custom_colors to authenticated;
create policy "users manage their own record colors" on public.record_custom_colors for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger record_custom_colors_keep_latest before update on public.record_custom_colors
  for each row execute function public.keep_latest_edit();

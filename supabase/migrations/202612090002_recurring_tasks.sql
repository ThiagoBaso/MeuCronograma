create table public.task_series (
  id uuid primary key,
  root_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  color_id text not null check (color_id in ('red', 'blue', 'purple', 'yellow', 'green', 'orange')),
  due_time text check (due_time is null or due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  weekdays_mask integer not null default 0 check (weekdays_mask between 0 and 127),
  start_date date not null,
  end_date date,
  anchor_date date not null,
  missed_policy text not null check (missed_policy in ('carry', 'close')),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects(id, user_id)
);

create table public.subject_pauses (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  foreign key (subject_id, user_id) references public.subjects(id, user_id)
);

-- Deterministic backfill for already archived subjects; local migration uses the same IDs.
insert into public.subject_pauses (id, user_id, subject_id, started_at, updated_at)
  select id, user_id, id, archived_at, updated_at from public.subjects
  where archived_at is not null and deleted_at is null;

alter table public.tasks
  add column series_id uuid,
  add column recurrence_root_id uuid,
  add column occurrence_date date,
  add column is_override boolean not null default false,
  add column missed_policy text not null default 'carry' check (missed_policy in ('carry', 'close')),
  add column completed_at timestamptz,
  add constraint task_series_same_owner foreign key (series_id, user_id) references public.task_series(id, user_id);

create unique index task_occurrence_unique on public.tasks(user_id, recurrence_root_id, occurrence_date);
create index series_user_start on public.task_series(user_id, start_date);
create index pauses_user_subject on public.subject_pauses(user_id, subject_id);

alter table public.task_series enable row level security;
alter table public.subject_pauses enable row level security;
create policy "users manage their own task series" on public.task_series
for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "users manage their own subject pauses" on public.subject_pauses
for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create trigger task_series_keep_latest_edit before update on public.task_series
for each row execute function public.keep_latest_edit();
create trigger subject_pauses_keep_latest_edit before update on public.subject_pauses
for each row execute function public.keep_latest_edit();

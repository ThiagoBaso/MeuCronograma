create extension if not exists pgcrypto;

create table if not exists public.subjects (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  teacher text,
  color_id text not null check (color_id in ('red', 'blue', 'purple', 'yellow', 'green', 'orange')),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, user_id)
);

create table if not exists public.schedule_slots (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text not null check (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  room text,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, user_id),
  constraint schedule_subject_same_owner foreign key (subject_id, user_id)
    references public.subjects(id, user_id)
);

create table if not exists public.tasks (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  due_date date not null,
  color_id text not null check (color_id in ('red', 'blue', 'purple', 'yellow', 'green', 'orange')),
  completed boolean not null default false,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, user_id),
  constraint task_subject_same_owner foreign key (subject_id, user_id)
    references public.subjects(id, user_id)
);

create index if not exists subjects_user_updated on public.subjects(user_id, updated_at);
create index if not exists schedule_slots_user_updated on public.schedule_slots(user_id, updated_at);
create index if not exists tasks_user_updated on public.tasks(user_id, updated_at);

create or replace function public.keep_latest_edit()
returns trigger
language plpgsql
as $$
begin
  if new.updated_at <= old.updated_at then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists subjects_keep_latest_edit on public.subjects;
create trigger subjects_keep_latest_edit before update on public.subjects
for each row execute function public.keep_latest_edit();

drop trigger if exists schedule_slots_keep_latest_edit on public.schedule_slots;
create trigger schedule_slots_keep_latest_edit before update on public.schedule_slots
for each row execute function public.keep_latest_edit();

drop trigger if exists tasks_keep_latest_edit on public.tasks;
create trigger tasks_keep_latest_edit before update on public.tasks
for each row execute function public.keep_latest_edit();

alter table public.subjects enable row level security;
alter table public.schedule_slots enable row level security;
alter table public.tasks enable row level security;

create policy "users manage their own subjects" on public.subjects
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "users manage their own schedule slots" on public.schedule_slots
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "users manage their own tasks" on public.tasks
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

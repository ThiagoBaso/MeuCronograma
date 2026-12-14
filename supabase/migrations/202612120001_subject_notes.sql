create table public.subject_notes (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  title text not null check (length(trim(title)) > 0),
  content text not null default '',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  foreign key (subject_id, user_id) references public.subjects(id, user_id)
);

create index subject_notes_user_subject_updated on public.subject_notes(user_id, subject_id, updated_at);
alter table public.subject_notes enable row level security;
create policy "users manage their own subject notes" on public.subject_notes
for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create trigger subject_notes_keep_latest_edit before update on public.subject_notes
for each row execute function public.keep_latest_edit();

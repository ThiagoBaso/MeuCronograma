alter table public.subject_notes add constraint subject_notes_id_user_unique unique (id, user_id);

create table public.subject_note_versions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id uuid not null,
  title text not null,
  content text not null,
  document_json text,
  note_updated_at timestamptz not null,
  kind text not null check (kind in ('automatic', 'manual', 'before_delete', 'before_restore', 'restored', 'before_sync')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  foreign key (note_id, user_id) references public.subject_notes(id, user_id)
);

create index note_versions_user_note_created on public.subject_note_versions(user_id, note_id, created_at);
alter table public.subject_note_versions enable row level security;
create policy "users read their own note versions" on public.subject_note_versions
for select to authenticated using (user_id = (select auth.uid()));
create policy "users create their own note versions" on public.subject_note_versions
for insert to authenticated with check (user_id = (select auth.uid()));
-- Synchronization retries use upsert. An existing snapshot can only be re-sent unchanged.
create policy "users retry their own note versions" on public.subject_note_versions
for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.keep_note_version_immutable() returns trigger language plpgsql
set search_path = public as $$
begin
  if new is distinct from old then
    raise exception 'Note versions are immutable';
  end if;
  return old;
end;
$$;
create trigger note_versions_immutable before update on public.subject_note_versions
for each row execute function public.keep_note_version_immutable();

create table public.note_attachments (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 255 and name !~ '[[:cntrl:]]'),
  mime_type text not null check (length(mime_type) between 1 and 255),
  byte_size bigint not null check (byte_size between 0 and 26214400),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null,
  foreign key (note_id,user_id) references public.subject_notes(id,user_id)
);
create index note_attachments_user_id on public.note_attachments(user_id,id);
alter table public.note_attachments enable row level security;
revoke all on public.note_attachments from public,anon,authenticated;
grant select,insert,update on public.note_attachments to authenticated;
create policy "owners read attachment metadata" on public.note_attachments for select to authenticated
  using (user_id=(select auth.uid()));
create policy "owners create attachment metadata" on public.note_attachments for insert to authenticated
  with check (user_id=(select auth.uid()));
create policy "owners retry immutable metadata" on public.note_attachments for update to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create trigger note_attachment_immutable before update on public.note_attachments
  for each row execute function public.keep_note_version_immutable();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('note-attachments','note-attachments',false,26214400,array['application/octet-stream']);

-- No overwrite or deletion is granted, preserving lixeira and history.
create policy "owners download note files" on storage.objects for select to authenticated
  using (bucket_id='note-attachments' and exists (
    select 1 from public.note_attachments a
    where a.user_id=(select auth.uid()) and storage.objects.name=a.user_id::text || '/' || a.id::text
  ));
create policy "owners upload reserved note files" on storage.objects for insert to authenticated
  with check (bucket_id='note-attachments' and exists (
    select 1 from public.note_attachments a
    where a.user_id=(select auth.uid()) and storage.objects.name=a.user_id::text || '/' || a.id::text
  ));

-- Etiquetas e vínculos são sincronizados como registros independentes, com
-- exclusão lógica, para permitir edições offline e retomada da fila local.
create table public.note_labels (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80 and name !~ '[[:cntrl:]]'),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, user_id)
);

create table public.note_label_links (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id uuid not null,
  label_id uuid not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  foreign key (note_id, user_id) references public.subject_notes(id, user_id),
  foreign key (label_id, user_id) references public.note_labels(id, user_id)
);

create index note_labels_user_id on public.note_labels(user_id, id);
create index note_label_links_user_note on public.note_label_links(user_id, note_id, id);
create index note_label_links_user_label on public.note_label_links(user_id, label_id, id);

alter table public.note_labels enable row level security;
alter table public.note_label_links enable row level security;
revoke all on public.note_labels, public.note_label_links from public, anon, authenticated;
grant select, insert, update on public.note_labels, public.note_label_links to authenticated;

create policy "owners read note labels" on public.note_labels for select to authenticated using (user_id = (select auth.uid()));
create policy "owners create note labels" on public.note_labels for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners update note labels" on public.note_labels for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owners read note label links" on public.note_label_links for select to authenticated using (user_id = (select auth.uid()));
create policy "owners create note label links" on public.note_label_links for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners update note label links" on public.note_label_links for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create trigger note_labels_keep_latest_edit before update on public.note_labels for each row execute function public.keep_latest_edit();
create trigger note_label_links_keep_latest_edit before update on public.note_label_links for each row execute function public.keep_latest_edit();

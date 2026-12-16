-- Parent links may arrive before their pages during offline sync.
-- Resolve the hierarchy within the same owner and discipline in the repository.
alter table public.subject_notes
  add column parent_note_id uuid,
  add constraint subject_note_not_own_parent check (parent_note_id is null or parent_note_id <> id);
create index subject_notes_parent on public.subject_notes(user_id, subject_id, parent_note_id);

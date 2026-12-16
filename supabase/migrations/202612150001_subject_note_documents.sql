alter table public.subject_notes
  add column document_json text,
  add constraint subject_note_document_format check (
    document_json is null or (
      jsonb_typeof(document_json::jsonb) = 'object'
      and document_json::jsonb -> 'version' = '1'::jsonb
      and jsonb_typeof(document_json::jsonb -> 'blocks') = 'array'
    ) is true
  );

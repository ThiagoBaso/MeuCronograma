-- These functions are internal triggers. They do not need a client-facing RPC
-- or access to objects resolved through a mutable search path.
alter function public.keep_latest_edit() set search_path = '';
alter function public.keep_note_version_immutable() set search_path = '';

revoke execute on function public.keep_latest_edit() from public, anon, authenticated;
revoke execute on function public.keep_note_version_immutable() from public, anon, authenticated;

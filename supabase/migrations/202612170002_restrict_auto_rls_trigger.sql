-- The dashboard creates this event trigger function only on projects that
-- enabled automatic RLS. It runs on DDL and never needs client execution.
do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_event_trigger
    where evtfoid = pg_catalog.to_regprocedure('public.rls_auto_enable()')
      and evtname = 'ensure_rls'
  ) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

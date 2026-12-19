create table public.custom_themes (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80 and name !~ '[[:cntrl:]]'),
  base text not null check (base in ('light', 'dark')),
  primary_color text not null check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  secondary_color text not null check (secondary_color ~ '^#[0-9a-fA-F]{6}$'),
  background_color text not null check (background_color ~ '^#[0-9a-fA-F]{6}$'),
  surface_color text not null check (surface_color ~ '^#[0-9a-fA-F]{6}$'),
  text_color text not null check (text_color ~ '^#[0-9a-fA-F]{6}$'),
  updated_at timestamptz not null,
  deleted_at timestamptz
);

create index custom_themes_user_id on public.custom_themes(user_id, id);
alter table public.custom_themes enable row level security;
revoke all on public.custom_themes from public, anon, authenticated;
grant select, insert, update on public.custom_themes to authenticated;

create policy "owners read custom themes" on public.custom_themes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "owners create custom themes" on public.custom_themes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners update custom themes" on public.custom_themes
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create trigger custom_themes_keep_latest_edit before update on public.custom_themes
  for each row execute function public.keep_latest_edit();

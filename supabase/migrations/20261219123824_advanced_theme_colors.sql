alter table public.custom_themes
  add column advanced_colors text not null default '{}'
  check (length(advanced_colors) <= 2048);

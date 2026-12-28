-- =====================================================================
-- TDMD · Sauvegarde en ligne de la progression (retrouver ses persos sur un autre PC)
-- À coller une seule fois dans Supabase > SQL Editor > New query > Run.
-- Le script peut être relancé sans risque.
--
-- Chaque compte a UNE sauvegarde (tous ses persos), que lui seul peut lire et modifier.
-- Les admins de la guilde n'y ont pas accès : ils voient seulement le classement.
-- =====================================================================

create table if not exists public.saves (
  owner      uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  -- garde-fou : une sauvegarde ne dépasse pas 5 Mo
  constraint saves_size check (pg_column_size(data) < 5 * 1024 * 1024)
);

alter table public.saves enable row level security;

drop policy if exists "saves: lire la sienne" on public.saves;
create policy "saves: lire la sienne" on public.saves
  for select to authenticated using (owner = auth.uid());

drop policy if exists "saves: créer la sienne" on public.saves;
create policy "saves: créer la sienne" on public.saves
  for insert to authenticated with check (owner = auth.uid());

drop policy if exists "saves: modifier la sienne" on public.saves;
create policy "saves: modifier la sienne" on public.saves
  for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

revoke all on public.saves from anon, authenticated;
grant select, insert, update on public.saves to authenticated;

-- =====================================================================
-- TDMD · Mode guilde (Ad-Vitam-Aeternam)
-- À coller une seule fois dans Supabase > SQL Editor > New query > Run.
-- Le script peut être relancé sans risque (il remplace ce qui existe).
--
-- Principe de sécurité :
--  - chaque compte a un rôle : pending (en attente), member, admin, removed (retiré) ;
--  - le tout premier compte créé devient admin automatiquement (le chef de guilde) ;
--  - seuls member et admin peuvent lire le classement et la liste de la guilde ;
--  - seul un admin peut accepter, retirer ou réintégrer quelqu'un ;
--  - ces règles sont appliquées par la base elle-même (RLS), pas par l'appli.
-- =====================================================================

-- ---------- Tables ----------
create table if not exists public.members (
  id         uuid primary key references auth.users (id) on delete cascade,
  pseudo     text not null unique check (char_length(pseudo) between 2 and 24),
  role       text not null default 'pending' check (role in ('pending', 'member', 'admin', 'removed')),
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  -- Le fondateur (premier compte) ne peut être ni retiré ni rétrogradé par un autre admin.
  founder    boolean not null default false
);
alter table public.members add column if not exists founder boolean not null default false;
create unique index if not exists members_pseudo_lower_idx on public.members (lower(pseudo));

create table if not exists public.characters (
  id                uuid primary key,
  owner             uuid not null references public.members (id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 40),
  quests_done       int  not null default 0 check (quests_done >= 0),
  dofus_done        int[] not null default '{}',
  achievements_done int  not null default 0 check (achievements_done >= 0),
  updated_at        timestamptz not null default now()
);
create index if not exists characters_owner_idx on public.characters (owner);

alter table public.members    enable row level security;
alter table public.characters enable row level security;

-- ---------- Fonctions utilitaires (lisent le rôle de la personne connectée) ----------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.members where id = auth.uid()
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() in ('member', 'admin'), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

-- ---------- Inscription : crée la fiche membre (en attente, ou admin si c'est le premier) ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p text := nullif(trim(new.raw_user_meta_data ->> 'pseudo'), '');
begin
  -- Empêche deux inscriptions simultanées de devenir admin toutes les deux.
  lock table public.members in share row exclusive mode;
  insert into public.members (id, pseudo, role, founder)
  select
    new.id,
    left(coalesce(p, split_part(new.email, '@', 1)), 24),
    case when first then 'admin' else 'pending' end,
    first
  from (select not exists (select 1 from public.members) as first) f;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Règles d'accès (RLS) ----------
drop policy if exists "members: lire" on public.members;
create policy "members: lire" on public.members
  for select to authenticated
  using (id = auth.uid() or public.is_member());

drop policy if exists "characters: lire" on public.characters;
create policy "characters: lire" on public.characters
  for select to authenticated
  using (public.is_member());

drop policy if exists "characters: ajouter les siens" on public.characters;
create policy "characters: ajouter les siens" on public.characters
  for insert to authenticated
  with check (owner = auth.uid() and public.is_member());

drop policy if exists "characters: modifier les siens" on public.characters;
create policy "characters: modifier les siens" on public.characters
  for update to authenticated
  using (owner = auth.uid() and public.is_member())
  with check (owner = auth.uid() and public.is_member());

drop policy if exists "characters: supprimer" on public.characters;
create policy "characters: supprimer" on public.characters
  for delete to authenticated
  using ((owner = auth.uid() and public.is_member()) or public.is_admin());

-- Droits : rien pour les visiteurs non connectés, et pas d'écriture directe sur members
-- (le rôle ne change que par les fonctions ci-dessous, réservées à l'admin).
revoke all on public.members, public.characters from anon, authenticated;
grant select on public.members to authenticated;
grant select, insert, update, delete on public.characters to authenticated;

-- ---------- Actions (appelées par l'appli) ----------

-- Pseudo libre ? (avant l'inscription, donc accessible sans être connecté)
create or replace function public.pseudo_available(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.members where lower(pseudo) = lower(trim(p)))
$$;

-- Met à jour "dernière connexion".
create or replace function public.touch() returns void
language sql security definer set search_path = '' as $$
  update public.members set last_seen = now() where id = auth.uid()
$$;

-- Admin : change le rôle d'un compte (accepter, retirer, réintégrer, nommer admin).
create or replace function public.set_member_role(target uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé à l''admin de la guilde' using errcode = '42501';
  end if;
  if target = auth.uid() then
    raise exception 'Tu ne peux pas changer ton propre rôle' using errcode = '42501';
  end if;
  if exists (select 1 from public.members where id = target and founder) then
    raise exception 'Le fondateur de la guilde ne peut pas être modifié' using errcode = '42501';
  end if;
  if new_role not in ('pending', 'member', 'admin', 'removed') then
    raise exception 'Rôle inconnu : %', new_role;
  end if;
  update public.members set role = new_role where id = target;
  if not found then
    raise exception 'Compte introuvable';
  end if;
  -- Un joueur retiré disparaît du classement.
  if new_role = 'removed' then
    delete from public.characters where owner = target;
  end if;
end $$;

-- Admin : supprime définitivement un compte (connexion comprise).
create or replace function public.delete_member(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé à l''admin de la guilde' using errcode = '42501';
  end if;
  if target = auth.uid() then
    raise exception 'Tu ne peux pas supprimer ton propre compte' using errcode = '42501';
  end if;
  if exists (select 1 from public.members where id = target and founder) then
    raise exception 'Le fondateur de la guilde ne peut pas être modifié' using errcode = '42501';
  end if;
  delete from auth.users where id = target;
end $$;

revoke execute on function public.my_role(), public.is_member(), public.is_admin(), public.touch(),
  public.set_member_role(uuid, text), public.delete_member(uuid), public.pseudo_available(text) from public;
grant execute on function public.my_role(), public.is_member(), public.is_admin(), public.touch(),
  public.set_member_role(uuid, text), public.delete_member(uuid) to authenticated;
grant execute on function public.pseudo_available(text) to anon, authenticated;

-- Rang en jeu (ajouté ensuite, voir aussi rangs.sql)

alter table public.members add column if not exists guild_rank text
  check (guild_rank is null or char_length(guild_rank) between 1 and 30);

create or replace function public.set_guild_rank(target uuid, new_rank text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé à l''admin de la guilde' using errcode = '42501';
  end if;
  update public.members set guild_rank = nullif(btrim(new_rank), '') where id = target;
  if not found then
    raise exception 'Compte introuvable';
  end if;
end $$;

revoke all on function public.set_guild_rank(uuid, text) from public;
grant execute on function public.set_guild_rank(uuid, text) to authenticated;

-- Sauvegarde en ligne de la progression (ajoutée ensuite, voir aussi sauvegarde.sql)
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

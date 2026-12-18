-- TDMD : rang en jeu de chaque membre (ex. « Fumeurdebeuh »), choisi par l'admin.
-- À lancer une fois dans le SQL Editor de Supabase (on peut le relancer sans risque).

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

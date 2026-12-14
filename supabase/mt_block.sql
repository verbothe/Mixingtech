-- MixingTech: botão "Bloquear" na tela Acessos (só a conta administradora usa).
-- Rode no Supabase: SQL Editor -> New query -> cole tudo -> Run. (Precisa do mt_admin.sql antes.)
-- Bloquear = o próprio Supabase barra a conta (banned_until): ela não entra mais com o Google.

drop function if exists public.mt_access_list();
create function public.mt_access_list()
returns table (id uuid, name text, email text, provider text, created_at timestamptz, last_sign_in_at timestamptz, blocked boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.mt_is_admin() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
    select u.id,
           coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1))::text,
           u.email::text, coalesce(u.raw_app_meta_data->>'provider', '')::text, u.created_at, u.last_sign_in_at,
           coalesce(u.banned_until > now(), false)
    from auth.users u
    order by u.last_sign_in_at desc nulls last;
end $$;

create or replace function public.mt_set_blocked(target uuid, blocked boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.mt_is_admin() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'não dá para bloquear a própria conta'; end if;
  update auth.users set banned_until = case when blocked then 'infinity'::timestamptz else null end where id = target;
  if blocked then delete from auth.refresh_tokens where user_id = target::text; end if; -- derruba o acesso já aberto
end $$;

-- o app pergunta ao abrir: "esta conta foi bloqueada?" (o token antigo ainda vale até 1 h)
create or replace function public.mt_am_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select banned_until > now() from auth.users where id = auth.uid()), false);
$$;

revoke all on function public.mt_am_blocked() from public, anon;
grant execute on function public.mt_am_blocked() to authenticated;
revoke all on function public.mt_access_list() from public, anon;
revoke all on function public.mt_set_blocked(uuid, boolean) from public, anon;
grant execute on function public.mt_access_list() to authenticated;
grant execute on function public.mt_set_blocked(uuid, boolean) to authenticated;

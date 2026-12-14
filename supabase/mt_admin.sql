-- MixingTech: tela "Acessos" (quem entrou com o Google), só para a conta administradora.
-- Rode no Supabase: SQL Editor -> New query -> cole tudo -> troque SEU_EMAIL_AQUI -> Run.
-- Antes, entre no app com o Google pelo menos uma vez com essa conta.

create table if not exists public.mt_admin (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.mt_admin enable row level security; -- sem regras: ninguém lê pela internet, só as funções abaixo

create or replace function public.mt_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mt_admin where user_id = auth.uid());
$$;

create or replace function public.mt_access_list()
returns table (name text, email text, provider text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.mt_is_admin() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
    select coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1))::text,
           u.email::text, coalesce(u.raw_app_meta_data->>'provider', '')::text, u.created_at, u.last_sign_in_at
    from auth.users u
    order by u.last_sign_in_at desc nulls last;
end $$;

revoke all on function public.mt_is_admin() from public, anon;
revoke all on function public.mt_access_list() from public, anon;
grant execute on function public.mt_is_admin() to authenticated;
grant execute on function public.mt_access_list() to authenticated;

-- a sua conta vira administradora (troque pelo seu e-mail do Google):
insert into public.mt_admin (user_id)
select id from auth.users where email = 'SEU_EMAIL_AQUI'
on conflict do nothing;

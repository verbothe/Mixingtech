-- MixingTech: cópia das cenas e das mixes de cada operador (login com Google).
-- Rode uma vez no Supabase: SQL Editor -> New query -> cole tudo -> Run.
create table if not exists public.mt_backup (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.mt_backup enable row level security;

-- cada conta só enxerga e grava a própria linha
drop policy if exists "dono le" on public.mt_backup;
drop policy if exists "dono cria" on public.mt_backup;
drop policy if exists "dono altera" on public.mt_backup;
drop policy if exists "dono apaga" on public.mt_backup;
create policy "dono le"     on public.mt_backup for select to authenticated using ((select auth.uid()) = user_id);
create policy "dono cria"   on public.mt_backup for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dono altera" on public.mt_backup for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dono apaga"  on public.mt_backup for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.mt_backup to authenticated;

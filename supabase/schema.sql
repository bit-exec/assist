-- V.Y.O.M. Second Brain — Real-Time Cross-Device Sync Schema (Hardened RLS)

create table if not exists public.vyom_notes (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.vyom_resources (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.vyom_tasks (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.vyom_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at bigint not null
);

create index if not exists vyom_notes_user_updated_idx on public.vyom_notes (user_id, updated_at desc);
create index if not exists vyom_resources_user_updated_idx on public.vyom_resources (user_id, updated_at desc);
create index if not exists vyom_tasks_user_updated_idx on public.vyom_tasks (user_id, updated_at desc);

alter table public.vyom_notes enable row level security;
alter table public.vyom_resources enable row level security;
alter table public.vyom_tasks enable row level security;
alter table public.vyom_memory enable row level security;

revoke all on public.vyom_notes, public.vyom_resources, public.vyom_tasks, public.vyom_memory from anon;
grant select, insert, update, delete on public.vyom_notes, public.vyom_resources, public.vyom_tasks, public.vyom_memory to authenticated;

create policy "vyom_notes_select" on public.vyom_notes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "vyom_notes_insert" on public.vyom_notes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "vyom_notes_update" on public.vyom_notes
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "vyom_notes_delete" on public.vyom_notes
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "vyom_resources_select" on public.vyom_resources
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "vyom_resources_insert" on public.vyom_resources
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "vyom_resources_update" on public.vyom_resources
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "vyom_resources_delete" on public.vyom_resources
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "vyom_tasks_select" on public.vyom_tasks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "vyom_tasks_insert" on public.vyom_tasks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "vyom_tasks_update" on public.vyom_tasks
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "vyom_tasks_delete" on public.vyom_tasks
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "vyom_memory_select" on public.vyom_memory
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "vyom_memory_insert" on public.vyom_memory
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "vyom_memory_update" on public.vyom_memory
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "vyom_memory_delete" on public.vyom_memory
  for delete to authenticated using ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.vyom_notes;
alter publication supabase_realtime add table public.vyom_resources;
alter publication supabase_realtime add table public.vyom_tasks;
alter publication supabase_realtime add table public.vyom_memory;

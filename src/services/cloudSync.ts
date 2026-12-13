import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { db, saveSettings } from '../db/database';
import type { AppSettings, Note, Resource, TaskItem, UserMemory } from '../types/brain';

export const SUPABASE_SCHEMA_SQL = `-- V.Y.O.M. Second Brain — Real-Time Cross-Device Sync Schema (Hardened RLS)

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
alter publication supabase_realtime add table public.vyom_memory;`;

let cachedClient: SupabaseClient | null = null;
let cachedKeySignature = '';

export function getSupabaseClient(
  url: string,
  anonKey: string
): SupabaseClient | null {
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) return null;

  const sig = `${cleanUrl}::${cleanKey}`;
  if (cachedClient && cachedKeySignature === sig) {
    return cachedClient;
  }

  cachedClient = createClient(cleanUrl, cleanKey);
  cachedKeySignature = sig;
  return cachedClient;
}

export async function getCloudSession(
  url: string,
  anonKey: string
): Promise<Session | null> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session;
}

export async function signInWithEmail(
  url: string,
  anonKey: string,
  email: string,
  password: string
): Promise<{ ok: boolean; message: string; session: Session | null }> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) {
    return { ok: false, message: 'Enter Supabase URL and Anon Key first.', session: null };
  }
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    return { ok: false, message: error.message, session: null };
  }
  return { ok: true, message: 'Signed in & connected.', session: data.session };
}

export async function signUpWithEmail(
  url: string,
  anonKey: string,
  email: string,
  password: string
): Promise<{ ok: boolean; message: string; session: Session | null }> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) {
    return { ok: false, message: 'Enter Supabase URL and Anon Key first.', session: null };
  }
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) {
    return { ok: false, message: error.message, session: null };
  }
  return {
    ok: true,
    message: data.session
      ? 'Account created & signed in.'
      : 'Check your email to confirm your account, then sign in.',
    session: data.session,
  };
}

export async function signOutCloud(url: string, anonKey: string): Promise<void> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) return;
  await client.auth.signOut();
}

interface RemoteRow<T> {
  id: string;
  user_id: string;
  payload: T;
  updated_at: number;
  deleted: boolean;
}

async function mergeTable<T extends { id: string; updatedAt: number }>(
  client: SupabaseClient,
  tableName: string,
  userId: string,
  localItems: T[],
  putLocal: (items: T[]) => Promise<unknown>
): Promise<{ pushed: number; pulled: number }> {
  const { data, error } = await client
    .from(tableName)
    .select('id, user_id, payload, updated_at, deleted')
    .eq('user_id', userId);

  if (error) {
    throw new Error(`${tableName}: ${error.message}`);
  }

  const remoteRows = (data ?? []) as RemoteRow<T>[];
  const remoteMap = new Map(remoteRows.map((r) => [r.id, r]));
  const localMap = new Map(localItems.map((l) => [l.id, l]));

  const toPush: RemoteRow<T>[] = [];
  const toPull: T[] = [];

  for (const local of localItems) {
    const remote = remoteMap.get(local.id);
    if (!remote || local.updatedAt > remote.updated_at) {
      toPush.push({
        id: local.id,
        user_id: userId,
        payload: local,
        updated_at: local.updatedAt,
        deleted: false,
      });
    }
  }

  for (const remote of remoteRows) {
    if (remote.deleted) continue;
    const local = localMap.get(remote.id);
    if (!local || remote.updated_at > local.updatedAt) {
      toPull.push(remote.payload);
    }
  }

  if (toPush.length > 0) {
    const { error: upsertErr } = await client
      .from(tableName)
      .upsert(toPush, { onConflict: 'user_id,id' });
    if (upsertErr) throw new Error(`${tableName}: ${upsertErr.message}`);
  }

  if (toPull.length > 0) {
    await putLocal(toPull);
  }

  return { pushed: toPush.length, pulled: toPull.length };
}

export async function syncNow(
  settings: AppSettings
): Promise<{ pushed: number; pulled: number }> {
  const client = getSupabaseClient(settings.supabaseUrl, settings.supabaseAnonKey);
  if (!client) throw new Error('Supabase credentials are not configured.');

  const { data } = await client.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) throw new Error('Sign in to your sync account first.');

  const [notes, resources, tasks] = await Promise.all([
    db.notes.toArray(),
    db.resources.toArray(),
    db.tasks.toArray(),
  ]);

  const [nRes, rRes, tRes] = await Promise.all([
    mergeTable<Note>(client, 'vyom_notes', userId, notes, (items) =>
      db.notes.bulkPut(items)
    ),
    mergeTable<Resource>(client, 'vyom_resources', userId, resources, (items) =>
      db.resources.bulkPut(items)
    ),
    mergeTable<TaskItem>(client, 'vyom_tasks', userId, tasks, (items) =>
      db.tasks.bulkPut(items)
    ),
  ]);

  // Sync Personal Memory
  const { data: memData } = await client
    .from('vyom_memory')
    .select('payload, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  const remoteMem = memData as { payload: UserMemory; updated_at: number } | null;
  if (!remoteMem || settings.memory.updatedAt > remoteMem.updated_at) {
    await client.from('vyom_memory').upsert({
      user_id: userId,
      payload: settings.memory,
      updated_at: settings.memory.updatedAt,
    });
  } else if (remoteMem.updated_at > settings.memory.updatedAt) {
    await saveSettings({ ...settings, memory: remoteMem.payload });
  }

  return {
    pushed: nRes.pushed + rRes.pushed + tRes.pushed,
    pulled: nRes.pulled + rRes.pulled + tRes.pulled,
  };
}

export function subscribeToRealtime(
  settings: AppSettings,
  onRemoteChange: () => void
): () => void {
  const client = getSupabaseClient(settings.supabaseUrl, settings.supabaseAnonKey);
  if (!client) return () => undefined;

  const channel = client
    .channel('vyom-cloud-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'vyom_notes' },
      onRemoteChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'vyom_resources' },
      onRemoteChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'vyom_tasks' },
      onRemoteChange
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
  };
}

-- Flavor Quest core schema: profiles, progress, dish_logs, submissions, restaurants + storage
create schema if not exists private;

-- Admin check (app_metadata is server-controlled, safe for authz)
create or replace function private.is_admin() returns boolean
language sql stable security invoker set search_path = ''
as $$ select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false) $$;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

-- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  avatar text,
  avatar_url text,
  path text check (path in ('sweet','sour','salty','bitter','umami')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles select own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles insert own" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles update own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- progress (one row per user, mirrors the localStorage save)
create table public.progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  save jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.progress enable row level security;
create policy "progress select own" on public.progress for select to authenticated using ((select auth.uid()) = user_id);
create policy "progress insert own" on public.progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "progress update own" on public.progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- dish_logs
create table public.dish_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  restaurant_id text,
  restaurant_name text,
  town text,
  dish text not null check (char_length(dish) <= 120),
  flavors text[] not null default '{}',
  textures text[] not null default '{}',
  photo_url text,
  receipt_url text,
  verified boolean not null default false,
  eaten_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);
create index dish_logs_restaurant_idx on public.dish_logs (restaurant_id);
alter table public.dish_logs enable row level security;
create policy "dish_logs select own" on public.dish_logs for select to authenticated using ((select auth.uid()) = user_id or (select private.is_admin()));
create policy "dish_logs insert own" on public.dish_logs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dish_logs update own" on public.dish_logs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dish_logs delete own" on public.dish_logs for delete to authenticated using ((select auth.uid()) = user_id);

-- submissions (player restaurant/dish suggestions)
create table public.submissions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  player_name text,
  restaurant jsonb not null,
  dish jsonb not null,
  is_new_spot boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index submissions_user_idx on public.submissions (user_id);
create index submissions_pending_idx on public.submissions (created_at) where status = 'pending';
alter table public.submissions enable row level security;
create policy "submissions select own or admin" on public.submissions for select to authenticated using ((select auth.uid()) = user_id or (select private.is_admin()));
create policy "submissions insert own pending" on public.submissions for insert to authenticated with check ((select auth.uid()) = user_id and status = 'pending');
create policy "submissions admin update" on public.submissions for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- restaurants (public read; admin write)
create table public.restaurants (
  id text primary key,
  name text not null,
  town text,
  village text,
  participating boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.restaurants enable row level security;
create policy "restaurants public read" on public.restaurants for select to anon, authenticated using (true);
create policy "restaurants admin insert" on public.restaurants for insert to authenticated with check ((select private.is_admin()));
create policy "restaurants admin update" on public.restaurants for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Data API grants
grant select on public.restaurants to anon;
grant select, insert, update on public.profiles, public.progress to authenticated;
grant select, insert, update, delete on public.dish_logs to authenticated;
grant select, insert, update on public.submissions to authenticated;
grant select, insert, update on public.restaurants to authenticated;

-- Profile on signup (definer function lives in private schema, not exposed)
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id,
          left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 40),
          new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  insert into public.progress (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- Storage: private buckets, files under <user_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('food-photos', 'food-photos', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('receipts',    'receipts',    false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('avatars',     'avatars',     false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "fq own files select" on storage.objects for select to authenticated
  using (bucket_id in ('food-photos','receipts','avatars') and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));
create policy "fq own files insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('food-photos','receipts','avatars') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fq own files update" on storage.objects for update to authenticated
  using (bucket_id in ('food-photos','receipts','avatars') and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('food-photos','receipts','avatars') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fq own files delete" on storage.objects for delete to authenticated
  using (bucket_id in ('food-photos','receipts','avatars') and (storage.foldername(name))[1] = (select auth.uid())::text);

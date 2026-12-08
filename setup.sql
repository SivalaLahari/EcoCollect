-- =====================================================================
-- EcoCollect database setup. Run ONCE: Supabase dashboard > SQL Editor > New query > paste > Run.
-- =====================================================================

-- 1) PROFILES: one row per user. Passwords are NOT here (Supabase Auth keeps them, hashed, in a private area).
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  phone text,
  role text not null default 'customer' check (role in ('customer','collector','admin')),
  created_at timestamptz not null default now()
);

-- 2) PICKUP REQUESTS
create table public.pickup_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  customer_name text not null,
  plastic_type text not null check (plastic_type in ('PET bottles','HDPE containers','Plastic packaging','Mixed recyclable plastic')),
  estimated_kg numeric(8,2) not null check (estimated_kg > 0),
  pickup_address text not null,
  pickup_date date not null,
  actual_kg numeric(8,2) check (actual_kg > 0),
  reward_amount numeric(10,2),
  collector_id uuid references public.profiles(id) on delete set null,
  status text not null default 'Pending' check (status in ('Pending','Accepted','Collected')),
  created_at timestamptz not null default now()
);

-- 3) Helper: reads the CURRENT user's role from the database (never from the browser).
create or replace function public.current_user_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;
revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

-- 4) When someone signs up, create their profile automatically. The role is ALWAYS 'customer'.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone, role)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'phone', 'customer');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5) Reward is calculated by the DATABASE using sample rates (rupees per kg), so the browser cannot fake it.
create or replace function public.set_reward() returns trigger language plpgsql as $$
begin
  if new.actual_kg is null then new.reward_amount := null;
  else new.reward_amount := round(new.actual_kg * case new.plastic_type
    when 'PET bottles' then 12 when 'HDPE containers' then 15 when 'Plastic packaging' then 6 else 5 end, 2);
  end if;
  return new;
end $$;
create trigger pickup_reward before insert or update on public.pickup_requests
  for each row execute function public.set_reward();

-- 6) ROW LEVEL SECURITY
alter table public.profiles enable row level security;
alter table public.pickup_requests enable row level security;

-- Limit which columns can be changed at all
revoke all on public.profiles, public.pickup_requests from anon;
revoke update on public.profiles from authenticated;
grant update (role) on public.profiles to authenticated;                 -- only admins pass the policy below
revoke update on public.pickup_requests from authenticated;
grant update (status, collector_id, actual_kg) on public.pickup_requests to authenticated;

-- profiles
create policy "read own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "admin reads all profiles" on public.profiles for select to authenticated using (public.current_user_role() = 'admin');
create policy "admin changes roles" on public.profiles for update to authenticated
  using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');

-- pickup_requests
create policy "read requests" on public.pickup_requests for select to authenticated using (
  customer_id = auth.uid()
  or public.current_user_role() = 'admin'
  or (public.current_user_role() = 'collector' and (status = 'Pending' or collector_id = auth.uid()))
);
create policy "customers create own requests" on public.pickup_requests for insert to authenticated with check (
  public.current_user_role() = 'customer' and customer_id = auth.uid()
  and status = 'Pending' and collector_id is null and actual_kg is null
);
create policy "collectors update workflow" on public.pickup_requests for update to authenticated
  using (public.current_user_role() = 'collector' and (status = 'Pending' or collector_id = auth.uid()))
  with check (public.current_user_role() = 'collector' and collector_id = auth.uid());
create policy "admin updates requests" on public.pickup_requests for update to authenticated
  using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');

-- 7) FIRST ADMIN (run AFTER you have registered that account on the website; put YOUR email):
-- update public.profiles set role = 'admin' where email = 'your-email@example.com';

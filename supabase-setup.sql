-- ============================================================
-- Study Abroad Lead CRM — Supabase Database Setup
-- Copy & Paste this entire file into Supabase > SQL Editor > Run
-- ============================================================

-- 1. User Profiles & Roles (First user automatically becomes Admin)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'staff' check (role in ('admin', 'staff')),
  created_at timestamptz default now()
);

-- 2. Leads Table (JSONB for flexibility + assignee column for Role Security)
create table if not exists public.leads (
  id text primary key,
  assignee text not null default '',
  data jsonb not null,
  updated_by text,
  updated_at timestamptz default now()
);

-- 3. Shared App Settings (WhatsApp Templates, Tags, Off-day)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);

-- Helper functions for Row Level Security (RLS)
create or replace function public.is_admin()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.my_name()
returns text language sql security definer stable as $$
  select coalesce(full_name, '') from public.profiles where id = auth.uid();
$$;

create or replace function public.my_email()
returns text language sql security definer stable as $$
  select coalesce(email, '') from public.profiles where id = auth.uid();
$$;

-- Auto-create profile on signup (1st user = admin, others = staff)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
declare
  user_count int;
  assigned_role text;
begin
  select count(*) into user_count from public.profiles;
  if user_count = 0 then
    assigned_role := 'admin';
  else
    assigned_role := 'staff';
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    assigned_role
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.app_settings enable row level security;

-- Profiles Policies
drop policy if exists "Read own or admin all profiles" on public.profiles;
create policy "Read own or admin all profiles" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "Admin update profiles" on public.profiles;
create policy "Admin update profiles" on public.profiles
  for update using (public.is_admin());

-- Leads Policies
-- Admin sees & edits ALL leads. Staff ONLY sees & edits leads assigned to their Name or Email.
drop policy if exists "Leads select policy" on public.leads;
create policy "Leads select policy" on public.leads
  for select using (
    public.is_admin()
    or lower(trim(assignee)) = lower(trim(public.my_name()))
    or lower(trim(assignee)) = lower(trim(public.my_email()))
  );

drop policy if exists "Leads insert policy" on public.leads;
create policy "Leads insert policy" on public.leads
  for insert with check (
    public.is_admin()
    or lower(trim(assignee)) = lower(trim(public.my_name()))
    or lower(trim(assignee)) = lower(trim(public.my_email()))
  );

drop policy if exists "Leads update policy" on public.leads;
create policy "Leads update policy" on public.leads
  for update using (
    public.is_admin()
    or lower(trim(assignee)) = lower(trim(public.my_name()))
    or lower(trim(assignee)) = lower(trim(public.my_email()))
  );

-- Only Admin can delete leads
drop policy if exists "Leads delete policy" on public.leads;
create policy "Leads delete policy" on public.leads
  for delete using (public.is_admin());

-- App Settings Policies
drop policy if exists "Settings read" on public.app_settings;
create policy "Settings read" on public.app_settings
  for select using (auth.uid() is not null);

drop policy if exists "Settings write" on public.app_settings;
create policy "Settings write" on public.app_settings
  for all using (public.is_admin());

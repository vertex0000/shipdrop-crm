-- ShipDrop Leads: Supabase setup (run once in SQL Editor > New query > Run)
-- Tables: leads, activities, app_settings. Only signed-in team members can read or write.

create table if not exists public.leads (
  id text primary key,
  date_added date default current_date,
  business text not null,
  contact text, phone text, city text, state text,
  business_type text, product text, orders numeric, source text,
  call_status text default 'Not called', interest text, stage text default 'New',
  quote numeric, seller_value numeric, last_call date, next_followup date,
  calls integer default 0, lost_reason text, notes text, live_date date,
  segment text, priority text, biz_status text, area text, address text,
  alt_phone text, whatsapp text, email text, website text, instagram text, fbli text,
  justdial text, indiamart text, maps text, rating text, size text, decision text,
  first_source text, last_contact date, last_platform text, has_website text, courier text,
  score numeric,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  date date default current_date,
  lead_id text references public.leads(id) on delete cascade,
  platform text not null,
  direction text default 'Outgoing',
  info text, result text, next_action text, next_date date,
  created_at timestamptz default now()
);

create table if not exists public.app_settings (
  key text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

create index if not exists leads_stage_idx on public.leads (stage);
create index if not exists leads_next_idx on public.leads (next_followup);
create index if not exists acts_lead_idx on public.activities (lead_id);
create index if not exists acts_date_idx on public.activities (date);

alter table public.leads enable row level security;
alter table public.activities enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "team all leads" on public.leads;
create policy "team all leads" on public.leads for all to authenticated using (true) with check (true);
drop policy if exists "team all activities" on public.activities;
create policy "team all activities" on public.activities for all to authenticated using (true) with check (true);
drop policy if exists "team all settings" on public.app_settings;
create policy "team all settings" on public.app_settings for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.leads, public.activities, public.app_settings to authenticated;
revoke all on public.leads, public.activities, public.app_settings from anon;

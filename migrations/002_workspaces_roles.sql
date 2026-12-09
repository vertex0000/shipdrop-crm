-- ShipDrop CRM: workspaces, roles, self sign-up, lead assignment, earnings, import batches, platform links.
-- Safe to run once on top of setup.sql. Uses RLS for every rule; the browser only ever holds the publishable key.

-- ============ 1. Tables ============
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  name text,
  business text,
  phone text,
  is_admin boolean not null default false,
  current_org uuid,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid references auth.users on delete set null,
  is_main boolean not null default false,
  status text not null default 'active' check (status in ('active','suspended')),
  plan text not null default 'free',
  features jsonb not null default '{"leads":true,"followups":true,"analytics":true,"export":true,"import":true,"team":true,"earnings":false}'::jsonb,
  max_users int,
  max_leads int,
  invite_token text not null default replace(gen_random_uuid()::text,'-',''),
  created_at timestamptz not null default now()
);
create unique index if not exists organizations_one_main on public.organizations (is_main) where is_main;
create unique index if not exists organizations_invite_token on public.organizations (invite_token);

create table if not exists public.members (
  org_id uuid not null references public.organizations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner','manager','employee')),
  perms jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists members_user on public.members (user_id);

create table if not exists public.org_settings (
  org_id uuid primary key references public.organizations on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  user_id uuid references auth.users on delete set null default auth.uid(),
  file_name text,
  added int not null default 0,
  updated int not null default 0,
  skipped int not null default 0,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);

create table if not exists public.audit_log (
  id bigserial primary key,
  org_id uuid references public.organizations on delete cascade,
  user_id uuid references auth.users on delete set null default auth.uid(),
  action text not null,
  target text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_org on public.audit_log (org_id, created_at desc);

create table if not exists public.commission_clients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  lead_id text references public.leads on delete set null,
  name text not null,
  seller_id text,
  joined_on date,
  pct numeric not null default 0,
  status text not null default 'Active',
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.commission_months (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  client_id uuid not null references public.commission_clients on delete cascade,
  month date not null,
  orders int,
  shipping numeric not null default 0,
  gateway numeric not null default 0,
  other numeric not null default 0,
  pct numeric not null default 0,
  total numeric generated always as (shipping + gateway + other) stored,
  commission numeric generated always as (round((shipping + gateway + other) * pct / 100, 2)) stored,
  notes text,
  updated_at timestamptz not null default now(),
  unique (client_id, month)
);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  paid_on date not null,
  amount numeric not null,
  reference text,
  period text,
  notes text,
  created_at timestamptz not null default now()
);

-- leads + activities: new columns
alter table public.leads
  add column if not exists org_id uuid references public.organizations on delete cascade,
  add column if not exists assigned_to uuid references auth.users on delete set null,
  add column if not exists created_by uuid references auth.users on delete set null default auth.uid(),
  add column if not exists import_batch uuid references public.import_batches on delete set null,
  add column if not exists facebook text,
  add column if not exists linkedin text,
  add column if not exists marketplace text,
  add column if not exists youtube text,
  add column if not exists tradeindia text,
  add column if not exists other_links text;
create index if not exists leads_org on public.leads (org_id);
create index if not exists leads_assigned on public.leads (assigned_to);
create index if not exists leads_batch on public.leads (import_batch);

alter table public.activities
  add column if not exists org_id uuid references public.organizations on delete cascade,
  add column if not exists user_id uuid references auth.users on delete set null default auth.uid();
create index if not exists activities_org on public.activities (org_id);

create sequence if not exists public.lead_seq;
select setval('public.lead_seq', greatest(1, coalesce((select max(substring(id from 2)::bigint) from public.leads where id ~ '^L[0-9]+$'), 0)));

-- ============ 2. Helper functions (used by RLS) ============
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.org_role(o uuid) returns text
language sql stable security definer set search_path = public as $$
  select m.role from public.members m join public.organizations g on g.id = m.org_id
  where m.org_id = o and m.user_id = auth.uid() and m.status = 'active' and g.status = 'active'
$$;

create or replace function public.org_perm(o uuid, p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when m.role in ('owner','manager') then true
                else coalesce((m.perms ->> p)::boolean, false) end
    from public.members m join public.organizations g on g.id = m.org_id
    where m.org_id = o and m.user_id = auth.uid() and m.status = 'active' and g.status = 'active'
  ), false)
$$;

create or replace function public.org_feature(o uuid, f text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (features ->> f)::boolean from public.organizations where id = o), false)
$$;

create or replace function public.shares_org(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members a join public.members b on a.org_id = b.org_id
                 where a.user_id = auth.uid() and a.status = 'active' and b.user_id = u)
$$;

create or replace function public.can_see_lead(lid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.leads l where l.id = lid and (
      public.is_admin() or public.org_perm(l.org_id, 'see_all')
      or (public.org_role(l.org_id) is not null and (l.assigned_to = auth.uid() or l.created_by = auth.uid()))))
$$;

-- ============ 3. Triggers ============
-- New account: profile + own workspace (or join a team through an invite link token).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := left(nullif(trim(meta ->> 'name'), ''), 120);
  v_biz text := left(nullif(trim(meta ->> 'business'), ''), 120);
  v_phone text := left(nullif(trim(meta ->> 'phone'), ''), 20);
  v_token text := left(nullif(trim(meta ->> 'invite'), ''), 64);
  v_org uuid;
begin
  insert into public.profiles (id, email, name, business, phone)
  values (new.id, new.email, v_name, v_biz, v_phone)
  on conflict (id) do nothing;

  if v_token is not null then
    select id into v_org from public.organizations
    where invite_token = v_token and status = 'active'
      and (max_users is null or (select count(*) from public.members where org_id = organizations.id) < max_users);
  end if;

  if v_org is not null then
    insert into public.members (org_id, user_id, role) values (v_org, new.id, 'employee') on conflict do nothing;
  else
    insert into public.organizations (name, owner_id)
    values (coalesce(v_biz, v_name, split_part(new.email, '@', 1)), new.id)
    returning id into v_org;
    insert into public.members (org_id, user_id, role) values (v_org, new.id, 'owner');
    insert into public.org_settings (org_id, data)
    values (v_org, jsonb_build_object('brand', coalesce(v_biz, 'My CRM'), 'name', coalesce(v_name, split_part(new.email, '@', 1))));
  end if;

  update public.profiles set current_org = v_org where id = new.id;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lead id, workspace, limits and auto-assign on insert.
create or replace function public.leads_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n bigint;
  cfg jsonb;
  r jsonb;
  users jsonb;
  idx int;
  pick uuid;
  lim int;
begin
  if new.id is null or new.id = '' or exists (select 1 from public.leads where id = new.id) then
    loop
      n := nextval('public.lead_seq');
      new.id := 'L' || case when n < 10000 then lpad(n::text, 4, '0') else n::text end;
      exit when not exists (select 1 from public.leads where id = new.id);
    end loop;
  end if;

  if new.org_id is null then
    if auth.uid() is null then
      select id into new.org_id from public.organizations where is_main;
    else
      select current_org into new.org_id from public.profiles where id = auth.uid();
    end if;
  end if;

  select max_leads into lim from public.organizations where id = new.org_id;
  if lim is not null and (select count(*) from public.leads where org_id = new.org_id) >= lim then
    raise exception 'Lead limit reached for this workspace (%). Contact the admin.', lim;
  end if;

  if new.assigned_to is null then
    select data -> 'autoAssign' into cfg from public.org_settings where org_id = new.org_id;
    if cfg is not null and coalesce((cfg ->> 'on')::boolean, false) then
      for r in select * from jsonb_array_elements(coalesce(cfg -> 'rules', '[]'::jsonb)) loop
        if lower(coalesce(case r ->> 'field'
              when 'state' then new.state when 'city' then new.city
              when 'source' then new.source when 'type' then new.business_type end, '')) = lower(coalesce(r ->> 'value', '#'))
          and exists (select 1 from public.members where org_id = new.org_id and user_id = (r ->> 'user')::uuid and status = 'active') then
          new.assigned_to := (r ->> 'user')::uuid;
          exit;
        end if;
      end loop;
      if new.assigned_to is null then
        select coalesce(jsonb_agg(u), '[]'::jsonb) into users
        from jsonb_array_elements_text(coalesce(cfg -> 'users', '[]'::jsonb)) u
        where exists (select 1 from public.members where org_id = new.org_id and user_id = u::uuid and status = 'active');
        if jsonb_array_length(users) > 0 then
          idx := coalesce((cfg ->> 'next')::int, 0) % jsonb_array_length(users);
          pick := (users ->> idx)::uuid;
          new.assigned_to := pick;
          update public.org_settings
            set data = jsonb_set(data, '{autoAssign,next}', to_jsonb(idx + 1))
            where org_id = new.org_id;
        end if;
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists leads_before_insert on public.leads;
create trigger leads_before_insert before insert on public.leads
  for each row execute function public.leads_before_insert();

-- Guard: only admins move leads between workspaces; only people with can_assign change the assignee.
create or replace function public.leads_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.org_id is distinct from old.org_id and not public.is_admin() then
    raise exception 'Leads cannot be moved to another workspace';
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    if not (public.is_admin() or public.org_perm(old.org_id, 'can_assign')) then
      raise exception 'You do not have permission to assign leads';
    end if;
    insert into public.audit_log (org_id, action, target, detail)
    values (old.org_id, 'assign', old.id, jsonb_build_object('from', old.assigned_to, 'to', new.assigned_to));
  end if;
  return new;
end $$;

drop trigger if exists leads_before_update on public.leads;
create trigger leads_before_update before update on public.leads
  for each row execute function public.leads_before_update();

create or replace function public.leads_after_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (org_id, action, target, detail)
  values (old.org_id, 'delete_lead', old.id, jsonb_build_object('business', old.business, 'phone', old.phone));
  return old;
end $$;

drop trigger if exists leads_after_delete on public.leads;
create trigger leads_after_delete after delete on public.leads
  for each row execute function public.leads_after_delete();

create or replace function public.activities_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select org_id into new.org_id from public.leads where id = new.lead_id;
  return new;
end $$;

drop trigger if exists activities_before_insert on public.activities;
create trigger activities_before_insert before insert on public.activities
  for each row execute function public.activities_before_insert();

-- ============ 4. RPCs ============
create or replace function public.join_org(token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  select id into v_org from public.organizations where invite_token = token and status = 'active';
  if v_org is null then raise exception 'This invite link is not valid any more'; end if;
  if not exists (select 1 from public.members where org_id = v_org and user_id = auth.uid()) then
    if (select max_users from public.organizations where id = v_org) is not null
       and (select count(*) from public.members where org_id = v_org) >= (select max_users from public.organizations where id = v_org) then
      raise exception 'This team is full. Ask the owner to contact the admin.';
    end if;
    insert into public.members (org_id, user_id, role) values (v_org, auth.uid(), 'employee');
  end if;
  update public.profiles set current_org = v_org where id = auth.uid();
  return v_org;
end $$;

create or replace function public.regenerate_invite(o uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text, '-', '');
begin
  if not (public.is_admin() or public.org_role(o) = 'owner') then raise exception 'Only the owner can do this'; end if;
  update public.organizations set invite_token = t where id = o;
  return t;
end $$;

create or replace function public.rename_org(o uuid, new_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.org_role(o) = 'owner') then raise exception 'Only the owner can do this'; end if;
  update public.organizations set name = left(trim(new_name), 120) where id = o and trim(new_name) <> '';
end $$;

create or replace function public.leave_org(o uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.org_role(o) = 'owner' then raise exception 'The owner cannot leave the workspace'; end if;
  delete from public.members where org_id = o and user_id = auth.uid();
end $$;

create or replace function public.undo_import(b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_at timestamptz; v_undone timestamptz; n int;
begin
  select org_id, created_at, undone_at into v_org, v_at, v_undone from public.import_batches where id = b;
  if v_org is null then raise exception 'Import not found'; end if;
  if not (public.is_admin() or public.org_perm(v_org, 'can_import')) then raise exception 'No permission'; end if;
  if v_undone is not null then raise exception 'This import was already undone'; end if;
  if v_at < now() - interval '24 hours' then raise exception 'Imports can be undone only within 24 hours'; end if;
  delete from public.leads where import_batch = b and org_id = v_org;
  get diagnostics n = row_count;
  update public.import_batches set undone_at = now() where id = b;
  insert into public.audit_log (org_id, action, target, detail) values (v_org, 'undo_import', b::text, jsonb_build_object('deleted', n));
  return n;
end $$;

create or replace function public.log_event(o uuid, act text, tgt text, info jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.org_role(o) is not null) then return; end if;
  insert into public.audit_log (org_id, action, target, detail) values (o, left(act, 40), left(tgt, 200), info);
end $$;

-- Admin: everyone who joined, with their workspace and usage.
create or replace function public.admin_users()
returns table (user_id uuid, email text, name text, business text, phone text, joined timestamptz,
               verified timestamptz, last_login timestamptz, last_seen timestamptz,
               org_id uuid, org_name text, role text, org_status text, leads bigint, team bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
  select u.id, u.email::text, p.name, p.business, p.phone, u.created_at, u.email_confirmed_at, u.last_sign_in_at, p.last_seen,
         g.id, g.name, m.role, g.status,
         (select count(*) from public.leads l where l.org_id = g.id),
         (select count(*) from public.members x where x.org_id = g.id)
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.members m on m.user_id = u.id
  left join public.organizations g on g.id = m.org_id
  order by u.created_at desc;
end $$;

create or replace function public.admin_orgs()
returns table (id uuid, name text, owner_email text, status text, plan text, features jsonb, max_users int, max_leads int,
               created_at timestamptz, leads bigint, leads_7d bigint, team bigint, last_active timestamptz, is_main boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
  select g.id, g.name, (select au.email::text from auth.users au where au.id = g.owner_id), g.status, g.plan, g.features, g.max_users, g.max_leads, g.created_at,
         (select count(*) from public.leads l where l.org_id = g.id),
         (select count(*) from public.leads l where l.org_id = g.id and l.created_at > now() - interval '7 days'),
         (select count(*) from public.members x where x.org_id = g.id),
         (select max(p.last_seen) from public.profiles p join public.members x on x.user_id = p.id where x.org_id = g.id),
         g.is_main
  from public.organizations g
  order by g.created_at desc;
end $$;

-- ============ 5. RLS ============
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.members enable row level security;
alter table public.org_settings enable row level security;
alter table public.import_batches enable row level security;
alter table public.audit_log enable row level security;
alter table public.commission_clients enable row level security;
alter table public.commission_months enable row level security;
alter table public.payouts enable row level security;

drop policy if exists "team all leads" on public.leads;
drop policy if exists "team all activities" on public.activities;
drop policy if exists "team all settings" on public.app_settings;

create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin() or public.shares_org(id));
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "orgs read" on public.organizations for select to authenticated
  using (public.is_admin() or public.org_role(id) is not null or exists (select 1 from public.members m where m.org_id = id and m.user_id = auth.uid()));
create policy "orgs admin update" on public.organizations for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "members read" on public.members for select to authenticated
  using (public.is_admin() or user_id = auth.uid() or public.org_role(org_id) is not null);
create policy "members owner update" on public.members for update to authenticated
  using (public.is_admin() or (public.org_role(org_id) = 'owner' and user_id <> auth.uid()))
  with check (public.is_admin() or (public.org_role(org_id) = 'owner' and role in ('manager','employee')));
create policy "members owner delete" on public.members for delete to authenticated
  using (public.is_admin() or (public.org_role(org_id) = 'owner' and user_id <> auth.uid()));

create policy "settings read" on public.org_settings for select to authenticated
  using (public.is_admin() or public.org_role(org_id) is not null);
create policy "settings write" on public.org_settings for insert to authenticated
  with check (public.is_admin() or public.org_role(org_id) in ('owner','manager'));
create policy "settings update" on public.org_settings for update to authenticated
  using (public.is_admin() or public.org_role(org_id) in ('owner','manager'))
  with check (public.is_admin() or public.org_role(org_id) in ('owner','manager'));

create policy "leads read" on public.leads for select to authenticated
  using (public.is_admin() or public.org_perm(org_id, 'see_all')
         or (public.org_role(org_id) is not null and (assigned_to = auth.uid() or created_by = auth.uid())));
create policy "leads insert" on public.leads for insert to authenticated
  with check (public.is_admin() or public.org_role(org_id) is not null);
create policy "leads update" on public.leads for update to authenticated
  using (public.is_admin() or public.org_perm(org_id, 'see_all')
         or (public.org_role(org_id) is not null and (assigned_to = auth.uid() or created_by = auth.uid())))
  with check (public.is_admin() or public.org_role(org_id) is not null);
create policy "leads delete" on public.leads for delete to authenticated
  using (public.is_admin() or public.org_perm(org_id, 'can_delete'));

create policy "activities read" on public.activities for select to authenticated
  using (public.is_admin() or public.can_see_lead(lead_id));
create policy "activities insert" on public.activities for insert to authenticated
  with check (public.is_admin() or public.can_see_lead(lead_id));
create policy "activities delete" on public.activities for delete to authenticated
  using (public.is_admin() or public.org_role(org_id) = 'owner');

create policy "app settings admin" on public.app_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "batches read" on public.import_batches for select to authenticated
  using (public.is_admin() or public.org_role(org_id) is not null);
create policy "batches insert" on public.import_batches for insert to authenticated
  with check (public.is_admin() or public.org_perm(org_id, 'can_import'));
create policy "batches update" on public.import_batches for update to authenticated
  using (public.is_admin() or public.org_perm(org_id, 'can_import'))
  with check (public.is_admin() or public.org_perm(org_id, 'can_import'));

create policy "audit read" on public.audit_log for select to authenticated
  using (public.is_admin() or public.org_role(org_id) = 'owner');

create policy "earn clients" on public.commission_clients for all to authenticated
  using (public.is_admin() or (public.org_role(org_id) = 'owner' and public.org_feature(org_id, 'earnings')))
  with check (public.is_admin() or (public.org_role(org_id) = 'owner' and public.org_feature(org_id, 'earnings')));
create policy "earn months" on public.commission_months for all to authenticated
  using (public.is_admin() or (public.org_role(org_id) = 'owner' and public.org_feature(org_id, 'earnings')))
  with check (public.is_admin() or (public.org_role(org_id) = 'owner' and public.org_feature(org_id, 'earnings')));
create policy "earn payouts" on public.payouts for all to authenticated
  using (public.is_admin() or (public.org_role(org_id) = 'owner' and public.org_feature(org_id, 'earnings')))
  with check (public.is_admin() or (public.org_role(org_id) = 'owner' and public.org_feature(org_id, 'earnings')));

-- ============ 6. Grants ============
revoke all on public.profiles, public.organizations, public.members, public.org_settings, public.import_batches,
  public.audit_log, public.commission_clients, public.commission_months, public.payouts from anon;
revoke all on public.profiles, public.organizations, public.members, public.org_settings, public.import_batches,
  public.audit_log, public.commission_clients, public.commission_months, public.payouts from authenticated;
revoke all on sequence public.audit_log_id_seq from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, business, phone, current_org, last_seen) on public.profiles to authenticated;
grant select, update on public.organizations to authenticated;
grant select, update, delete on public.members to authenticated;
grant select, insert, update on public.org_settings to authenticated;
grant select, insert, update on public.import_batches to authenticated;
grant select on public.audit_log to authenticated;
grant select, insert, update, delete on public.commission_clients, public.commission_months, public.payouts to authenticated;
grant usage on sequence public.lead_seq to authenticated;

revoke execute on function public.handle_new_user(), public.leads_before_insert(), public.leads_before_update(),
  public.leads_after_delete(), public.activities_before_insert() from public, anon, authenticated;
revoke execute on function public.join_org(text), public.regenerate_invite(uuid), public.rename_org(uuid, text),
  public.leave_org(uuid), public.undo_import(uuid), public.log_event(uuid, text, text, jsonb),
  public.admin_users(), public.admin_orgs() from public, anon;
grant execute on function public.join_org(text), public.regenerate_invite(uuid), public.rename_org(uuid, text),
  public.leave_org(uuid), public.undo_import(uuid), public.log_event(uuid, text, text, jsonb),
  public.admin_users(), public.admin_orgs() to authenticated;
revoke execute on function public.is_admin(), public.org_role(uuid), public.org_perm(uuid, text), public.org_feature(uuid, text),
  public.shares_org(uuid), public.can_see_lead(text) from public, anon;
grant execute on function public.is_admin(), public.org_role(uuid), public.org_perm(uuid, text), public.org_feature(uuid, text),
  public.shares_org(uuid), public.can_see_lead(text) to authenticated;

-- ============ 7. Existing data: ShipDrop workspace, Shivam as admin + owner ============
do $$
declare v_uid uuid; v_org uuid; v_app jsonb;
begin
  select id into v_uid from auth.users where email = 'shivamwaghmare4747@gmail.com';
  insert into public.organizations (name, owner_id, is_main, features)
  values ('ShipDrop', v_uid, true, '{"leads":true,"followups":true,"analytics":true,"export":true,"import":true,"team":true,"earnings":true}'::jsonb)
  returning id into v_org;
  select data into v_app from public.app_settings where key = 'app';
  insert into public.org_settings (org_id, data) values (v_org, coalesce(v_app, '{}'::jsonb));
  if v_uid is not null then
    insert into public.profiles (id, email, name, business, is_admin, current_org)
    values (v_uid, 'shivamwaghmare4747@gmail.com', 'Shivam', 'ShipDrop', true, v_org)
    on conflict (id) do update set is_admin = true, current_org = v_org;
    insert into public.members (org_id, user_id, role) values (v_org, v_uid, 'owner') on conflict do nothing;
  end if;
  update public.leads set org_id = v_org where org_id is null;
  update public.activities a set org_id = l.org_id from public.leads l where l.id = a.lead_id and a.org_id is null;
end $$;

-- Move "Links: label: url | ..." from notes into the new columns (first URL per platform).
update public.leads set
  linkedin = coalesce(linkedin, substring(notes from 'LinkedIn: (https?://[^ |·]+)')),
  marketplace = coalesce(marketplace, nullif(concat_ws(' | ',
      substring(notes from 'Amazon: (https?://[^ |·]+)'),
      substring(notes from 'Flipkart: (https?://[^ |·]+)'),
      substring(notes from 'Meesho: (https?://[^ |·]+)')), '')),
  youtube = coalesce(youtube, substring(notes from 'YouTube: (https?://[^ |·]+)')),
  tradeindia = coalesce(tradeindia, substring(notes from 'TradeIndia: (https?://[^ |·]+)')),
  other_links = coalesce(other_links, nullif(concat_ws(' | ',
      substring(notes from 'ExportersIndia: (https?://[^ |·]+)'),
      substring(notes from 'Meta Ad Library: (https?://[^ |·]+)'),
      substring(notes from 'Linktree: (https?://[^ |·]+)')), '')),
  facebook = coalesce(facebook, case when fbli ~* 'facebook\.com' then fbli end)
where notes like '%Links:%' or fbli ~* 'facebook\.com';
update public.leads set linkedin = coalesce(linkedin, fbli) where fbli ~* 'linkedin\.com';

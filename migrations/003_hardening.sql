-- ShipDrop CRM: hardening after the audit (faster RLS, indexes, safer writes, server-side duplicate check, own workspace)

-- 1. Indexes for foreign keys and RLS lookups
create index if not exists activities_user on public.activities (user_id);
create index if not exists audit_user on public.audit_log (user_id);
create index if not exists cclients_lead on public.commission_clients (lead_id);
create index if not exists cclients_org on public.commission_clients (org_id);
create index if not exists cmonths_org on public.commission_months (org_id);
create index if not exists batches_org on public.import_batches (org_id);
create index if not exists batches_user on public.import_batches (user_id);
create index if not exists leads_created_by on public.leads (created_by);
create index if not exists orgs_owner on public.organizations (owner_id);
create index if not exists payouts_org on public.payouts (org_id);

-- 2. RLS policies: evaluate auth.uid() once per query
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin() or public.shares_org(id));
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "orgs read" on public.organizations;
create policy "orgs read" on public.organizations for select to authenticated
  using (public.is_admin() or exists (select 1 from public.members m where m.org_id = organizations.id and m.user_id = (select auth.uid())));
drop policy if exists "members read" on public.members;
create policy "members read" on public.members for select to authenticated
  using (public.is_admin() or user_id = (select auth.uid()) or public.org_role(org_id) is not null);
drop policy if exists "members owner update" on public.members;
create policy "members owner update" on public.members for update to authenticated
  using (public.is_admin() or (public.org_role(org_id) = 'owner' and user_id <> (select auth.uid())))
  with check (public.is_admin() or (public.org_role(org_id) = 'owner' and role in ('manager','employee')));
drop policy if exists "members owner delete" on public.members;
create policy "members owner delete" on public.members for delete to authenticated
  using (public.is_admin() or (public.org_role(org_id) = 'owner' and user_id <> (select auth.uid())));
drop policy if exists "leads read" on public.leads;
create policy "leads read" on public.leads for select to authenticated
  using (public.is_admin() or public.org_perm(org_id, 'see_all')
         or (public.org_role(org_id) is not null and (assigned_to = (select auth.uid()) or created_by = (select auth.uid()))));
drop policy if exists "leads update" on public.leads;
create policy "leads update" on public.leads for update to authenticated
  using (public.is_admin() or public.org_perm(org_id, 'see_all')
         or (public.org_role(org_id) is not null and (assigned_to = (select auth.uid()) or created_by = (select auth.uid()))))
  with check (public.is_admin() or public.org_role(org_id) is not null);

-- 3. Owners may change only role, permissions and status of a member
revoke update on public.members from authenticated;
grant update (role, perms, status) on public.members to authenticated;

-- 4. Activities always record the real author
create or replace function public.activities_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select org_id into new.org_id from public.leads where id = new.lead_id;
  if auth.uid() is not null then new.user_id := auth.uid(); end if;
  return new;
end $$;

-- 5. New leads: id, workspace, author, permission-safe assignee, limits, auto-assign (one trigger, fixed order)
drop trigger if exists leads_check_assignee on public.leads;
drop function if exists public.leads_check_assignee();
create or replace function public.leads_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n bigint; cfg jsonb; r jsonb; users jsonb; idx int; lim int;
begin
  if new.id is null or new.id = '' or exists (select 1 from public.leads where id = new.id) then
    loop
      n := nextval('public.lead_seq');
      new.id := 'L' || case when n < 10000 then lpad(n::text, 4, '0') else n::text end;
      exit when not exists (select 1 from public.leads where id = new.id);
    end loop;
  end if;

  if new.org_id is null then
    if auth.uid() is null then select id into new.org_id from public.organizations where is_main;
    else select current_org into new.org_id from public.profiles where id = auth.uid(); end if;
  end if;

  -- the real author; people without "can_assign" can only give a new lead to themselves
  if auth.uid() is not null then
    new.created_by := auth.uid();
    if new.assigned_to is not null and new.assigned_to <> auth.uid()
       and not (public.is_admin() or public.org_perm(new.org_id, 'can_assign')) then
      new.assigned_to := auth.uid();
    end if;
  end if;
  if new.assigned_to is not null and not exists (
       select 1 from public.members where org_id = new.org_id and user_id = new.assigned_to and status = 'active') then
    new.assigned_to := null;
  end if;

  select max_leads into lim from public.organizations where id = new.org_id;
  if lim is not null and (select count(*) from public.leads where org_id = new.org_id) >= lim then
    raise exception 'Lead limit reached for this workspace (%). Contact the admin.', lim;
  end if;

  if new.assigned_to is null then
    select data -> 'autoAssign' into cfg from public.org_settings where org_id = new.org_id;
    if cfg is not null and coalesce((cfg ->> 'on')::boolean, false) then
      for r in select * from jsonb_array_elements(coalesce(cfg -> 'rules', '[]'::jsonb)) loop
        if lower(trim(coalesce(case r ->> 'field'
              when 'state' then new.state when 'city' then new.city
              when 'source' then new.source when 'type' then new.business_type end, ''))) = lower(trim(coalesce(r ->> 'value', '#')))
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
          new.assigned_to := (users ->> idx)::uuid;
          update public.org_settings set data = jsonb_set(data, '{autoAssign,next}', to_jsonb(idx + 1)) where org_id = new.org_id;
        end if;
      end if;
    end if;
  end if;
  return new;
end $$;

-- 6. Duplicate check across the whole workspace (also for employees who see only their own leads).
--    Returns only the lead id, business name and whether the caller can open it.
create or replace function public.find_dupes(o uuid, items jsonb)
returns table (idx int, lead_id text, business text, visible boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not (public.is_admin() or public.org_role(o) is not null) then raise exception 'No access'; end if;
  return query
  with it as (
    select (e ->> 'i')::int as i,
           array(select right(regexp_replace(x, '\D', '', 'g'), 10) from jsonb_array_elements_text(coalesce(e -> 'phones', '[]'::jsonb)) x
                 where length(regexp_replace(x, '\D', '', 'g')) >= 8) as phones,
           lower(trim(coalesce(e ->> 'name', ''))) as nm,
           lower(trim(coalesce(e ->> 'city', ''))) as ct,
           lower(nullif(trim(coalesce(e ->> 'site', '')), '')) as site,
           lower(nullif(trim(coalesce(e ->> 'ig', '')), '')) as ig
    from jsonb_array_elements(items) e
  )
  select distinct on (it.i) it.i, l.id, l.business, public.can_see_lead(l.id)
  from it join public.leads l on l.org_id = o and (
       (cardinality(it.phones) > 0 and (
          right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 10) = any(it.phones)
          or right(regexp_replace(coalesce(l.whatsapp, ''), '\D', '', 'g'), 10) = any(it.phones)
          or right(regexp_replace(split_part(coalesce(l.alt_phone, ''), ',', 1), '\D', '', 'g'), 10) = any(it.phones)))
       or (it.nm <> '' and lower(trim(l.business)) = it.nm and lower(trim(coalesce(l.city, ''))) = it.ct)
       or (it.site is not null and lower(regexp_replace(regexp_replace(coalesce(l.website, ''), '^https?://(www\.)?', ''), '[/?#].*$', '')) = it.site)
       or (it.ig is not null and lower(regexp_replace(regexp_replace(coalesce(l.instagram, ''), '^.*instagram\.com/', ''), '[/@?#]', '', 'g')) = it.ig))
  order by it.i, l.id;
end $$;
revoke execute on function public.find_dupes(uuid, jsonb) from public, anon;
grant execute on function public.find_dupes(uuid, jsonb) to authenticated;

-- 7. A signed-in person without a workspace (e.g. removed from a team) can create one; one owned workspace per person.
create or replace function public.create_workspace(ws_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_name text := left(nullif(trim(ws_name), ''), 120);
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  if exists (select 1 from public.organizations where owner_id = auth.uid()) then
    raise exception 'You already have a workspace';
  end if;
  insert into public.organizations (name, owner_id) values (coalesce(v_name, 'My workspace'), auth.uid()) returning id into v_org;
  insert into public.members (org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  insert into public.org_settings (org_id, data) values (v_org, jsonb_build_object('brand', coalesce(v_name, 'My CRM')));
  update public.profiles set current_org = v_org where id = auth.uid();
  return v_org;
end $$;
revoke execute on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;

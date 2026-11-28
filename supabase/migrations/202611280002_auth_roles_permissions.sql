alter type public.app_role add value if not exists 'public';

alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists is_active boolean;
update public.profiles
set full_name = coalesce(full_name, name, 'Unknown'),
    is_active = coalesce(is_active, active, true)
where full_name is null or is_active is null;

alter table public.events add column if not exists published boolean not null default true;
alter table public.events add column if not exists name text;
update public.events set name = coalesce(name, title);

alter table public.coordinators add column if not exists is_active boolean;
update public.coordinators set is_active = coalesce(is_active, active, true) where is_active is null;
alter table public.coordinators alter column is_active set default true;
alter table public.coordinators alter column is_active set not null;

alter table public.profiles alter column role drop default;
alter table public.profiles alter column role type text using role::text;
alter table public.profiles alter column role set not null;
alter table public.profiles alter column full_name set not null;
alter table public.profiles alter column is_active set not null;
alter table public.profiles add constraint profiles_role_check
  check (role in ('super_admin', 'admin', 'coordinator', 'public'));

drop function public.current_role() cascade;

create or replace function public.current_role()
returns text
language sql stable security definer set search_path = pg_catalog, public
as $$
  select role from public.profiles
  where id = auth.uid() and is_active = true
$$;

create or replace function public.is_active_user()
returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true
  )
$$;

create or replace function public.is_coordinator_for(event_id bigint)
returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.event_coordinators ec
    join public.coordinators c on c.id = ec.coordinator_id
    where ec.event_id = is_coordinator_for.event_id
      and c.user_id = auth.uid()
      and c.is_active
  )
$$;

create or replace function public.protect_privileged_profiles()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  old_super uuid;
begin
  if tg_op = 'DELETE' and old.role = 'super_admin' then
    raise exception 'The Super Admin account cannot be deleted';
  end if;

  if tg_op = 'UPDATE' and old.role = 'super_admin'
     and (new.role <> 'super_admin' or new.is_active = false) then
    raise exception 'The Super Admin account cannot be demoted or deactivated';
  end if;

  if tg_op = 'UPDATE' and old.id = auth.uid() and old.role is distinct from new.role then
    raise exception 'Users cannot change their own role';
  end if;

  return coalesce(new, old);
end;
$$;

create or replace function public.prevent_profile_changes()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.role in ('super_admin', 'admin') and auth.uid() is not null then
      raise exception 'Privileged profiles must be created by a server-side process';
    end if;
  end if;

  if tg_op = 'UPDATE' and old.role is distinct from new.role and public.current_role() <> 'super_admin' then
    raise exception 'Only the Super Admin may change a profile role';
  end if;

  if tg_op = 'UPDATE' and old.id = auth.uid() and old.role is distinct from new.role then
    raise exception 'Users cannot change their own role';
  end if;

  if tg_op = 'UPDATE' and old.role = 'super_admin'
     and (new.role <> 'super_admin' or new.is_active = false) then
    raise exception 'The Super Admin cannot be demoted or deactivated';
  end if;

  if tg_op = 'DELETE' and old.role = 'super_admin' then
    raise exception 'The Super Admin cannot be deleted';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists protect_privileged_profiles on public.profiles;
create trigger protect_profile_changes
before insert or update or delete on public.profiles
for each row execute function public.prevent_profile_changes();

create table if not exists public.coordinator_events (
  coordinator_id uuid not null references public.coordinators(id) on delete cascade,
  event_id bigint not null references public.events(id) on delete cascade,
  primary key (coordinator_id, event_id)
);

insert into public.coordinator_events(coordinator_id, event_id)
select ec.coordinator_id, ec.event_id
from public.event_coordinators ec
on conflict do nothing;

alter table public.coordinator_events enable row level security;

alter table public.events enable row level security;
alter table public.event_coordinators enable row level security;
alter table public.coordinators enable row level security;
alter table public.event_results enable row level security;
alter table public.notices enable row level security;
alter table public.profiles enable row level security;

revoke all on public.profiles from anon;
revoke all on public.coordinators from anon;
revoke all on public.coordinator_events from anon;
revoke all on public.app_settings from anon;
revoke all on public.audit_log from anon;

drop policy if exists "authenticated reads own profile" on public.profiles;
drop policy if exists "coordinator private data hidden" on public.coordinators;
drop policy if exists "administrators manage coordinators" on public.coordinators;

drop policy if exists "public reads active events" on public.events;
drop policy if exists "staff reads events" on public.events;
drop policy if exists "administrators manage events" on public.events;
drop policy if exists "coordinators update assigned events" on public.events;

drop policy if exists "public reads event assignments" on public.event_coordinators;
drop policy if exists "staff reads event assignments" on public.event_coordinators;
drop policy if exists "administrators manage event assignments" on public.event_coordinators;

drop policy if exists "public reads completed results" on public.event_results;
drop policy if exists "staff reads results" on public.event_results;
drop policy if exists "administrators manage results" on public.event_results;
drop policy if exists "coordinators manage assigned results" on public.event_results;

drop policy if exists "public reads published notices" on public.notices;
drop policy if exists "staff reads notices" on public.notices;
drop policy if exists "administrators manage notices" on public.notices;

create policy "profiles own read" on public.profiles
for select to authenticated
using (id = auth.uid() or public.current_role() in ('super_admin', 'admin'));

create policy "profiles super admin update" on public.profiles
for update to authenticated
using (public.current_role() = 'super_admin')
with check (public.current_role() = 'super_admin');

create policy "public reads published events" on public.events
for select to anon, authenticated
using (published and active and status <> 'inactive');

create policy "coordinator reads assigned events" on public.events
for select to authenticated
using (public.current_role() = 'coordinator' and public.is_coordinator_for(id));

create policy "admin and super manage events" on public.events
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy "coordinator updates assigned events" on public.events
for update to authenticated
using (public.current_role() = 'coordinator' and public.is_coordinator_for(id))
with check (public.current_role() = 'coordinator' and public.is_coordinator_for(id));

create policy "coordinator and staff read assignments" on public.event_coordinators
for select to authenticated
using (public.current_role() in ('admin', 'super_admin') or exists (
  select 1 from public.coordinators c
  where c.id = coordinator_id and c.user_id = auth.uid()
));

create policy "admin and super manage assignments" on public.event_coordinators
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy "admin and super manage coordinator_events" on public.coordinator_events
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy "coordinator reads own coordinator_events" on public.coordinator_events
for select to authenticated
using (exists (
  select 1 from public.coordinators c
  where c.id = coordinator_events.coordinator_id and c.user_id = auth.uid()
));

create policy "admin and super manage coordinators" on public.coordinators
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy "coordinator reads own record" on public.coordinators
for select to authenticated
using (user_id = auth.uid());

create policy "public reads completed results" on public.event_results
for select to anon, authenticated
using (exists (
  select 1 from public.events e
  where e.id = event_id and e.published and e.active
));

create policy "admin and super manage results" on public.event_results
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

create policy "coordinator manages assigned results" on public.event_results
for all to authenticated
using (public.current_role() = 'coordinator' and public.is_coordinator_for(event_id))
with check (public.current_role() = 'coordinator' and public.is_coordinator_for(event_id));

create policy "public reads published notices" on public.notices
for select to anon, authenticated
using (published and (expires_at is null or expires_at > now()));

create policy "admin and super manage notices" on public.notices
for all to authenticated
using (public.current_role() in ('admin', 'super_admin'))
with check (public.current_role() in ('admin', 'super_admin'));

drop view if exists public.public_coordinators;
create view public.public_coordinators as
select c.name, c.photo_url
from public.coordinators c
where c.is_active;

revoke all on public.public_coordinators from anon, authenticated;
grant select on public.public_coordinators to anon, authenticated;

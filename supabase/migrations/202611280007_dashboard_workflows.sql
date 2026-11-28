-- coordinator_events is canonical. Copy any older assignments forward without
-- deleting from either source table; the unique pair makes this safe to rerun.
insert into public.coordinator_events (coordinator_id, event_id)
select coordinator_id, event_id
from public.event_coordinators
on conflict (coordinator_id, event_id) do nothing;

-- Keep the application profile fields populated for records created before the
-- compatibility migration, while preserving the legacy columns during rollout.
update public.profiles
set full_name = coalesce(nullif(full_name, ''), name, 'Unknown'),
    is_active = coalesce(is_active, active, true)
where full_name is null or full_name = '' or is_active is null;

alter type public.event_status add value if not exists 'cancelled';

grant select, insert, update, delete on public.coordinator_events to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.event_results to authenticated;
grant select, insert, update, delete on public.notices to authenticated;

-- Recreate the authorization function to explicitly use the canonical mapping.
create or replace function public.is_coordinator_for(event_id bigint)
returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.coordinator_events ce
    join public.coordinators c on c.id = ce.coordinator_id
    where ce.event_id = is_coordinator_for.event_id
      and c.user_id = auth.uid()
      and c.is_active = true
  )
$$;

-- Ensure live score and public result writes remain constrained to authorized
-- staff, with coordinator access granted only through coordinator_events.
create or replace function public.update_event_score(
  event_id bigint,
  expected_version bigint,
  new_score jsonb
)
returns public.events
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  updated public.events;
  old_value jsonb;
  caller_role text;
begin
  caller_role := public.current_role();
  if caller_role is null or caller_role not in ('super_admin', 'admin', 'coordinator')
     or (caller_role = 'coordinator' and not public.is_coordinator_for(update_event_score.event_id)) then
    raise exception 'Not authorized';
  end if;
  select to_jsonb(e) into old_value from public.events e where e.id = update_event_score.event_id for update;
  if old_value is null then raise exception 'Event not found'; end if;
  update public.events e
  set score = new_score, version = version + 1, updated_at = now()
  where e.id = update_event_score.event_id and e.version = expected_version and e.active = true
  returning e.* into updated;
  if updated.id is null then raise exception 'Concurrent update conflict: refresh and retry'; end if;
  insert into public.audit_log(actor_id, event_id, action, previous_value, new_value)
  values (auth.uid(), update_event_score.event_id, 'score.update', old_value, to_jsonb(updated));
  return updated;
end;
$$;
revoke all on function public.update_event_score(bigint, bigint, jsonb) from public;
grant execute on function public.update_event_score(bigint, bigint, jsonb) to authenticated;

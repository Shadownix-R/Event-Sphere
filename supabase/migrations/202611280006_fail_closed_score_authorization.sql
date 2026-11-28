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
  if caller_role is null
     or caller_role not in ('super_admin', 'admin', 'coordinator')
     or (caller_role = 'coordinator' and not public.is_coordinator_for(update_event_score.event_id)) then
    raise exception 'Not authorized';
  end if;

  select to_jsonb(e) into old_value
  from public.events e
  where e.id = update_event_score.event_id
  for update;
  if old_value is null then raise exception 'Event not found'; end if;

  update public.events e
  set score = new_score,
      version = version + 1,
      updated_at = now()
  where e.id = update_event_score.event_id
    and e.version = expected_version
    and e.active = true
  returning e.* into updated;

  if updated.id is null then
    raise exception 'Concurrent update conflict: refresh and retry';
  end if;

  insert into public.audit_log(actor_id, event_id, action, previous_value, new_value)
  values (auth.uid(), event_id, 'score.update', old_value, to_jsonb(updated));

  return updated;
end;
$$;

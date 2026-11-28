create or replace function public.is_coordinator_for(event_id bigint)
returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.coordinator_events ce
    join public.coordinators c on c.id = ce.coordinator_id
    where ce.event_id = is_coordinator_for.event_id
      and c.user_id = auth.uid()
      and c.is_active
  )
$$;

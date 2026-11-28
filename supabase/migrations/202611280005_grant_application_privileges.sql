grant usage on schema public to anon, authenticated, service_role;

grant select on public.events, public.event_results, public.notices, public.public_coordinators to anon;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.coordinators to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.event_coordinators to authenticated;
grant select, insert, update, delete on public.coordinator_events to authenticated;
grant select, insert, update, delete on public.event_results to authenticated;
grant select, insert, update, delete on public.notices to authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;
grant select on public.audit_log to authenticated;
grant select on public.public_coordinators to authenticated;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated;

grant usage on type public.event_status, public.app_role to anon, authenticated, service_role;

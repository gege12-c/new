-- TriCoach : mise à jour de la base de production, partie 2 sur 2 (20261213000000_auto_plans.sql).
-- Supabase > SQL Editor > New query : collez tout le fichier, puis Run. Une partie à la fois, dans l'ordre. Tout ou rien.
begin;
do $$
begin
if exists (select 1 from supabase_migrations.schema_migrations where version in ('20261213000000')) then
raise exception 'TriCoach : partie 2 déjà appliquée (migration already exists). Rien n''a été modifié.';
end if;
if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261031100000') then
raise exception 'TriCoach : appliquez d''abord la partie 1. Rien n''a été modifié.';
end if;
end;
$$;
create table public.auto_plans (
id uuid primary key default gen_random_uuid(),
athlete_id uuid not null references public.profiles (id) on delete cascade,
status text not null default 'active' check (status in ('active', 'stopped', 'finished')),
params jsonb not null check (jsonb_typeof(params) = 'object' and octet_length(params::text) <= 4000),
start_date date not null,
race_date date not null,
event_id uuid references public.athlete_events (id) on delete set null,
inputs_digest text check (char_length(inputs_digest) <= 64),
synced_at timestamptz,
stopped_at timestamptz,
created_at timestamptz not null default now(),
updated_at timestamptz not null default now(),
constraint auto_plans_dates check (race_date >= start_date + 14 and race_date <= start_date + 371)
);
comment on table public.auto_plans is
'Plan automatique d''un athlète jusqu''à sa course ; ses séances à venir s''adaptent à ses retours.';
create unique index auto_plans_one_active on public.auto_plans (athlete_id) where status = 'active';
create index auto_plans_athlete on public.auto_plans (athlete_id, created_at desc);
create index auto_plans_event on public.auto_plans (event_id);
create table public.auto_plan_sessions (
plan_id uuid not null references public.auto_plans (id) on delete cascade,
slot text not null check (slot ~ '^w[0-9]{2}-[a-z0-9-]{1,30}$'),
session_id uuid references public.planned_sessions (id) on delete set null,
scheduled_date date not null,
digest text not null check (char_length(digest) = 32),
planned_minutes smallint check (planned_minutes between 0 and 1440),
expected_rpe numeric(3, 1) check (expected_rpe between 1 and 10),
created_at timestamptz not null default now(),
updated_at timestamptz not null default now(),
primary key (plan_id, slot)
);
comment on table public.auto_plan_sessions is
'Séances écrites par un plan automatique : place dans le plan, séance, empreinte de ce qui a été écrit.';
create unique index auto_plan_sessions_session on public.auto_plan_sessions (session_id);
create index auto_plan_sessions_plan_date on public.auto_plan_sessions (plan_id, scheduled_date);
create trigger auto_plans_updated_at before update on public.auto_plans
for each row execute function private.set_updated_at();
create trigger auto_plan_sessions_updated_at before update on public.auto_plan_sessions
for each row execute function private.set_updated_at();
alter table public.auto_plans enable row level security;
alter table public.auto_plan_sessions enable row level security;
revoke all on public.auto_plans, public.auto_plan_sessions from anon, authenticated;
grant select on public.auto_plans to authenticated;
grant insert (athlete_id, params, start_date, race_date, event_id, inputs_digest, synced_at) on public.auto_plans to authenticated;
grant update (status, inputs_digest, synced_at, stopped_at) on public.auto_plans to authenticated;
create policy auto_plans_select on public.auto_plans for select to authenticated
using (private.has_athlete_access(athlete_id));
create policy auto_plans_insert on public.auto_plans for insert to authenticated
with check (athlete_id = (select auth.uid()));
create policy auto_plans_update on public.auto_plans for update to authenticated
using (athlete_id = (select auth.uid()))
with check (athlete_id = (select auth.uid()));
grant select, delete on public.auto_plan_sessions to authenticated;
grant insert (plan_id, slot, session_id, scheduled_date, digest, planned_minutes, expected_rpe) on public.auto_plan_sessions to authenticated;
grant update (session_id, scheduled_date, digest, planned_minutes, expected_rpe) on public.auto_plan_sessions to authenticated;
create policy auto_plan_sessions_select on public.auto_plan_sessions for select to authenticated
using (exists (select 1 from public.auto_plans p where p.id = plan_id and private.has_athlete_access(p.athlete_id)));
create policy auto_plan_sessions_insert on public.auto_plan_sessions for insert to authenticated
with check (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())));
create policy auto_plan_sessions_update on public.auto_plan_sessions for update to authenticated
using (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())))
with check (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())));
create policy auto_plan_sessions_delete on public.auto_plan_sessions for delete to authenticated
using (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())));
create or replace function private.device_session_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
if coalesce(current_setting('tricoach.defer_device_sync', true), '') = 'on' then
return null;
end if;
if tg_op = 'INSERT' then
if new.state = 'published' and new.source = 'tricoach' then
perform private.enqueue_device_sync(new.athlete_id);
end if;
elsif tg_op = 'DELETE' then
if old.state = 'published' and old.source = 'tricoach' then
perform private.enqueue_device_sync(old.athlete_id);
end if;
elsif new.source = 'tricoach'
and (old.state = 'published' or new.state = 'published')
and (new.state, new.version, new.scheduled_date, new.athlete_id) is distinct from (old.state, old.version, old.scheduled_date, old.athlete_id) then
perform private.enqueue_device_sync(new.athlete_id);
if new.athlete_id <> old.athlete_id then
perform private.enqueue_device_sync(old.athlete_id);
end if;
end if;
return null;
end;
$$;
create function private.enqueue_own_device_sync()
returns void
language sql
security definer
set search_path = ''
as $$
select private.enqueue_device_sync((select auth.uid()));
$$;
create function private.auto_session_digest(
p_date date, p_start time, p_sport text, p_title text, p_objective text, p_description text,
p_nutrition text, p_content jsonb, p_state text, p_duration integer, p_distance numeric
)
returns text
language sql
immutable
set search_path = ''
as $$
select md5(jsonb_build_array(p_date, p_start, p_sport, p_title, p_objective, p_description, p_nutrition, p_content, p_state, p_duration, p_distance)::text);
$$;
create function private.auto_item_digest(p_item jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
select private.auto_session_digest(
(p_item ->> 'date')::date, null::time, p_item ->> 'sport', p_item ->> 'title', p_item ->> 'objective',
p_item ->> 'description', null::text, p_item -> 'content', 'published',
(p_item ->> 'planned_duration_s')::integer, (p_item ->> 'planned_distance_m')::numeric(9, 1)
);
$$;
create function private.auto_session_locked(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
select exists (select 1 from public.session_completions c where c.session_id = p_session)
or exists (select 1 from public.session_comments c where c.session_id = p_session)
or exists (select 1 from public.planned_session_drafts d where d.session_id = p_session)
or exists (select 1 from public.session_activity_matches m where m.session_id = p_session and m.status <> 'rejected');
$$;
create function private.check_auto_item(p_item jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
if jsonb_typeof(p_item) <> 'object'
or coalesce(p_item ->> 'slot', '') !~ '^w[0-9]{2}-[a-z0-9-]{1,30}$'
or (p_item ->> 'date') is null
or jsonb_typeof(p_item -> 'content') <> 'object' then
raise exception 'invalid_session_payload' using errcode = '22023';
end if;
end;
$$;
create function private.write_auto_session(p_plan uuid, p_athlete uuid, p_item jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
v_session uuid;
v_digest text;
begin
perform private.check_auto_item(p_item);
insert into public.planned_sessions (
athlete_id, scheduled_date, sport, title, objective, description, content, planned_duration_s, planned_distance_m, state
)
values (
p_athlete, (p_item ->> 'date')::date, p_item ->> 'sport', p_item ->> 'title', p_item ->> 'objective', p_item ->> 'description',
p_item -> 'content', (p_item ->> 'planned_duration_s')::integer, (p_item ->> 'planned_distance_m')::numeric(9, 1), 'published'
)
returning id, private.auto_session_digest(
scheduled_date, start_time, sport, title, objective, description, nutrition_notes, content, state, planned_duration_s, planned_distance_m
)
into v_session, v_digest;
insert into public.auto_plan_sessions (plan_id, slot, session_id, scheduled_date, digest, planned_minutes, expected_rpe)
values (
p_plan, p_item ->> 'slot', v_session, (p_item ->> 'date')::date, v_digest,
least(1440, greatest(0, round((p_item ->> 'minutes')::numeric)))::smallint, (p_item ->> 'expected_rpe')::numeric(3, 1)
)
on conflict (plan_id, slot) do update
set session_id = excluded.session_id,
scheduled_date = excluded.scheduled_date,
digest = excluded.digest,
planned_minutes = excluded.planned_minutes,
expected_rpe = excluded.expected_rpe;
end;
$$;
create function public.create_auto_plan(
p_params jsonb,
p_start date,
p_race date,
p_today date,
p_event jsonb,
p_sessions jsonb,
p_inputs text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
v_athlete uuid := (select auth.uid());
v_plan uuid;
v_event uuid;
v_item jsonb;
begin
if v_athlete is null then
raise exception 'not_authenticated' using errcode = '28000';
end if;
if jsonb_typeof(p_sessions) is distinct from 'array' or jsonb_array_length(p_sessions) = 0 or jsonb_array_length(p_sessions) > 600 then
raise exception 'invalid_session_payload' using errcode = '22023';
end if;
update public.auto_plans
set status = 'finished'
where athlete_id = v_athlete and status = 'active' and race_date < p_today;
if exists (select 1 from public.auto_plans where athlete_id = v_athlete and status = 'active') then
raise exception 'auto_plan_exists' using errcode = '23505';
end if;
if p_event is not null then
select e.id into v_event
from public.athlete_events e
where e.athlete_id = v_athlete and e.event_date = p_race
order by e.priority, e.created_at
limit 1;
if v_event is null then
insert into public.athlete_events (athlete_id, name, event_date, priority, sport, distance_label)
values (
v_athlete, left(btrim(p_event ->> 'name'), 120), p_race, 'A', p_event ->> 'sport',
nullif(left(btrim(coalesce(p_event ->> 'distance', '')), 60), '')
)
returning id into v_event;
end if;
end if;
insert into public.auto_plans (athlete_id, params, start_date, race_date, event_id, inputs_digest, synced_at)
values (v_athlete, p_params, p_start, p_race, v_event, p_inputs, now())
returning id into v_plan;
perform set_config('tricoach.defer_device_sync', 'on', true);
for v_item in select value from jsonb_array_elements(p_sessions) loop
if (v_item ->> 'date')::date < p_start or (v_item ->> 'date')::date > p_race then
raise exception 'invalid_session_payload' using errcode = '22023';
end if;
perform private.write_auto_session(v_plan, v_athlete, v_item);
end loop;
perform set_config('tricoach.defer_device_sync', '', true);
perform private.enqueue_own_device_sync();
return v_plan;
end;
$$;
create function public.sync_auto_plan(p_plan uuid, p_from date, p_sessions jsonb, p_inputs text default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
v_plan public.auto_plans%rowtype;
v_slot public.auto_plan_sessions%rowtype;
v_row public.planned_sessions%rowtype;
v_wanted jsonb := '{}'::jsonb;
v_item jsonb;
v_inserted integer := 0;
v_replaced integer := 0;
v_removed integer := 0;
v_kept integer := 0;
begin
if jsonb_typeof(p_sessions) is distinct from 'array' or jsonb_array_length(p_sessions) > 600 then
raise exception 'invalid_session_payload' using errcode = '22023';
end if;
select * into v_plan from public.auto_plans where id = p_plan for update;
if not found or v_plan.athlete_id is distinct from (select auth.uid()) then
raise exception 'auto_plan_not_found' using errcode = '42501';
end if;
if v_plan.status <> 'active' then
raise exception 'auto_plan_not_active' using errcode = '22023';
end if;
for v_item in select value from jsonb_array_elements(p_sessions) loop
perform private.check_auto_item(v_item);
if (v_item ->> 'date')::date >= p_from and (v_item ->> 'date')::date <= v_plan.race_date then
v_wanted := v_wanted || jsonb_build_object(v_item ->> 'slot', v_item);
end if;
end loop;
perform set_config('tricoach.defer_device_sync', 'on', true);
for v_slot in
select * from public.auto_plan_sessions s
where s.plan_id = p_plan and s.scheduled_date >= p_from
order by s.slot
for update
loop
if v_slot.session_id is null then
v_wanted := v_wanted - v_slot.slot;
v_kept := v_kept + 1;
continue;
end if;
select * into v_row from public.planned_sessions where id = v_slot.session_id;
if not found
or private.auto_session_digest(
v_row.scheduled_date, v_row.start_time, v_row.sport, v_row.title, v_row.objective, v_row.description,
v_row.nutrition_notes, v_row.content, v_row.state, v_row.planned_duration_s, v_row.planned_distance_m
) <> v_slot.digest
or private.auto_session_locked(v_slot.session_id) then
v_wanted := v_wanted - v_slot.slot;
v_kept := v_kept + 1;
continue;
end if;
if not (v_wanted ? v_slot.slot) then
delete from public.planned_sessions where id = v_slot.session_id;
delete from public.auto_plan_sessions where plan_id = p_plan and slot = v_slot.slot;
v_removed := v_removed + 1;
elsif private.auto_item_digest(v_wanted -> v_slot.slot) <> v_slot.digest then
delete from public.planned_sessions where id = v_slot.session_id;
perform private.write_auto_session(p_plan, v_plan.athlete_id, v_wanted -> v_slot.slot);
v_wanted := v_wanted - v_slot.slot;
v_replaced := v_replaced + 1;
else
v_wanted := v_wanted - v_slot.slot;
end if;
end loop;
for v_item in select value from jsonb_each(v_wanted) order by key loop
if exists (select 1 from public.auto_plan_sessions s where s.plan_id = p_plan and s.slot = v_item ->> 'slot') then
continue;
end if;
perform private.write_auto_session(p_plan, v_plan.athlete_id, v_item);
v_inserted := v_inserted + 1;
end loop;
perform set_config('tricoach.defer_device_sync', '', true);
if v_inserted + v_replaced + v_removed > 0 then
perform private.enqueue_own_device_sync();
end if;
update public.auto_plans
set synced_at = now(), inputs_digest = coalesce(p_inputs, inputs_digest)
where id = p_plan;
return jsonb_build_object('inserted', v_inserted, 'replaced', v_replaced, 'removed', v_removed, 'kept', v_kept);
end;
$$;
create function public.stop_auto_plan(p_plan uuid, p_from date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
v_plan public.auto_plans%rowtype;
v_slot public.auto_plan_sessions%rowtype;
v_row public.planned_sessions%rowtype;
v_removed integer := 0;
begin
select * into v_plan from public.auto_plans where id = p_plan for update;
if not found or v_plan.athlete_id is distinct from (select auth.uid()) then
raise exception 'auto_plan_not_found' using errcode = '42501';
end if;
if v_plan.status <> 'active' then
raise exception 'auto_plan_not_active' using errcode = '22023';
end if;
perform set_config('tricoach.defer_device_sync', 'on', true);
for v_slot in
select * from public.auto_plan_sessions s
where s.plan_id = p_plan and s.scheduled_date >= p_from and s.session_id is not null
for update
loop
select * into v_row from public.planned_sessions where id = v_slot.session_id;
if found
and private.auto_session_digest(
v_row.scheduled_date, v_row.start_time, v_row.sport, v_row.title, v_row.objective, v_row.description,
v_row.nutrition_notes, v_row.content, v_row.state, v_row.planned_duration_s, v_row.planned_distance_m
) = v_slot.digest
and not private.auto_session_locked(v_slot.session_id) then
delete from public.planned_sessions where id = v_slot.session_id;
v_removed := v_removed + 1;
end if;
end loop;
perform set_config('tricoach.defer_device_sync', '', true);
if v_removed > 0 then
perform private.enqueue_own_device_sync();
end if;
update public.auto_plans set status = 'stopped', stopped_at = now() where id = p_plan;
return v_removed;
end;
$$;
revoke all on function
private.enqueue_own_device_sync(),
private.auto_session_digest(date, time, text, text, text, text, text, jsonb, text, integer, numeric),
private.auto_item_digest(jsonb),
private.auto_session_locked(uuid),
private.check_auto_item(jsonb),
private.write_auto_session(uuid, uuid, jsonb)
from public, anon, authenticated;
grant execute on function
private.enqueue_own_device_sync(),
private.auto_session_digest(date, time, text, text, text, text, text, jsonb, text, integer, numeric),
private.auto_item_digest(jsonb),
private.auto_session_locked(uuid),
private.check_auto_item(jsonb),
private.write_auto_session(uuid, uuid, jsonb)
to authenticated, service_role;
revoke all on function
public.create_auto_plan(jsonb, date, date, date, jsonb, jsonb, text),
public.sync_auto_plan(uuid, date, jsonb, text),
public.stop_auto_plan(uuid, date)
from public, anon;
grant execute on function
public.create_auto_plan(jsonb, date, date, date, jsonb, jsonb, text),
public.sync_auto_plan(uuid, date, jsonb, text),
public.stop_auto_plan(uuid, date)
to authenticated;
insert into supabase_migrations.schema_migrations (version, name)
values ('20261213000000', 'auto_plans')
on conflict (version) do nothing;
commit;
